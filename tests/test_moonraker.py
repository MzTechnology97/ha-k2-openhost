"""MoonrakerClient against a fake Moonraker (JSON-RPC websocket and REST probe)."""

from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import patch

from aiohttp import ClientSession, WSMsgType, web
from aiohttp.test_utils import TestServer
import pytest

from custom_components.k2_openhost import moonraker
from custom_components.k2_openhost.const import OBJ_BOX, SUBSCRIBE_OBJECTS
from custom_components.k2_openhost.moonraker import (
    MoonrakerAuthError,
    MoonrakerClient,
    MoonrakerNoBox,
    MoonrakerRpcError,
    async_probe,
)


class FakeMoonraker:
    def __init__(self) -> None:
        self.klippy_state = "ready"
        self.sockets: list[web.WebSocketResponse] = []
        self.subscribed: list[dict[str, Any]] = []
        self.scripts: list[str] = []
        self.identify: list[dict[str, Any]] = []
        self.headers: list[str | None] = []
        self.rest_status = 200
        self.rest_box: dict[str, Any] | None = {"api_version": 3}
        self.app = web.Application()
        self.app.router.add_get("/websocket", self.websocket)
        self.app.router.add_get("/printer/objects/query", self.rest_query)

    async def rest_query(self, request: web.Request) -> web.Response:
        self.headers.append(request.headers.get("X-Api-Key"))
        if self.rest_status != 200:
            return web.Response(status=self.rest_status)
        status = {} if self.rest_box is None else {OBJ_BOX: self.rest_box}
        return web.json_response({"result": {"eventtime": 1.0, "status": status}})

    async def websocket(self, request: web.Request) -> web.WebSocketResponse:
        self.headers.append(request.headers.get("X-Api-Key"))
        ws = web.WebSocketResponse()
        await ws.prepare(request)
        self.sockets.append(ws)
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                break
            data = msg.json()
            method, params, rid = data["method"], data.get("params") or {}, data["id"]
            if method == "server.connection.identify":
                self.identify.append(params)
                result: Any = {"connection_id": 1}
            elif method == "server.info":
                result = {"klippy_state": self.klippy_state}
            elif method == "printer.objects.subscribe":
                self.subscribed.append(params["objects"])
                result = {"eventtime": 1.0, "status": {OBJ_BOX: {"state": "IDLE", "temp_c": 25}}}
            elif method == "printer.objects.query":
                result = {"eventtime": 1.0, "status": {OBJ_BOX: {"filaments": {"A": {"id": "A"}}}}}
            elif method == "printer.gcode.script":
                self.scripts.append(params["script"])
                if params["script"] == "FAIL":
                    await ws.send_json({"jsonrpc": "2.0", "id": rid,
                                        "error": {"code": 400, "message": "[BOX]: nope"}})
                    continue
                result = "ok"
            else:
                result = None
            await ws.send_json({"jsonrpc": "2.0", "id": rid, "result": result})
        return ws

    async def notify(self, method: str, params: list | None = None) -> None:
        await self.sockets[-1].send_json({"jsonrpc": "2.0", "method": method, "params": params or []})


@pytest.fixture
async def server(socket_enabled):
    fake = FakeMoonraker()
    test_server = TestServer(fake.app, host="127.0.0.1")
    await test_server.start_server()
    fake.port = test_server.port
    yield fake
    await test_server.close()


async def wait_for(predicate, timeout: float = 3.0) -> None:
    async with asyncio.timeout(timeout):
        while not predicate():
            await asyncio.sleep(0.01)


@pytest.fixture
async def session(socket_enabled):
    async with ClientSession() as client_session:
        yield client_session


async def test_probe(server: FakeMoonraker, session: ClientSession) -> None:
    assert await async_probe(session, "127.0.0.1", server.port, "secret") == 3
    assert server.headers[-1] == "secret"
    server.rest_box = None
    with pytest.raises(MoonrakerNoBox):
        await async_probe(session, "127.0.0.1", server.port, None)
    server.rest_status = 401
    with pytest.raises(MoonrakerAuthError):
        await async_probe(session, "127.0.0.1", server.port, None)


async def test_subscribe_notify_gcode_and_reconnect(
    server: FakeMoonraker, session: ClientSession
) -> None:
    statuses: list[tuple[dict, bool]] = []
    states: list[tuple[bool, bool]] = []
    client = MoonrakerClient(
        session, "127.0.0.1", server.port, "secret",
        lambda status, full: statuses.append((status, full)),
        lambda connected, ready: states.append((connected, ready)),
    )
    with patch.object(moonraker, "BACKOFF_MIN", 0.01):
        client.start()
        await wait_for(lambda: statuses)
        assert statuses[0] == ({OBJ_BOX: {"state": "IDLE", "temp_c": 25}}, True)
        assert states[-1] == (True, True)
        assert server.subscribed[0] == SUBSCRIBE_OBJECTS
        assert server.identify[0]["api_key"] == "secret"
        assert server.headers[-1] == "secret"

        # Partial updates.
        await server.notify("notify_status_update", [{OBJ_BOX: {"temp_c": 26}}, 2.0])
        await wait_for(lambda: len(statuses) == 2)
        assert statuses[1] == ({OBJ_BOX: {"temp_c": 26}}, False)

        # G-code: success and a Klipper error message.
        await client.gcode("BOX_RFID_SCAN")
        assert server.scripts == ["BOX_RFID_SCAN"]
        with pytest.raises(MoonrakerRpcError, match=r"\[BOX\]: nope"):
            await client.gcode("FAIL")
        assert (await client.query({OBJ_BOX: ["filaments"]}))[OBJ_BOX]["filaments"]

        # Klippy restart: not ready, then a fresh subscription.
        await server.notify("notify_klippy_shutdown")
        await wait_for(lambda: states[-1] == (True, False))
        await server.notify("notify_klippy_ready")
        await wait_for(lambda: len(server.subscribed) == 2 and states[-1] == (True, True))

        # Dropped connection: reconnects and subscribes again.
        await server.sockets[-1].close()
        await wait_for(lambda: len(server.subscribed) == 3)
        assert (False, False) in states
        assert states[-1] == (True, True)

        await client.stop()
    assert states[-1] == (False, False)
    assert not client.connected


async def test_waits_for_klippy(server: FakeMoonraker, session: ClientSession) -> None:
    server.klippy_state = "startup"
    states: list[tuple[bool, bool]] = []
    client = MoonrakerClient(
        session, "127.0.0.1", server.port, None,
        lambda status, full: None, lambda c, r: states.append((c, r)),
    )
    client.start()
    await wait_for(lambda: states == [(True, False)])
    assert server.subscribed == []
    assert "api_key" not in server.identify[0]
    server.klippy_state = "ready"
    await server.notify("notify_klippy_ready")
    await wait_for(lambda: server.subscribed and states[-1] == (True, True))
    await client.stop()


async def test_call_when_offline_raises(session: ClientSession) -> None:
    client = MoonrakerClient(session, "127.0.0.1", 1, None, lambda *a: None, lambda *a: None)
    with pytest.raises(moonraker.MoonrakerError):
        await client.gcode("BOX_UNLOAD")
