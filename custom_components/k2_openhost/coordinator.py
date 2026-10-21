"""Push coordinator: merges Moonraker status updates for the CFS entities."""

from __future__ import annotations

import logging
import time
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator

from .const import (
    DOMAIN,
    LIBRARY_CACHE_SECONDS,
    OBJ_BOX,
    OBJ_EXTRUDER,
    OBJ_FILAMENT_SENSOR,
    OBJ_PRINT_STATS,
    UPDATE_THROTTLE,
)
from .moonraker import MoonrakerClient
from .rules import PrinterView

_LOGGER = logging.getLogger(__name__)


def merge_status(
    current: dict[str, dict[str, Any]], update: dict[str, Any], full: bool = False
) -> dict[str, dict[str, Any]]:
    """Merge a Klipper status update into the current per-object state.

    Klipper sends only the fields that changed since the last update; a
    changed field always carries its whole value (lists and nested dicts
    included), so the merge is per object and per top-level field. A full
    snapshot (the subscribe reply) replaces each object it contains.
    """
    merged = dict(current)
    for name, fields in (update or {}).items():
        if not isinstance(fields, dict):
            continue
        if full or name not in merged:
            merged[name] = dict(fields)
        else:
            merged[name] = {**merged[name], **fields}
    return merged


class K2Coordinator(DataUpdateCoordinator[dict[str, dict[str, Any]]]):
    """Holds the latest printer status; Moonraker pushes, nothing is polled."""

    config_entry: ConfigEntry

    def __init__(
        self, hass: HomeAssistant, entry: ConfigEntry, client: MoonrakerClient | None = None
    ) -> None:
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN} {entry.title}",
            update_interval=None,
        )
        self.client = client
        # Device registry id of the "K2 CFS" hub, parent of the CFS units.
        self.hub_device_id: str | None = None
        self.data = {}
        self.connected = False
        self.klippy_ready = False
        self._flush_handle: CALLBACK_TYPE | None = None
        self._library: dict[str, Any] | None = None
        self._library_time = 0.0

    async def _async_update_data(self) -> dict[str, dict[str, Any]]:
        return self.data

    # --------------------------------------------------------- client hooks

    @callback
    def handle_status(self, status: dict[str, Any], full: bool = False) -> None:
        self.data = merge_status(self.data, status, full)
        if full:
            self._flush()
        elif self._flush_handle is None:
            self._flush_handle = self.hass.loop.call_later(
                UPDATE_THROTTLE, self._flush
            ).cancel

    @callback
    def handle_state(self, connected: bool, klippy_ready: bool) -> None:
        self.connected = connected
        self.klippy_ready = klippy_ready
        if not (connected and klippy_ready):
            self._cancel_flush()
        self.last_update_success = self.available
        self.async_update_listeners()

    @callback
    def _flush(self) -> None:
        self._cancel_flush()
        self.async_set_updated_data(self.data)

    @callback
    def _cancel_flush(self) -> None:
        if self._flush_handle is not None:
            self._flush_handle()
            self._flush_handle = None

    @callback
    def async_shutdown_flush(self) -> None:
        self._cancel_flush()

    # ------------------------------------------------------------- accessors

    @property
    def available(self) -> bool:
        return self.connected and self.klippy_ready and bool(self.data.get(OBJ_BOX))

    @property
    def box(self) -> dict[str, Any] | None:
        return self.data.get(OBJ_BOX) if self.available else None

    @property
    def print_state(self) -> str | None:
        return (self.data.get(OBJ_PRINT_STATS) or {}).get("state")

    @property
    def view(self) -> PrinterView:
        return PrinterView(self.available, self.box, self.print_state)

    def slot(self, index: int) -> dict[str, Any] | None:
        for slot in (self.box or {}).get("slots") or []:
            if slot.get("index") == index:
                return slot
        return None

    def external_slot(self) -> dict[str, Any] | None:
        for slot in (self.box or {}).get("slots") or []:
            if slot.get("external"):
                return slot
        return None

    def box_unit(self, address: int) -> dict[str, Any] | None:
        for unit in (self.box or {}).get("boxes") or []:
            if unit.get("address") == address:
                return unit
        return None

    def box_addresses(self) -> list[int]:
        """CFS addresses from box.boxes, or derived from the slot indexes."""
        box = self.box or {}
        units = box.get("boxes")
        if isinstance(units, list) and units:
            return sorted(
                int(u["address"]) for u in units if isinstance(u.get("address"), int)
            )
        return sorted(
            {
                s["index"] // 4 + 1
                for s in box.get("slots") or []
                if not s.get("external") and isinstance(s.get("index"), int)
            }
        )

    def card_payload(self) -> dict[str, Any]:
        """Live data for the Lovelace card (box status without the library)."""
        extruder = self.data.get(OBJ_EXTRUDER) or {}
        sensor = self.data.get(OBJ_FILAMENT_SENSOR)
        return {
            "entry_id": self.config_entry.entry_id,
            "title": self.config_entry.title,
            "connected": self.connected,
            "klippy_ready": self.klippy_ready,
            "box": self.box,
            "print_state": self.print_state,
            "extruder": {
                "temperature": extruder.get("temperature"),
                "target": extruder.get("target"),
            },
            "filament_sensor": None
            if sensor is None
            else {
                "filament_detected": sensor.get("filament_detected"),
                "enabled": sensor.get("enabled"),
            },
        }

    # --------------------------------------------------------------- library

    async def async_get_library(self, force: bool = False) -> dict[str, Any]:
        """box.filaments, read on demand and cached for a minute."""
        now = time.monotonic()
        if (
            not force
            and self._library is not None
            and now - self._library_time < LIBRARY_CACHE_SECONDS
        ):
            return self._library
        status = await self.client.query({OBJ_BOX: ["filaments"]})
        library = (status.get(OBJ_BOX) or {}).get("filaments") or {}
        self._library = library if isinstance(library, dict) else {}
        self._library_time = now
        return self._library

    def invalidate_library(self) -> None:
        self._library = None
