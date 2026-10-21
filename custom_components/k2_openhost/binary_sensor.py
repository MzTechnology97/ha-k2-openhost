"""Binary sensors: filament at the toolhead and the Moonraker link."""

from __future__ import annotations

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .coordinator import K2Coordinator
from .entity import K2Entity


async def async_setup_entry(
    hass: HomeAssistant, entry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: K2Coordinator = entry.runtime_data
    async_add_entities(
        [FilamentAtToolheadSensor(coordinator), ConnectedSensor(coordinator)]
    )


class FilamentAtToolheadSensor(K2Entity, BinarySensorEntity):
    """box.filament_detected: the printhead filament sensor as the CFS sees it."""

    _attr_name = "Filament at toolhead"
    _attr_icon = "mdi:printer-3d-nozzle-alert"

    def __init__(self, coordinator: K2Coordinator) -> None:
        super().__init__(coordinator, "filament_at_toolhead")

    @property
    def available(self) -> bool:
        return super().available and self.box.get("filament_detected") is not None

    @property
    def is_on(self) -> bool | None:
        value = self.box.get("filament_detected")
        return None if value is None else bool(value)


class ConnectedSensor(K2Entity, BinarySensorEntity):
    """Moonraker websocket up and Klippy ready."""

    _attr_name = "Connected"
    _attr_device_class = BinarySensorDeviceClass.CONNECTIVITY
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: K2Coordinator) -> None:
        super().__init__(coordinator, "connected")

    @property
    def available(self) -> bool:
        return True

    @property
    def is_on(self) -> bool:
        return self.coordinator.connected and self.coordinator.klippy_ready
