"""Actions through Home Assistant: lock rules, G-code sent, errors, library."""

from __future__ import annotations

import pytest

from custom_components.k2_openhost.const import DOMAIN, EVENT_COMMAND_FAILED, OBJ_PRINT_STATS
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from pytest_homeassistant_custom_component.common import async_capture_events

from .conftest import FakeClient, make_status


async def call(hass: HomeAssistant, service: str, data: dict | None = None, **kwargs):
    return await hass.services.async_call(DOMAIN, service, data or {}, blocking=True, **kwargs)


async def test_services_registered(hass: HomeAssistant, setup_integration) -> None:
    for name in ("load_slot", "unload", "rfid_scan", "rfid_read_slot", "assign_slot",
                 "set_slot", "clear_slot", "set_setting", "get_library"):
        assert hass.services.has_service(DOMAIN, name)


async def test_refused_while_offline(hass: HomeAssistant, setup_integration) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await call(hass, "rfid_scan")
    assert err.value.translation_key == "not_connected"
    assert setup_integration.gcodes == []


async def test_load_slot_sends_in_background(hass: HomeAssistant, online: FakeClient) -> None:
    await call(hass, "load_slot", {"slot": 2})
    await hass.async_block_till_done()
    assert online.gcodes == ["BOX_SELECT_SLOT SLOT=2"]


@pytest.mark.parametrize("state", ["printing", "paused"])
async def test_load_and_unload_locked_while_printing(
    hass: HomeAssistant, online: FakeClient, state: str
) -> None:
    online.push({OBJ_PRINT_STATS: {"state": state}}, full=True)
    await hass.async_block_till_done()
    for service, data in (("load_slot", {"slot": 2}), ("unload", {}), ("rfid_scan", {}),
                          ("rfid_read_slot", {"slot": 2})):
        with pytest.raises(ServiceValidationError) as err:
            await call(hass, service, data)
        assert err.value.translation_key == "printing"
    assert online.gcodes == []


async def test_edit_rules_through_services(hass: HomeAssistant, online: FakeClient) -> None:
    with pytest.raises(ServiceValidationError) as err:
        await call(hass, "assign_slot", {"slot": 0, "filament_id": "SUN01"})
    assert err.value.translation_key == "rfid_managed"

    await call(hass, "assign_slot", {"slot": 2, "filament_id": "SUN01", "color": "#123456"})
    await call(hass, "set_slot", {"slot": 3, "material": "pla", "color": "#ffffff",
                                  "target_temp": 205, "brand": "Elegoo"})
    await call(hass, "clear_slot", {"slot": 4})
    assert online.gcodes == [
        '_BOX_SLOT_ASSIGN SLOT=2 FILAMENT_ID="SUN01" COLOR="#123456"',
        '_BOX_SLOT_SET SLOT=3 MATERIAL="PLA" COLOR="#FFFFFF" TARGET_TEMP=205'
        ' BRAND="Elegoo" NAME=""',
        "_BOX_SLOT_CLEAR SLOT=4",
    ]


async def test_print_locks_used_slots_only(hass: HomeAssistant, online: FakeClient) -> None:
    online.push(make_status("printing"), full=True)
    await hass.async_block_till_done()
    with pytest.raises(ServiceValidationError) as err:
        await call(hass, "clear_slot", {"slot": 2})
    assert err.value.translation_key == "slot_in_print"
    await call(hass, "clear_slot", {"slot": 3})
    assert online.gcodes == ["_BOX_SLOT_CLEAR SLOT=3"]


async def test_set_setting_and_switch(hass: HomeAssistant, online: FakeClient) -> None:
    await call(hass, "set_setting", {"setting": "rfid_startup_reading_enabled", "enabled": True})
    await hass.services.async_call(
        "switch", "turn_off", {"entity_id": "switch.k2_cfs_runout_swap"}, blocking=True
    )
    assert online.gcodes == [
        "_BOX_SET_RFID_STARTUP_READING ENABLE=1",
        "_BOX_SET_RUNOUT_SWAP ENABLE=0",
    ]


async def test_gcode_error_is_raised(hass: HomeAssistant, online: FakeClient) -> None:
    online.fail_with = "[BOX]: T2 is managed by a live RFID tag"
    with pytest.raises(HomeAssistantError) as err:
        await call(hass, "clear_slot", {"slot": 3})
    assert err.value.translation_key == "command_failed"
    assert err.value.translation_placeholders["error"] == "[BOX]: T2 is managed by a live RFID tag"


async def test_background_error_fires_event(hass: HomeAssistant, online: FakeClient) -> None:
    events = async_capture_events(hass, EVENT_COMMAND_FAILED)
    online.fail_with = "[BOX]: CFS did not respond"
    await call(hass, "unload")  # returns before the command ends
    await hass.async_block_till_done()
    assert len(events) == 1
    assert events[0].data["command"] == "BOX_UNLOAD"

    with pytest.raises(HomeAssistantError):
        await call(hass, "unload", {"wait": True})


async def test_get_library_response(hass: HomeAssistant, online: FakeClient) -> None:
    response = await call(hass, "get_library", return_response=True)
    ids = [f["id"] for f in response["filaments"]]
    assert ids == ["ABC", "SUN01", "SYS01"]  # user profiles by name, system last
    await call(hass, "get_library", return_response=True)
    assert online.queries == 1  # cached
    await call(hass, "get_library", {"refresh": True}, return_response=True)
    assert online.queries == 2


async def test_entry_id_selection(hass: HomeAssistant, online: FakeClient, config_entry) -> None:
    await call(hass, "rfid_scan", {"entry_id": config_entry.entry_id})
    await hass.async_block_till_done()
    assert online.gcodes == ["BOX_RFID_SCAN"]
    with pytest.raises(ServiceValidationError) as err:
        await call(hass, "rfid_scan", {"entry_id": "nope"})
    assert err.value.translation_key == "entry_not_found"


async def test_service_descriptions_load(hass: HomeAssistant, setup_integration) -> None:
    from homeassistant.helpers.service import async_get_all_descriptions

    descriptions = (await async_get_all_descriptions(hass))[DOMAIN]
    assert descriptions["set_setting"]["fields"]["setting"]["selector"]["select"]["options"]
    assert "entry_id" in descriptions["recover"]["fields"]
