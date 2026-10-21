"""Coordinator: status merging, throttling, availability and the entities it feeds."""

from __future__ import annotations

from datetime import timedelta

from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.k2_openhost.const import OBJ_BOX, OBJ_EXTRUDER, OBJ_PRINT_STATS
from custom_components.k2_openhost.coordinator import merge_status
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .conftest import FakeClient, make_box, make_slot, make_status


# ------------------------------------------------------------- merge_status


def test_merge_partial_keeps_other_fields() -> None:
    current = {OBJ_BOX: {"state": "IDLE", "temp_c": 25}, OBJ_PRINT_STATS: {"state": "standby"}}
    merged = merge_status(current, {OBJ_BOX: {"temp_c": 26}})
    assert merged[OBJ_BOX] == {"state": "IDLE", "temp_c": 26}
    assert merged[OBJ_PRINT_STATS] == {"state": "standby"}
    # The input is not mutated, so listeners can compare old and new.
    assert current[OBJ_BOX]["temp_c"] == 25


def test_merge_replaces_whole_field_values() -> None:
    current = {OBJ_BOX: {"operation": {"active": True, "kind": "load", "stage": "seating"}}}
    merged = merge_status(current, {OBJ_BOX: {"operation": {"active": False}}})
    assert merged[OBJ_BOX]["operation"] == {"active": False}


def test_merge_full_snapshot_replaces_objects() -> None:
    current = {OBJ_BOX: {"stale": 1, "state": "IDLE"}, OBJ_EXTRUDER: {"temperature": 20}}
    merged = merge_status(current, {OBJ_BOX: {"state": "BUSY"}}, full=True)
    assert merged[OBJ_BOX] == {"state": "BUSY"}
    assert merged[OBJ_EXTRUDER] == {"temperature": 20}


def test_merge_adds_new_objects_and_ignores_garbage() -> None:
    merged = merge_status({}, {OBJ_PRINT_STATS: {"state": "printing"}, "bogus": None})
    assert merged == {OBJ_PRINT_STATS: {"state": "printing"}}


# -------------------------------------------------------------- in Home Assistant


async def test_entities_unavailable_until_connected(
    hass: HomeAssistant, setup_integration: FakeClient
) -> None:
    assert hass.states.get("sensor.k2_cfs_active_slot").state == STATE_UNAVAILABLE
    assert hass.states.get("binary_sensor.k2_cfs_connected").state == "off"
    # Per-CFS entities only appear once box.boxes is known.
    assert hass.states.get("sensor.k2_cfs_1_temperature") is None


async def test_entity_ids_and_attributes_match_yaml_package(
    hass: HomeAssistant, online: FakeClient
) -> None:
    assert hass.states.get("binary_sensor.k2_cfs_connected").state == "on"
    assert hass.states.get("sensor.k2_cfs_1_temperature").state == "27.0"
    assert hass.states.get("sensor.k2_cfs_1_humidity").state == "41"

    slot1 = hass.states.get("sensor.k2_cfs_1_slot_1_filament")
    assert slot1.state == "Creality Hyper PLA"  # name already starts with the brand
    assert slot1.attributes["type"] == "PLA"
    assert slot1.attributes["color_hex"] == "#ff0000"
    assert slot1.attributes["selected"] == 0
    assert slot1.attributes["vendor"] == "Creality"
    assert slot1.attributes["rfid"] == "RFID01"
    assert slot1.attributes["present"] is True
    assert slot1.attributes["source"] == "rfid"
    assert slot1.attributes["remaining_m"] == 209.2
    assert slot1.attributes["total_m"] == 330.0
    assert slot1.attributes["target_temp"] == 220
    assert slot1.attributes["slot_index"] == 0
    assert hass.states.get("sensor.k2_cfs_1_slot_1_percent").state == "63"

    slot2 = hass.states.get("sensor.k2_cfs_1_slot_2_filament")
    assert slot2.state == "Sunlu PETG"
    assert slot2.attributes["selected"] == 1
    assert hass.states.get("sensor.k2_cfs_1_slot_2_percent").state == STATE_UNAVAILABLE

    # Spool present but not assigned -> unknown; empty slot -> "-".
    assert hass.states.get("sensor.k2_cfs_1_slot_3_filament").state == STATE_UNKNOWN
    assert hass.states.get("sensor.k2_cfs_1_slot_4_filament").state == "-"

    external = hass.states.get("sensor.k2_cfs_external_filament")
    assert external.state == "TPU"
    assert external.attributes["color_hex"] == "#112233"  # legacy 0RRGGBB

    assert hass.states.get("sensor.k2_cfs_active_slot").state == "CFS 1 - Slot 2"
    assert hass.states.get("sensor.k2_cfs_operation").state == "idle"
    assert hass.states.get("sensor.k2_cfs_state").state == "IDLE"
    assert hass.states.get("binary_sensor.k2_cfs_filament_at_toolhead").state == "on"
    assert hass.states.get("switch.k2_cfs_runout_swap").state == "on"
    assert hass.states.get("switch.k2_cfs_unload_after_print").state == "off"


async def test_partial_updates_are_throttled_and_merged(
    hass: HomeAssistant, online: FakeClient
) -> None:
    online.push({OBJ_BOX: {"operation": {"active": True, "kind": "load", "slot": 2,
                                         "stage": "feeding_to_buffer"}}})
    online.push({OBJ_BOX: {"state": "BUSY"}})
    await hass.async_block_till_done()
    # Not pushed yet: updates are batched for UPDATE_THROTTLE seconds.
    assert hass.states.get("sensor.k2_cfs_operation").state == "idle"

    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=2))
    await hass.async_block_till_done()
    assert hass.states.get("sensor.k2_cfs_operation").state == "load / feeding_to_buffer"
    assert hass.states.get("sensor.k2_cfs_state").state == "BUSY"
    # Fields not in the update are kept.
    assert hass.states.get("sensor.k2_cfs_1_slot_2_filament").state == "Sunlu PETG"


async def test_disconnect_makes_entities_unavailable(
    hass: HomeAssistant, online: FakeClient
) -> None:
    online.on_state(False, False)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.k2_cfs_1_slot_1_filament").state == STATE_UNAVAILABLE
    assert hass.states.get("binary_sensor.k2_cfs_connected").state == "off"

    online.go_online()
    await hass.async_block_till_done()
    assert hass.states.get("sensor.k2_cfs_1_slot_1_filament").state == "Creality Hyper PLA"


async def test_second_cfs_adds_entities(hass: HomeAssistant, online: FakeClient) -> None:
    box = make_box()
    box["boxes"].append({"address": 2, "online": True, "temp_c": 30.5,
                         "humidity_pct": 22, "slots": [4, 5, 6, 7]})
    box["slots"] = box["slots"][:4] + [
        make_slot(4, present=True, material="ASA", color="#0000FF"),
        make_slot(5), make_slot(6), make_slot(7),
        make_slot(8, present=True, external=True),
    ]
    status = make_status()
    status[OBJ_BOX] = box
    online.push(status, full=True)
    await hass.async_block_till_done()

    assert hass.states.get("sensor.k2_cfs_2_temperature").state == "30.5"
    assert hass.states.get("sensor.k2_cfs_2_slot_1_filament").state == "ASA"
    assert hass.states.get("sensor.k2_cfs_external_filament").state == "-"


async def test_offline_cfs_has_no_environment(hass: HomeAssistant, online: FakeClient) -> None:
    online.push({OBJ_BOX: {"boxes": [{"address": 1, "online": False, "temp_c": None,
                                      "humidity_pct": None, "slots": [0, 1, 2, 3]}]}},
                full=True)
    await hass.async_block_till_done()
    assert hass.states.get("sensor.k2_cfs_1_temperature").state == STATE_UNAVAILABLE


async def test_unload_entry_stops_client(
    hass: HomeAssistant, config_entry, online: FakeClient
) -> None:
    assert await hass.config_entries.async_unload(config_entry.entry_id)
    await hass.async_block_till_done()
    assert online.stopped


async def test_cfs_device_is_child_of_hub(
    hass: HomeAssistant, config_entry, online: FakeClient
) -> None:
    from homeassistant.helpers import device_registry as dr

    devices = {
        next(iter(device.identifiers))[1]: device
        for device in dr.async_entries_for_config_entry(dr.async_get(hass), config_entry.entry_id)
    }
    hub = devices[config_entry.entry_id]
    unit = devices[f"{config_entry.entry_id}_cfs1"]
    assert hub.name == "K2 CFS"
    assert unit.name == "K2 CFS 1"
    assert unit.via_device_id == hub.id
