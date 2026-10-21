"""Sensors: CFS environment, slot filaments, active slot, operation, state."""

from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorStateClass,
)
from homeassistant.const import PERCENTAGE, UnitOfTemperature
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from .const import SLOTS_PER_BOX
from .coordinator import K2Coordinator
from .entity import K2Entity, slot_index


def _num(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def filament_label(slot: dict[str, Any] | None) -> str | None:
    """Brand + name as in k2_cfs.yaml; None (unknown) for an unassigned spool."""
    if not slot:
        return None
    material = slot.get("material")
    if material:
        name = slot.get("name") or material
        brand = slot.get("brand") or ""
        if brand and name.lower().startswith(brand.lower()):
            return name
        return " ".join(part for part in (brand, name) if part)
    if slot.get("present") and not slot.get("external"):
        return None
    return "-"


def color_hex(value: Any) -> str | None:
    """#rrggbb from "#RRGGBB" or the legacy "0RRGGBB"; None otherwise."""
    color = str(value or "").replace("#", "").lower()
    if len(color) == 7:
        color = color[1:]
    if len(color) == 6 and all(ch in "0123456789abcdef" for ch in color):
        return "#" + color
    return None


def filament_attributes(slot: dict[str, Any] | None) -> dict[str, Any]:
    """Attribute shape of the slot sensors of k2_cfs.yaml (and k-cfs-card)."""
    slot = slot or {}
    return {
        "type": slot.get("material") or "-",
        "color_hex": color_hex(slot.get("color")),
        "selected": 1 if slot.get("loaded") else 0,
        "vendor": slot.get("brand") or "",
        "name": slot.get("name") or slot.get("material") or "",
        "rfid": slot.get("rfid_code") or "",
        "present": bool(slot.get("present", False)),
        "loaded": bool(slot.get("loaded", False)),
        "source": slot.get("source") or "",
        "target_temp": slot.get("target_temp"),
        "remaining_m": slot.get("rfid_remaining_m"),
        "total_m": slot.get("rfid_total_m"),
        "slot_index": slot.get("index"),
        "filament_id": slot.get("filament_id") or "",
        "rfid_active": bool(slot.get("rfid_active", False)),
    }


def active_slot_label(slot: dict[str, Any] | None) -> str:
    if not slot:
        return "None"
    if slot.get("external"):
        return "External"
    index = slot["index"]
    return f"CFS {index // SLOTS_PER_BOX + 1} - Slot {index % SLOTS_PER_BOX + 1}"


def operation_label(operation: dict[str, Any] | None) -> str:
    op = operation or {}
    if not op.get("active"):
        return "idle"
    kind = op.get("kind") or "busy"
    return f"{kind} / {op['stage']}" if op.get("stage") else kind


async def async_setup_entry(
    hass: HomeAssistant, entry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: K2Coordinator = entry.runtime_data
    async_add_entities(
        [
            ExternalFilamentSensor(coordinator),
            ExternalPercentSensor(coordinator),
            ActiveSlotSensor(coordinator),
            OperationSensor(coordinator),
            StateSensor(coordinator),
        ]
    )
    known: set[int] = set()

    @callback
    def _add_units() -> None:
        """Create the entities of every CFS as it shows up in box.boxes."""
        new: list[SensorEntity] = []
        for address in coordinator.box_addresses():
            if address in known:
                continue
            known.add(address)
            new += [
                BoxTemperatureSensor(coordinator, address),
                BoxHumiditySensor(coordinator, address),
            ]
            for local in range(SLOTS_PER_BOX):
                new += [
                    SlotFilamentSensor(coordinator, address, local),
                    SlotPercentSensor(coordinator, address, local),
                ]
        if new:
            async_add_entities(new)

    _add_units()
    entry.async_on_unload(coordinator.async_add_listener(_add_units))


# ------------------------------------------------------------------ CFS unit


class _BoxEnvSensor(K2Entity, SensorEntity):
    _field = ""
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: K2Coordinator, address: int) -> None:
        super().__init__(coordinator, self._field, address)

    def _value(self) -> Any:
        unit = self.coordinator.box_unit(self._address)
        if unit is not None:
            return unit.get(self._field) if unit.get("online", True) else None
        # API without box.boxes: the top-level value is the only CFS's.
        if self.coordinator.box_addresses() == [self._address]:
            return self.box.get(self._field)
        return None

    @property
    def available(self) -> bool:
        return super().available and _num(self._value())

    @property
    def native_value(self) -> float | None:
        value = self._value()
        return value if _num(value) else None


class BoxTemperatureSensor(_BoxEnvSensor):
    _field = "temp_c"
    _attr_name = "Temperature"
    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS


class BoxHumiditySensor(_BoxEnvSensor):
    _field = "humidity_pct"
    _attr_name = "Humidity"
    _attr_device_class = SensorDeviceClass.HUMIDITY
    _attr_native_unit_of_measurement = PERCENTAGE


# --------------------------------------------------------------------- slots


class _SlotMixin(K2Entity):
    _index: int | None = None

    def _slot(self) -> dict[str, Any] | None:
        if self._index is None:
            return self.coordinator.external_slot()
        return self.coordinator.slot(self._index)


class SlotFilamentSensor(_SlotMixin, SensorEntity):
    _attr_icon = "mdi:printer-3d-nozzle"

    def __init__(self, coordinator: K2Coordinator, address: int, local: int) -> None:
        super().__init__(coordinator, f"slot{local + 1}_filament", address)
        self._index = slot_index(address, local)
        self._attr_name = f"Slot {local + 1} filament"

    @property
    def native_value(self) -> str | None:
        return filament_label(self._slot())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return filament_attributes(self._slot())


class SlotPercentSensor(_SlotMixin, SensorEntity):
    _attr_icon = "mdi:printer-3d-nozzle-heat"
    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: K2Coordinator, address: int, local: int) -> None:
        super().__init__(coordinator, f"slot{local + 1}_percent", address)
        self._index = slot_index(address, local)
        self._attr_name = f"Slot {local + 1} percent"

    @property
    def available(self) -> bool:
        return super().available and _num((self._slot() or {}).get("rfid_percent"))

    @property
    def native_value(self) -> int | None:
        value = (self._slot() or {}).get("rfid_percent")
        return int(round(value)) if _num(value) else None


class ExternalFilamentSensor(SlotFilamentSensor):
    def __init__(self, coordinator: K2Coordinator) -> None:  # noqa: D107
        K2Entity.__init__(self, coordinator, "external_filament")
        self._index = None
        self._attr_name = "External filament"


class ExternalPercentSensor(SlotPercentSensor):
    def __init__(self, coordinator: K2Coordinator) -> None:  # noqa: D107
        K2Entity.__init__(self, coordinator, "external_percent")
        self._index = None
        self._attr_name = "External percent"


# ---------------------------------------------------------------------- hub


class ActiveSlotSensor(K2Entity, SensorEntity):
    _attr_name = "Active slot"
    _attr_icon = "mdi:debug-step-into"

    def __init__(self, coordinator: K2Coordinator) -> None:
        super().__init__(coordinator, "active_slot")

    def _loaded(self) -> dict[str, Any] | None:
        return next((s for s in self.box.get("slots") or [] if s.get("loaded")), None)

    @property
    def native_value(self) -> str:
        return active_slot_label(self._loaded())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        slot = self._loaded()
        return {
            "slot_index": None if slot is None else slot.get("index"),
            "filament": "" if slot is None else filament_label(slot) or "",
            "color_hex": "" if slot is None else slot.get("color") or "",
        }


class OperationSensor(K2Entity, SensorEntity):
    _attr_name = "Operation"
    _attr_icon = "mdi:cog-transfer"

    def __init__(self, coordinator: K2Coordinator) -> None:
        super().__init__(coordinator, "operation")

    @property
    def native_value(self) -> str:
        return operation_label(self.box.get("operation"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        op = self.box.get("operation") or {}
        return {
            key: op.get(key)
            for key in ("kind", "slot", "stage", "change_step", "change_target")
        }


class StateSensor(K2Entity, SensorEntity):
    _attr_name = "State"
    _attr_icon = "mdi:tray-full"

    def __init__(self, coordinator: K2Coordinator) -> None:
        super().__init__(coordinator, "state")

    @property
    def native_value(self) -> str | None:
        return self.box.get("state")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        box = self.box
        return {
            key: box.get(key)
            for key in (
                "status",
                "status_code",
                "state_code",
                "driver_ready",
                "data_ready",
                "api_version",
                "print_mapping_enabled",
                "loaded_slot",
            )
        }
