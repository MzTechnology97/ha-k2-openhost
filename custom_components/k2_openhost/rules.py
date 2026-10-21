"""Lock rules and G-code builders for the CFS actions.

The rules mirror what the Mainsail CFS panel (CfsPanel.vue and
CfsSlotFilamentDialog.vue in mainsail-k2openhost) allows, so a Home
Assistant action refuses exactly what the panel greys out. Kalico re-checks
the hard limits (live RFID slots, slot ranges) on its side too.

Pure Python, no Home Assistant import: services.py turns CommandRefused into
a translated ServiceValidationError.
"""

from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Any

from .const import PRINTING_STATES, SETTINGS

COLOR_RE = re.compile(r"^#?([0-9a-fA-F]{6})$")
TEMP_MIN, TEMP_MAX = 170, 350


class CommandRefused(Exception):
    """An action is not allowed in the current printer state."""

    def __init__(self, key: str, **placeholders: Any) -> None:
        super().__init__(key)
        self.key = key
        self.placeholders = {k: str(v) for k, v in placeholders.items()}


@dataclass(frozen=True)
class PrinterView:
    """What the rules need to know about the printer."""

    connected: bool
    box: dict[str, Any] | None
    print_state: str | None

    @property
    def printing(self) -> bool:
        return self.print_state in PRINTING_STATES


# ----------------------------------------------------------------- helpers


def slot_label(slot: dict[str, Any]) -> str:
    if slot.get("external"):
        return "EXT"
    index = slot.get("index", 0)
    return f"CFS {index // 4 + 1} slot {index % 4 + 1}"


def rfid_managed(slot: dict[str, Any]) -> bool:
    return bool(slot.get("rfid_active")) or (
        bool(slot.get("present")) and slot.get("source") == "rfid"
    )


def involved_in_print(box: dict[str, Any], slot: dict[str, Any]) -> bool:
    """cfsSlotInvolvedInPrint: loaded slot or part of its runout chain."""
    if slot.get("loaded"):
        return True
    runout = box.get("runout") or {}
    index = slot.get("index")
    return runout.get("loaded_slot") == index or index in (runout.get("chain") or [])


def quote(value: Any) -> str:
    """Quote a G-code parameter value the way the card does."""
    text = str(value if value is not None else "")
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def clean_text(value: Any, field: str) -> str:
    text = str(value if value is not None else "").strip()
    if any(ord(ch) < 32 or ord(ch) == 127 for ch in text):
        raise CommandRefused("invalid_text", field=field)
    return text


def normal_color(value: Any) -> str:
    match = COLOR_RE.match(str(value or "").strip())
    if not match:
        raise CommandRefused("invalid_color", color=value)
    return "#" + match.group(1).upper()


# ------------------------------------------------------------------ checks


def require_act(view: PrinterView) -> dict[str, Any]:
    """_canAct: connected, box driver ready, print mapping not read only."""
    if not view.connected or not view.box:
        raise CommandRefused("not_connected")
    box = view.box
    if box.get("print_mapping_enabled") is False:
        raise CommandRefused("read_only")
    if not box.get("driver_ready"):
        raise CommandRefused("box_not_ready")
    return box


def require_idle(view: PrinterView) -> None:
    if view.printing:
        raise CommandRefused("printing", state=view.print_state)


def find_slot(box: dict[str, Any], index: int) -> dict[str, Any]:
    for slot in box.get("slots") or []:
        if slot.get("index") == index:
            return slot
    raise CommandRefused("unknown_slot", slot=index)


def require_editable(view: PrinterView, box: dict[str, Any], slot: dict[str, Any]) -> None:
    """Slot dialog rules: the pencil is shown and not locked."""
    if not slot.get("external"):
        if slot.get("rfid_unknown_code"):
            raise CommandRefused("rfid_unknown", slot=slot_label(slot))
        if rfid_managed(slot):
            raise CommandRefused("rfid_managed", slot=slot_label(slot))
    if view.printing and (slot.get("external") or involved_in_print(box, slot)):
        raise CommandRefused("slot_in_print", slot=slot_label(slot))


# ---------------------------------------------------------------- builders


def build_load_slot(view: PrinterView, index: int, flush: bool = True) -> str:
    box = require_act(view)
    require_idle(view)
    slot = find_slot(box, index)
    if slot.get("external"):
        raise CommandRefused("slot_external", slot=slot_label(slot))
    if not slot.get("present"):
        raise CommandRefused("slot_empty", slot=slot_label(slot))
    if slot.get("loaded"):
        raise CommandRefused("slot_loaded", slot=slot_label(slot))
    return f"BOX_SELECT_SLOT SLOT={index}" + ("" if flush else " FLUSH=0")


def build_unload(view: PrinterView) -> str:
    box = require_act(view)
    require_idle(view)
    loaded = box.get("loaded_slot")
    if not ((isinstance(loaded, int) and loaded >= 0) or box.get("filament_detected")):
        raise CommandRefused("nothing_loaded")
    return "BOX_UNLOAD"


def build_rfid_scan(view: PrinterView) -> str:
    require_act(view)
    require_idle(view)
    return "BOX_RFID_SCAN"


def build_rfid_read_slot(view: PrinterView, index: int) -> str:
    box = require_act(view)
    require_idle(view)
    slot = find_slot(box, index)
    if slot.get("external"):
        raise CommandRefused("slot_external", slot=slot_label(slot))
    if not slot.get("present"):
        raise CommandRefused("slot_empty", slot=slot_label(slot))
    if slot.get("loaded"):
        raise CommandRefused("slot_loaded_reread", slot=slot_label(slot))
    return f"_BOX_RFID_READ_SLOT SLOT={index}"


def build_assign_slot(
    view: PrinterView, index: int, filament_id: str, color: str | None = None
) -> str:
    box = require_act(view)
    slot = find_slot(box, index)
    require_editable(view, box, slot)
    filament_id = clean_text(filament_id, "filament_id")
    if not filament_id:
        raise CommandRefused("invalid_text", field="filament_id")
    gcode = f"_BOX_SLOT_ASSIGN SLOT={index} FILAMENT_ID={quote(filament_id)}"
    if color not in (None, ""):
        gcode += f" COLOR={quote(normal_color(color))}"
    return gcode


def build_set_slot(
    view: PrinterView,
    index: int,
    material: str,
    color: str,
    target_temp: int | None = None,
    brand: str | None = None,
    name: str | None = None,
) -> str:
    box = require_act(view)
    slot = find_slot(box, index)
    require_editable(view, box, slot)
    material = clean_text(material, "material").upper()
    if not material:
        raise CommandRefused("invalid_text", field="material")
    gcode = (
        f"_BOX_SLOT_SET SLOT={index} MATERIAL={quote(material)}"
        f" COLOR={quote(normal_color(color))}"
    )
    if target_temp is not None:
        if not isinstance(target_temp, int) or not TEMP_MIN <= target_temp <= TEMP_MAX:
            raise CommandRefused("invalid_temp", temp=target_temp)
        gcode += f" TARGET_TEMP={target_temp}"
    gcode += f" BRAND={quote(clean_text(brand, 'brand'))}"
    gcode += f" NAME={quote(clean_text(name, 'name'))}"
    return gcode


def build_clear_slot(view: PrinterView, index: int) -> str:
    box = require_act(view)
    slot = find_slot(box, index)
    require_editable(view, box, slot)
    clearable = slot.get("profile_clearable")
    if clearable is None:
        clearable = not rfid_managed(slot)
    if not clearable:
        raise CommandRefused("not_clearable", slot=slot_label(slot))
    return f"_BOX_SLOT_CLEAR SLOT={index}"


def build_recover(view: PrinterView) -> str:
    """The retry command box.recovery offers (the Mainsail recovery button)."""
    box = require_act(view)
    recovery = box.get("recovery") or {}
    command = str(recovery.get("retry_command") or "").strip()
    if not recovery.get("blocked") or not command:
        raise CommandRefused("no_recovery")
    return clean_text(command, "retry_command")


def build_set_setting(view: PrinterView, setting: str, enabled: bool) -> str:
    require_act(view)
    command = SETTINGS.get(setting)
    if command is None:
        raise CommandRefused("unknown_setting", setting=setting)
    return f"{command} ENABLE={1 if enabled else 0}"
