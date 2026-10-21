/*
 * K2-OpenHost CFS card for Home Assistant.
 *
 * Lovelace port of the CFS panel of mainsail-k2openhost
 * (src/components/panels/CfsPanel.vue): status, filament path, CFS units with
 * their slots, runout swap and the CFS settings. Bundled with the k2_openhost
 * integration: it follows the Box status through the k2_openhost/subscribe
 * websocket command, reads the filament library with k2_openhost/library and
 * runs the k2_openhost actions, which apply the same locks as Mainsail.
 *
 * Derived from Mainsail (GPL-3.0); this file is GPL-3.0-or-later too.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CARD_VERSION = "2.0.0";
const DOMAIN = "k2_openhost";
const SLOTS_PER_BOX = 4;

// Material Design Icons paths (Pictogrammers, Apache-2.0), so the card does
// not depend on ha-icon being loaded.
const ICONS = {
  PackageVariantClosed: "M21,16.5C21,16.88 20.79,17.21 20.47,17.38L12.57,21.82C12.41,21.94 12.21,22 12,22C11.79,22 11.59,21.94 11.43,21.82L3.53,17.38C3.21,17.21 3,16.88 3,16.5V7.5C3,7.12 3.21,6.79 3.53,6.62L11.43,2.18C11.59,2.06 11.79,2 12,2C12.21,2 12.41,2.06 12.57,2.18L20.47,6.62C20.79,6.79 21,7.12 21,7.5V16.5M12,4.15L10.11,5.22L16,8.61L17.96,7.5L12,4.15M6.04,7.5L12,10.85L13.96,9.75L8.08,6.35L6.04,7.5M5,15.91L11,19.29V12.58L5,9.21V15.91M19,15.91V9.21L13,12.58V19.29L19,15.91Z",
  NfcSearchVariant: "M16.5,12C19,12 21,14 21,16.5C21,17.38 20.76,18.21 20.32,18.9L23.4,22L22,23.39L18.89,20.32C18.2,20.75 17.38,21 16.5,21C14,21 12,19 12,16.5C12,14 14,12 16.5,12M16.5,14A2.5,2.5 0 0,0 14,16.5A2.5,2.5 0 0,0 16.5,19C17.89,19 19,17.88 19,16.5A2.5,2.5 0 0,0 16.5,14M18,6V10.18C17.33,10 16.66,9.97 16,10V8H13V10.28L13.53,10.72C12.34,11.33 11.35,12.3 10.72,13.53C10.28,13.17 10,12.62 10,12C10,11.26 10.41,10.62 11,10.28V8A2,2 0 0,1 13,6H18M6,18V6H8L10,6V8H8V16H10C9.96,16.68 10,17.35 10.17,18H6M20,4H4V20H11C11.53,20.8 12.21,21.5 13.03,22H4C2.89,22 2,21.1 2,20V4A2,2 0 0,1 4,2H20A2,2 0 0,1 22,4V13.04C21.5,12.24 20.82,11.54 20,11V4Z",
  Eject: "M12,5L5.33,15H18.67M5,17H19V19H5V17Z",
  Cog: "M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z",
  CheckCircle: "M12 2C6.5 2 2 6.5 2 12S6.5 22 12 22 22 17.5 22 12 17.5 2 12 2M10 17L5 12L6.41 10.59L10 14.17L17.59 6.58L19 8L10 17Z",
  AlertCircleOutline: "M11,15H13V17H11V15M11,7H13V13H11V7M12,2C6.47,2 2,6.5 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M12,20A8,8 0 0,1 4,12A8,8 0 0,1 12,4A8,8 0 0,1 20,12A8,8 0 0,1 12,20Z",
  Printer3dNozzle: "M7,2H17V8H19V13H16.5L13,17H11L7.5,13H5V8H7V2M10,22H2V20H10A1,1 0 0,0 11,19V18H13V19A3,3 0 0,1 10,22Z",
  RotateRight: "M16.89,15.5L18.31,16.89C19.21,15.73 19.76,14.39 19.93,13H17.91C17.77,13.87 17.43,14.72 16.89,15.5M13,17.9V19.92C14.39,19.75 15.74,19.21 16.9,18.31L15.46,16.87C14.71,17.41 13.87,17.76 13,17.9M19.93,11C19.76,9.61 19.21,8.27 18.31,7.11L16.89,8.53C17.43,9.28 17.77,10.13 17.91,11M15.55,5.55L11,1V4.07C7.06,4.56 4,7.92 4,12C4,16.08 7.05,19.44 11,19.93V17.91C8.16,17.43 6,14.97 6,12C6,9.03 8.16,6.57 11,6.09V10L15.55,5.55Z",
  ArrowCollapseHorizontal: "M13,20V4H15.03V20H13M10,20V4H12.03V20H10M5,8L9.03,12L5,16V13H2V11H5V8M20,16L16,12L20,8V11H23V13H20V16Z",
  Thermometer: "M15 13V5A3 3 0 0 0 9 5V13A5 5 0 1 0 15 13M12 4A1 1 0 0 1 13 5V8H11V5A1 1 0 0 1 12 4Z",
  WaterPercent: "M12,3.25C12,3.25 6,10 6,14C6,17.32 8.69,20 12,20A6,6 0 0,0 18,14C18,10 12,3.25 12,3.25M14.47,9.97L15.53,11.03L9.53,17.03L8.47,15.97M9.75,10A1.25,1.25 0 0,1 11,11.25A1.25,1.25 0 0,1 9.75,12.5A1.25,1.25 0 0,1 8.5,11.25A1.25,1.25 0 0,1 9.75,10M14.25,14.5A1.25,1.25 0 0,1 15.5,15.75A1.25,1.25 0 0,1 14.25,17A1.25,1.25 0 0,1 13,15.75A1.25,1.25 0 0,1 14.25,14.5Z",
  Play: "M8,5.14V19.14L19,12.14L8,5.14Z",
  Refresh: "M17.65,6.35C16.2,4.9 14.21,4 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20C15.73,20 18.84,17.45 19.73,14H17.65C16.83,16.33 14.61,18 12,18A6,6 0 0,1 6,12A6,6 0 0,1 12,6C13.66,6 15.14,6.69 16.22,7.78L13,11H20V4L17.65,6.35Z",
  SwapHorizontal: "M21,9L17,5V8H10V10H17V13M7,11L3,15L7,19V16H14V14H7V11Z",
  ArrowRightThin: "M14 16.94V12.94H5.08L5.05 10.93H14V6.94L19 11.94Z",
  TrayArrowUp: "M2 12H4V17H20V12H22V17C22 18.11 21.11 19 20 19H4C2.9 19 2 18.11 2 17V12M12 2L6.46 7.46L7.88 8.88L11 5.75V15H13V5.75L16.13 8.88L17.55 7.45L12 2Z",
  Nfc: "M7.24 2C5.6 2 3.96 2 3.55 2.04C2.67 2.09 2.08 2.73 2.04 3.56C2 4.37 2 19.59 2.04 20.41C2.09 21.23 2.71 21.86 3.55 21.91C4.46 21.96 7.44 21.97 8.29 21.97C6.76 20.91 6.55 18.92 6.41 15.23C6.33 13.04 6.4 5.36 6.41 5.04L6.45 2.94L14.5 11V13.5L8.09 7.11C8.08 8.38 8.06 10.03 8.06 11.54C8.06 13 8.08 14.34 8.12 15.05C8.36 19.07 8.74 20.96 10.83 21.7C11.5 21.93 12.07 22 13.07 22C13.89 22 19.63 22 20.45 21.96C21.33 21.91 21.93 21.27 21.97 20.44C22 19.63 22 4.45 21.97 3.62C21.91 2.8 21.29 2.18 20.45 2.13C19.54 2.08 16.57 2.03 15.71 2.03C17.24 3.09 17.44 5.08 17.59 8.78C17.67 10.97 17.6 18.64 17.59 18.97L17.55 21.06L9.53 13V10.5L15.91 16.89C15.92 15.62 15.94 13.97 15.94 12.46C15.94 11 15.92 9.66 15.88 8.96C15.64 4.93 15.26 3.04 13.17 2.3C12.53 2.07 11.93 2 10.93 2H7.24Z",
  NfcVariant: "M18,6H13A2,2 0 0,0 11,8V10.28C10.41,10.62 10,11.26 10,12A2,2 0 0,0 12,14C13.11,14 14,13.1 14,12C14,11.26 13.6,10.62 13,10.28V8H16V16H8V8H10V6H8L6,6V18H18M20,20H4V4H20M20,2H4A2,2 0 0,0 2,4V20A2,2 0 0,0 4,22H20C21.11,22 22,21.1 22,20V4C22,2.89 21.11,2 20,2Z",
  PipeDisconnected: "M16,9V11H8V9H10V8H4V10H2V2H4V4H12A2,2 0 0,1 14,6V9H16M10,15V18A2,2 0 0,0 12,20H20V22H22V14H20V16H14V15H16V13H8V15H10Z",
  Pencil: "M20.71,7.04C21.1,6.65 21.1,6 20.71,5.63L18.37,3.29C18,2.9 17.35,2.9 16.96,3.29L15.12,5.12L18.87,8.87M3,17.25V21H6.75L17.81,9.93L14.06,6.18L3,17.25Z",
  Close: "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z",
  ContentSave: "M15,9H5V5H15M12,19A3,3 0 0,1 9,16A3,3 0 0,1 12,13A3,3 0 0,1 15,16A3,3 0 0,1 12,19M17,3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V7L17,3Z",
  Eraser: "M16.24,3.56L21.19,8.5C21.97,9.29 21.97,10.55 21.19,11.34L12,20.53C10.44,22.09 7.91,22.09 6.34,20.53L2.81,17C2.03,16.21 2.03,14.95 2.81,14.16L13.41,3.56C14.2,2.78 15.46,2.78 16.24,3.56M4.22,15.58L7.76,19.11C8.54,19.9 9.8,19.9 10.59,19.11L14.12,15.58L9.17,10.63L4.22,15.58Z",
  InformationOutline: "M11,9H13V7H11M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M11,17H13V11H11V17Z",
  Magnify: "M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z",
  OpenInNew: "M14,3V5H17.59L7.76,14.83L9.17,16.24L19,6.41V10H21V3M19,19H5V5H12V3H5C3.89,3 3,3.9 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V12H19V19Z",
  Alert: "M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z",
};

const STRINGS = {
  en: {
    title: "CFS",
    unavailable: "CFS status unavailable: {reason}",
    not_loaded: "the K2-OpenHost integration is not set up (or entry_id in the card is wrong)",
    not_connected: "Moonraker is not connected or Klippy is not ready",
    loading_status: "waiting for the first update",
    no_device: "Not connected to Moonraker: commands are disabled",
    scan_all: "Scan RFID in all populated slots",
    unload: "Unload",
    settings: "CFS settings",
    set_runout_swap_enabled: "Runout swap",
    set_unload_after_print_enabled: "Unload after print",
    set_rfid_insert_reading_enabled: "Read RFID on insert",
    set_rfid_startup_reading_enabled: "Read RFID at startup",
    set_clog_detection_enabled: "Clog detection",
    read_only: "Read only",
    clog: "Clog/tangle detection",
    clog_events: "{n} event(s) since start",
    clog_active: "Active", clog_armed: "Armed", clog_inactive: "Inactive",
    clog_disabled: "Disabled", clog_triggered: "Triggered",
    state_active: "Active", state_loaded: "Loaded", state_idle: "Idle",
    mapping_warnings: "Print mapping warnings",
    warn_low_live: "{tool} still needs about {need} m{est}, {slot} has about {left} m left{swap}: load more filament or the print pauses at runout.",
    warn_low: "{tool} needs about {need} m, {slot} has about {left} m left{swap}: the print pauses at runout unless more filament is loaded.",
    warn_humidity: "{tool} uses {slot} ({smat}) in a CFS at {hum}% humidity, above {lim}% for {smat}: dry the spool or expect stringing and weaker parts.",
    warn_variant: "{tool} is {tmat} but {slot} holds {smat}: check that nozzle and temperatures suit it.",
    warn_other: "{tool} ({tmat}) uses {slot} ({smat}).",
    warn_swap: " including identical spools", warn_est: " (estimated)",
    recovery: "Recovery",
    path_slot: "Slot", path_encoder: "Encoder", path_buffer: "Buffer", path_printhead: "Printhead",
    no_slot_feeds: "No CFS slot feeds the printhead",
    encoder_hint: "CFS feed encoder; reports while the Box tracks a print",
    buffer_hint: "Buffer limit switches (state {state}, status {status})",
    buffer_0: "Partial", buffer_1: "Full", buffer_2: "Empty", buffer_3: "Both limits", buffer_n: "State {n}",
    head_error: "Error", head_on: "Triggered", head_off: "Not triggered",
    head_hint: "Filament sensor at the printhead and hotend temperature",
    loading: "Loading", unloading: "Unloading", changing_to: "Changing to {slot}",
    stage_preparing: "Preparing",
    stage_feeding_to_buffer: "Feeding to buffer",
    stage_feeding_to_printhead: "Feeding to printhead",
    stage_seating: "Seating in the extruder",
    stage_verifying: "Verifying",
    stage_retracting_from_printhead: "Retracting from printhead",
    stage_retracting_to_cfs: "Retracting to CFS",
    box: "Box {n}",
    external_spool: "External spool",
    offline: "Offline",
    in_use: "In use",
    unknown_rfid: "Unknown RFID",
    not_set: "Not set", empty: "Empty", external: "External",
    manual_rfid: "Manual / RFID", assign: "Assign a filament", no_filament: "No filament",
    left_m: "{m} m left",
    src_rfid_unknown: "RFID ?", src_rfid: "RFID", src_spoolman: "Spoolman", src_library: "Library", src_manual: "Manual",
    load_slot: "Load {slot}",
    reread_rfid: "Reread RFID for this slot",
    reread_loaded: "Loaded toward the printhead: unload it to reread the RFID tag",
    while_printing: "Not available while printing",
    runout_swap: "Runout swap", auto: "Auto", active_sequence: "Active sequence",
    lowest_first: "lowest RFID remaining first", spools: "spools", active: "active", in_use_short: "in use",
    strategy_manual_order: "your order", strategy_lowest_remaining_first: "lowest remaining first",
    strategy_slot_order: "slot order",
    mainsail: "Filament library and slot editing in Mainsail",
    confirm_load: "Load {slot} ({name})? The printhead moves to the wastebin; filament already loaded is cut and unloaded first, the new one is purged.",
    confirm_unload: "Unload the filament? The printer heats the nozzle, cuts the filament and pulls it back into the CFS.",
    confirm_scan: "Reread the RFID tags of all populated slots? The CFS moves each spool briefly.",
    cancel: "Cancel", confirm: "Confirm",
    sent: "Sent: {cmd}", failed: "Failed: {err}",
    edit_slot: "Edit slot filament",
    edit_locked: "In use by the current print: editable when it ends",
    rfid_info: "RFID filament information",
    rfid_unknown: "Unknown RFID tag",
    dlg_edit: "Slot filament", dlg_rfid: "RFID filament",
    dlg_sub_edit: "assignment", dlg_sub_rfid: "read only",
    tab_library: "Library", tab_manual: "Manual",
    brand: "Brand", material: "Material", all: "All", search: "Search profile", name: "Name",
    profiles_count: "{n} matching profiles", no_profiles: "No matching profile in the library",
    no_library: "Filament library not available: {error}",
    loading_library: "Loading the filament library…",
    color_spool: "Colour of this spool", target_temp: "Print temperature (°C)",
    temp_default: "empty = default of the material",
    current: "Currently in the slot", generic: "Generic", system_profile: "system",
    save: "Save", clear_slot: "Reset slot", close: "Close", reread_btn: "Reread RFID",
    library_note: "The profile comes from the library; the colour is stored on this slot only.",
    manual_note: "Saved as a manual profile of this slot.",
    rfid_note: "RFID data is read only and comes from the tag. Remove the tagged spool to assign this slot manually.",
    rfid_note_ext: "RFID data is read only. Use the pencil to assign or reset the external spool.",
    rfid_unknown_note: "This tag is not in the filament library: create a profile for it in Mainsail, then reread the RFID.",
    runout_joins: "Runout backup for {slot}: same material and colour.",
    runout_color: "Not a runout backup for {slot}: same material, but its colour is {color}.",
    runout_material: "Not a runout backup for {slot}: it holds {material}.",
    use_same_color: "Use the same colour",
    row_material: "Material", row_name: "Full name", row_brand: "Brand", row_color: "Colour",
    row_rfid: "RFID code", row_id: "Filament ID", row_temp: "Nozzle temperature", row_left: "Remaining",
    left_of: "{left} m of {total} m left",
  },
  it: {
    title: "CFS",
    unavailable: "Stato CFS non disponibile: {reason}",
    not_loaded: "l'integrazione K2-OpenHost non è configurata (oppure entry_id nella card è sbagliato)",
    not_connected: "Moonraker non è connesso o Klippy non è pronto",
    loading_status: "in attesa del primo aggiornamento",
    no_device: "Non connesso a Moonraker: comandi disattivati",
    scan_all: "Leggi l'RFID di tutti gli slot occupati",
    unload: "Scarica",
    settings: "Impostazioni CFS",
    set_runout_swap_enabled: "Cambio a fine bobina",
    set_unload_after_print_enabled: "Scarica a fine stampa",
    set_rfid_insert_reading_enabled: "Leggi RFID all'inserimento",
    set_rfid_startup_reading_enabled: "Leggi RFID all'avvio",
    set_clog_detection_enabled: "Rilevamento intasamento",
    read_only: "Sola lettura",
    clog: "Intasamento/groviglio",
    clog_events: "{n} eventi dall'avvio",
    clog_active: "Attivo", clog_armed: "Armato", clog_inactive: "Inattivo",
    clog_disabled: "Disattivato", clog_triggered: "Scattato",
    state_active: "Attivo", state_loaded: "Caricato", state_idle: "Inattivo",
    mapping_warnings: "Avvisi della mappatura di stampa",
    warn_low_live: "{tool} richiede ancora circa {need} m{est}, {slot} ne ha circa {left} m{swap}: carica altro filamento o la stampa si ferma a fine bobina.",
    warn_low: "{tool} richiede circa {need} m, {slot} ne ha circa {left} m{swap}: la stampa si ferma a fine bobina se non carichi altro filamento.",
    warn_humidity: "{tool} usa {slot} ({smat}) in un CFS al {hum}% di umidità, oltre il {lim}% per {smat}: essicca la bobina o aspettati filamenti e pezzi più deboli.",
    warn_variant: "{tool} è {tmat} ma {slot} contiene {smat}: verifica che ugello e temperature siano adatti.",
    warn_other: "{tool} ({tmat}) usa {slot} ({smat}).",
    warn_swap: " contando le bobine identiche", warn_est: " (stima)",
    recovery: "Ripristino",
    path_slot: "Slot", path_encoder: "Encoder", path_buffer: "Buffer", path_printhead: "Testina",
    no_slot_feeds: "Nessuno slot del CFS alimenta la testina",
    encoder_hint: "Encoder di alimentazione del CFS; attivo mentre il Box segue la stampa",
    buffer_hint: "Finecorsa del buffer (stato {state}, status {status})",
    buffer_0: "Parziale", buffer_1: "Pieno", buffer_2: "Vuoto", buffer_3: "Entrambi i finecorsa", buffer_n: "Stato {n}",
    head_error: "Errore", head_on: "Rilevato", head_off: "Non rilevato",
    head_hint: "Sensore filamento della testina e temperatura dell'hotend",
    loading: "Caricamento", unloading: "Scarico", changing_to: "Cambio verso {slot}",
    stage_preparing: "Preparazione",
    stage_feeding_to_buffer: "Alimentazione al buffer",
    stage_feeding_to_printhead: "Alimentazione alla testina",
    stage_seating: "Inserimento nell'estrusore",
    stage_verifying: "Verifica",
    stage_retracting_from_printhead: "Ritiro dalla testina",
    stage_retracting_to_cfs: "Ritiro nel CFS",
    box: "CFS {n}",
    external_spool: "Bobina esterna",
    offline: "Offline",
    in_use: "In uso",
    unknown_rfid: "RFID sconosciuto",
    not_set: "Non assegnato", empty: "Vuoto", external: "Esterna",
    manual_rfid: "Manuale / RFID", assign: "Assegna un filamento", no_filament: "Nessun filamento",
    left_m: "{m} m rimasti",
    src_rfid_unknown: "RFID ?", src_rfid: "RFID", src_spoolman: "Spoolman", src_library: "Libreria", src_manual: "Manuale",
    load_slot: "Carica {slot}",
    reread_rfid: "Rileggi l'RFID di questo slot",
    reread_loaded: "Caricato verso la testina: scaricalo per rileggere l'RFID",
    while_printing: "Non disponibile durante la stampa",
    runout_swap: "Cambio a fine bobina", auto: "Auto", active_sequence: "Sequenza attiva",
    lowest_first: "prima la bobina RFID più vuota", spools: "bobine", active: "attivo", in_use_short: "in uso",
    strategy_manual_order: "ordine manuale", strategy_lowest_remaining_first: "prima la più vuota",
    strategy_slot_order: "ordine degli slot",
    mainsail: "Libreria filamenti e modifica slot in Mainsail",
    confirm_load: "Caricare {slot} ({name})? La testina va al cestino; il filamento già caricato viene tagliato e scaricato, il nuovo viene spurgato.",
    confirm_unload: "Scaricare il filamento? La stampante scalda l'ugello, taglia il filamento e lo riporta nel CFS.",
    confirm_scan: "Rileggere gli RFID di tutti gli slot occupati? Il CFS muove brevemente ogni bobina.",
    cancel: "Annulla", confirm: "Conferma",
    sent: "Inviato: {cmd}", failed: "Errore: {err}",
    edit_slot: "Modifica il filamento dello slot",
    edit_locked: "Usato dalla stampa in corso: modificabile a fine stampa",
    rfid_info: "Informazioni filamento RFID",
    rfid_unknown: "Tag RFID sconosciuto",
    dlg_edit: "Filamento dello slot", dlg_rfid: "Filamento RFID",
    dlg_sub_edit: "assegnazione", dlg_sub_rfid: "sola lettura",
    tab_library: "Libreria", tab_manual: "Manuale",
    brand: "Marca", material: "Materiale", all: "Tutti", search: "Cerca profilo", name: "Nome",
    profiles_count: "{n} profili trovati", no_profiles: "Nessun profilo corrispondente nella libreria",
    no_library: "Libreria filamenti non disponibile: {error}",
    loading_library: "Caricamento della libreria filamenti…",
    color_spool: "Colore di questa bobina", target_temp: "Temperatura di stampa (°C)",
    temp_default: "vuoto = predefinita del materiale",
    current: "Ora nello slot", generic: "Generico", system_profile: "sistema",
    save: "Salva", clear_slot: "Svuota slot", close: "Chiudi", reread_btn: "Rileggi RFID",
    library_note: "Il profilo arriva dalla libreria; il colore vale solo per questo slot.",
    manual_note: "Salvato come profilo manuale dello slot.",
    rfid_note: "I dati RFID sono in sola lettura e arrivano dal tag. Togli la bobina con il tag per assegnare lo slot a mano.",
    rfid_note_ext: "I dati RFID sono in sola lettura. Usa la matita per assegnare o svuotare la bobina esterna.",
    rfid_unknown_note: "Questo tag non è nella libreria filamenti: crea un profilo in Mainsail, poi rileggi l'RFID.",
    runout_joins: "Riserva a fine bobina per {slot}: stesso materiale e colore.",
    runout_color: "Non è una riserva per {slot}: stesso materiale, ma il suo colore è {color}.",
    runout_material: "Non è una riserva per {slot}: contiene {material}.",
    use_same_color: "Usa lo stesso colore",
    row_material: "Materiale", row_name: "Nome completo", row_brand: "Marca", row_color: "Colore",
    row_rfid: "Codice RFID", row_id: "ID filamento", row_temp: "Temperatura ugello", row_left: "Rimanente",
    left_of: "{left} m rimasti su {total} m",
  },
};

const SETTINGS = [
  { key: "runout_swap_enabled", command: "_BOX_SET_RUNOUT_SWAP", icon: "SwapHorizontal" },
  { key: "unload_after_print_enabled", command: "_BOX_SET_UNLOAD_AFTER_PRINT", icon: "TrayArrowUp" },
  { key: "rfid_insert_reading_enabled", command: "_BOX_SET_RFID_INSERT_READING", icon: "Nfc" },
  { key: "rfid_startup_reading_enabled", command: "_BOX_SET_RFID_STARTUP_READING", icon: "NfcVariant" },
  { key: "clog_detection_enabled", command: "_BOX_SET_CLOG_DETECTION", icon: "PipeDisconnected" },
];

const STAGE_TARGET = {
  preparing: "slot",
  feeding_to_buffer: "buffer",
  feeding_to_printhead: "printhead",
  seating: "printhead",
  retracting_from_printhead: "printhead",
  retracting_to_cfs: "buffer",
};

const EMPTY_LOAD_PATH = {
  source_slot: null,
  loaded_slot: -1,
  box_addr: null,
  tracking_active: false,
  encoder: { position_mm: null, active: false },
  buffer: { status_code: 0, state_code: null, active: false },
  printhead_sensor: { detected: false, error: null },
  clog_detection: { state: null, triggered: false, event_count: 0 },
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function icon(name, cls = "") {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] || ""}"/></svg>`;
}

function isNum(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function slotColor(slot) {
  return /^#[0-9a-f]{6}$/i.test(slot?.color || "") ? slot.color : "#757575";
}

function groupColor(color) {
  return /^#[0-9a-f]{6}$/i.test(color || "") ? color : "#757575";
}

/** Contrast outline so black or white filament stays visible on any theme. */
function colorOutline(color) {
  const hex = color.slice(1);
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (luminance < 0.03) return "rgba(255, 255, 255, 0.45)";
  if (luminance > 0.8) return "rgba(0, 0, 0, 0.35)";
  return "transparent";
}

function formatPercent(value) {
  const bounded = Math.max(0, Math.min(100, value));
  return `${bounded.toFixed(bounded < 10 ? 1 : 0)}%`;
}

class K2OpenHostCfsCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    this._config = { confirm: true, ...(config || {}) };
    this._signature = null;
    this._menuOpen = false;
    this._confirmAction = null;
    this._busy = {};
    this._toast = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.addEventListener("click", (event) => this._onClick(event));
      this.shadowRoot.addEventListener("input", (event) => this._onInput(event));
      this.shadowRoot.addEventListener("change", (event) => this._onInput(event, true));
    }
    this._edit = null;
    // Another printer means another subscription.
    if (this._subscribedEntry !== undefined && this._subscribedEntry !== (this._config.entry_id || null)) {
      this._unsubscribe();
      this._live = null;
      this._library_ = null;
    }
    this._render();
    this._subscribe();
  }

  set hass(hass) {
    const language = hass?.locale?.language || hass?.language || "";
    const first = !this._hass;
    this._hass = hass;
    if (first || language !== this._language) {
      this._language = language;
      this._render();
    }
    this._subscribe();
  }

  connectedCallback() {
    this._subscribe();
  }

  disconnectedCallback() {
    this._unsubscribe();
  }

  getCardSize() {
    return 10;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6 };
  }

  // ---------------------------------------------------------------- data

  /** Live status pushed by the integration: no polling, no state attributes. */
  _subscribe() {
    if (this._unsub || this._subscribing || !this._hass?.connection || !this.isConnected || !this._config) return;
    const entryId = this._config.entry_id || null;
    const message = { type: `${DOMAIN}/subscribe` };
    if (entryId) message.entry_id = entryId;
    this._subscribing = true;
    this._subscribedEntry = entryId;
    this._hass.connection.subscribeMessage((payload) => this._onLive(payload), message)
      .then((unsub) => {
        this._subscribing = false;
        if (!this.isConnected) { unsub(); return; }
        this._unsub = unsub;
        this._error = null;
      })
      .catch((err) => {
        this._subscribing = false;
        this._error = err?.code === "not_found" || err?.code === "unknown_command" ? "not_loaded" : "not_connected";
        this._render();
        // The integration may still be starting: try again later.
        clearTimeout(this._retryTimer);
        this._retryTimer = setTimeout(() => this._subscribe(), 15000);
      });
  }

  _unsubscribe() {
    clearTimeout(this._retryTimer);
    if (this._unsub) {
      const unsub = this._unsub;
      this._unsub = null;
      Promise.resolve(unsub()).catch(() => {});
    }
  }

  _onLive(payload) {
    const signature = JSON.stringify(payload);
    if (signature === this._signature) return;
    this._signature = signature;
    this._live = payload;
    this._render();
    if (this._edit) this._renderDialogStatus();
  }

  _t(key, vars = {}) {
    const lang = (this._hass?.locale?.language || this._hass?.language || "en").split("-")[0];
    const table = STRINGS[lang] || STRINGS.en;
    const text = table[key] ?? STRINGS.en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? vars[name] : `{${name}}`));
  }

  get _box() {
    const raw = this._live?.box;
    if (!raw || !Array.isArray(raw.slots)) return null;
    const box = { ...raw };
    box.load_path = { ...EMPTY_LOAD_PATH, ...(box.load_path || {}) };
    box.recovery = box.recovery || { blocked: false };
    box.operation = box.operation || null;
    box.runout_groups = box.runout_groups || [];
    return box;
  }

  get _printing() {
    return ["printing", "paused"].includes(this._live?.print_state);
  }

  /** Commands need the Moonraker link; the integration re-checks every lock. */
  get _online() {
    return !!this._live?.connected && !!this._live?.klippy_ready;
  }

  _slots(box) {
    return [...box.slots].sort((a, b) => a.index - b.index);
  }

  _multiBox(box) {
    if (Array.isArray(box.boxes)) return box.boxes.length > 1;
    return new Set(box.slots.filter((s) => !s.external).map((s) => Math.floor(s.index / SLOTS_PER_BOX))).size > 1;
  }

  _slotLabel(slot) {
    if (slot.external) return this._t("external_spool");
    const n = Math.floor(slot.index / SLOTS_PER_BOX) + 1;
    return `${this._t("box", { n })}, slot ${(slot.index % SLOTS_PER_BOX) + 1}`;
  }

  _slotShort(slot, box) {
    if (!slot) return "--";
    if (slot.external) return "EXT";
    const local = (slot.index % SLOTS_PER_BOX) + 1;
    if (!this._multiBox(box)) return `Slot ${local}`;
    return `B${Math.floor(slot.index / SLOTS_PER_BOX) + 1}·S${local}`;
  }

  _slotByIndex(box, index) {
    return box.slots.find((s) => s.index === index) || { index, external: false };
  }

  _slotPrimary(slot) {
    if (slot.rfid_unknown_code) return this._t("unknown_rfid");
    if (slot.material) return slot.material;
    if (slot.external) return this._t("external");
    return slot.present ? this._t("not_set") : this._t("empty");
  }

  _slotSecondary(slot) {
    if (slot.rfid_unknown_code) return slot.rfid_unknown_code;
    const parts = [];
    const name = (slot.name || "").trim();
    if (name && name.toLowerCase() !== (slot.material || "").toLowerCase()) parts.push(name);
    else if (slot.brand) parts.push(slot.brand);
    if (isNum(slot.target_temp)) parts.push(`${slot.target_temp} °C`);
    if (parts.length) return parts.join(" · ");
    if (slot.external) return this._t("manual_rfid");
    return slot.present ? this._t("assign") : this._t("no_filament");
  }

  _rfidManaged(slot) {
    return !!slot.rfid_active || (slot.present && slot.source === "rfid");
  }

  _sourceLabel(slot) {
    if (slot.rfid_unknown_code) return this._t("src_rfid_unknown");
    if (this._rfidManaged(slot)) return this._t("src_rfid");
    if (slot.source === "spoolman") return this._t("src_spoolman");
    if (slot.source === "library" || slot.filament_id) return this._t("src_library");
    return this._t("src_manual");
  }

  _hasProfile(slot) {
    return !!(slot.material || slot.filament_id || slot.rfid_unknown_code || this._rfidManaged(slot));
  }

  _settingsShort(slot) {
    const parts = [];
    if (slot.pressure_advance !== null && slot.pressure_advance !== undefined) {
      parts.push(`PA ${Number(slot.pressure_advance).toFixed(3)}`);
    }
    if (slot.max_flow !== null && slot.max_flow !== undefined) parts.push(`${Number(slot.max_flow)} mm³/s`);
    return parts.join(" · ");
  }

  _sections(box) {
    const physical = this._slots(box).filter((s) => !s.external);
    const sections = [];
    if (Array.isArray(box.boxes) && box.boxes.length) {
      for (const unit of box.boxes) {
        sections.push({
          key: `box-${unit.address}`,
          title: this._t("box", { n: unit.address }),
          external: false,
          online: unit.online,
          temp_c: unit.temp_c,
          humidity_pct: unit.humidity_pct,
          slots: physical.filter((s) => (unit.slots || []).includes(s.index)),
        });
      }
    } else {
      const numbers = [...new Set(physical.map((s) => Math.floor(s.index / SLOTS_PER_BOX) + 1))];
      for (const n of numbers) {
        sections.push({
          key: `box-${n}`,
          title: this._t("box", { n }),
          external: false,
          online: true,
          temp_c: numbers.length === 1 ? box.temp_c : null,
          humidity_pct: numbers.length === 1 ? box.humidity_pct : null,
          slots: physical.filter((s) => Math.floor(s.index / SLOTS_PER_BOX) + 1 === n),
        });
      }
    }
    const external = box.slots.find((s) => s.external);
    if (external && sections.length === 1) {
      sections[0].slots = [...sections[0].slots, external];
    } else if (external) {
      sections.push({
        key: "external", title: this._t("external_spool"), external: true, online: true, slots: [external],
      });
    }
    return sections;
  }

  _status(box) {
    const liveK2Pro = box.driver_ready && box.data_ready && box.status_code === 0
      && (box.state_code === null || box.state_code === undefined);
    let state = box.state;
    if (liveK2Pro) {
      if (box.tracking_active) state = this._t("state_active");
      else if (box.loaded_slot >= 0 || box.filament_detected) state = this._t("state_loaded");
      else state = this._t("state_idle");
    }
    let color = "success";
    if (!box.driver_ready || !box.data_ready || box.status_code !== 0) color = "error";
    else if (box.state === "NO_RESPONSE" && !liveK2Pro) color = "warning";
    return { text: `${box.status} · ${state}`, color };
  }

  _pathColor(box) {
    const op = box.operation;
    const slot = box.slots.find((s) => s.loaded)
      || (op?.active ? box.slots.find((s) => s.index === op.slot) : null);
    return slot && slot.present ? slotColor(slot) : "#4caf50";
  }

  _pathSteps(box) {
    const path = box.load_path;
    const op = box.operation;
    const index = path.source_slot ?? (path.loaded_slot >= 0 ? path.loaded_slot : null)
      ?? (op?.active && op.kind === "load" ? op.slot : null);
    const slot = index === null || index === undefined ? null : box.slots.find((s) => s.index === index) || null;
    const encoderOn = !!path.encoder?.active && isNum(path.encoder?.position_mm);
    const bufferState = path.buffer?.state_code ?? null;
    const bufferText = bufferState === null ? "--"
      : ([0, 1, 2, 3].includes(bufferState) ? this._t(`buffer_${bufferState}`) : this._t("buffer_n", { n: bufferState }));
    const sensor = this._live?.filament_sensor;
    const detected = typeof sensor?.filament_detected === "boolean" ? sensor.filament_detected : !!path.printhead_sensor?.detected;
    const headError = path.printhead_sensor?.error || null;
    const temp = this._live?.extruder?.temperature;
    const target = this._live?.extruder?.target;
    const hotend = isNum(temp) ? `${temp.toFixed(0)}${target ? ` / ${target.toFixed(0)}` : ""} °C` : "";
    return [
      {
        key: "slot", label: this._t("path_slot"),
        value: slot ? this._slotShort(slot, box) : "--",
        sub: slot ? this._slotPrimary(slot) : "",
        hint: slot ? this._slotLabel(slot) : this._t("no_slot_feeds"),
        on: !!slot, error: false, color: slot ? slotColor(slot) : null,
      },
      {
        key: "encoder", label: this._t("path_encoder"), icon: "RotateRight",
        value: encoderOn ? `${path.encoder.position_mm.toFixed(1)} mm` : "--",
        hint: this._t("encoder_hint"), on: encoderOn, error: false,
      },
      {
        key: "buffer", label: this._t("path_buffer"), icon: "ArrowCollapseHorizontal", value: bufferText,
        hint: this._t("buffer_hint", { state: bufferState ?? "--", status: path.buffer?.status_code ?? "--" }),
        on: bufferState === 0 || bufferState === 1,
        error: bufferState === 3 || (path.buffer?.status_code ?? 0) !== 0,
      },
      {
        key: "printhead", label: this._t("path_printhead"), icon: "Printer3dNozzle",
        value: headError ? this._t("head_error") : detected ? this._t("head_on") : this._t("head_off"),
        sub: hotend, hint: headError || this._t("head_hint"), on: detected, error: !!headError,
      },
    ];
  }

  _pathSegments(box, steps) {
    const [slot, encoder, buffer, head] = steps;
    let reach = -1;
    if (slot.on) reach = 0;
    if (encoder.on || buffer.on) reach = 2;
    if (head.on) reach = 3;
    const segments = [0, 1, 2].map((i) => (reach >= i + 1 ? "full" : "empty"));
    const op = box.operation;
    if (!op?.active || !op.stage) return segments;
    const mark = (indices, state) => {
      for (const i of indices) {
        if (state === "filling" && segments[i] === "full") continue;
        segments[i] = state;
      }
    };
    switch (op.stage) {
      case "feeding_to_buffer": mark([0, 1], "filling"); break;
      case "feeding_to_printhead": segments[0] = segments[1] = "full"; mark([2], "filling"); break;
      case "seating": return ["full", "full", "full"];
      case "retracting_from_printhead": segments[0] = segments[1] = "full"; segments[2] = "draining"; break;
      case "retracting_to_cfs":
        segments[2] = head.on ? "draining" : "empty";
        segments[0] = segments[1] = "draining";
        break;
      case "verifying": return op.kind === "unload" ? ["empty", "empty", "empty"] : ["full", "full", "full"];
      default: break;
    }
    return segments;
  }

  _busyStage(box) {
    const op = box.operation;
    if (!op?.active || !op.stage) return null;
    if (op.stage === "verifying") return op.kind === "unload" ? "slot" : "printhead";
    return STAGE_TARGET[op.stage] || null;
  }

  _operationText(box) {
    const op = box.operation;
    if (!op) return "";
    if (op.active && op.kind) {
      const verb = op.kind === "load" ? this._t("loading") : this._t("unloading");
      const where = op.slot === null || op.slot === undefined ? "" : ` ${this._slotShort(this._slotByIndex(box, op.slot), box)}`;
      const stage = op.stage ? ` · ${this._t(`stage_${op.stage}`)}` : "";
      return `${verb}${where}${stage}`;
    }
    if (op.change_step && op.change_target !== null && op.change_target !== undefined) {
      return `${this._t("changing_to", { slot: this._slotShort(this._slotByIndex(box, op.change_target), box) })} · ${op.change_step}`;
    }
    return "";
  }

  // ------------------------------------------------------------- actions

  _canAct(box) {
    return !!box && box.print_mapping_enabled !== false && !!box.driver_ready && this._online;
  }

  _canUnload(box) {
    return this._canAct(box) && !this._printing && (box.loaded_slot >= 0 || !!box.filament_detected);
  }

  _canSelect(box, slot) {
    return this._canAct(box) && slot.present && !slot.loaded && !slot.external && !this._printing;
  }

  _canReread(box, slot) {
    return this._canAct(box) && !this._printing && !slot.external && slot.present && !slot.loaded;
  }

  _onClick(event) {
    const target = event.target.closest("[data-action]");
    const inMenu = event.target.closest(".menu, .menu-btn");
    if (!inMenu && this._menuOpen) {
      this._menuOpen = false;
      if (!target) { this._render(); return; }
    }
    if (!target || target.disabled) return;
    const box = this._box;
    const action = target.dataset.action;
    const slotIndex = Number(target.dataset.slot);
    const slot = box ? box.slots.find((s) => s.index === slotIndex) : null;

    switch (action) {
      case "menu":
        this._menuOpen = !this._menuOpen;
        this._render();
        break;
      case "setting": {
        const setting = SETTINGS.find((s) => s.key === target.dataset.key);
        if (!setting || !box) return;
        this._call("set_setting", { setting: setting.key, enabled: !box[setting.key] },
          `${setting.command} ENABLE=${box[setting.key] ? 0 : 1}`, `setting_${setting.key}`);
        break;
      }
      case "unload":
        if (!this._canUnload(box)) return;
        this._ask(this._t("confirm_unload"), "unload", {}, "BOX_UNLOAD", "unload");
        break;
      case "scan":
        if (!this._canAct(box) || this._printing) return;
        this._ask(this._t("confirm_scan"), "rfid_scan", {}, "BOX_RFID_SCAN", "scan");
        break;
      case "load":
        if (!slot || !this._canSelect(box, slot)) return;
        this._ask(
          this._t("confirm_load", { slot: this._slotLabel(slot), name: (slot.name || slot.material || "?").trim() }),
          "load_slot", { slot: slot.index }, `BOX_SELECT_SLOT SLOT=${slot.index}`, `load_${slot.index}`,
        );
        break;
      case "reread":
        if (!slot || !this._canReread(box, slot)) return;
        this._call("rfid_read_slot", { slot: slot.index }, `_BOX_RFID_READ_SLOT SLOT=${slot.index}`, `reread_${slot.index}`);
        break;
      case "recover":
        if (box?.recovery?.retry_command) this._call("recover", {}, box.recovery.retry_command, "recover");
        break;
      case "confirm-yes": {
        const pending = this._confirmAction;
        this._confirmAction = null;
        if (pending) this._call(pending.service, pending.data, pending.gcode, pending.key);
        else this._render();
        break;
      }
      case "edit":
        if (slot && !this._editLocked(box, slot)) this._openDialog(slot, "edit");
        break;
      case "rfid":
        if (slot && !this._printing) this._openDialog(slot, "rfid");
        break;
      case "dlg-close":
        this._dlg?.close();
        break;
      case "dlg-tab":
        if (this._edit) { this._edit.tab = target.dataset.tab; this._renderDialog(); }
        break;
      case "dlg-pick":
        this._pickProfile(target.dataset.id);
        break;
      case "dlg-same-color":
        if (this._edit && target.dataset.color) { this._edit.color = target.dataset.color; this._renderDialog(); }
        break;
      case "dlg-save":
        this._saveDialog();
        break;
      case "dlg-clear":
        this._clearDialogSlot();
        break;
      case "dlg-reread": {
        const s = this._edit && box?.slots.find((x) => x.index === this._edit.index);
        if (s && this._canReread(box, s)) {
          this._call("rfid_read_slot", { slot: s.index }, `_BOX_RFID_READ_SLOT SLOT=${s.index}`, `reread_${s.index}`);
          this._dlg.close();
        }
        break;
      }
      case "confirm-no":
        this._confirmAction = null;
        this._render();
        break;
      default:
        break;
    }
  }

  _ask(text, service, data, gcode, key) {
    if (!this._config.confirm) { this._call(service, data, gcode, key); return; }
    this._confirmAction = { text, service, data, gcode, key };
    this._render();
  }

  /** Run a k2_openhost action; gcode is only the label shown to the user. */
  async _call(service, data, gcode, key) {
    if (!this._hass || !this._online) return;
    const entryId = this._config.entry_id || this._live?.entry_id;
    this._busy[key] = Date.now();
    this._render();
    try {
      await this._hass.callService(DOMAIN, service, { ...(entryId ? { entry_id: entryId } : {}), ...data });
      this._showToast(this._t("sent", { cmd: gcode }));
    } catch (err) {
      this._showToast(this._t("failed", { err: err?.message || err }), true);
    }
    // Long commands run in the background; the live status shows their progress.
    setTimeout(() => { delete this._busy[key]; this._render(); }, 6500);
  }

  _showToast(text, error = false) {
    this._toast = { text, error };
    this._render();
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this._toast = null; this._render(); }, 3500);
  }

  // -------------------------------------------------------------- render

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const box = this._hass ? this._box : null;
    const title = esc(this._config.title || this._t("title"));
    let body;
    if (!box) {
      const reason = this._error ? this._t(this._error)
        : (this._live && !this._online ? this._t("not_connected") : this._t("loading_status"));
      body = `<div class="notice">${icon("AlertCircleOutline")} ${esc(this._t("unavailable", { reason }))}</div>`;
    } else {
      body = this._renderBody(box);
    }
    // The dialog lives outside the re-rendered card, so a status update does
    // not wipe what is being typed into it.
    if (!this._main) {
      this.shadowRoot.innerHTML = `<style>${STYLE}</style><div class="main"></div><dialog class="dlg"></dialog>`;
      this._main = this.shadowRoot.querySelector(".main");
      this._dlg = this.shadowRoot.querySelector(".dlg");
      this._dlg.addEventListener("close", () => { this._edit = null; this._dlg.innerHTML = ""; });
      this._dlg.addEventListener("click", (event) => { if (event.target === this._dlg) this._dlg.close(); });
    }
    this._main.innerHTML = `
      <ha-card>
        <div class="wrap">
          <header class="head">
            ${icon("PackageVariantClosed", "head-icon")}
            <span class="head-title">${title}</span>
            ${box ? this._renderHeaderButtons(box) : ""}
          </header>
          ${body}
          ${this._toast ? `<div class="toast ${this._toast.error ? "toast--error" : ""}" role="status">${esc(this._toast.text)}</div>` : ""}
        </div>
        ${this._confirmAction ? this._renderConfirm() : ""}
      </ha-card>`;
  }

  _btn({ action, iconName, title, disabled = false, busy = false, extra = "", cls = "" }) {
    return `<button class="icon-btn ${cls} ${busy ? "busy" : ""}" data-action="${action}" ${extra}
      title="${esc(title)}" aria-label="${esc(title)}" ${disabled ? "disabled" : ""}>${icon(iconName)}</button>`;
  }

  _renderHeaderButtons(box) {
    const canScan = this._canAct(box) && !this._printing;
    const visible = SETTINGS.filter((s) => s.key in box);
    const menu = this._menuOpen ? `<div class="menu" role="menu">
        ${visible.map((s) => `<button class="menu-item" role="menuitemcheckbox" aria-checked="${box[s.key] ? "true" : "false"}"
            data-action="setting" data-key="${s.key}" ${this._canAct(box) ? "" : "disabled"}>
            ${icon(s.icon)}<span>${esc(this._t(`set_${s.key}`))}</span>
            <span class="switch ${box[s.key] ? "switch--on" : ""} ${this._busy[`setting_${s.key}`] ? "busy" : ""}"></span>
          </button>`).join("")}
        <div class="menu-version">${esc(this._versionText(box))} · card v${CARD_VERSION}</div>
      </div>` : "";
    return `<span class="head-actions">
        ${this._btn({ action: "scan", iconName: "NfcSearchVariant", title: canScan ? this._t("scan_all") : this._t("while_printing"), disabled: !canScan, busy: !!this._busy.scan })}
        ${this._btn({ action: "unload", iconName: "Eject", title: this._canUnload(box) ? this._t("unload") : (this._printing ? this._t("while_printing") : this._t("unload")), disabled: !this._canUnload(box), busy: !!this._busy.unload })}
        <span class="menu-anchor">
          ${this._btn({ action: "menu", iconName: "Cog", title: this._t("settings"), cls: "menu-btn", extra: `aria-expanded="${this._menuOpen}"` })}
          ${menu}
        </span>
      </span>`;
  }

  _versionText(box) {
    const parts = [`API v${box.api_version ?? "?"}`];
    if (box.filament_inventory_version) parts.push(`inventory v${box.filament_inventory_version}`);
    if (box.print_mapping_version) parts.push(`mapping v${box.print_mapping_version}`);
    return parts.join(" · ");
  }

  _renderBody(box) {
    const status = this._status(box);
    const loaded = box.slots.find((s) => s.loaded);
    const clog = box.load_path.clog_detection || {};
    const clogColor = clog.triggered ? "error" : (clog.state === "active" || clog.state === "armed") ? "success" : "";
    const clogText = clog.state ? this._t(`clog_${clog.state}`) : "--";
    const warnings = (box.mapping_warnings || []).map((w) => this._warningText(box, w));
    const parts = [];
    parts.push(`<div class="chips">
        <span class="chip chip--${status.color}">${icon(status.color === "success" ? "CheckCircle" : "AlertCircleOutline")}${esc(status.text)}</span>
        ${box.print_mapping_enabled === false ? `<span class="chip chip--warning">${esc(this._t("read_only"))}</span>` : ""}
        ${loaded ? `<span class="chip chip--primary" title="${esc(this._slotLabel(loaded))}">${icon("Printer3dNozzle")}${esc(this._slotShort(loaded, box))}</span>` : ""}
        <span class="chip ${clogColor ? `chip--${clogColor}` : ""}" title="${esc(`${this._t("clog")} · ${this._t("clog_events", { n: clog.event_count ?? 0 })}`)}">${icon("AlertCircleOutline")}${esc(this._t("clog"))}: ${esc(clogText)}</span>
      </div>`);
    if (!this._online) parts.push(`<div class="alert alert--warning">${esc(this._t("no_device"))}</div>`);
    if (warnings.length) {
      parts.push(`<div class="alert alert--warning"><strong>${esc(this._t("mapping_warnings"))}</strong>${warnings.map((w) => `<div>${esc(w)}</div>`).join("")}</div>`);
    }
    if (box.recovery?.blocked) {
      parts.push(`<div class="alert alert--warning">${icon("Alert")} ${esc(this._t("recovery"))}: ${esc(box.recovery.reason || box.recovery.step || "")}
        ${box.recovery.retry_command ? `<button class="text-btn" data-action="recover">${esc(box.recovery.retry_command)}</button>` : ""}</div>`);
    }
    parts.push(this._renderPath(box));
    const sections = this._sections(box);
    parts.push(`<div class="units ${sections.length > 2 ? "units--multi" : ""}">${sections.map((s) => this._renderSection(box, s)).join("")}</div>`);
    parts.push(this._renderRunout(box));
    if (this._config.mainsail_url) {
      parts.push(`<a class="mainsail-link" href="${esc(this._config.mainsail_url)}" target="_blank" rel="noopener">${icon("OpenInNew")}${esc(this._t("mainsail"))}</a>`);
    }
    return parts.join("");
  }

  /** Same wording as cfsMappingWarningText in mainsail-k2openhost. */
  _warningText(box, w) {
    const vars = {
      tool: `T${w.tool}`,
      slot: this._slotLabel(this._slotByIndex(box, w.slot)),
      need: (w.needed_m ?? 0).toFixed(1),
      left: (w.remaining_m ?? 0).toFixed(1),
      swap: w.includes_swap ? this._t("warn_swap") : "",
      est: w.estimated ? this._t("warn_est") : "",
      hum: w.humidity_pct ?? "?",
      lim: w.limit_pct ?? "?",
      tmat: w.tool_material || "?",
      smat: w.slot_material || "?",
    };
    const key = { low_filament_live: "warn_low_live", low_filament: "warn_low", humidity: "warn_humidity",
      material_variant: "warn_variant" }[w.kind] || "warn_other";
    return this._t(key, vars);
  }

  _renderPath(box) {
    const steps = this._pathSteps(box);
    const segments = this._pathSegments(box, steps);
    const busy = this._busyStage(box);
    const pathColor = this._pathColor(box);
    const opText = this._operationText(box);
    const unit = this._sections(box).filter((s) => !s.external);
    const feeding = unit.find((s) => s.slots.some((slot) => slot.loaded)) || unit[0];
    const spools = [0, 1, 2, 3].map((local) => {
      const slot = (feeding?.slots || []).find((s) => !s.external && s.index % SLOTS_PER_BOX === local);
      return { present: !!slot?.present, color: slot ? slotColor(slot) : "#757575", active: !!slot?.loaded };
    });
    const cfsSvg = `<svg class="path-cfs" viewBox="0 0 52 36" role="img" aria-label="CFS">
        <rect class="cfs-body" x="1" y="5" width="50" height="30" rx="5"/>
        <rect class="cfs-lid" x="1" y="1" width="50" height="7" rx="3"/>
        ${spools.map((sp, i) => `<circle class="cfs-spool ${sp.present ? "" : "cfs-spool--empty"} ${sp.active ? "cfs-spool--active" : ""}"
            cx="${8.5 + i * 11.7}" cy="21" r="4.9" fill="${sp.present ? sp.color : "none"}"/>
          <circle class="cfs-hub" cx="${8.5 + i * 11.7}" cy="21" r="1.4"/>`).join("")}
      </svg>`;
    const html = steps.map((step, index) => {
      const cls = [`step--${step.key}`, step.on ? "step--on" : "", step.error ? "step--error" : "", busy === step.key ? "step--busy" : ""].join(" ");
      const iconHtml = step.key === "slot" ? cfsSvg : icon(step.icon, step.key === "printhead" ? "icon--lg" : "");
      const dot = step.color ? `<span class="dot" style="--slot-color:${step.color};--slot-outline:${colorOutline(step.color)}"></span>` : "";
      const link = index < steps.length - 1
        ? `<div class="link"><span class="tube tube--${segments[index]}"><span class="filament"></span></span></div>` : "";
      return `<div class="step ${cls}" title="${esc(step.hint)}">
          <div class="step-icon">${iconHtml}</div>
          <div class="step-body">
            <div class="step-label">${esc(step.label)}</div>
            <div class="step-value">${dot}<span class="step-text">${esc(step.value)}</span></div>
            ${step.sub ? `<div class="step-sub">${esc(step.sub)}</div>` : ""}
          </div>
        </div>${link}`;
    }).join("");
    return `<section class="path" style="--path-color:${pathColor};--path-outline:${colorOutline(pathColor)}">
        ${opText ? `<div class="operation" role="status"><span class="spinner"></span>${esc(opText)}</div>` : ""}
        <div class="steps">${html}</div>
      </section>`;
  }

  _renderSection(box, section) {
    const env = section.external ? "" : `<span class="unit-env">
        <span>${icon("Thermometer")}${isNum(section.temp_c) ? `${section.temp_c.toFixed(0)} °C` : "-- °C"}</span>
        <span>${icon("WaterPercent")}${isNum(section.humidity_pct) ? `${section.humidity_pct.toFixed(0)}%` : "--%"}</span>
      </span>`;
    return `<section class="unit ${section.online ? "" : "unit--offline"}">
        <header class="unit-head">
          <span class="unit-title">${esc(section.title)}</span>
          ${section.online ? "" : `<span class="chip chip--error chip--xs">${esc(this._t("offline"))}</span>`}
          ${env}
        </header>
        <div class="grid">${section.slots.map((slot) => this._renderTile(box, slot)).join("")}</div>
      </section>`;
  }

  _renderTile(box, slot) {
    const color = slotColor(slot);
    const outline = colorOutline(color);
    const percent = isNum(slot.rfid_percent) ? Math.max(0, Math.min(100, slot.rfid_percent)) : null;
    let ring = "";
    if (slot.present) {
      ring = percent === null ? `background:${color}`
        : `background:conic-gradient(${color} 0deg ${percent * 3.6}deg, rgba(128,128,128,0.28) ${percent * 3.6}deg 360deg)`;
    }
    const remaining = isNum(slot.rfid_remaining_m)
      ? this._t("left_m", { m: slot.rfid_remaining_m.toFixed(slot.rfid_remaining_m < 10 ? 1 : 0) }) : "";
    // Source, PA, flow and metres left share one line; the tooltip has it all.
    const details = [this._hasProfile(slot) ? this._sourceLabel(slot) : "",
      slot.present ? this._settingsShort(slot) : "", remaining].filter(Boolean).join(" · ");
    const tooltip = [this._slotLabel(slot), this._slotPrimary(slot), this._slotSecondary(slot), details]
      .filter(Boolean).join("\n");
    const cls = [slot.loaded ? "tile--loaded" : "", !slot.present ? "tile--empty" : "", slot.rfid_unknown_code ? "tile--warning" : ""].join(" ");
    const canLoad = this._canSelect(box, slot);
    const canReread = this._canReread(box, slot);
    const loadTitle = this._printing ? this._t("while_printing") : this._t("load_slot", { slot: this._slotLabel(slot) });
    const rereadTitle = slot.loaded ? this._t("reread_loaded") : (this._printing ? this._t("while_printing") : this._t("reread_rfid"));
    const actions = slot.external ? `<span class="tile-actions">${this._slotEditButtons(box, slot)}</span>` : `<span class="tile-actions">
        ${this._btn({ action: "load", iconName: "Play", title: loadTitle, disabled: !canLoad, busy: !!this._busy[`load_${slot.index}`], extra: `data-slot="${slot.index}"`, cls: "icon-btn--sm" })}
        ${this._slotEditButtons(box, slot)}
        ${slot.present ? this._btn({ action: "reread", iconName: "Refresh", title: rereadTitle, disabled: !canReread, busy: !!this._busy[`reread_${slot.index}`], extra: `data-slot="${slot.index}"`, cls: "icon-btn--sm" }) : ""}
      </span>`;
    return `<article class="tile ${cls}" style="--slot-color:${color};--slot-outline:${outline}" title="${esc(tooltip)}">
        <div class="tile-head">
          <span class="badge">${slot.external ? "EXT" : (slot.index % SLOTS_PER_BOX) + 1}</span>
          ${slot.loaded ? `<span class="tile-active" title="${esc(this._t("in_use"))}">${icon("Printer3dNozzle")}</span>` : ""}
          ${actions}
        </div>
        <div class="tile-body">
          <div class="spool">
            <div class="spool-ring" style="${ring}"></div>
            <div class="spool-hole">${percent !== null ? `<span class="spool-percent">${percent.toFixed(0)}%</span>` : (slot.present ? `<span class="spool-core"></span>` : "")}</div>
          </div>
          <div class="tile-text">
            <div class="tile-material">${esc(this._slotPrimary(slot))}</div>
            <div class="tile-meta">${esc(this._slotSecondary(slot))}</div>
            ${details ? `<div class="tile-details">${esc(details)}</div>` : ""}
          </div>
        </div>
      </article>`;
  }

  _renderRunout(box) {
    const sequence = (box.runout?.sequence || []).map((i) => box.slots.find((s) => s.index === i)).filter(Boolean);
    const groups = (box.runout_groups || []).map((g) => {
      const color = groupColor(g.color);
      return {
        key: `${g.material}-${g.color}`,
        material: g.material,
        color,
        outline: colorOutline(color),
        strategy: this._t(`strategy_${g.strategy || "slot_order"}`),
        steps: (g.detail || []).map((item) => ({
          index: item.slot,
          label: this._slotShort(this._slotByIndex(box, item.slot), box),
          title: this._slotLabel(this._slotByIndex(box, item.slot)),
          percent: item.percent,
          loaded: !!box.slots.find((s) => s.index === item.slot)?.loaded,
        })),
      };
    });
    if (!box.runout_swap_enabled || (!sequence.length && !groups.length)) return "";
    const seqIdx = sequence.map((s) => s.index);
    const activeKey = seqIdx.length
      ? groups.find((g) => seqIdx.every((i) => g.steps.some((st) => st.index === i)))?.key || null : null;
    const chain = (items) => items.map((st, i) => `<span class="run-step ${st.loaded ? "run-step--loaded" : ""}" title="${esc(st.title)}"
        style="--slot-color:${st.color};--slot-outline:${st.outline}">
        <span class="run-dot"></span>${esc(st.label)}
        ${isNum(st.percent) ? `<span class="run-percent">${formatPercent(st.percent)}</span>` : ""}
        ${st.loaded ? `<span class="run-inuse">${esc(this._t("in_use_short"))}</span>` : ""}
      </span>${i < items.length - 1 ? icon("ArrowRightThin", "run-arrow") : ""}`).join("");
    let html = "";
    if (sequence.length && !activeKey) {
      html += `<div class="run-group run-group--active run-group--sequence">
          <div class="run-group-head"><span class="run-group-name">${esc(this._t("active_sequence"))}</span>
          ${box.runout?.strategy === "lowest_remaining_first" ? `<span class="run-note">${esc(this._t("lowest_first"))}</span>` : ""}</div>
          <div class="run-chain">${chain(sequence.map((s) => ({
            label: this._slotShort(s, box), title: this._slotLabel(s), percent: s.rfid_percent, loaded: s.loaded,
            color: slotColor(s), outline: colorOutline(slotColor(s)),
          })))}</div>
        </div>`;
    }
    html += groups.map((g) => `<div class="run-group ${g.key === activeKey ? "run-group--active" : ""}"
        style="--group-color:${g.color};--slot-outline:${g.outline}">
        <div class="run-group-head">
          <span class="run-swatch"></span><span class="run-group-name">${esc(g.material)}</span>
          ${g.key === activeKey ? `<span class="run-inuse">${esc(this._t("active"))}</span>` : ""}
          <span class="run-note">${g.steps.length} ${esc(this._t("spools"))} · ${esc(g.strategy)}</span>
        </div>
        <div class="run-chain">${chain(g.steps.map((st) => ({ ...st, color: g.color, outline: g.outline })))}</div>
      </div>`).join("");
    return `<section class="runout">
        <header class="runout-head">${icon("SwapHorizontal", "icon--primary")}<span class="runout-title">${esc(this._t("runout_swap"))}</span>
          <span class="runout-state">${esc(this._t("auto"))}</span></header>
        ${html}
      </section>`;
  }

  // ------------------------------------------------- slot filament dialog
  // Port of CfsSlotFilamentDialog.vue: library profile + colour, or a manual
  // profile, or the read-only RFID sheet for a tagged slot.

  /** Library from k2_openhost/library, user profiles first (null until loaded). */
  _library() {
    return Array.isArray(this._library_) ? this._library_ : null;
  }

  async _loadLibrary(refresh = false) {
    if (!this._hass?.connection || this._libraryLoading) return;
    const hadLibrary = !!this._library();
    this._libraryLoading = true;
    this._libraryError = null;
    try {
      const message = { type: `${DOMAIN}/library`, refresh };
      const entryId = this._config.entry_id || this._live?.entry_id;
      if (entryId) message.entry_id = entryId;
      const result = await this._hass.connection.sendMessagePromise(message);
      this._library_ = (result?.filaments || []).filter((f) => f && f.id);
    } catch (err) {
      this._libraryError = err?.message || String(err);
    } finally {
      this._libraryLoading = false;
    }
    // The first load sets the dialog up again so the slot is matched against
    // the library; a refresh only redraws the list, keeping what was picked.
    if (this._edit && this._dlg?.open && hadLibrary) {
      this._renderDialogList();
    } else if (this._edit && this._dlg?.open) {
      const slot = this._dialogSlot();
      if (slot) this._openDialog(slot, this._edit.mode, false);
    }
  }

  /** During a print only the slots it uses are locked (cfsSlotInvolvedInPrint). */
  _involvedInPrint(box, slot) {
    if (slot.loaded) return true;
    const runout = box.runout;
    if (!runout) return false;
    return runout.loaded_slot === slot.index || (runout.chain || []).includes(slot.index);
  }

  _editLocked(box, slot) {
    if (!box || !this._online || box.print_mapping_enabled === false) return true;
    return this._printing && (slot.external || this._involvedInPrint(box, slot));
  }

  _slotEditButtons(box, slot) {
    const managed = this._rfidManaged(slot);
    let html = "";
    if (slot.rfid_unknown_code) {
      html += this._btn({ action: "rfid", iconName: "NfcVariant", title: this._printing ? this._t("while_printing") : this._t("rfid_unknown"),
        disabled: this._printing, extra: `data-slot="${slot.index}"`, cls: "icon-btn--sm icon-btn--warning" });
    } else if (managed) {
      html += this._btn({ action: "rfid", iconName: "Nfc", title: this._printing ? this._t("while_printing") : this._t("rfid_info"),
        disabled: this._printing, extra: `data-slot="${slot.index}"`, cls: "icon-btn--sm" });
    }
    if (slot.external || (!slot.rfid_unknown_code && !managed)) {
      const locked = this._editLocked(box, slot);
      html += this._btn({ action: "edit", iconName: "Pencil", title: locked && this._printing ? this._t("edit_locked") : this._t("edit_slot"),
        disabled: locked, extra: `data-slot="${slot.index}"`, cls: "icon-btn--sm" });
    }
    return html;
  }

  _validColor(value) {
    const text = String(value || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
    if (/^[0-9a-f]{6}$/i.test(text)) return `#${text.toUpperCase()}`;
    return null;
  }

  _matchProfile(slot, library) {
    if (!library) return null;
    if (slot.filament_id) {
      const byId = library.find((f) => f.id === slot.filament_id);
      if (byId) return byId;
    }
    const candidates = library.filter((f) => (!slot.brand || f.brand === slot.brand)
      && (!slot.material || f.material === slot.material) && (!slot.name || f.name === slot.name));
    return candidates.length === 1 ? candidates[0] : null;
  }

  _openDialog(slot, mode, load = true) {
    if (!this._dlg) return;
    // The library is read when a dialog opens (box.filaments is ~43 kB).
    if (load) this._loadLibrary();
    const library = this._library();
    const match = this._matchProfile(slot, library);
    const color = this._validColor(slot.color) || this._validColor(match?.color) || "#808080";
    this._edit = {
      index: slot.index,
      mode,
      tab: slot.source === "manual" && slot.material && !slot.filament_id ? "manual" : "library",
      brand: match?.brand || slot.brand || "",
      material: match?.material || slot.material || "",
      search: "",
      selectedId: match?.id || null,
      color,
      m_material: slot.material || "",
      m_color: color,
      m_temp: isNum(slot.target_temp) ? String(slot.target_temp) : "",
      m_brand: slot.brand || "",
      m_name: slot.name || "",
    };
    // Filters that would hide the current profile start open.
    if (this._edit.brand && library && !library.some((f) => f.brand === this._edit.brand)) this._edit.brand = "";
    if (this._edit.material && library && !library.some((f) => f.material === this._edit.material)) this._edit.material = "";
    this._renderDialog();
    if (!this._dlg.open) this._dlg.showModal();
  }

  _dialogSlot() {
    const box = this._box;
    return box && this._edit ? box.slots.find((s) => s.index === this._edit.index) || null : null;
  }

  _matchingProfiles(library) {
    const e = this._edit;
    const needle = e.search.trim().toLowerCase();
    return (library || []).filter((f) => {
      if (e.brand && f.brand !== e.brand) return false;
      if (e.material && f.material !== e.material) return false;
      if (needle && !`${f.name} ${f.brand} ${f.material} ${f.id}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }

  _runoutMatch(box, slot, material, color) {
    if (slot.external) return null;
    const sourceIndex = box.runout?.loaded_slot;
    const source = box.slots.find((s) => s.index === sourceIndex && !s.external);
    const mat = (material || "").trim();
    if (!source || source.index === slot.index || !(source.material || "").trim() || !mat) return null;
    const label = this._slotLabel(source);
    if ((source.material || "").trim() !== mat) return { state: "material", text: this._t("runout_material", { slot: label, material: source.material }) };
    if ((source.color || "").trim().toUpperCase() !== (color || "").trim().toUpperCase()) {
      return { state: "color", color: this._validColor(source.color), text: this._t("runout_color", { slot: label, color: source.color }) };
    }
    return { state: "joins", text: this._t("runout_joins", { slot: label }) };
  }

  _onInput(event, isChange = false) {
    const field = event.target?.dataset?.field;
    if (!field || !this._edit) return;
    const e = this._edit;
    const value = event.target.value;
    switch (field) {
      case "brand":
        e.brand = value;
        if (e.selectedId && e.brand && this._library()?.find((f) => f.id === e.selectedId)?.brand !== e.brand) e.selectedId = null;
        this._renderDialog();
        break;
      case "material":
        e.material = value;
        if (e.selectedId && e.material && this._library()?.find((f) => f.id === e.selectedId)?.material !== e.material) e.selectedId = null;
        this._renderDialog();
        break;
      case "search":
        e.search = value;
        this._renderDialogList();
        break;
      case "color":
      case "m_color": {
        const key = field;
        e[key] = this._validColor(value) || e[key];
        const hex = this.shadowRoot.querySelector(`[data-field="${key}_hex"]`);
        if (hex) hex.value = e[key];
        this._renderDialogStatus();
        break;
      }
      case "color_hex":
      case "m_color_hex": {
        const key = field.replace("_hex", "");
        const color = this._validColor(value);
        if (color) {
          e[key] = color;
          const picker = this.shadowRoot.querySelector(`[data-field="${key}"]`);
          if (picker) picker.value = color.toLowerCase();
        }
        if (isChange) event.target.value = e[key];
        this._renderDialogStatus();
        break;
      }
      default:
        e[field] = value;
        this._renderDialogStatus();
        break;
    }
  }

  _pickProfile(id) {
    const library = this._library();
    const profile = library?.find((f) => f.id === id);
    if (!profile || !this._edit) return;
    const slot = this._dialogSlot();
    this._edit.selectedId = id;
    this._edit.brand = profile.brand || "";
    this._edit.material = profile.material || "";
    if (!(slot && this._validColor(slot.color)) && this._validColor(profile.color)) this._edit.color = this._validColor(profile.color);
    this._renderDialog();
  }

  _manualValid() {
    const e = this._edit;
    if (!e.m_material.trim() || !this._validColor(e.m_color)) return false;
    if (e.m_temp.trim() === "") return true;
    const temp = Number(e.m_temp);
    return Number.isInteger(temp) && temp >= 170 && temp <= 350;
  }

  _canSaveDialog() {
    if (!this._edit || this._edit.mode !== "edit") return false;
    const box = this._box;
    const slot = this._dialogSlot();
    if (!box || !slot || this._editLocked(box, slot)) return false;
    if (this._edit.tab === "library") return !!this._edit.selectedId && !!this._validColor(this._edit.color);
    return this._manualValid();
  }

  _saveDialog() {
    if (!this._canSaveDialog()) return;
    const e = this._edit;
    if (e.tab === "library") {
      const color = this._validColor(e.color);
      this._call("assign_slot", { slot: e.index, filament_id: e.selectedId, color },
        `_BOX_SLOT_ASSIGN SLOT=${e.index} FILAMENT_ID=${e.selectedId}`, `edit_${e.index}`);
    } else {
      const data = {
        slot: e.index,
        material: e.m_material.trim().toUpperCase(),
        color: this._validColor(e.m_color),
        brand: e.m_brand.trim(),
        name: e.m_name.trim(),
      };
      if (e.m_temp.trim() !== "") data.target_temp = Number(e.m_temp);
      this._call("set_slot", data, `_BOX_SLOT_SET SLOT=${e.index} MATERIAL=${data.material}`, `edit_${e.index}`);
    }
    this._dlg.close();
  }

  _canResetDialogSlot(slot) {
    if (!slot || this._edit?.mode !== "edit") return false;
    const box = this._box;
    if (!box || this._editLocked(box, slot)) return false;
    return slot.profile_clearable ?? !this._rfidManaged(slot);
  }

  _clearDialogSlot() {
    const slot = this._dialogSlot();
    if (!this._canResetDialogSlot(slot)) return;
    this._call("clear_slot", { slot: slot.index }, `_BOX_SLOT_CLEAR SLOT=${slot.index}`, `edit_${slot.index}`);
    this._dlg.close();
  }

  _renderDialog() {
    if (!this._dlg || !this._edit) return;
    const box = this._box;
    const slot = this._dialogSlot();
    if (!box || !slot) { this._dlg.close(); return; }
    const e = this._edit;
    const rfid = e.mode === "rfid";
    const head = `<header class="dlg-head">
        ${icon(rfid ? "NfcVariant" : "PackageVariantClosed", "dlg-icon")}
        <div class="dlg-heading"><div>${esc(this._t(rfid ? "dlg_rfid" : "dlg_edit"))}</div>
          <div class="dlg-sub">${esc(this._slotLabel(slot))} · ${esc(this._t(rfid ? "dlg_sub_rfid" : "dlg_sub_edit"))}</div></div>
        ${this._btn({ action: "dlg-close", iconName: "Close", title: this._t("close") })}
      </header>`;
    const body = rfid ? this._renderRfidSheet(box, slot) : this._renderEditor(box, slot);
    const reread = rfid && !slot.external
      ? `<button class="text-btn" data-action="dlg-reread" ${this._canReread(box, slot) ? "" : "disabled"}
          title="${esc(slot.loaded ? this._t("reread_loaded") : "")}">${icon("Refresh")}${esc(this._t("reread_btn"))}</button>` : "";
    const clear = this._canResetDialogSlot(slot)
      ? `<button class="text-btn text-btn--error" data-action="dlg-clear">${icon("Eraser")}${esc(this._t("clear_slot"))}</button>` : "";
    const save = rfid ? "" : `<button class="text-btn text-btn--primary" data-action="dlg-save">${icon("ContentSave")}${esc(this._t("save"))}</button>`;
    this._dlg.innerHTML = `${head}<div class="dlg-body">${body}</div>
      <footer class="dlg-actions">${clear}${reread}<span class="spacer"></span>
        <button class="text-btn" data-action="dlg-close">${esc(this._t(rfid ? "close" : "cancel"))}</button>${save}</footer>`;
    this._renderDialogList();
    this._renderDialogStatus();
  }

  _renderEditor(box, slot) {
    const e = this._edit;
    const library = this._library();
    const tabs = `<div class="dlg-tabs" role="tablist">
        ${["library", "manual"].map((tab) => `<button class="dlg-tab ${e.tab === tab ? "dlg-tab--on" : ""}" role="tab"
          aria-selected="${e.tab === tab}" data-action="dlg-tab" data-tab="${tab}">${esc(this._t(`tab_${tab}`))}</button>`).join("")}
      </div>`;
    const current = `<div class="dlg-label">${esc(this._t("current"))}</div>
      <div class="dlg-current"><span class="dot" style="--slot-color:${slotColor(slot)};--slot-outline:${colorOutline(slotColor(slot))}"></span>
        <span>${esc(slot.material ? [slot.material, slot.name || slot.brand].filter(Boolean).join(" · ") : (slot.present || slot.external ? this._t("not_set") : this._t("empty")))}</span></div>`;
    let pane;
    if (e.tab === "library") {
      if (!library) {
        pane = this._libraryError
          ? `<div class="alert alert--warning">${esc(this._t("no_library", { error: this._libraryError }))}</div>`
          : `<div class="notice">${esc(this._t("loading_library"))}</div>`;
      } else {
        const brands = [...new Set(library.map((f) => f.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));
        const materials = [...new Set(library.filter((f) => !e.brand || f.brand === e.brand).map((f) => f.material).filter(Boolean))]
          .sort((a, b) => a.localeCompare(b));
        const opt = (values, selected) => `<option value="">${esc(this._t("all"))}</option>`
          + values.map((v) => `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(v)}</option>`).join("");
        pane = `<div class="dlg-grid">
            <label class="field"><span>${esc(this._t("brand"))}</span><select data-field="brand">${opt(brands, e.brand)}</select></label>
            <label class="field"><span>${esc(this._t("material"))}</span><select data-field="material">${opt(materials, e.material)}</select></label>
          </div>
          <label class="field field--search">${icon("Magnify")}<input type="search" data-field="search" value="${esc(e.search)}"
            placeholder="${esc(this._t("search"))}" autocomplete="off"></label>
          <div class="dlg-hint dlg-count"></div>
          <div class="plist" role="listbox"></div>
          <div class="dlg-grid dlg-color">
            <label class="field"><span>${esc(this._t("color_spool"))}</span>
              <span class="color-row"><input type="color" data-field="color" value="${esc(e.color.toLowerCase())}">
              <input type="text" data-field="color_hex" value="${esc(e.color)}" maxlength="7" spellcheck="false"></span></label>
          </div>
          <div class="dlg-runout"></div>
          <p class="dlg-hint">${esc(this._t("library_note"))}</p>`;
      }
    } else {
      const known = new Set([...Object.keys(box.materials || {}), ...(library || []).map((f) => f.material).filter(Boolean)]);
      pane = `<datalist id="k2cfs-materials">${[...known].sort().map((m) => `<option value="${esc(m)}"></option>`).join("")}</datalist>
        <div class="dlg-grid">
          <label class="field"><span>${esc(this._t("material"))} *</span><input type="text" data-field="m_material" list="k2cfs-materials"
            value="${esc(e.m_material)}" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span>${esc(this._t("color_spool"))} *</span>
            <span class="color-row"><input type="color" data-field="m_color" value="${esc(e.m_color.toLowerCase())}">
            <input type="text" data-field="m_color_hex" value="${esc(e.m_color)}" maxlength="7" spellcheck="false"></span></label>
          <label class="field"><span>${esc(this._t("target_temp"))}</span><input type="number" data-field="m_temp" min="170" max="350" step="1"
            value="${esc(e.m_temp)}" placeholder="${esc(this._t("temp_default"))}"></label>
          <label class="field"><span>${esc(this._t("brand"))}</span><input type="text" data-field="m_brand" value="${esc(e.m_brand)}"></label>
          <label class="field field--wide"><span>${esc(this._t("name"))}</span><input type="text" data-field="m_name" value="${esc(e.m_name)}"></label>
        </div>
        <div class="dlg-runout"></div>
        <p class="dlg-hint">${esc(this._t("manual_note"))}</p>`;
    }
    return `${tabs}<div class="dlg-pane">${pane}</div>${current}`;
  }

  _renderDialogList() {
    const list = this._dlg?.querySelector(".plist");
    if (!list || !this._edit) return;
    const library = this._library();
    const items = this._matchingProfiles(library);
    const count = this._dlg.querySelector(".dlg-count");
    if (count) count.textContent = this._t("profiles_count", { n: items.length });
    if (!items.length) { list.innerHTML = `<div class="plist-empty">${esc(this._t("no_profiles"))}</div>`; return; }
    list.innerHTML = items.slice(0, 200).map((f) => {
      const color = this._validColor(f.color) || "#808080";
      const selected = f.id === this._edit.selectedId;
      const detail = [f.brand || this._t("generic"), f.material, f.system ? this._t("system_profile") : "", f.id].filter(Boolean).join(" · ");
      return `<button class="prow ${selected ? "prow--on" : ""}" role="option" aria-selected="${selected}" data-action="dlg-pick" data-id="${esc(f.id)}">
          <span class="dot" style="--slot-color:${color};--slot-outline:${colorOutline(color)}"></span>
          <span class="prow-text"><span class="prow-name">${esc(f.name || f.id)}</span><span class="prow-detail">${esc(detail)}</span></span>
        </button>`;
    }).join("");
    list.querySelector(".prow--on")?.scrollIntoView({ block: "nearest" });
  }

  _renderDialogStatus() {
    if (!this._dlg || !this._edit || this._edit.mode !== "edit") return;
    const box = this._box;
    const slot = this._dialogSlot();
    const save = this._dlg.querySelector('[data-action="dlg-save"]');
    if (save) save.disabled = !this._canSaveDialog();
    const note = this._dlg.querySelector(".dlg-runout");
    if (!note || !box || !slot) return;
    const e = this._edit;
    const library = this._library();
    const material = e.tab === "library" ? library?.find((f) => f.id === e.selectedId)?.material || e.material : e.m_material.trim().toUpperCase();
    const match = this._runoutMatch(box, slot, material, e.tab === "library" ? e.color : e.m_color);
    note.className = `dlg-runout ${match ? `dlg-runout--${match.state}` : ""}`;
    note.innerHTML = match ? `${icon("InformationOutline")}<span>${esc(match.text)}</span>${match.state === "color" && match.color
      ? `<button class="text-btn" data-action="dlg-same-color" data-color="${esc(match.color)}">${esc(this._t("use_same_color"))}</button>` : ""}` : "";
  }

  _renderRfidSheet(box, slot) {
    const library = this._library();
    const profile = this._matchProfile(slot, library);
    const color = this._validColor(slot.color) || this._validColor(profile?.color) || "#808080";
    const minT = profile?.min_temp ?? null;
    const maxT = profile?.max_temp ?? null;
    const target = profile?.target_temp ?? slot.target_temp ?? null;
    const temp = minT !== null && maxT !== null ? `${minT}–${maxT} °C${target !== null ? ` · ${target} °C` : ""}` : (target !== null ? `${target} °C` : "—");
    const percent = isNum(slot.rfid_percent) ? Math.max(0, Math.min(100, slot.rfid_percent)) : null;
    const left = isNum(slot.rfid_remaining_m)
      ? (isNum(slot.rfid_total_m) && slot.rfid_total_m > 0
        ? this._t("left_of", { left: slot.rfid_remaining_m.toFixed(1), total: slot.rfid_total_m.toFixed(0) })
        : this._t("left_m", { m: slot.rfid_remaining_m.toFixed(1) }))
      : "";
    const rows = [
      [this._t("row_material"), slot.material || profile?.material || "—"],
      [this._t("row_name"), profile?.name || slot.name || "—"],
      [this._t("row_brand"), profile?.brand || slot.brand || "—"],
      [this._t("row_color"), `<span class="dot" style="--slot-color:${color};--slot-outline:${colorOutline(color)}"></span><code>${esc(color)}</code>`, true],
      [this._t("row_rfid"), `<code>${esc(slot.rfid_code || slot.rfid_unknown_code || "—")}</code>`, true],
      [this._t("row_id"), `<code>${esc(slot.filament_id || profile?.id || "—")}</code>`, true],
      [this._t("row_temp"), temp],
    ];
    const bar = percent === null ? "" : `<div class="dlg-label">${esc(this._t("row_left"))}</div>
      <div class="bar"><span style="width:${percent}%;background:${color}"></span></div>
      <div class="bar-text"><strong>${formatPercent(percent)}</strong> ${esc(left)}</div>`;
    const note = slot.rfid_unknown_code ? this._t("rfid_unknown_note") : (slot.external ? this._t("rfid_note_ext") : this._t("rfid_note"));
    const link = slot.rfid_unknown_code && this._config.mainsail_url
      ? `<a class="mainsail-link" href="${esc(this._config.mainsail_url)}" target="_blank" rel="noopener">${icon("OpenInNew")}Mainsail</a>` : "";
    return `${bar}<dl class="dlg-details">${rows.map(([k, v, html]) => `<dt>${esc(k)}</dt><dd>${html ? v : esc(v)}</dd>`).join("")}</dl>
      <p class="dlg-hint">${icon("InformationOutline")} ${esc(note)}</p>${link}`;
  }

  _renderConfirm() {
    return `<div class="overlay" role="dialog" aria-modal="true">
        <div class="dialog">
          <div class="dialog-text">${esc(this._confirmAction.text)}</div>
          <code class="dialog-cmd">${esc(this._confirmAction.gcode)}</code>
          <div class="dialog-actions">
            <button class="text-btn" data-action="confirm-no">${esc(this._t("cancel"))}</button>
            <button class="text-btn text-btn--primary" data-action="confirm-yes">${esc(this._t("confirm"))}</button>
          </div>
        </div>
      </div>`;
  }
}

const STYLE = `
:host {
  --c-primary: var(--primary-color, #03a9f4);
  --c-success: var(--success-color, #4caf50);
  --c-warning: var(--warning-color, #ff9800);
  --c-error: var(--error-color, #f44336);
  --c-info: var(--info-color, #039be5);
  --c-line: rgba(128, 128, 128, 0.3);
  display: block;
}
ha-card { position: relative; overflow: hidden; }
.wrap { container-type: inline-size; padding: 12px 16px 16px; color: var(--primary-text-color); }
.icon { width: 18px; height: 18px; fill: currentColor; flex: 0 0 auto; vertical-align: middle; }
.icon--lg { width: 30px; height: 30px; }
.icon--primary { fill: var(--c-primary); }
.head { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.head-icon { width: 24px; height: 24px; opacity: 0.85; }
.head-title { font-size: 1.15rem; font-weight: 500; flex: 1 1 auto; }
.head-actions { display: inline-flex; align-items: center; gap: 2px; }
.icon-btn {
  display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px;
  padding: 0; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer;
}
.icon-btn .icon { width: 22px; height: 22px; }
.icon-btn:hover:not([disabled]) { background: rgba(128, 128, 128, 0.15); }
.icon-btn[disabled] { opacity: 0.35; cursor: default; }
.busy { animation: pulse 1s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.4; } }
.menu-anchor { position: relative; }
.menu {
  position: absolute; right: 0; top: 40px; z-index: 5; min-width: 270px; padding: 6px 0;
  border-radius: 10px; background: var(--card-background-color, #1c1c1c);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.45); border: 1px solid var(--c-line);
}
.menu-item {
  display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 14px; border: 0;
  background: transparent; color: inherit; font: inherit; font-size: 0.9rem; text-align: left; cursor: pointer;
}
.menu-item span:first-of-type { flex: 1 1 auto; }
.menu-item:hover:not([disabled]) { background: rgba(128, 128, 128, 0.12); }
.menu-item[disabled] { opacity: 0.5; cursor: default; }
.menu-version { padding: 8px 14px 4px; font-size: 0.72rem; opacity: 0.6; border-top: 1px solid var(--c-line); margin-top: 4px; }
.switch { position: relative; width: 34px; height: 14px; border-radius: 7px; background: rgba(128, 128, 128, 0.5); flex: 0 0 auto; }
.switch::after {
  content: ""; position: absolute; top: -3px; left: -2px; width: 20px; height: 20px; border-radius: 50%;
  background: #bdbdbd; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4); transition: left 0.15s;
}
.switch--on { background: color-mix(in srgb, var(--c-primary) 50%, transparent); }
.switch--on::after { left: 16px; background: var(--c-primary); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.chip {
  display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 10px; border-radius: 12px;
  border: 1px solid rgba(128, 128, 128, 0.5); font-size: 0.78rem; white-space: nowrap;
}
.chip .icon { width: 15px; height: 15px; }
.chip--success { color: var(--c-success); border-color: var(--c-success); }
.chip--warning { color: var(--c-warning); border-color: var(--c-warning); }
.chip--error { color: var(--c-error); border-color: var(--c-error); }
.chip--primary { color: var(--c-primary); border-color: var(--c-primary); }
.chip--xs { height: 18px; font-size: 0.68rem; padding: 0 6px; }
.alert { margin-top: 10px; padding: 8px 12px; border-radius: 8px; font-size: 0.85rem; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.alert--warning { background: color-mix(in srgb, var(--c-warning) 15%, transparent); color: var(--c-warning); }
.alert strong { width: 100%; }
.notice { display: flex; align-items: center; gap: 8px; padding: 12px 0; opacity: 0.8; }
.text-btn {
  border: 0; background: transparent; color: var(--c-primary); font: inherit; font-weight: 600;
  font-size: 0.85rem; padding: 8px 12px; border-radius: 6px; cursor: pointer; text-transform: uppercase;
}
.text-btn:hover { background: rgba(128, 128, 128, 0.15); }
.text-btn--primary { background: var(--c-primary); color: #fff; }
.text-btn--primary:hover { background: var(--c-primary); filter: brightness(1.1); }

/* Filament path: CFS -> encoder -> buffer -> printhead. */
.path { margin-top: 12px; padding: 10px; border: 1px solid var(--c-line); border-radius: 12px; background: rgba(128, 128, 128, 0.05); }
.operation {
  display: flex; align-items: center; gap: 8px; margin-bottom: 8px; padding: 6px 10px; border-radius: 8px;
  background: rgba(128, 128, 128, 0.12); font-size: 0.82rem; font-weight: 700;
}
.spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid var(--c-info); border-right-color: transparent; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.steps { display: flex; flex-direction: column; align-items: stretch; }
.step {
  display: flex; align-items: center; gap: 12px; min-width: 0; padding: 8px 10px;
  border: 1px solid var(--c-line); border-radius: 10px; background: rgba(128, 128, 128, 0.08);
}
.step--on { border-color: var(--c-success); box-shadow: inset 0 0 0 1px var(--c-success); }
.step--error { border-color: var(--c-error); box-shadow: inset 0 0 0 1px var(--c-error); }
.step--busy { border-color: var(--c-info); animation: step-pulse 1.4s ease-in-out infinite; }
@keyframes step-pulse {
  0%, 100% { box-shadow: inset 0 0 0 1px var(--c-info); }
  50% { box-shadow: inset 0 0 0 1px var(--c-info), 0 0 0 3px rgba(128, 128, 128, 0.25); }
}
.step-icon { display: flex; flex: 0 0 52px; align-items: center; justify-content: center; height: 36px; opacity: 0.7; }
.step-icon .icon { width: 24px; height: 24px; }
.step-icon .icon--lg { width: 30px; height: 30px; }
.step--on .step-icon, .step--slot .step-icon { opacity: 1; }
.step--on.step--encoder .icon, .step--on.step--buffer .icon { fill: var(--c-success); }
.step--on.step--printhead .icon {
  fill: var(--path-color);
  filter: drop-shadow(0 0 1px var(--path-outline, transparent)) drop-shadow(0 0 1px var(--path-outline, transparent));
}
.step--error.step--printhead .icon { fill: var(--c-error); }
.path-cfs { width: 52px; height: 36px; overflow: visible; }
.cfs-body { fill: rgba(128, 128, 128, 0.22); stroke: rgba(160, 160, 160, 0.75); stroke-width: 1.5; }
.cfs-lid { fill: rgba(160, 160, 160, 0.45); }
.cfs-spool { stroke: rgba(255, 255, 255, 0.5); stroke-width: 1; }
.cfs-spool--empty { stroke: rgba(160, 160, 160, 0.7); stroke-dasharray: 2 1.5; }
.cfs-spool--active { stroke: var(--c-success); stroke-width: 2.4; }
.cfs-hub { fill: rgba(20, 20, 20, 0.85); }
.step-body { display: grid; flex: 1 1 auto; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 12px; min-width: 0; }
.step-label { grid-row: 1 / span 2; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
.step-value { display: flex; align-items: center; justify-content: flex-end; gap: 6px; min-width: 0; font-size: 0.9rem; font-weight: 700; }
.step-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.step-sub { grid-column: 2; overflow: hidden; font-size: 0.74rem; text-align: right; text-overflow: ellipsis; white-space: nowrap; opacity: 0.75; }
.dot, .run-dot {
  display: inline-block; flex: 0 0 auto; width: 12px; height: 12px; border-radius: 50%; background: var(--slot-color);
  box-shadow: 0 0 0 1px rgba(128, 128, 128, 0.6), 0 0 0 3px var(--slot-outline, transparent);
}
.link { display: flex; align-items: stretch; height: 24px; padding-left: 30px; }
.tube {
  position: relative; width: 12px; height: 100%; overflow: hidden; border-radius: 6px;
  background: linear-gradient(90deg, rgba(128,128,128,0.1), rgba(255,255,255,0.22) 45%, rgba(128,128,128,0.1));
  box-shadow: inset 0 0 0 1px rgba(160, 160, 160, 0.55);
}
.filament {
  position: absolute; top: 0; left: 50%; width: 4px; height: 0; border-radius: 2px; background: var(--path-color);
  box-shadow: 0 0 0 1px var(--path-outline, transparent); transform: translateX(-50%);
}
.tube--full .filament { height: 100%; }
.tube--filling .filament { animation: fill-v 1.4s ease-in-out infinite; }
.tube--draining .filament { animation: drain-v 1.4s ease-in-out infinite; }
@keyframes fill-v { from { height: 0; } to { height: 100%; } }
@keyframes drain-v { from { height: 100%; } to { height: 0; } }
@keyframes fill-h { from { width: 0; } to { width: 100%; } }
@keyframes drain-h { from { width: 100%; } to { width: 0; } }
@container (min-width: 560px) {
  .steps { flex-direction: row; }
  .step { flex: 1 1 0; flex-direction: column; align-items: flex-start; gap: 6px; min-height: 96px; }
  .step-icon { flex-basis: auto; justify-content: flex-start; height: 42px; }
  .path-cfs { width: 60px; height: 42px; }
  .step-body { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; }
  .step-value { justify-content: flex-start; max-width: 100%; }
  .step-sub { max-width: 100%; text-align: left; }
  .link { align-items: center; justify-content: center; width: 36px; height: auto; padding-left: 0; }
  .tube { width: 100%; height: 12px; background: linear-gradient(180deg, rgba(128,128,128,0.1), rgba(255,255,255,0.22) 45%, rgba(128,128,128,0.1)); }
  .filament { top: 50%; left: 0; width: 0; height: 4px; transform: translateY(-50%); }
  .tube--full .filament { width: 100%; height: 4px; }
  .tube--filling .filament { height: 4px; animation-name: fill-h; }
  .tube--draining .filament { height: 4px; animation-name: drain-h; }
}

/* CFS units and slot tiles: compact, the whole CFS fits in one row on a wide card. */
.units { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; margin-top: 10px; }
.unit { min-width: 0; padding: 8px; border: 1px solid rgba(128, 128, 128, 0.26); border-radius: 12px; }
.unit--offline { border-style: dashed; }
.unit--offline .grid { opacity: 0.55; }
.unit-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 20px; margin: 0 2px 6px; }
.unit-title { font-size: 0.85rem; font-weight: 700; letter-spacing: 0.02em; }
.unit-env { display: inline-flex; gap: 10px; margin-left: auto; font-size: 0.76rem; opacity: 0.85; white-space: nowrap; }
.unit-env .icon { width: 14px; height: 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 6px; }
.tile {
  position: relative; display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 7px 6px 7px 8px;
  overflow: hidden; border: 1px solid var(--c-line); border-radius: 9px; background: rgba(128, 128, 128, 0.06);
}
.tile::before {
  content: ""; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--slot-color);
  box-shadow: inset 0 -1px 0 var(--slot-outline, transparent);
}
.tile--empty { border-style: dashed; background: transparent; }
.tile--empty::before { background: transparent; }
.tile--empty .tile-text { opacity: 0.6; }
.tile--loaded { border-color: var(--c-primary); box-shadow: inset 0 0 0 1px var(--c-primary); }
.tile--warning { border-color: var(--c-warning); }
.tile-head { display: flex; align-items: center; gap: 4px; min-height: 24px; }
.badge {
  display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 9px; background: rgba(128, 128, 128, 0.22); font-size: 0.68rem; font-weight: 700;
}
/* Loaded slot: a nozzle mark, the tile border already says it is in use. */
.tile-active { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px;
  border-radius: 9px; background: var(--c-primary); color: #fff; flex: 0 0 auto; }
.tile-active .icon { width: 13px; height: 13px; }
.tile-actions { display: inline-flex; margin: -4px -4px -4px auto; }
.tile-body { display: flex; align-items: center; gap: 8px; min-width: 0; }
.spool { position: relative; flex: 0 0 auto; width: 40px; height: 40px; }
.spool-ring, .spool-hole { position: absolute; border-radius: 50%; }
.spool-ring { inset: 0; border: 2px dashed rgba(128, 128, 128, 0.5); }
.tile:not(.tile--empty) .spool-ring {
  border: 0;
  box-shadow: 0 1px 5px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.18), 0 0 0 2px var(--slot-outline, transparent);
}
.spool-hole {
  inset: 11px; display: flex; align-items: center; justify-content: center;
  background: rgba(20, 20, 20, 0.88); box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.5);
}
.tile--empty .spool-hole { background: transparent; box-shadow: none; }
.spool-core { display: block; width: 7px; height: 7px; border-radius: 50%; background: var(--slot-color); box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.3); }
.spool-percent { color: #fff; font-size: 0.55rem; font-weight: 800; line-height: 1; }
.tile-text { flex: 1 1 auto; min-width: 0; line-height: 1.25; }
.tile-material, .tile-meta, .tile-details { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tile-material { font-size: 0.88rem; font-weight: 700; }
.tile-meta { font-size: 0.72rem; opacity: 0.75; }
.tile-details { font-size: 0.68rem; opacity: 0.7; }
.icon-btn--sm { width: 28px; height: 28px; }
.icon-btn--sm .icon { width: 17px; height: 17px; }
@container (min-width: 1040px) { .units--multi { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (pointer: coarse) { .icon-btn--sm { width: 34px; height: 34px; } }

/* Runout swap. */
.runout { margin-top: 12px; padding: 10px; border: 1px solid var(--c-line); border-radius: 12px; background: rgba(128, 128, 128, 0.05); }
.runout-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.runout-title { font-size: 0.9rem; font-weight: 700; }
.runout-state { margin-left: auto; padding: 1px 8px; border-radius: 9px; background: var(--c-success); color: #fff; font-size: 0.68rem; font-weight: 700; line-height: 16px; }
.run-group {
  padding: 8px 10px; border: 1px solid rgba(128, 128, 128, 0.28); border-left: 4px solid var(--group-color, rgba(128, 128, 128, 0.6));
  border-radius: 8px; background: rgba(128, 128, 128, 0.07); box-shadow: inset 1px 0 0 var(--slot-outline, transparent);
}
.run-group + .run-group { margin-top: 8px; }
.run-group--active { border-top-color: var(--c-primary); border-right-color: var(--c-primary); border-bottom-color: var(--c-primary); }
.run-group--sequence { border-left-color: var(--c-primary); }
.run-group-head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-bottom: 6px; }
.run-group-name { font-size: 0.86rem; font-weight: 700; }
.run-note { font-size: 0.74rem; opacity: 0.75; }
.run-swatch {
  display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: var(--group-color);
  box-shadow: 0 0 0 1px rgba(128, 128, 128, 0.6), 0 0 0 3px var(--slot-outline, transparent);
}
.run-chain { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 2px; }
.run-step {
  display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 4px 10px; border: 1px solid rgba(128, 128, 128, 0.45);
  border-radius: 15px; background: rgba(128, 128, 128, 0.12); font-size: 0.82rem; font-weight: 700; white-space: nowrap;
}
.run-step--loaded { border-color: var(--c-primary); box-shadow: inset 0 0 0 1px var(--c-primary); }
.run-percent { font-weight: 600; opacity: 0.8; }
.run-inuse { padding: 0 6px; border-radius: 8px; background: var(--c-primary); color: #fff; font-size: 0.66rem; line-height: 16px; }
.run-arrow { margin: 0 2px; opacity: 0.8; }

.mainsail-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 12px; font-size: 0.82rem; color: var(--c-primary); text-decoration: none; }
.mainsail-link .icon { width: 16px; height: 16px; }
.toast {
  margin-top: 10px; padding: 8px 12px; border-radius: 8px; font-size: 0.82rem;
  background: rgba(128, 128, 128, 0.18); font-family: var(--code-font-family, monospace);
}
.toast--error { background: color-mix(in srgb, var(--c-error) 20%, transparent); color: var(--c-error); }
.icon-btn--warning { color: var(--c-warning); }
.text-btn { display: inline-flex; align-items: center; gap: 6px; }
.text-btn .icon { width: 16px; height: 16px; }
.text-btn[disabled] { opacity: 0.4; cursor: default; }
.text-btn--error { color: var(--c-error); }
.dlg {
  width: min(560px, calc(100vw - 16px)); max-height: min(88vh, 760px); padding: 0; border: 1px solid var(--c-line);
  border-radius: 14px; background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5); overflow: hidden; font-family: inherit;
}
.dlg[open] { display: flex; flex-direction: column; }
.dlg::backdrop { background: rgba(0, 0, 0, 0.55); }
.dlg-head { display: flex; align-items: center; gap: 10px; padding: 12px 8px 10px 16px; border-bottom: 1px solid var(--c-line); }
.dlg-icon { width: 22px; height: 22px; }
.dlg-heading { flex: 1 1 auto; min-width: 0; font-size: 1.05rem; font-weight: 500; line-height: 1.2; }
.dlg-sub { font-size: 0.78rem; opacity: 0.7; font-weight: 400; }
.dlg-body { flex: 1 1 auto; overflow: auto; padding: 12px 16px 6px; }
.dlg-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--c-line); }
.dlg-actions .spacer { flex: 1 1 auto; }
.dlg-tabs { display: flex; gap: 4px; margin-bottom: 12px; border-bottom: 1px solid var(--c-line); }
.dlg-tab {
  border: 0; border-bottom: 2px solid transparent; background: transparent; color: inherit; font: inherit;
  font-size: 0.88rem; font-weight: 600; padding: 8px 14px; cursor: pointer; opacity: 0.7;
}
.dlg-tab--on { border-bottom-color: var(--c-primary); color: var(--c-primary); opacity: 1; }
.dlg-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.field { display: flex; flex-direction: column; gap: 4px; min-width: 0; font-size: 0.75rem; }
.field > span:first-child { opacity: 0.75; font-weight: 600; }
.field--wide { grid-column: 1 / -1; }
.field input, .field select {
  box-sizing: border-box; width: 100%; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid rgba(128, 128, 128, 0.45);
  border-radius: 8px; background: rgba(128, 128, 128, 0.1); color: inherit; font: inherit; font-size: 0.9rem;
}
.field select option { background: var(--card-background-color, #1c1c1c); color: var(--primary-text-color); }
.field input:focus, .field select:focus { outline: 2px solid var(--c-primary); outline-offset: -1px; }
.field--search { position: relative; margin-top: 10px; }
.field--search .icon { position: absolute; left: 10px; top: 9px; opacity: 0.6; }
.field--search input { padding-left: 34px; }
.color-row { display: flex; gap: 6px; }
.color-row input[type="color"] { flex: 0 0 44px; width: 44px; padding: 2px; cursor: pointer; }
.color-row input[type="text"] { font-family: var(--code-font-family, monospace); text-transform: uppercase; }
.dlg-color { margin-top: 10px; }
.dlg-hint { margin: 6px 0 0; font-size: 0.74rem; opacity: 0.7; display: flex; gap: 6px; align-items: flex-start; }
.dlg-hint .icon { width: 15px; height: 15px; }
.plist {
  max-height: 240px; overflow: auto; margin-top: 4px; border: 1px solid var(--c-line); border-radius: 10px;
  background: rgba(128, 128, 128, 0.05);
}
.plist-empty { padding: 14px; font-size: 0.82rem; opacity: 0.7; }
.prow {
  display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 10px; border: 0; border-bottom: 1px solid rgba(128, 128, 128, 0.15);
  background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.prow:last-child { border-bottom: 0; }
.prow:hover { background: rgba(128, 128, 128, 0.12); }
.prow--on { background: color-mix(in srgb, var(--c-primary) 18%, transparent); box-shadow: inset 3px 0 0 var(--c-primary); }
.prow-text { display: flex; flex-direction: column; min-width: 0; }
.prow-name, .prow-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prow-name { font-size: 0.88rem; font-weight: 600; }
.prow-detail { font-size: 0.72rem; opacity: 0.7; }
.dlg-runout { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; font-size: 0.8rem; }
.dlg-runout:empty { display: none; }
.dlg-runout .icon { width: 16px; height: 16px; }
.dlg-runout--joins { color: var(--c-success); }
.dlg-runout--color, .dlg-runout--material { color: var(--c-warning); }
.dlg-label { margin: 14px 0 6px; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.75; }
.dlg-current { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border: 1px dashed rgba(128, 128, 128, 0.45); border-radius: 8px; font-size: 0.85rem; }
.dlg-details {
  display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 8px 18px; margin: 12px 0 0; padding: 12px;
  border: 1px solid var(--c-line); border-radius: 10px; background: rgba(128, 128, 128, 0.05); font-size: 0.86rem;
}
.dlg-details dt { font-weight: 600; opacity: 0.75; }
.dlg-details dd { display: flex; align-items: center; gap: 6px; min-width: 0; margin: 0; overflow-wrap: anywhere; }
.bar { height: 10px; overflow: hidden; border-radius: 5px; background: rgba(128, 128, 128, 0.25); }
.bar span { display: block; height: 100%; border-radius: 5px; }
.bar-text { display: flex; gap: 10px; margin-top: 6px; font-size: 0.85rem; }
@media (max-width: 480px) {
  .dlg-grid { grid-template-columns: minmax(0, 1fr); }
  .dlg { max-height: calc(100vh - 16px); }
}
.overlay {
  position: absolute; inset: 0; z-index: 10; display: flex; align-items: center; justify-content: center; padding: 16px;
  background: rgba(0, 0, 0, 0.55);
}
.dialog {
  max-width: 420px; padding: 18px 18px 10px; border-radius: 12px; background: var(--card-background-color, #1c1c1c);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5); border: 1px solid var(--c-line);
}
.dialog-text { font-size: 0.95rem; line-height: 1.45; }
.dialog-cmd { display: block; margin-top: 10px; padding: 6px 8px; border-radius: 6px; background: rgba(128, 128, 128, 0.15); font-size: 0.8rem; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
@media (prefers-reduced-motion: reduce) {
  .step--busy, .filament, .busy, .spinner { animation: none !important; }
}
`;

if (!customElements.get("k2-openhost-cfs-card")) {
  customElements.define("k2-openhost-cfs-card", K2OpenHostCfsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "k2-openhost-cfs-card",
    name: "K2-OpenHost CFS",
    description: "CFS status, filament path, slots and commands from the K2-OpenHost integration (Mainsail CFS panel port).",
    preview: false,
  });
  console.info(`%c K2-OPENHOST-CFS-CARD %c v${CARD_VERSION} `, "background:#03a9f4;color:#fff", "");
}
