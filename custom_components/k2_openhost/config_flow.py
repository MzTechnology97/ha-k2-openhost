"""Config flow for K2-OpenHost CFS."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.const import CONF_HOST, CONF_PORT
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import CONF_API_KEY, DEFAULT_PORT, DOMAIN
from .moonraker import MoonrakerAuthError, MoonrakerError, MoonrakerNoBox, async_probe


def _schema(defaults: dict[str, Any]) -> vol.Schema:
    return vol.Schema(
        {
            vol.Required(CONF_HOST, default=defaults.get(CONF_HOST, "")): str,
            vol.Required(CONF_PORT, default=defaults.get(CONF_PORT, DEFAULT_PORT)): vol.All(
                vol.Coerce(int), vol.Range(min=1, max=65535)
            ),
            vol.Optional(
                CONF_API_KEY,
                description={"suggested_value": defaults.get(CONF_API_KEY, "")},
            ): str,
        }
    )


class K2OpenHostConfigFlow(ConfigFlow, domain=DOMAIN):
    """Ask for the Moonraker address and check that it serves the CFS box."""

    VERSION = 1

    async def _validate(self, user_input: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
        data = {
            CONF_HOST: user_input[CONF_HOST].strip(),
            CONF_PORT: user_input[CONF_PORT],
            CONF_API_KEY: (user_input.get(CONF_API_KEY) or "").strip(),
        }
        errors: dict[str, str] = {}
        try:
            await async_probe(
                async_get_clientsession(self.hass),
                data[CONF_HOST],
                data[CONF_PORT],
                data[CONF_API_KEY] or None,
            )
        except MoonrakerAuthError:
            errors["base"] = "invalid_auth"
        except MoonrakerNoBox:
            errors["base"] = "no_box"
        except MoonrakerError:
            errors["base"] = "cannot_connect"
        return data, errors

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = await self._validate(user_input)
            if not errors:
                await self.async_set_unique_id(f"{data[CONF_HOST]}:{data[CONF_PORT]}")
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=f"K2 CFS ({data[CONF_HOST]})", data=data
                )
        return self.async_show_form(
            step_id="user", data_schema=_schema(user_input or {}), errors=errors
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            data, errors = await self._validate(user_input)
            if not errors:
                # A new IP is the usual reason to reconfigure, so the unique
                # ID follows the address unless another entry already uses it.
                unique_id = f"{data[CONF_HOST]}:{data[CONF_PORT]}"
                if unique_id != entry.unique_id:
                    await self.async_set_unique_id(unique_id)
                    self._abort_if_unique_id_configured()
                return self.async_update_reload_and_abort(
                    entry,
                    unique_id=unique_id,
                    title=f"K2 CFS ({data[CONF_HOST]})",
                    data=data,
                )
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=_schema(user_input or dict(entry.data)),
            errors=errors,
        )
