"""Base entity and devices: one hub device per printer, one device per CFS."""

from __future__ import annotations

from typing import Any

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, SLOTS_PER_BOX
from .coordinator import K2Coordinator


HUB_NAME = "K2 CFS"
HUB_MANUFACTURER = "K2-OpenHost"
HUB_MODEL = "Creality CFS on Kalico"

# Home Assistant 2026.8 links a child device by registry id (via_device_id);
# the older (domain, identifier) via_device is deprecated there.
_VIA_DEVICE_ID = "via_device_id" in DeviceInfo.__annotations__


def slot_index(address: int, local: int) -> int:
    """Global slot index of slot `local` (0-3) of CFS `address` (1-4), as box.py."""
    return (address - 1) * SLOTS_PER_BOX + local


class K2Entity(CoordinatorEntity[K2Coordinator]):
    """Entity on the hub device ("K2 CFS") or on a CFS unit ("K2 CFS <n>").

    Device and entity names give the entity IDs of homeassistant/k2_cfs.yaml
    in K2-OpenHost (sensor.k2_cfs_1_slot_1_filament, sensor.k2_cfs_active_slot,
    ...), so a k-cfs-card configured for the package keeps working.
    """

    _attr_has_entity_name = True

    def __init__(
        self, coordinator: K2Coordinator, key: str, address: int | None = None
    ) -> None:
        super().__init__(coordinator)
        entry_id = coordinator.config_entry.entry_id
        self._address = address
        if address is None:
            self._attr_unique_id = f"{entry_id}_{key}"
            self._attr_device_info = DeviceInfo(
                identifiers={(DOMAIN, entry_id)},
                name=HUB_NAME,
                manufacturer=HUB_MANUFACTURER,
                model=HUB_MODEL,
            )
        else:
            self._attr_unique_id = f"{entry_id}_cfs{address}_{key}"
            info = DeviceInfo(
                identifiers={(DOMAIN, f"{entry_id}_cfs{address}")},
                name=f"K2 CFS {address}",
                manufacturer="Creality",
                model="CFS",
            )
            if _VIA_DEVICE_ID:
                if coordinator.hub_device_id:
                    info["via_device_id"] = coordinator.hub_device_id
            else:  # pragma: no cover - cores before 2026.8
                info["via_device"] = (DOMAIN, entry_id)
            self._attr_device_info = info

    @property
    def available(self) -> bool:
        return self.coordinator.available

    @property
    def box(self) -> dict[str, Any]:
        return self.coordinator.box or {}
