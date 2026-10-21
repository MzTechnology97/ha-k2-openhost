"""Switches for the five CFS settings of the Mainsail panel menu."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import rules
from .coordinator import K2Coordinator
from .entity import K2Entity
from .services import async_run_gcode, refused

SWITCHES: dict[str, tuple[str, str]] = {
    "runout_swap_enabled": ("Runout swap", "mdi:swap-horizontal"),
    "unload_after_print_enabled": ("Unload after print", "mdi:tray-arrow-up"),
    "rfid_insert_reading_enabled": ("Read RFID on insert", "mdi:nfc"),
    "rfid_startup_reading_enabled": ("Read RFID at startup", "mdi:nfc-variant"),
    "clog_detection_enabled": ("Clog detection", "mdi:pipe-disconnected"),
}


async def async_setup_entry(
    hass: HomeAssistant, entry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: K2Coordinator = entry.runtime_data
    async_add_entities(SettingSwitch(coordinator, key) for key in SWITCHES)


class SettingSwitch(K2Entity, SwitchEntity):
    _attr_entity_category = EntityCategory.CONFIG

    def __init__(self, coordinator: K2Coordinator, key: str) -> None:
        super().__init__(coordinator, key.removesuffix("_enabled"))
        self._key = key
        self._attr_name, self._attr_icon = SWITCHES[key]

    @property
    def available(self) -> bool:
        return super().available and self._key in self.box

    @property
    def is_on(self) -> bool | None:
        value = self.box.get(self._key)
        return None if value is None else bool(value)

    async def _set(self, enabled: bool) -> None:
        try:
            gcode = rules.build_set_setting(self.coordinator.view, self._key, enabled)
        except rules.CommandRefused as err:
            raise refused(err) from err
        await async_run_gcode(self.hass, self.coordinator, gcode)

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self._set(False)
