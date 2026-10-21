"""Websocket commands used by the card."""

from __future__ import annotations

from custom_components.k2_openhost.const import DOMAIN, OBJ_BOX
from homeassistant.core import HomeAssistant

from .conftest import FakeClient


async def test_subscribe_pushes_live_data(
    hass: HomeAssistant, hass_ws_client, online: FakeClient, config_entry
) -> None:
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/subscribe"})
    msg = await client.receive_json()
    assert msg["success"]
    msg = await client.receive_json()
    payload = msg["event"]
    assert payload["entry_id"] == config_entry.entry_id
    assert payload["connected"] is True
    assert payload["print_state"] == "standby"
    assert payload["extruder"] == {"temperature": 25.3, "target": 0.0}
    assert payload["filament_sensor"]["filament_detected"] is True
    assert payload["box"]["slots"][1]["material"] == "PETG"
    assert "filaments" not in payload["box"]

    online.push({OBJ_BOX: {"state": "BUSY"}}, full=False)
    online.push({}, full=True)  # flush now instead of waiting for the throttle
    msg = await client.receive_json()
    assert msg["event"]["box"]["state"] == "BUSY"

    online.on_state(False, False)
    msg = await client.receive_json()
    assert msg["event"]["connected"] is False
    assert msg["event"]["box"] is None


async def test_library_and_entries(
    hass: HomeAssistant, hass_ws_client, online: FakeClient, config_entry
) -> None:
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/library"})
    msg = await client.receive_json()
    assert msg["success"]
    assert [f["id"] for f in msg["result"]["filaments"]] == ["ABC", "SUN01", "SYS01"]

    await client.send_json({"id": 2, "type": f"{DOMAIN}/entries"})
    msg = await client.receive_json()
    assert msg["result"] == [
        {"entry_id": config_entry.entry_id, "title": config_entry.title, "connected": True}
    ]


async def test_subscribe_unknown_entry(
    hass: HomeAssistant, hass_ws_client, online: FakeClient
) -> None:
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/subscribe", "entry_id": "nope"})
    msg = await client.receive_json()
    assert not msg["success"]
    assert msg["error"]["code"] == "not_found"
