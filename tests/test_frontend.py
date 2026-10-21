"""Card registration in the dashboard resources."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from custom_components.k2_openhost import frontend
from homeassistant.core import HomeAssistant


class FakeResources:
    """Enough of ResourceStorageCollection for the registration."""

    def __init__(self, items: list[dict]) -> None:
        self.items = items
        self.async_get_info = AsyncMock()
        self.async_create_item = AsyncMock()
        self.async_update_item = AsyncMock()

    def async_items(self) -> list[dict]:
        return self.items


async def _register(hass: HomeAssistant, resources) -> None:
    hass.data["lovelace"] = MagicMock(resources=resources)
    with (
        patch("homeassistant.components.lovelace.resources.ResourceStorageCollection",
              FakeResources),
        patch.object(frontend, "add_extra_js_url") as extra,
    ):
        await frontend._async_register_resource(hass, f"{frontend.CARD_URL}?v=abc")
    return extra


async def test_creates_resource(hass: HomeAssistant) -> None:
    resources = FakeResources([])
    extra = await _register(hass, resources)
    resources.async_create_item.assert_awaited_once_with(
        {"res_type": "module", "url": "/k2_openhost/k2-openhost-cfs-card.js?v=abc"}
    )
    extra.assert_not_called()


async def test_updates_version(hass: HomeAssistant) -> None:
    resources = FakeResources(
        [{"id": "r1", "url": "/k2_openhost/k2-openhost-cfs-card.js?v=old", "type": "module"}]
    )
    await _register(hass, resources)
    resources.async_update_item.assert_awaited_once_with(
        "r1", {"res_type": "module", "url": "/k2_openhost/k2-openhost-cfs-card.js?v=abc"}
    )
    resources.async_create_item.assert_not_awaited()


async def test_same_version_untouched(hass: HomeAssistant) -> None:
    resources = FakeResources(
        [{"id": "r1", "url": "/k2_openhost/k2-openhost-cfs-card.js?v=abc", "type": "module"}]
    )
    await _register(hass, resources)
    resources.async_update_item.assert_not_awaited()
    resources.async_create_item.assert_not_awaited()


async def test_yaml_mode_uses_extra_js(hass: HomeAssistant) -> None:
    extra = await _register(hass, object())  # not a storage collection
    extra.assert_called_once()


def test_card_version_changes_with_the_card() -> None:
    version = frontend._card_version()
    assert len(version) == 10
    assert version != "missing"


async def test_real_lovelace_storage_registration(hass: HomeAssistant) -> None:
    from homeassistant.setup import async_setup_component

    assert await async_setup_component(hass, "http", {})
    assert await async_setup_component(hass, "lovelace", {})
    await frontend.async_register_frontend(hass)
    resources = hass.data["lovelace"].resources
    urls = [item["url"] for item in resources.async_items()]
    assert len(urls) == 1
    assert urls[0].startswith("/k2_openhost/k2-openhost-cfs-card.js?v=")
    # A second registration (another entry, a reload) adds nothing.
    await frontend.async_register_frontend(hass)
    assert len(resources.async_items()) == 1
