# K2-OpenHost CFS for Home Assistant

[Italiano](README.it.md)

A Home Assistant integration for the Creality CFS of a K2 printer running
[K2-OpenHost](https://github.com/MzTechnology97/K2-OpenHost) (Kalico with the
`box` module on an external host). It connects to Moonraker over the websocket,
gets every change of `printer.objects.box` as it happens, and includes the
K2-OpenHost CFS card: a port of the Mainsail CFS panel that the integration serves
and adds to your dashboards by itself.

![K2-OpenHost CFS card during a print](docs/images/card-en-dark.png)

<sub>Screenshots taken on a real K2 Pro during a print, which is why load, unload,
RFID scan and editing of the slots in use are greyed out.</sub>

It replaces the `homeassistant/k2_cfs.yaml` package of K2-OpenHost:

| YAML package | This integration |
| --- | --- |
| REST polling every 10 s | Moonraker websocket subscription (push) |
| Host written in the YAML | Config flow (host, port, optional API key) |
| Card JS uploaded by hand to `/config/www`, `?v=` bumped by hand | Card served by the integration, dashboard resource added and versioned automatically |
| 43 kB `sensor.k2_cfs_library` attribute, recorder exclusion needed | Library read on demand (websocket command / action with response) |
| G-code through `moonraker.send_gcode` | `k2_openhost.*` actions with the Mainsail lock rules |

> [!WARNING]
> **Experienced users only, at your own risk.** Its actions load and unload filament, which heats the nozzle and moves the printer: never use them with nobody near it. K2-OpenHost voids the manufacturer's warranty and can damage the printer beyond repair or, in case of malfunction, cause a fire. The authors accept no liability for damage to property or persons. Read the [disclaimer and hardware limitations](https://github.com/MzTechnology97/K2-OpenHost/blob/main/docs/en/DISCLAIMER.md) first.

## Requirements

- K2-OpenHost Kalico with the box API (`printer.objects.box` must have `api_version`).
- Moonraker reachable from Home Assistant (default port 7125). Either Home
  Assistant's address is in Moonraker's `[authorization] trusted_clients`, or you
  enter a Moonraker API key in the setup.
- Home Assistant 2025.1 or newer (tested on 2026.10).

## Installation

### HACS (custom repository)

1. In HACS, open the menu (⋮, top right) → **Custom repositories**.
2. Repository: `https://github.com/MzTechnology97/ha-k2-openhost`, type **Integration** → **Add**.
3. Search for **K2-OpenHost CFS** in HACS → **Download**.
4. Restart Home Assistant.
5. **Settings → Devices & services → Add integration → K2-OpenHost CFS**, then enter
   the host and port of Moonraker on the K2-OpenHost host (not the printer's screen).
   Setup checks that Moonraker answers and that Klipper has the `box` object.

   <img src="docs/images/config-flow-en.png" alt="Setup form" width="720">

### Manual

Copy `custom_components/k2_openhost` into `/config/custom_components/`, restart
Home Assistant and add the integration as in step 5.

### Coming from the YAML package

Do this **before** adding the integration, so the entity IDs stay the same (without
a `_2` suffix):

1. Delete `packages/k2_cfs.yaml` and the `recorder: exclude:` entries for
   `sensor.k2_cfs_raw` and `sensor.k2_cfs_library`, then restart.
2. Under **Settings → Dashboards → ⋮ → Resources**, delete the
   `/local/k2-openhost-cfs-card.js?v=...` resource, and delete the file from
   `/config/www/`. The integration adds its own copy of the card; if the old one is
   still loaded, the integration logs a warning.
3. Add the integration. Dashboards that use `custom:k2-openhost-cfs-card` keep
   working: the card now ignores `entity`, `printer`, `library_entity` and the
   `*_entity` options.

## Entities

Devices: **K2 CFS** (the printer's box) and one **K2 CFS *n*** for each CFS listed in
`box.boxes`. A CFS connected later gets its own entities when it shows up.

<img src="docs/images/integration-en.png" alt="Integration page with the K2 CFS and K2 CFS 1 devices" width="720">

| Entity | Content |
| --- | --- |
| `sensor.k2_cfs_<n>_temperature`, `sensor.k2_cfs_<n>_humidity` | Environment of CFS *n* |
| `sensor.k2_cfs_<n>_slot_<m>_filament` | Filament in slot *m* (brand + name); `unknown` when the spool has no profile, `-` when the slot is empty |
| `sensor.k2_cfs_<n>_slot_<m>_percent` | RFID remaining (%); available for RFID spools only |
| `sensor.k2_cfs_external_filament`, `sensor.k2_cfs_external_percent` | External spool |
| `sensor.k2_cfs_active_slot` | `CFS 1 - Slot 2`, `External` or `None` |
| `sensor.k2_cfs_operation` | `idle` or `load / feeding_to_buffer` and so on |
| `sensor.k2_cfs_state` | Box state (`IDLE`, `PRINT`, ...) with status codes as attributes |
| `binary_sensor.k2_cfs_filament_at_toolhead` | `box.filament_detected` |
| `binary_sensor.k2_cfs_connected` | Moonraker connected and Klippy ready (diagnostic) |
| `switch.k2_cfs_runout_swap`, `..._unload_after_print`, `..._read_rfid_on_insert`, `..._read_rfid_at_startup`, `..._clog_detection` | The five CFS settings |

![Entities of the integration](docs/images/entities-en.png)

The slot sensors keep the attributes of the YAML package (`type`, `color_hex`,
`selected`, `vendor`, `name`, `rfid`, `present`, `loaded`, `source`,
`target_temp`, `remaining_m`, `total_m`, `slot_index`, plus `filament_id` and
`rfid_active`), so the `k-cfs-card` of
[ha_creality_ws](https://github.com/3dg1luk43/ha_creality_ws) works with the same
configuration as before (`k_cfs_card.yaml` in K2-OpenHost). One difference: runout
swap is now a switch (`switch.k2_cfs_runout_swap`) rather than a binary sensor.

## Card

The integration serves `/k2_openhost/k2-openhost-cfs-card.js` and adds it to the
dashboard resources itself, with a version that changes whenever the card does, so
updates show up after a browser refresh. In YAML dashboard mode, where resources
can't be edited, the card is loaded on every frontend page instead.

Add it from the card picker (**K2-OpenHost CFS**) or in YAML:

```yaml
type: custom:k2-openhost-cfs-card
# all optional:
entry_id: 01J...          # only with more than one printer
title: CFS
confirm: true             # ask before load, unload and RFID scan
mainsail_url: http://192.168.1.50
```

What the card shows, from top to bottom:

- **Status chips**: box status and state, the slot feeding the printhead, the
  clog/tangle detection state.
- **Filament path**: slot → encoder → buffer → printhead, with the hotend
  temperature; during a load or unload the stage being run is animated.
- **CFS units**: temperature, humidity and one tile per slot with material, name,
  print temperature, RFID remaining, source (RFID, library, manual) and pressure
  advance / max flow. The tile buttons load the slot, edit its filament, show the
  RFID data or reread the tag.
- **Runout swap**: the active sequence of identical spools and the groups that can
  replace each other.

The header has RFID scan of all slots, unload, and the menu with the five CFS
settings:

![Settings menu](docs/images/card-settings-en.png)

The pencil of a slot opens the filament dialog: pick a profile from the filament
library (with brand/material filters and search) and the colour of this spool, or
enter a manual profile. The library is read from the printer when the dialog opens.

| Library | Manual |
| --- | --- |
| ![Library profile](docs/images/dialog-library-en.png) | ![Manual profile](docs/images/dialog-manual-en.png) |

Light theme:

![Card in the light theme](docs/images/card-en-light.png)

The card gets live data through the `k2_openhost/subscribe` websocket command,
loads the filament library with `k2_openhost/library`, and runs the actions below.

## Actions

Every action takes an optional `entry_id` (required only with more than one
printer). The locks are the same as in the Mainsail CFS panel; a refused action
raises an error that explains why, and Kalico checks again on its side.

| Action | G-code | Refused when |
| --- | --- | --- |
| `k2_openhost.load_slot` (`slot`, `flush`, `wait`) | `BOX_SELECT_SLOT` | printing/paused, external spool, empty or already loaded slot |
| `k2_openhost.unload` (`wait`) | `BOX_UNLOAD` | printing/paused, nothing loaded |
| `k2_openhost.rfid_scan` (`wait`) | `BOX_RFID_SCAN` | printing/paused |
| `k2_openhost.rfid_read_slot` (`slot`) | `_BOX_RFID_READ_SLOT` | printing/paused, external, empty, loaded toward the printhead |
| `k2_openhost.assign_slot` (`slot`, `filament_id`, `color`) | `_BOX_SLOT_ASSIGN` | slot managed by RFID or with an unknown tag; while printing, the external spool and the slots the print uses (loaded slot and its runout chain) |
| `k2_openhost.set_slot` (`slot`, `material`, `color`, `target_temp`, `brand`, `name`) | `_BOX_SLOT_SET` | as `assign_slot` |
| `k2_openhost.clear_slot` (`slot`) | `_BOX_SLOT_CLEAR` | as `assign_slot`, or `profile_clearable` false |
| `k2_openhost.set_setting` (`setting`, `enabled`) | `_BOX_SET_*` | — |
| `k2_openhost.recover` (`wait`) | `box.recovery.retry_command` | no blocked operation |
| `k2_openhost.get_library` (`refresh`) | — | returns `{filaments: [...]}` |

All of them also need Moonraker connected, the CFS driver ready and print mapping
enabled. Slot numbers are global indexes as in `box.py`: CFS 1 = 0-3, CFS 2 = 4-7,
and the external spool comes after the last CFS slot.

Load, unload, RFID scan and recover can take minutes, so by default the action
returns once Moonraker has the command. If the command fails afterwards, the error
is logged and a `k2_openhost_command_failed` event is fired (`entry_id`,
`command`, `error`). Set `wait: true` to wait for the result instead.

Examples:

```yaml
# Load CFS 1 slot 3 when a button is pressed
action: k2_openhost.load_slot
data:
  slot: 2
```

```yaml
# The filament library, e.g. in a script
action: k2_openhost.get_library
response_variable: library
```

```yaml
# Notify when a background command fails
triggers:
  - trigger: event
    event_type: k2_openhost_command_failed
actions:
  - action: notify.notify
    data:
      message: "{{ trigger.event.data.command }}: {{ trigger.event.data.error }}"
```

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Setup says *Cannot reach Moonraker* | Host and port of the machine running Moonraker (default 7125), not the printer's screen; firewall between Home Assistant and that host. |
| Setup says *Moonraker refused the request* | Add Home Assistant's address to `trusted_clients` in `moonraker.conf`, or create an API key in Mainsail/Moonraker and enter it. |
| Setup says *Klipper has no box object* | Kalico is not a K2-OpenHost build with the box module, or Klippy is not ready yet (check Mainsail). |
| Entities are unavailable | `binary_sensor.k2_cfs_connected` shows the link: off while Moonraker is unreachable or Klippy restarts. The integration reconnects by itself (1 to 60 s backoff). |
| Entity IDs end in `_2` | The YAML package was still loaded when the integration was added: remove it, delete the old entities, then rename or re-add. |
| The card says the integration is not set up | The integration is not loaded, or `entry_id` in the card is wrong; with a single printer leave `entry_id` out. |
| The card is the old version | Remove the `/local/k2-openhost-cfs-card.js` resource (see *Coming from the YAML package*) and refresh the browser. |
| An action says *Not available while the printer is printing* | Same rule as Mainsail: load, unload and RFID commands wait for the end of the print. |

Debug logs:

```yaml
logger:
  logs:
    custom_components.k2_openhost: debug
```

## Development

Home Assistant does not run on Windows; run the tests on Linux or WSL:

```bash
python3 -m venv .venv && .venv/bin/pip install pytest-homeassistant-custom-component
.venv/bin/python -m pytest
```

## License

GPL-3.0-or-later (see [LICENSE](LICENSE)). The card is derived from the Mainsail
CFS panel of mainsail-k2openhost (GPL-3.0). It uses Material Design Icons paths by
Pictogrammers (Apache-2.0).
