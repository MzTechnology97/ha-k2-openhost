"""Minimal Moonraker client: REST probe and JSON-RPC websocket with reconnect."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
import itertools
import logging
from typing import Any

import aiohttp

from .const import OBJ_BOX, SUBSCRIBE_OBJECTS

_LOGGER = logging.getLogger(__name__)

BACKOFF_MIN = 1.0
BACKOFF_MAX = 60.0
REQUEST_TIMEOUT = 30.0
CLIENT_NAME = "Home Assistant K2-OpenHost"


class MoonrakerError(Exception):
    """Moonraker could not be reached or answered with an error."""


class MoonrakerAuthError(MoonrakerError):
    """Moonraker refused the request (API key missing or wrong)."""


class MoonrakerNoBox(MoonrakerError):
    """Klipper answered but has no box object (not a K2-OpenHost Kalico)."""


class MoonrakerRpcError(MoonrakerError):
    """A JSON-RPC call returned an error (e.g. a G-code command failed)."""


def _headers(api_key: str | None) -> dict[str, str]:
    return {"X-Api-Key": api_key} if api_key else {}


def base_url(host: str, port: int) -> str:
    host = host.strip()
    if ":" in host and not host.startswith("["):
        host = f"[{host}]"  # IPv6 literal
    return f"http://{host}:{port}"


async def async_probe(
    session: aiohttp.ClientSession, host: str, port: int, api_key: str | None
) -> int:
    """Query box.api_version over REST; return it or raise."""
    url = f"{base_url(host, port)}/printer/objects/query?{OBJ_BOX}=api_version"
    try:
        async with session.get(
            url, headers=_headers(api_key), timeout=aiohttp.ClientTimeout(total=10)
        ) as resp:
            if resp.status in (401, 403):
                raise MoonrakerAuthError(f"HTTP {resp.status}")
            if resp.status != 200:
                raise MoonrakerError(f"HTTP {resp.status}")
            payload = await resp.json(content_type=None)
    except (aiohttp.ClientError, TimeoutError, ValueError) as err:
        raise MoonrakerError(str(err)) from err
    box = (((payload or {}).get("result") or {}).get("status") or {}).get(OBJ_BOX)
    if not isinstance(box, dict) or box.get("api_version") is None:
        raise MoonrakerNoBox("printer.objects.box has no api_version")
    return box["api_version"]


class MoonrakerClient:
    """Keeps a websocket to Moonraker open and subscribed to the CFS objects.

    on_status(status, full) receives the subscription snapshot (full=True)
    and every notify_status_update (full=False, only changed fields).
    on_state(connected, klippy_ready) follows the link and Klippy state.
    """

    def __init__(
        self,
        session: aiohttp.ClientSession,
        host: str,
        port: int,
        api_key: str | None,
        on_status: Callable[[dict[str, Any], bool], None],
        on_state: Callable[[bool, bool], None],
    ) -> None:
        self._session = session
        self._url = f"{base_url(host, port).replace('http', 'ws', 1)}/websocket"
        self._api_key = api_key
        self._on_status = on_status
        self._on_state = on_state
        self._ws: aiohttp.ClientWebSocketResponse | None = None
        self._ids = itertools.count(1)
        self._pending: dict[int, asyncio.Future] = {}
        self._task: asyncio.Task | None = None
        self._background: set[asyncio.Task] = set()
        self._stopping = False
        self.connected = False
        self.klippy_ready = False

    # ------------------------------------------------------------ lifecycle

    def start(self, create_task: Callable[..., asyncio.Task] | None = None) -> None:
        """Start the connection loop (create_task lets HA own the task)."""
        self._stopping = False
        coro = self._run()
        self._task = create_task(coro) if create_task else asyncio.create_task(coro)

    async def stop(self) -> None:
        self._stopping = True
        for task in list(self._background):
            task.cancel()
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except (asyncio.CancelledError, Exception):  # noqa: BLE001
                pass
            self._task = None
        self._set_state(False, False)

    async def _run(self) -> None:
        delay = BACKOFF_MIN
        while not self._stopping:
            try:
                await self._session_once()
                delay = BACKOFF_MIN
            except asyncio.CancelledError:
                raise
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("Moonraker websocket %s: %s", self._url, err)
            if self._stopping:
                break
            self._set_state(False, False)
            await asyncio.sleep(delay)
            delay = min(delay * 2, BACKOFF_MAX)

    async def _session_once(self) -> None:
        async with self._session.ws_connect(
            self._url, headers=_headers(self._api_key), heartbeat=30
        ) as ws:
            self._ws = ws
            reader = asyncio.create_task(self._reader(ws))
            try:
                await self._handshake()
                await reader
            finally:
                reader.cancel()
                self._ws = None
                for future in self._pending.values():
                    if not future.done():
                        future.set_exception(MoonrakerError("connection closed"))
                self._pending.clear()

    async def _handshake(self) -> None:
        params: dict[str, Any] = {
            "client_name": CLIENT_NAME,
            "version": "0.1.0",
            "type": "other",
            "url": "https://github.com/MzTechnology97/ha-k2-openhost",
        }
        if self._api_key:
            params["api_key"] = self._api_key
        try:
            await self.call("server.connection.identify", params)
        except MoonrakerRpcError as err:
            _LOGGER.debug("identify refused: %s", err)
        info = await self.call("server.info")
        self._set_state(True, info.get("klippy_state") == "ready")
        if self.klippy_ready:
            await self._subscribe()

    async def _subscribe(self) -> None:
        result = await self.call(
            "printer.objects.subscribe", {"objects": SUBSCRIBE_OBJECTS}
        )
        self._on_status(result.get("status") or {}, True)

    async def _resubscribe(self) -> None:
        try:
            await self._subscribe()
            self._set_state(True, True)
        except MoonrakerError as err:
            _LOGGER.debug("subscribe after klippy ready failed: %s", err)

    async def _reader(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        async for msg in ws:
            if msg.type == aiohttp.WSMsgType.TEXT:
                try:
                    data = msg.json()
                except ValueError:
                    continue
                self._dispatch(data)
            elif msg.type in (aiohttp.WSMsgType.ERROR, aiohttp.WSMsgType.CLOSED):
                break

    def _dispatch(self, data: dict[str, Any]) -> None:
        if "id" in data and ("result" in data or "error" in data):
            future = self._pending.pop(data["id"], None)
            if future is None or future.done():
                return
            if "error" in data:
                error = data["error"] or {}
                future.set_exception(
                    MoonrakerRpcError(error.get("message") or str(error))
                )
            else:
                future.set_result(data["result"])
            return
        method = data.get("method")
        params = data.get("params") or []
        if method == "notify_status_update" and params:
            self._on_status(params[0] or {}, False)
        elif method == "notify_klippy_ready":
            task = asyncio.get_running_loop().create_task(self._resubscribe())
            self._background.add(task)
            task.add_done_callback(self._background.discard)
        elif method in ("notify_klippy_shutdown", "notify_klippy_disconnected"):
            self._set_state(True, False)

    def _set_state(self, connected: bool, ready: bool) -> None:
        if (connected, ready) == (self.connected, self.klippy_ready):
            return
        self.connected, self.klippy_ready = connected, ready
        self._on_state(connected, ready)

    # ------------------------------------------------------------- requests

    async def call(
        self,
        method: str,
        params: dict[str, Any] | None = None,
        timeout: float | None = REQUEST_TIMEOUT,
    ) -> Any:
        ws = self._ws
        if ws is None or ws.closed:
            raise MoonrakerError("not connected to Moonraker")
        request_id = next(self._ids)
        future: asyncio.Future = asyncio.get_running_loop().create_future()
        self._pending[request_id] = future
        message: dict[str, Any] = {"jsonrpc": "2.0", "method": method, "id": request_id}
        if params is not None:
            message["params"] = params
        try:
            await ws.send_json(message)
            if timeout is None:
                return await future
            return await asyncio.wait_for(future, timeout)
        except TimeoutError as err:
            raise MoonrakerError(f"{method} timed out") from err
        finally:
            self._pending.pop(request_id, None)

    async def gcode(self, script: str, timeout: float | None = REQUEST_TIMEOUT) -> None:
        await self.call("printer.gcode.script", {"script": script}, timeout)

    async def query(self, objects: dict[str, list[str] | None]) -> dict[str, Any]:
        result = await self.call("printer.objects.query", {"objects": objects})
        return result.get("status") or {}
