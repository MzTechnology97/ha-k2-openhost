"""Lock rules: the actions refuse what the Mainsail CFS panel refuses."""

from __future__ import annotations

import pytest

from custom_components.k2_openhost import rules
from custom_components.k2_openhost.rules import CommandRefused, PrinterView

from .conftest import make_box


def view(print_state: str = "standby", connected: bool = True, **box_fields) -> PrinterView:
    return PrinterView(connected, make_box(**box_fields), print_state)


def refused_key(func, *args) -> str:
    with pytest.raises(CommandRefused) as err:
        func(*args)
    return err.value.key


# ------------------------------------------------------------------ common


@pytest.mark.parametrize(
    ("printer", "key"),
    [
        (PrinterView(False, make_box(), "standby"), "not_connected"),
        (PrinterView(True, None, "standby"), "not_connected"),
        (view(print_mapping_enabled=False), "read_only"),
        (view(driver_ready=False), "box_not_ready"),
    ],
)
def test_every_action_needs_a_ready_box(printer: PrinterView, key: str) -> None:
    assert refused_key(rules.build_rfid_scan, printer) == key
    assert refused_key(rules.build_set_setting, printer, "runout_swap_enabled", True) == key
    assert refused_key(rules.build_clear_slot, printer, 3) == key


@pytest.mark.parametrize("state", ["printing", "paused"])
def test_motion_commands_locked_while_printing(state: str) -> None:
    printer = view(state)
    assert refused_key(rules.build_load_slot, printer, 2) == "printing"
    assert refused_key(rules.build_unload, printer) == "printing"
    assert refused_key(rules.build_rfid_scan, printer) == "printing"
    assert refused_key(rules.build_rfid_read_slot, printer, 2) == "printing"


def test_settings_allowed_while_printing() -> None:
    assert (
        rules.build_set_setting(view("printing"), "clog_detection_enabled", False)
        == "_BOX_SET_CLOG_DETECTION ENABLE=0"
    )
    assert refused_key(rules.build_set_setting, view(), "bogus", True) == "unknown_setting"


# -------------------------------------------------------------------- load


def test_load_slot() -> None:
    assert rules.build_load_slot(view(), 2) == "BOX_SELECT_SLOT SLOT=2"
    assert rules.build_load_slot(view(), 0, flush=False) == "BOX_SELECT_SLOT SLOT=0 FLUSH=0"
    assert refused_key(rules.build_load_slot, view(), 1) == "slot_loaded"
    assert refused_key(rules.build_load_slot, view(), 3) == "slot_empty"
    assert refused_key(rules.build_load_slot, view(), 4) == "slot_external"
    assert refused_key(rules.build_load_slot, view(), 9) == "unknown_slot"


def test_unload() -> None:
    assert rules.build_unload(view()) == "BOX_UNLOAD"
    # The printhead sensor alone is enough (filament not tracked to a slot).
    assert rules.build_unload(view(loaded_slot=-1, filament_detected=True)) == "BOX_UNLOAD"
    assert refused_key(rules.build_unload, view(loaded_slot=-1, filament_detected=False)) == (
        "nothing_loaded"
    )


def test_rfid_read_slot() -> None:
    assert rules.build_rfid_read_slot(view(), 0) == "_BOX_RFID_READ_SLOT SLOT=0"
    assert refused_key(rules.build_rfid_read_slot, view(), 1) == "slot_loaded_reread"
    assert refused_key(rules.build_rfid_read_slot, view(), 3) == "slot_empty"
    assert refused_key(rules.build_rfid_read_slot, view(), 4) == "slot_external"


# --------------------------------------------------------------- slot edit


def test_assign_slot() -> None:
    assert (
        rules.build_assign_slot(view(), 2, "SUN01", "ff8800")
        == '_BOX_SLOT_ASSIGN SLOT=2 FILAMENT_ID="SUN01" COLOR="#FF8800"'
    )
    assert rules.build_assign_slot(view(), 3, "SUN01") == '_BOX_SLOT_ASSIGN SLOT=3 FILAMENT_ID="SUN01"'
    assert refused_key(rules.build_assign_slot, view(), 2, "SUN01", "red") == "invalid_color"
    assert refused_key(rules.build_assign_slot, view(), 2, "  ") == "invalid_text"


def test_live_rfid_slots_cannot_be_edited() -> None:
    # Slot 0 has a live tag (rfid_active) -> refused like the hidden pencil.
    assert refused_key(rules.build_assign_slot, view(), 0, "SUN01") == "rfid_managed"
    assert refused_key(rules.build_set_slot, view(), 0, "PLA", "#FFFFFF") == "rfid_managed"
    assert refused_key(rules.build_clear_slot, view(), 0) == "rfid_managed"


def test_rfid_source_without_live_tag_is_still_managed() -> None:
    box = make_box()
    box["slots"][2].update(present=True, source="rfid", rfid_active=False)
    printer = PrinterView(True, box, "standby")
    assert refused_key(rules.build_assign_slot, printer, 2, "SUN01") == "rfid_managed"


def test_unknown_rfid_tag_cannot_be_edited() -> None:
    box = make_box()
    box["slots"][2]["rfid_unknown_code"] = "ABCD"
    printer = PrinterView(True, box, "standby")
    assert refused_key(rules.build_set_slot, printer, 2, "PLA", "#FFFFFF") == "rfid_unknown"


def test_external_spool_editable_even_with_rfid() -> None:
    box = make_box()
    box["slots"][4].update(source="rfid", rfid_code="X")
    printer = PrinterView(True, box, "standby")
    assert rules.build_clear_slot(printer, 4) == "_BOX_SLOT_CLEAR SLOT=4"


def test_print_locks_only_the_slots_it_uses() -> None:
    printer = view("printing")
    # Slot 1 is loaded, slot 2 is in its runout chain, the external spool is
    # always locked while printing; slot 3 is free.
    assert refused_key(rules.build_assign_slot, printer, 1, "SUN01") == "slot_in_print"
    assert refused_key(rules.build_assign_slot, printer, 2, "SUN01") == "slot_in_print"
    assert refused_key(rules.build_set_slot, printer, 4, "PLA", "#FFFFFF") == "slot_in_print"
    assert rules.build_assign_slot(printer, 3, "SUN01").startswith("_BOX_SLOT_ASSIGN SLOT=3")


def test_set_slot_quotes_and_validates() -> None:
    gcode = rules.build_set_slot(view(), 3, " petg ", "#00ff00", 235, 'Bra"nd', "My\\PETG")
    assert gcode == (
        '_BOX_SLOT_SET SLOT=3 MATERIAL="PETG" COLOR="#00FF00" TARGET_TEMP=235'
        ' BRAND="Bra\\"nd" NAME="My\\\\PETG"'
    )
    assert rules.build_set_slot(view(), 3, "PLA", "#000000") == (
        '_BOX_SLOT_SET SLOT=3 MATERIAL="PLA" COLOR="#000000" BRAND="" NAME=""'
    )
    assert refused_key(rules.build_set_slot, view(), 3, "PLA", "#000000", 400) == "invalid_temp"
    assert refused_key(rules.build_set_slot, view(), 3, "", "#000000") == "invalid_text"
    # A newline would start a second G-code command.
    assert refused_key(rules.build_set_slot, view(), 3, "PLA", "#000000", None, "x\nM112") == (
        "invalid_text"
    )


def test_clear_slot_respects_profile_clearable() -> None:
    box = make_box()
    box["slots"][2]["profile_clearable"] = False
    printer = PrinterView(True, box, "standby")
    assert refused_key(rules.build_clear_slot, printer, 2) == "not_clearable"
    assert rules.build_clear_slot(view(), 3) == "_BOX_SLOT_CLEAR SLOT=3"


def test_recover_runs_the_offered_retry() -> None:
    blocked = {"blocked": True, "retry_command": "BOX_SELECT_SLOT SLOT=2", "step": "seating"}
    assert rules.build_recover(view(recovery=blocked)) == "BOX_SELECT_SLOT SLOT=2"
    assert refused_key(rules.build_recover, view()) == "no_recovery"
    assert refused_key(
        rules.build_recover, view(recovery={"blocked": True, "retry_command": "A\nB"})
    ) == "invalid_text"
