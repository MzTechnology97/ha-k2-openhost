"""Fixtures: a fake Moonraker client and a box status shaped like box.py's."""

from __future__ import annotations

import copy
from typing import Any
from unittest.mock import patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.k2_openhost.const import (
    CONF_API_KEY,
    DOMAIN,
    OBJ_BOX,
    OBJ_EXTRUDER,
    OBJ_FILAMENT_SENSOR,
    OBJ_PRINT_STATS,
)
from custom_components.k2_openhost.moonraker import MoonrakerRpcError
from homeassistant.const import CONF_HOST, CONF_PORT
from homeassistant.core import HomeAssistant


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Load custom_components/ in every test."""
    return


@pytest.fixture(autouse=True)
def no_frontend():
    """The card registration has its own test; skip it elsewhere."""
    with patch("custom_components.k2_openhost.async_register_frontend"):
        yield


def make_slot(index: int, **fields: Any) -> dict[str, Any]:
    slot = {
        "index": index,
        "present": False,
        "loaded": False,
        "profile_clearable": True,
        "material": "",
        "color": "",
        "brand": "",
        "name": "",
        "target_temp": None,
        "filament_id": "",
        "source": "manual",
        "rfid_code": "",
        "rfid_active": False,
        "rfid_unknown_code": "",
        "rfid_percent": None,
        "rfid_total_m": None,
        "rfid_remaining_m": None,
        "external": False,
    }
    slot.update(fields)
    return slot


def make_box(**fields: Any) -> dict[str, Any]:
    """One CFS (address 1, slots 0-3) and the external spool (index 4)."""
    box = {
        "api_version": 3,
        "filament_inventory_version": 2,
        "print_mapping_version": 1,
        "data_ready": True,
        "driver_ready": True,
        "status": "OK",
        "status_code": 0,
        "state": "IDLE",
        "state_code": None,
        "temp_c": 27.0,
        "humidity_pct": 41,
        "loaded_slot": 1,
        "filament_detected": True,
        "tracking_active": False,
        "operation": {"active": False, "kind": None, "slot": None, "stage": None,
                      "change_step": None, "change_target": None},
        "boxes": [
            {"address": 1, "online": True, "temp_c": 27.0, "humidity_pct": 41,
             "slots": [0, 1, 2, 3]},
        ],
        "slots": [
            make_slot(0, present=True, material="PLA", color="#FF0000", brand="Creality",
                      name="Creality Hyper PLA", target_temp=220, source="rfid",
                      rfid_code="RFID01", rfid_active=True, rfid_percent=63.4,
                      rfid_total_m=330.0, rfid_remaining_m=209.2, profile_clearable=False),
            make_slot(1, present=True, loaded=True, material="PETG", color="#00FF00",
                      brand="Sunlu", name="PETG", target_temp=240, source="library",
                      filament_id="SUN01"),
            make_slot(2, present=True),
            make_slot(3),
            make_slot(4, present=True, external=True, material="TPU", color="0112233",
                      source="manual"),
        ],
        "load_path": {"source_slot": 1, "loaded_slot": 1},
        "recovery": {"blocked": False},
        "runout": {"loaded_slot": 1, "chain": [1, 2]},
        "runout_groups": [],
        "runout_order": [],
        "runout_swap_enabled": True,
        "unload_after_print_enabled": False,
        "rfid_insert_reading_enabled": True,
        "rfid_startup_reading_enabled": False,
        "clog_detection_enabled": True,
        "materials": {"PLA": {"target_temp": 210}},
    }
    box.update(fields)
    return box


def make_status(print_state: str = "standby", **box_fields: Any) -> dict[str, Any]:
    return {
        OBJ_BOX: make_box(**box_fields),
        OBJ_PRINT_STATS: {"state": print_state},
        OBJ_EXTRUDER: {"temperature": 25.3, "target": 0.0},
        OBJ_FILAMENT_SENSOR: {"filament_detected": True, "enabled": True},
    }


LIBRARY = {
    "SUN01": {"id": "SUN01", "material": "PETG", "brand": "Sunlu", "name": "PETG"},
    "SYS01": {"id": "SYS01", "material": "PLA", "brand": "Generic", "name": "Basic PLA",
              "system": True},
    "ABC": {"id": "ABC", "material": "ABS", "brand": "Esun", "name": "ABS+"},
}


class FakeClient:
    """Stands in for MoonrakerClient; tests push status through the callbacks."""

    instances: list[FakeClient] = []

    def __init__(self, session, host, port, api_key, on_status, on_state) -> None:
        self.host, self.port, self.api_key = host, port, api_key
        self.on_status = on_status
        self.on_state = on_state
        self.gcodes: list[str] = []
        self.fail_with: str | None = None
        self.queries = 0
        self.connected = False
        self.klippy_ready = False
        FakeClient.instances.append(self)

    def start(self, create_task=None) -> None:
        self.started = True

    async def stop(self) -> None:
        self.stopped = True

    async def gcode(self, script: str, timeout=None) -> None:
        if self.fail_with:
            raise MoonrakerRpcError(self.fail_with)
        self.gcodes.append(script)

    async def query(self, objects):
        self.queries += 1
        return {OBJ_BOX: {"filaments": copy.deepcopy(LIBRARY)}}

    def push(self, status: dict[str, Any], full: bool = False) -> None:
        self.on_status(status, full)

    def go_online(self, status: dict[str, Any] | None = None) -> None:
        self.connected = self.klippy_ready = True
        self.on_state(True, True)
        self.on_status(status if status is not None else make_status(), True)


@pytest.fixture
def config_entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN,
        title="K2 CFS (10.10.1.97)",
        unique_id="10.10.1.97:7125",
        data={CONF_HOST: "10.10.1.97", CONF_PORT: 7125, CONF_API_KEY: ""},
    )


@pytest.fixture
async def setup_integration(hass: HomeAssistant, config_entry: MockConfigEntry):
    """Set up the entry with a FakeClient; returns the client (still offline)."""
    FakeClient.instances.clear()
    config_entry.add_to_hass(hass)
    with patch("custom_components.k2_openhost.MoonrakerClient", FakeClient):
        assert await hass.config_entries.async_setup(config_entry.entry_id)
        await hass.async_block_till_done()
    return FakeClient.instances[-1]


@pytest.fixture
async def online(hass: HomeAssistant, setup_integration: FakeClient) -> FakeClient:
    """Integration set up, connected and holding make_status()."""
    setup_integration.go_online()
    await hass.async_block_till_done()
    return setup_integration
