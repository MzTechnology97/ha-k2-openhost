"""Serve the bundled Lovelace card and register it as a dashboard resource."""

from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant

from .const import CARD_FILENAME, DOMAIN, FRONTEND_URL_BASE

_LOGGER = logging.getLogger(__name__)

CARD_PATH = Path(__file__).parent / "frontend" / CARD_FILENAME
CARD_URL = f"{FRONTEND_URL_BASE}/{CARD_FILENAME}"
_DATA_REGISTERED = f"{DOMAIN}_frontend_registered"


def _card_version() -> str:
    """Integration version plus a hash of the card, so every change busts caches."""
    manifest = json.loads((Path(__file__).parent / "manifest.json").read_text("utf-8"))
    digest = hashlib.sha256(manifest.get("version", "").encode())
    try:
        digest.update(CARD_PATH.read_bytes())
    except OSError:
        return "missing"
    return digest.hexdigest()[:10]


async def async_register_frontend(hass: HomeAssistant) -> None:
    if hass.data.get(_DATA_REGISTERED):
        return
    hass.data[_DATA_REGISTERED] = True
    version = await hass.async_add_executor_job(_card_version)
    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_PATH), False)]
    )
    await _async_register_resource(hass, f"{CARD_URL}?v={version}")


def _resources(hass: HomeAssistant):
    lovelace = hass.data.get("lovelace")
    if lovelace is None:
        return None
    if isinstance(lovelace, dict):
        return lovelace.get("resources")
    return getattr(lovelace, "resources", None)


async def _async_register_resource(hass: HomeAssistant, url: str) -> None:
    """Add or update the card in the dashboard resources (storage mode).

    In YAML mode the resources cannot be edited, so the card is loaded on
    every frontend page through add_extra_js_url instead.
    """
    resources = _resources(hass)
    try:
        from homeassistant.components.lovelace.resources import (  # noqa: PLC0415
            ResourceStorageCollection,
        )
    except ImportError:  # pragma: no cover - very old cores
        ResourceStorageCollection = None  # noqa: N806

    if resources is None or ResourceStorageCollection is None or not isinstance(
        resources, ResourceStorageCollection
    ):
        add_extra_js_url(hass, url)
        return

    await resources.async_get_info()  # loads the collection if needed
    base = url.split("?", 1)[0]
    for item in resources.async_items():
        current = str(item.get("url", ""))
        if current.split("?", 1)[0] == base:
            if current != url:
                await resources.async_update_item(
                    item["id"], {"res_type": "module", "url": url}
                )
            return
        if current.split("?", 1)[0].endswith("/" + CARD_FILENAME):
            _LOGGER.warning(
                "Dashboard resource %s loads an older copy of the CFS card; remove it "
                "so the card bundled with the integration is used",
                current,
            )
    await resources.async_create_item({"res_type": "module", "url": url})
