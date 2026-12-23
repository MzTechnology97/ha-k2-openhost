# K2-OpenHost CFS per Home Assistant

[English](README.md)

Integrazione di Home Assistant per il CFS Creality di una stampante K2 con
[K2-OpenHost](https://github.com/MzTechnology97/K2-OpenHost) (Kalico con il modulo
`box` su un host esterno). Si collega a Moonraker via websocket, riceve ogni
modifica di `printer.objects.box` nel momento in cui avviene e include la card CFS di
K2-OpenHost: il porting del pannello CFS di Mainsail, servito dall'integrazione e
aggiunto da solo alle dashboard.

![Card CFS di K2-OpenHost durante una stampa](docs/images/card-it-dark.png)

<sub>Screenshot presi su una K2 Pro vera durante una stampa: per questo carico,
scarico, scansione RFID e modifica degli slot in uso sono disattivati.</sub>

Sostituisce il package `homeassistant/k2_cfs.yaml` di K2-OpenHost:

| Package YAML | Questa integrazione |
| --- | --- |
| Polling REST ogni 10 s | Sottoscrizione al websocket di Moonraker (push) |
| Host scritto nello YAML | Configurazione guidata (host, porta, chiave API facoltativa) |
| JS della card caricato a mano in `/config/www`, `?v=` aggiornato a mano | Card servita dall'integrazione, risorsa della dashboard aggiunta e versionata in automatico |
| Attributo di 43 kB in `sensor.k2_cfs_library`, da escludere dal recorder | Libreria letta quando serve (comando websocket / azione con risposta) |
| G-code tramite `moonraker.send_gcode` | Azioni `k2_openhost.*` con i blocchi di Mainsail |

> [!WARNING]
> **Solo per utenti esperti, a proprio rischio.** Le sue azioni caricano e scaricano il filamento, quindi scaldano l'ugello e muovono la stampante: non usarle senza nessuno vicino. K2-OpenHost invalida la garanzia del produttore e può danneggiare la stampante in modo irreparabile o, in caso di malfunzionamento, causare un incendio. Gli autori non sono responsabili di danni a cose o a persone. Leggi prima l'[esclusione di responsabilità e i limiti hardware](https://github.com/MzTechnology97/K2-OpenHost/blob/main/docs/it/DISCLAIMER.md).

## Requisiti

- Kalico K2-OpenHost con l'API del box (`printer.objects.box` deve avere `api_version`).
- Moonraker raggiungibile da Home Assistant (porta 7125 di default). L'indirizzo di
  Home Assistant deve essere in `[authorization] trusted_clients` di Moonraker,
  oppure inserisci una chiave API di Moonraker nella configurazione.
- Home Assistant 2025.1 o successivo (provata con la 2026.10).

## Installazione

### HACS (repository personalizzato)

1. In HACS apri il menu (⋮, in alto a destra) → **Repository personalizzati**.
2. Repository: `https://github.com/MzTechnology97/ha-k2-openhost`, tipo **Integrazione** → **Aggiungi**.
3. Cerca **K2-OpenHost CFS** in HACS → **Scarica**.
4. Riavvia Home Assistant.
5. **Impostazioni → Dispositivi e servizi → Aggiungi integrazione → K2-OpenHost CFS**,
   poi inserisci host e porta di Moonraker sull'host K2-OpenHost (non lo schermo
   della stampante). La configurazione controlla che Moonraker risponda e che
   Klipper abbia l'oggetto `box`.

   <img src="docs/images/config-flow-it.png" alt="Modulo di configurazione" width="720">

### Manuale

Copia `custom_components/k2_openhost` in `/config/custom_components/`, riavvia Home
Assistant e aggiungi l'integrazione come al punto 5.

### Se usavi il package YAML

Fallo **prima** di aggiungere l'integrazione, così gli ID delle entità restano
uguali (senza il suffisso `_2`):

1. Elimina `packages/k2_cfs.yaml` e le voci `recorder: exclude:` per
   `sensor.k2_cfs_raw` e `sensor.k2_cfs_library`, poi riavvia.
2. In **Impostazioni → Dashboard → ⋮ → Risorse** elimina la risorsa
   `/local/k2-openhost-cfs-card.js?v=...` e cancella il file da `/config/www/`.
   L'integrazione aggiunge la sua copia della card; se quella vecchia resta caricata,
   l'integrazione lo segnala con un avviso nel log.
3. Aggiungi l'integrazione. Le dashboard con `custom:k2-openhost-cfs-card` continuano
   a funzionare: la card ora ignora `entity`, `printer`, `library_entity` e le
   opzioni `*_entity`.

## Entità

Dispositivi: **K2 CFS** (il box della stampante) e un **K2 CFS *n*** per ogni CFS
elencato in `box.boxes`. Un CFS collegato dopo riceve le sue entità quando compare.

<img src="docs/images/integration-it.png" alt="Pagina dell'integrazione con i dispositivi K2 CFS e K2 CFS 1" width="720">

| Entità | Contenuto |
| --- | --- |
| `sensor.k2_cfs_<n>_temperature`, `sensor.k2_cfs_<n>_humidity` | Ambiente del CFS *n* |
| `sensor.k2_cfs_<n>_slot_<m>_filament` | Filamento nello slot *m* (marca + nome); `sconosciuto` se la bobina non ha un profilo, `-` se lo slot è vuoto |
| `sensor.k2_cfs_<n>_slot_<m>_percent` | Residuo RFID (%); disponibile solo per bobine RFID |
| `sensor.k2_cfs_external_filament`, `sensor.k2_cfs_external_percent` | Bobina esterna |
| `sensor.k2_cfs_active_slot` | `CFS 1 - Slot 2`, `External` o `None` |
| `sensor.k2_cfs_operation` | `idle` oppure `load / feeding_to_buffer` e simili |
| `sensor.k2_cfs_state` | Stato del box (`IDLE`, `PRINT`, ...) con i codici di stato come attributi |
| `binary_sensor.k2_cfs_filament_at_toolhead` | `box.filament_detected` |
| `binary_sensor.k2_cfs_connected` | Moonraker connesso e Klippy pronto (diagnostica) |
| `switch.k2_cfs_runout_swap`, `..._unload_after_print`, `..._read_rfid_on_insert`, `..._read_rfid_at_startup`, `..._clog_detection` | Le cinque opzioni del CFS |

![Entità dell'integrazione](docs/images/entities-it.png)

I sensori degli slot mantengono gli attributi del package YAML (`type`,
`color_hex`, `selected`, `vendor`, `name`, `rfid`, `present`, `loaded`, `source`,
`target_temp`, `remaining_m`, `total_m`, `slot_index`, più `filament_id` e
`rfid_active`), quindi la `k-cfs-card` di
[ha_creality_ws](https://github.com/3dg1luk43/ha_creality_ws) funziona con la stessa
configurazione di prima (`k_cfs_card.yaml` in K2-OpenHost). Unica differenza: il
cambio bobina a fine filamento ora è un interruttore (`switch.k2_cfs_runout_swap`)
invece di un sensore binario.

## Card

L'integrazione serve `/k2_openhost/k2-openhost-cfs-card.js` e la aggiunge da sola
alle risorse delle dashboard, con una versione che cambia a ogni modifica della
card: gli aggiornamenti si vedono dopo un refresh del browser. Con le dashboard in
modalità YAML, dove le risorse non si possono modificare, la card viene caricata
invece in ogni pagina del frontend.

Aggiungila dal selettore delle card (**K2-OpenHost CFS**) oppure in YAML:

```yaml
type: custom:k2-openhost-cfs-card
# tutto facoltativo:
entry_id: 01J...          # solo con più di una stampante
title: CFS
confirm: true             # chiede conferma prima di carico, scarico e scansione RFID
mainsail_url: http://192.168.1.50
```

Cosa mostra la card, dall'alto in basso:

- **Chip di stato**: stato del box, lo slot che alimenta la testina, lo stato del
  rilevamento intasamento/groviglio.
- **Percorso del filamento**: slot → encoder → buffer → testina, con la temperatura
  dell'hotend; durante un carico o uno scarico la fase in corso è animata.
- **Unità CFS**: temperatura, umidità e una tessera per slot con materiale, nome,
  temperatura di stampa, residuo RFID, origine (RFID, libreria, manuale) e pressure
  advance / flusso massimo. I pulsanti della tessera caricano lo slot, modificano il
  filamento, mostrano i dati RFID o rileggono il tag.
- **Cambio a fine bobina**: la sequenza attiva di bobine identiche e i gruppi che
  possono sostituirsi a vicenda.

Nell'intestazione ci sono la scansione RFID di tutti gli slot, lo scarico e il menu
con le cinque opzioni del CFS:

![Menu delle opzioni](docs/images/card-settings-it.png)

La matita di uno slot apre il dialogo del filamento: scegli un profilo dalla
libreria filamenti (con filtri per marca/materiale e ricerca) e il colore di questa
bobina, oppure inserisci un profilo manuale. La libreria viene letta dalla
stampante quando si apre il dialogo.

| Libreria | Manuale |
| --- | --- |
| ![Profilo dalla libreria](docs/images/dialog-library-it.png) | ![Profilo manuale](docs/images/dialog-manual-it.png) |

Tema chiaro:

![Card con il tema chiaro](docs/images/card-it-light.png)

La card riceve i dati live con il comando websocket `k2_openhost/subscribe`, carica
la libreria filamenti con `k2_openhost/library` ed esegue le azioni qui sotto.

## Azioni

Ogni azione accetta un `entry_id` facoltativo (obbligatorio solo con più di una
stampante). I blocchi sono gli stessi del pannello CFS di Mainsail; un'azione
rifiutata restituisce un errore che spiega il motivo, e Kalico ricontrolla dal suo
lato.

| Azione | G-code | Rifiutata quando |
| --- | --- | --- |
| `k2_openhost.load_slot` (`slot`, `flush`, `wait`) | `BOX_SELECT_SLOT` | in stampa/pausa, bobina esterna, slot vuoto o già caricato |
| `k2_openhost.unload` (`wait`) | `BOX_UNLOAD` | in stampa/pausa, nulla caricato |
| `k2_openhost.rfid_scan` (`wait`) | `BOX_RFID_SCAN` | in stampa/pausa |
| `k2_openhost.rfid_read_slot` (`slot`) | `_BOX_RFID_READ_SLOT` | in stampa/pausa, esterna, vuoto, caricato verso la testina |
| `k2_openhost.assign_slot` (`slot`, `filament_id`, `color`) | `_BOX_SLOT_ASSIGN` | slot gestito da RFID o con tag sconosciuto; in stampa, la bobina esterna e gli slot usati dalla stampa (slot caricato e la sua catena di riserva) |
| `k2_openhost.set_slot` (`slot`, `material`, `color`, `target_temp`, `brand`, `name`) | `_BOX_SLOT_SET` | come `assign_slot` |
| `k2_openhost.clear_slot` (`slot`) | `_BOX_SLOT_CLEAR` | come `assign_slot`, oppure `profile_clearable` falso |
| `k2_openhost.set_setting` (`setting`, `enabled`) | `_BOX_SET_*` | — |
| `k2_openhost.recover` (`wait`) | `box.recovery.retry_command` | nessuna operazione bloccata |
| `k2_openhost.get_library` (`refresh`) | — | restituisce `{filaments: [...]}` |

Tutte richiedono anche Moonraker connesso, il driver del CFS pronto e la mappatura
di stampa attiva. Gli slot sono indici globali come in `box.py`: CFS 1 = 0-3,
CFS 2 = 4-7, e la bobina esterna viene dopo l'ultimo slot dei CFS.

Carico, scarico, scansione RFID e ripristino possono durare minuti, quindi di
default l'azione termina appena Moonraker ha ricevuto il comando. Se il comando
fallisce dopo, l'errore va nel log e parte un evento `k2_openhost_command_failed`
(`entry_id`, `command`, `error`). Con `wait: true` l'azione aspetta il risultato.

Esempi:

```yaml
# Carica lo slot 3 del CFS 1 alla pressione di un pulsante
action: k2_openhost.load_slot
data:
  slot: 2
```

```yaml
# La libreria filamenti, per esempio in uno script
action: k2_openhost.get_library
response_variable: library
```

```yaml
# Notifica quando un comando in background fallisce
triggers:
  - trigger: event
    event_type: k2_openhost_command_failed
actions:
  - action: notify.notify
    data:
      message: "{{ trigger.event.data.command }}: {{ trigger.event.data.error }}"
```

## Risoluzione dei problemi

| Sintomo | Cosa controllare |
| --- | --- |
| La configurazione dice *Moonraker non raggiungibile* | Host e porta della macchina con Moonraker (7125 di default), non lo schermo della stampante; firewall tra Home Assistant e quell'host. |
| La configurazione dice *Moonraker ha rifiutato la richiesta* | Aggiungi l'indirizzo di Home Assistant a `trusted_clients` in `moonraker.conf`, oppure crea una chiave API in Mainsail/Moonraker e inseriscila. |
| La configurazione dice *Klipper non ha l'oggetto box* | Kalico non è una build K2-OpenHost con il modulo box, oppure Klippy non è ancora pronto (controlla in Mainsail). |
| Le entità sono non disponibili | `binary_sensor.k2_cfs_connected` mostra il collegamento: spento finché Moonraker non risponde o Klippy si riavvia. L'integrazione si ricollega da sola (attesa da 1 a 60 s). |
| Gli ID delle entità finiscono con `_2` | Il package YAML era ancora caricato quando hai aggiunto l'integrazione: toglilo, elimina le vecchie entità, poi rinomina o aggiungi di nuovo. |
| La card dice che l'integrazione non è configurata | L'integrazione non è caricata, oppure `entry_id` nella card è sbagliato; con una sola stampante non metterlo. |
| La card è la versione vecchia | Elimina la risorsa `/local/k2-openhost-cfs-card.js` (vedi *Se usavi il package YAML*) e aggiorna il browser. |
| Un'azione dice *Non disponibile mentre la stampante è in stato printing* | Stessa regola di Mainsail: carico, scarico e comandi RFID aspettano la fine della stampa. |

Log di debug:

```yaml
logger:
  logs:
    custom_components.k2_openhost: debug
```

## Sviluppo

Home Assistant non gira su Windows; esegui i test su Linux o WSL:

```bash
python3 -m venv .venv && .venv/bin/pip install pytest-homeassistant-custom-component
.venv/bin/python -m pytest
```

## Licenza

GPL-3.0-or-later (vedi [LICENSE](LICENSE)). La card deriva dal pannello CFS di
mainsail-k2openhost (GPL-3.0). Usa i tracciati delle Material Design Icons di
Pictogrammers (Apache-2.0).
