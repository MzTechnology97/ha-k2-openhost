"""Actions (services) for the CFS, with the Mainsail panel lock rules."""

from __future__ import annotations

from collections.abc import Callable
import logging
from typing import TYPE_CHECKING, Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
    callback,
)
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv

from . import rules
from .const import DOMAIN, EVENT_COMMAND_FAILED, SETTINGS
from .moonraker import MoonrakerError

if TYPE_CHECKING:
    from .coordinator import K2Coordinator

_LOGGER = logging.getLogger(__name__)

ATTR_ENTRY_ID = "entry_id"
ATTR_SLOT = "slot"
ATTR_WAIT = "wait"

# Commands that can run for minutes (heating, cutting, feeding): by default
# the action returns once Moonraker has the command and a failure is logged
# and fired as k2_openhost_command_failed.
LONG_TIMEOUT = None
SHORT_TIMEOUT = 120.0

BASE = {vol.Optional(ATTR_ENTRY_ID): cv.string}
SLOT = vol.All(vol.Coerce(int), vol.Range(min=0, max=64))

SCHEMAS: dict[str, vol.Schema] = {
    "load_slot": vol.Schema(
        {
            **BASE,
            vol.Required(ATTR_SLOT): SLOT,
            vol.Optional("flush", default=True): cv.boolean,
            vol.Optional(ATTR_WAIT, default=False): cv.boolean,
        }
    ),
    "unload": vol.Schema({**BASE, vol.Optional(ATTR_WAIT, default=False): cv.boolean}),
    "rfid_scan": vol.Schema({**BASE, vol.Optional(ATTR_WAIT, default=False): cv.boolean}),
    "rfid_read_slot": vol.Schema({**BASE, vol.Required(ATTR_SLOT): SLOT}),
    "assign_slot": vol.Schema(
        {
            **BASE,
            vol.Required(ATTR_SLOT): SLOT,
            vol.Required("filament_id"): cv.string,
            vol.Optional("color"): cv.string,
        }
    ),
    "set_slot": vol.Schema(
        {
            **BASE,
            vol.Required(ATTR_SLOT): SLOT,
            vol.Required("material"): cv.string,
            vol.Required("color"): cv.string,
            vol.Optional("target_temp"): vol.All(vol.Coerce(int), vol.Range(min=170, max=350)),
            vol.Optional("brand", default=""): vol.Any(None, cv.string),
            vol.Optional("name", default=""): vol.Any(None, cv.string),
        }
    ),
    "clear_slot": vol.Schema({**BASE, vol.Required(ATTR_SLOT): SLOT}),
    "set_setting": vol.Schema(
        {
            **BASE,
            vol.Required("setting"): vol.In(list(SETTINGS)),
            vol.Required("enabled"): cv.boolean,
        }
    ),
    "recover": vol.Schema({**BASE, vol.Optional(ATTR_WAIT, default=False): cv.boolean}),
    "get_library": vol.Schema({**BASE, vol.Optional("refresh", default=False): cv.boolean}),
}


def get_coordinator(hass: HomeAssistant, entry_id: str | None) -> K2Coordinator:
    """The coordinator of entry_id, or of the only loaded entry."""
    entries = [
        entry
        for entry in hass.config_entries.async_entries(DOMAIN)
        if entry.state is ConfigEntryState.LOADED
    ]
    if entry_id:
        for entry in entries:
            if entry.entry_id == entry_id:
                return entry.runtime_data
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="entry_not_found",
            translation_placeholders={"entry_id": entry_id},
        )
    if len(entries) == 1:
        return entries[0].runtime_data
    raise ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key="entry_required" if entries else "no_entry",
    )


def refused(err: rules.CommandRefused) -> ServiceValidationError:
    return ServiceValidationError(
        translation_domain=DOMAIN,
        translation_key=err.key,
        translation_placeholders=err.placeholders,
    )


async def async_run_gcode(
    hass: HomeAssistant,
    coordinator: K2Coordinator,
    gcode: str,
    *,
    wait: bool = True,
    timeout: float | None = SHORT_TIMEOUT,
) -> None:
    """Send G-code; raise on failure, or report it in the background."""
    _LOGGER.debug("CFS command: %s", gcode)
    if wait:
        try:
            await coordinator.client.gcode(gcode, timeout=timeout)
        except MoonrakerError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"command": gcode, "error": str(err)},
            ) from err
        return

    async def _background() -> None:
        try:
            await coordinator.client.gcode(gcode, timeout=timeout)
        except MoonrakerError as err:
            _LOGGER.error("CFS command %s failed: %s", gcode, err)
            hass.bus.async_fire(
                EVENT_COMMAND_FAILED,
                {
                    "entry_id": coordinator.config_entry.entry_id,
                    "command": gcode,
                    "error": str(err),
                },
            )

    coordinator.config_entry.async_create_background_task(
        hass, _background(), f"{DOMAIN} {gcode.split(' ', 1)[0]}"
    )


def _builder(name: str) -> Callable[[rules.PrinterView, dict[str, Any]], str]:
    """Map an action and its data to the G-code builder of rules.py."""
    return {
        "load_slot": lambda v, d: rules.build_load_slot(v, d[ATTR_SLOT], d["flush"]),
        "unload": lambda v, d: rules.build_unload(v),
        "rfid_scan": lambda v, d: rules.build_rfid_scan(v),
        "rfid_read_slot": lambda v, d: rules.build_rfid_read_slot(v, d[ATTR_SLOT]),
        "assign_slot": lambda v, d: rules.build_assign_slot(
            v, d[ATTR_SLOT], d["filament_id"], d.get("color")
        ),
        "set_slot": lambda v, d: rules.build_set_slot(
            v,
            d[ATTR_SLOT],
            d["material"],
            d["color"],
            d.get("target_temp"),
            d.get("brand"),
            d.get("name"),
        ),
        "clear_slot": lambda v, d: rules.build_clear_slot(v, d[ATTR_SLOT]),
        "set_setting": lambda v, d: rules.build_set_setting(v, d["setting"], d["enabled"]),
        "recover": lambda v, d: rules.build_recover(v),
    }[name]


LONG_COMMANDS = ("load_slot", "unload", "rfid_scan", "recover")


@callback
def async_setup_services(hass: HomeAssistant) -> None:
    def _make_handler(name: str):
        build = _builder(name)

        async def _handle(call: ServiceCall) -> None:
            coordinator = get_coordinator(hass, call.data.get(ATTR_ENTRY_ID))
            try:
                gcode = build(coordinator.view, call.data)
            except rules.CommandRefused as err:
                raise refused(err) from err
            if name in LONG_COMMANDS:
                await async_run_gcode(
                    hass, coordinator, gcode, wait=call.data[ATTR_WAIT], timeout=LONG_TIMEOUT
                )
            else:
                await async_run_gcode(hass, coordinator, gcode)

        return _handle

    for name in SCHEMAS:
        if name == "get_library":
            continue
        hass.services.async_register(DOMAIN, name, _make_handler(name), schema=SCHEMAS[name])

    async def _get_library(call: ServiceCall) -> ServiceResponse:
        coordinator = get_coordinator(hass, call.data.get(ATTR_ENTRY_ID))
        try:
            library = await coordinator.async_get_library(force=call.data["refresh"])
        except MoonrakerError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="library_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        return {"filaments": sorted_library(library)}

    hass.services.async_register(
        DOMAIN,
        "get_library",
        _get_library,
        schema=SCHEMAS["get_library"],
        supports_response=SupportsResponse.ONLY,
    )


def sorted_library(library: dict[str, Any]) -> list[dict[str, Any]]:
    """User profiles first, then system ones, each by name (as the card lists them)."""
    items = [f for f in library.values() if isinstance(f, dict) and f.get("id")]
    return sorted(
        items,
        key=lambda f: (bool(f.get("system")), str(f.get("name") or f["id"]).lower()),
    )
