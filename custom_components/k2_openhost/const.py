"""Constants for the K2-OpenHost CFS integration."""

from __future__ import annotations

DOMAIN = "k2_openhost"

CONF_API_KEY = "api_key"
DEFAULT_PORT = 7125

# Moonraker objects the integration subscribes to.
OBJ_BOX = "box"
OBJ_PRINT_STATS = "print_stats"
OBJ_EXTRUDER = "extruder"
OBJ_FILAMENT_SENSOR = "filament_switch_sensor filament_sensor"

# Box fields followed live. "filaments" (the ~43 kB filament library) is left
# out on purpose: it is read on demand through the library websocket command
# or the get_library action.
BOX_FIELDS = [
    "api_version",
    "filament_inventory_version",
    "print_mapping_version",
    "data_ready",
    "driver_ready",
    "status",
    "status_code",
    "state",
    "state_code",
    "temp_c",
    "humidity_pct",
    "loaded_slot",
    "filament_detected",
    "filament_sensor_error",
    "tracking_active",
    "operation",
    "boxes",
    "slots",
    "load_path",
    "recovery",
    "runout",
    "runout_groups",
    "runout_order",
    "runout_swap_enabled",
    "unload_after_print_enabled",
    "rfid_insert_reading_enabled",
    "rfid_startup_reading_enabled",
    "clog_detection_enabled",
    "print_mapping_enabled",
    "mapping_warnings",
    "print_mapping",
    "materials",
]

SUBSCRIBE_OBJECTS: dict[str, list[str] | None] = {
    OBJ_BOX: BOX_FIELDS,
    OBJ_PRINT_STATS: ["state"],
    OBJ_EXTRUDER: ["temperature", "target"],
    OBJ_FILAMENT_SENSOR: ["filament_detected", "enabled"],
}

SLOTS_PER_BOX = 4

# The five CFS toggles of the Mainsail panel: status key -> G-code command.
SETTINGS: dict[str, str] = {
    "runout_swap_enabled": "_BOX_SET_RUNOUT_SWAP",
    "unload_after_print_enabled": "_BOX_SET_UNLOAD_AFTER_PRINT",
    "rfid_insert_reading_enabled": "_BOX_SET_RFID_INSERT_READING",
    "rfid_startup_reading_enabled": "_BOX_SET_RFID_STARTUP_READING",
    "clog_detection_enabled": "_BOX_SET_CLOG_DETECTION",
}

# print_stats states that lock the CFS commands, as in Mainsail.
PRINTING_STATES = ("printing", "paused")

# Seconds between two pushes of live data to Home Assistant; Klipper sends
# status updates every 250 ms while something changes.
UPDATE_THROTTLE = 1.0

LIBRARY_CACHE_SECONDS = 60

EVENT_COMMAND_FAILED = f"{DOMAIN}_command_failed"

FRONTEND_URL_BASE = f"/{DOMAIN}"
CARD_FILENAME = "k2-openhost-cfs-card.js"
