"""K2-OpenHost CFS: the Creality CFS of a K2-OpenHost Kalico host in Home Assistant."""

from __future__ import annotations

import logging

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_HOST, CONF_PORT, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv, device_registry as dr
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.typing import ConfigType

from .const import CONF_API_KEY, DEFAULT_PORT, DOMAIN
from .coordinator import K2Coordinator
from .entity import HUB_MANUFACTURER, HUB_MODEL, HUB_NAME
from .frontend import async_register_frontend
from .moonraker import MoonrakerClient
from .services import async_setup_services
from .websocket_api import async_setup_websocket

_LOGGER = logging.getLogger(__name__)

PLATFORMS = [Platform.SENSOR, Platform.BINARY_SENSOR, Platform.SWITCH]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

type K2ConfigEntry = ConfigEntry[K2Coordinator]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register the actions, the websocket commands and the card once."""
    async_setup_services(hass)
    async_setup_websocket(hass)
    try:
        await async_register_frontend(hass)
    except Exception:  # noqa: BLE001 - the card is optional, the entities are not
        _LOGGER.exception("Could not register the K2-OpenHost CFS card")
    return True


async def async_setup_entry(hass: HomeAssistant, entry: K2ConfigEntry) -> bool:
    coordinator = K2Coordinator(hass, entry)
    client = MoonrakerClient(
        async_get_clientsession(hass),
        entry.data[CONF_HOST],
        entry.data.get(CONF_PORT, DEFAULT_PORT),
        entry.data.get(CONF_API_KEY) or None,
        coordinator.handle_status,
        coordinator.handle_state,
    )
    coordinator.client = client
    # The hub device exists before any entity, so the CFS units can name it as
    # their parent by registry id.
    coordinator.hub_device_id = (
        dr.async_get(hass)
        .async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, entry.entry_id)},
            name=HUB_NAME,
            manufacturer=HUB_MANUFACTURER,
            model=HUB_MODEL,
        )
        .id
    )
    entry.runtime_data = coordinator
    client.start(
        lambda coro: entry.async_create_background_task(
            hass, coro, f"{DOMAIN} websocket {entry.title}"
        )
    )
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: K2ConfigEntry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        coordinator = entry.runtime_data
        coordinator.async_shutdown_flush()
        await coordinator.client.stop()
    return unloaded
