"""Config flow: Moonraker address validated through box.api_version."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest

from custom_components.k2_openhost.const import CONF_API_KEY, DOMAIN
from custom_components.k2_openhost.moonraker import (
    MoonrakerAuthError,
    MoonrakerError,
    MoonrakerNoBox,
)
from homeassistant import config_entries
from homeassistant.const import CONF_HOST, CONF_PORT
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType

PROBE = "custom_components.k2_openhost.config_flow.async_probe"
USER_INPUT = {CONF_HOST: " 10.10.1.97 ", CONF_PORT: 7125, CONF_API_KEY: ""}


@pytest.fixture(autouse=True)
def no_setup():
    with patch("custom_components.k2_openhost.async_setup_entry", return_value=True):
        yield


async def test_user_flow_creates_entry(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    with patch(PROBE, AsyncMock(return_value=3)) as probe:
        result = await hass.config_entries.flow.async_configure(result["flow_id"], USER_INPUT)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "K2 CFS (10.10.1.97)"
    assert result["data"] == {CONF_HOST: "10.10.1.97", CONF_PORT: 7125, CONF_API_KEY: ""}
    assert result["result"].unique_id == "10.10.1.97:7125"
    assert probe.await_args.args[1:] == ("10.10.1.97", 7125, None)


@pytest.mark.parametrize(
    ("error", "key"),
    [
        (MoonrakerError("down"), "cannot_connect"),
        (MoonrakerAuthError("401"), "invalid_auth"),
        (MoonrakerNoBox("no box"), "no_box"),
    ],
)
async def test_user_flow_errors(hass: HomeAssistant, error: Exception, key: str) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    with patch(PROBE, AsyncMock(side_effect=error)):
        result = await hass.config_entries.flow.async_configure(result["flow_id"], USER_INPUT)
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": key}

    with patch(PROBE, AsyncMock(return_value=3)):
        result = await hass.config_entries.flow.async_configure(result["flow_id"], USER_INPUT)
    assert result["type"] is FlowResultType.CREATE_ENTRY


async def test_already_configured(hass: HomeAssistant, config_entry) -> None:
    config_entry.add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    with patch(PROBE, AsyncMock(return_value=3)):
        result = await hass.config_entries.flow.async_configure(result["flow_id"], USER_INPUT)
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"


async def test_reconfigure_changes_address(hass: HomeAssistant, config_entry) -> None:
    config_entry.add_to_hass(hass)
    result = await config_entry.start_reconfigure_flow(hass)
    assert result["type"] is FlowResultType.FORM
    with patch(PROBE, AsyncMock(return_value=3)):
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_HOST: "10.10.1.98", CONF_PORT: 7125, CONF_API_KEY: "k"}
        )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "reconfigure_successful"
    assert config_entry.data[CONF_HOST] == "10.10.1.98"
    assert config_entry.data[CONF_API_KEY] == "k"
    assert config_entry.unique_id == "10.10.1.98:7125"
