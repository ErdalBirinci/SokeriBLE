# SokeriBLE

**A Web Bluetooth reader for the standard Bluetooth Glucose Profile.**

![SokeriBLE landing page](docs/screenshots/hero.png)

[![Deploy](https://github.com/ErdalBirinci/SokeriBLE/actions/workflows/deploy.yml/badge.svg)](https://github.com/ErdalBirinci/SokeriBLE/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f5f4e.svg)](LICENSE)
[![Web Bluetooth](https://img.shields.io/badge/Web%20Bluetooth-GATT%200x1808-0f5f4e.svg)](https://www.bluetooth.com/specifications/specs/glucose-profile-1-0-1/)

**Live app:** https://erdalbirinci.github.io/SokeriBLE/  
**Demo without a meter:** https://erdalbirinci.github.io/SokeriBLE/?demo=1  
**Part of:** [Sokeri Labs](https://erdalbirinci.github.io/SokeriLabs/) — the hub for the whole family of tools.

> **SokeriBLE** is both the application and the repository: *sokeri* (sugar) over Bluetooth Low Energy. Source at [ErdalBirinci/SokeriBLE](https://github.com/ErdalBirinci/SokeriBLE).

---

## Table of contents

- [The problem](#the-problem)
- [What SokeriBLE does](#what-sokerible-does)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Browser support](#browser-support)
- [Compatibility](#compatibility)
- [How it works](#how-it-works)
- [The Glucose Service, byte by byte](#the-glucose-service-byte-by-byte)
- [Data output](#data-output)
- [Privacy and security model](#privacy-and-security-model)
- [Limitations and non-goals](#limitations-and-non-goals)
- [Project structure](#project-structure)
- [Development](#development)
- [Deployment](#deployment)
- [Design notes](#design-notes)
- [License and disclaimer](#license-and-disclaimer)

---

## The problem

A modern fingerstick meter stores hundreds of readings. Getting them out is the hard part: most manufacturers expect you to install a closed desktop application, create a cloud account, and let a vendor service hold your medical history. Some meters only expose their data through a phone app that stops being supported after a few years.

The meter itself, however, is often speaking an open standard the whole time. Bluetooth SIG's **Glucose Profile (GLP)** and **Glucose Service (GLS)** define a service at `0x1808` with a measurement characteristic, optional context, and a command channel for replaying the stored history. Browsers have shipped a GATT client for years: Web Bluetooth.

## What SokeriBLE does

SokeriBLE is a static web application that acts as a GLS **collector**:

1. Requests a Bluetooth device through the browser's native chooser, filtered to the Glucose Service.
2. Connects over GATT and walks the GLS tree: Glucose Measurement (`0x2A18`), Measurement Context (`0x2A34`), Glucose Feature (`0x2A51`) and the Record Access Control Point (`0x2A52`).
3. Reads the meter's static metadata — battery level, manufacturer, model, firmware and feature bitfield.
4. Writes `Report Stored Records / All records` (`0x01 0x01`) to the RACP and decodes every notification that follows.
5. Decodes glucose concentration (kg/L or mol/L), sample type and location, meal, tester, health, carbohydrate, medication, HbA1c and the 12-bit sensor status field.
6. Presents the history as stats, a target-band trend chart, and a searchable table where each row can reveal its raw GATT frame.
7. Exports the session as **CSV** or **JSON**, generated entirely in the browser.

There is no backend, no account, no analytics, no cookie and no upload. Close the tab and the readings are gone; the export is the only copy.

### Feature summary

| Area | What you get |
| --- | --- |
| Connection | Web Bluetooth device chooser filtered by `0x1808`, plus a "scan all devices" fallback for quiet advertisers |
| History sync | RACP `Report Stored Records` (all records), streaming progress, 5 s idle and 30 s total guards |
| Live values | Notifications stay subscribed after a sync, so a new fingerstick appears as it happens |
| Decoding | Complete GLS 1.0.1 measurement and context parsers, including SFLOAT edge cases (`NaN`, `NRes`, ±Infinity) |
| Units | Base-unit-correct conversion to mg/dL or mmol/L, switchable at any time |
| Context | Meal, tester, health, carbohydrate grams, medication amount/unit, HbA1c |
| Safety signals | All 12 Sensor Status Annunciation bits, with severity styling |
| Meter info | Battery, manufacturer, model, firmware, feature flags |
| Inspector | Per-row raw hex for `0x2A18` and `0x2A34`, plus decoded flags and base value |
| Export | CSV (23 columns) and JSON (v1 format), copy-to-clipboard |
| Demo | Deterministic sample session encoded and decoded through the real parsers |

---

## Screenshots

### Landing page

A light, editorial presentation: warm paper background, Instrument Serif display type, a single deep-green accent, and a product mock that mirrors the real reader.

![Landing page](docs/screenshots/hero.png)

### The reader, after a sync

Meter identity, battery, feature flags, session log, and four summary cards: latest reading, average, time in range, and the span of the stored history.

![Reader overview](docs/screenshots/reader-overview.png)

### Trend and time in range

A hand-rolled SVG chart with a 70–180 mg/dL target band, per-reading classification, and a low / in-range / high distribution bar. Axis labels use the meter's own wall-clock time.

![Glucose trend](docs/screenshots/trend.png)

### Readings, filters and the frame inspector

Search by meal, date, value or status flag; sort by time or value; open any row to see the exact bytes the meter sent, decoded field by field.

![Readings table with an open frame inspector](docs/screenshots/readings.png)

### Compatibility

The matrix is deliberately about the standard, not about brands: if the meter does not expose `0x1808`, it is out of scope.

![Compatibility table](docs/screenshots/compatibility.png)

### Mobile

The layout collapses to a single column; the reader stays fully usable on a phone-sized viewport.

<img src="docs/screenshots/mobile.png" alt="Mobile layout" width="360" />

---

## Quick start

### Use the hosted app

1. Open **https://erdalbirinci.github.io/SokeriBLE/** in Chrome or Edge.
2. Wake your meter and keep it nearby.
3. Press **Connect a meter** and choose it in the browser dialog.
4. If the meter asks for pairing, bond it once in your operating system's Bluetooth settings, then connect again.
5. Press **Sync stored records** if the automatic sync does not start.

No meter at hand? Open **`?demo=1`** for a complete sample session, or press **Try sample data**.

### Run locally

```bash
npm install
npm run dev        # http://127.0.0.1:5173
```

Web Bluetooth requires a secure context. `localhost` / `127.0.0.1` counts as secure, so the local server can talk to a meter.

Other commands:

```bash
npm test           # protocol decoder tests (node:test, no browser needed)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
```

---

## Browser support

| Browser | Status | Notes |
| --- | --- | --- |
| Chrome (desktop, Windows / macOS / Linux) | ✅ | Primary target |
| Edge (desktop) | ✅ | Chromium, same implementation |
| Opera (desktop) | ✅ | Chromium-based |
| Chrome for Android | ✅ | Works over HTTPS; the system chooser appears |
| Safari (macOS / iOS / iPadOS) | ❌ | No Web Bluetooth; Bluefy is an alternative but not tested here |
| Firefox | ❌ | No Web Bluetooth implementation |

Requirements:

- **Secure context** — HTTPS or `localhost`. GitHub Pages serves HTTPS.
- **A user gesture** to open the device chooser. Every connect path in SokeriBLE starts from a click.
- A Bluetooth adapter that the browser can use. On Linux, BlueZ and Chromium's Web Bluetooth flag support vary by distribution.

The app detects the absence of `navigator.bluetooth` and swaps the connect card for an explanation plus a sample-data path.

---

## Compatibility

SokeriBLE implements the **Bluetooth SIG Glucose Service**, not a manufacturer protocol. That is the entire compatibility model.

| Meter family | Transport | `0x1808` | Notes |
| --- | --- | --- | --- |
| Contour Next One | BLE GATT | Reported working | Pair once in the OS, wake the meter, then connect. Firmware and region can change what is exposed. |
| Generic GLS meters / OEM sensors | BLE GATT | Supported | Needs Glucose Measurement notifications and an RACP with write + indicate. Silicon vendor reference sensors are a common example. |
| Accu-Chek Guide / Instant / Performa Connect | BLE, vendor service | Not supported | Proprietary protocol; not reverse-engineered here. |
| FreeStyle Libre sensors | NFC / vendor BLE | Not supported | Not a fingerstick record and not published through GLS. |
| Contour Next / Next USB | USB HID | Not applicable | Wired meters are outside browser reach. |

Community reports only. If a meter is missing from the chooser:

- it may not advertise `0x1808` in its advertising packet — try **Scan all devices**;
- it may already be connected to a vendor app on your phone;
- it may require OS-level bonding before it will accept an RACP write.

SokeriBLE refuses to guess at private services. A device without the standard service produces a clear error instead of a half-working connection.

---

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant B as Browser (SokeriBLE)
    participant M as Glucose meter (GATT server)

    U->>B: Click "Connect a meter"
    B->>M: requestDevice({ filters: [{ services: [0x1808] }] })
    M-->>U: Native Bluetooth chooser
    U->>B: Select meter
    B->>M: GATT connect
    B->>M: getPrimaryService(0x1808)
    B->>M: Read 0x2A51 Glucose Feature
    B->>M: Read 0x180F Battery Level, 0x180A Device Information
    B->>M: startNotifications(0x2A18, 0x2A34, 0x2A52)
    B->>M: Write 0x2A52 = 01 01 (Report Stored Records / All records)
    loop One notification per stored reading
        M-->>B: 0x2A18 Glucose Measurement
        opt Context Information Follows flag is set
            M-->>B: 0x2A34 Measurement Context
        end
        B-->>U: Row appended, progress updated
    end
    M-->>B: 0x2A52 indication = 06 01 01 (Response / Report / Success)
    B-->>U: Summary, chart, table, export
```

### Sync lifecycle

1. **Subscribe before writing.** Notifications for measurement and context are enabled first; otherwise a fast meter can emit records before the client is listening.
2. **Write the request.** `0x01` (`Report Stored Records`) and `0x01` (`All records`). The app prefers `writeValueWithResponse` and falls back to `writeValue` on stacks that only expose the unqualified write.
3. **Assemble records.** A measurement with the *Context Information Follows* flag is buffered for 1.2 s so its context notification can be matched by sequence number. If no context arrives, the measurement is emitted alone rather than dropped.
4. **Stop on the meter's own terms.** The RACP response indication resolves the sync. Two watchdogs protect against silent firmware: 5 s of no traffic and 30 s total.
5. **Keep listening.** After a sync the notification subscription stays active, so a new test on the meter appears in the table without another request.

### Duplicate handling

Records are keyed by their GLS **sequence number**. Requesting the full history twice replaces records instead of appending them, so the table stays a set rather than a log of transfers.

### Units

GLS stores glucose in base units:

- **kg/L** when the unit flag is `0` — displayed conventionally as mg/dL: `mg/dL = kg/L × 100 000`
- **mol/L** when the unit flag is `1` — displayed conventionally as mmol/L: `mmol/L = mol/L × 1000`

The app keeps both representations per record and converts with `1 mmol/L = 18.0182 mg/dL`. Target range is 70–180 mg/dL (3.9–10.0 mmol/L), used only for the chart band and in-range statistic.

### Timestamps

The profile has no timezone. Base Time is the meter's own wall clock, optionally shifted by a signed minute offset. SokeriBLE builds the instant from UTC parts and formats it in UTC, so a reading taken at 08:12 shows as 08:12 regardless of the viewer's timezone. It is labelled *recorded by the meter* and never silently adjusted to the computer's clock.

---

## The Glucose Service, byte by byte

This is the reference the decoder is built from. All multi-byte fields are little-endian.

### UUIDs

| Role | UUID | Properties used |
| --- | --- | --- |
| Glucose Service | `0x1808` | Primary service |
| Glucose Measurement | `0x2A18` | Notify |
| Glucose Measurement Context | `0x2A34` | Notify (optional) |
| Glucose Feature | `0x2A51` | Read |
| Record Access Control Point | `0x2A52` | Write + Indicate |
| Battery Service / Level | `0x180F` / `0x2A19` | Read (optional) |
| Device Information | `0x180A` | Read manufacturer `0x2A29`, model `0x2A24`, firmware `0x2A26` |

### Glucose Measurement (`0x2A18`)

| Offset | Field | Type | Condition |
| --- | --- | --- | --- |
| 0 | Flags | `u8` | Always |
| 1–2 | Sequence Number | `u16` | Always |
| 3–4 | Base Time: year | `u16` | Always |
| 5 | Base Time: month | `u8` | Always |
| 6 | Base Time: day | `u8` | Always |
| 7 | Base Time: hour | `u8` | Always |
| 8 | Base Time: minute | `u8` | Always |
| 9 | Base Time: second | `u8` | Always |
| 10–11 | Time Offset | `s16` minutes | Flags bit 0 |
| 12–13 | Glucose Concentration | SFLOAT (kg/L or mol/L) | Flags bit 1 |
| 14 | Type `[7:4]` / Sample Location `[3:0]` | `u8` | Flags bit 1 |
| 15–16 | Sensor Status Annunciation | `u16` | Flags bit 3 |

Flags:

| Bit | Meaning |
| --- | --- |
| 0 | Time Offset present |
| 1 | Glucose Concentration and Type/Sample Location present |
| 2 | Concentration unit is `mol/L` (otherwise `kg/L`) |
| 3 | Sensor Status Annunciation present |
| 4 | Context Information Follows (a `0x2A34` notification follows) |

### Glucose Measurement Context (`0x2A34`)

Order: Flags (`u8`), Sequence Number (`u16`), optional Extended Flags when bit 7 is set, then each optional group in flag order:

| Flag bit | Group |
| --- | --- |
| 0 | Carbohydrate ID (`u8`) + Carbohydrate (`SFLOAT`, kg) |
| 1 | Meal (`u8`) |
| 2 | Tester `[7:4]` + Health `[3:0]` |
| 3 | Exercise Duration (`u16`, seconds) + Exercise Intensity (`u8`, %) |
| 4 | Medication ID (`u8`) + Medication (`SFLOAT`, kg or L) |
| 5 | Medication unit is litres (otherwise kilograms) |
| 6 | HbA1c (`SFLOAT`, %) |
| 7 | Extended Flags present (`u8`, reserved) |

### RACP (`0x2A52`)

Request used by this app:

```
01 01        Report Stored Records, All records
```

| Op code | Procedure | | Response code | Meaning |
| --- | --- | --- | --- | --- |
| `0x01` | Report Stored Records | | `0x01` | Success |
| `0x02` | Delete Stored Records | | `0x02` | Op code not supported |
| `0x03` | Abort Operation | | `0x03` | Invalid operator |
| `0x04` | Report Number of Stored Records | | `0x04` | Operator not supported |
| `0x05` | Number of Stored Records response | | `0x05` | Invalid operand |
| `0x06` | Response Code | | `0x06` | No records found |
| | | | `0x07` | Abort unsuccessful |
| | | | `0x08` | Procedure not completed |
| | | | `0x09` | Operand not supported |

A response indication is always `06 <request-opcode> <response-code>`, for example `06 01 01` for a successful full report.

### SFLOAT

A 16-bit IEEE 11073-20601 short float: 4-bit signed exponent in bits 15..12, 12-bit signed mantissa in bits 11..0. Special values are checked before decoding:

| Raw | Meaning |
| --- | --- |
| `0x07FF` | NaN |
| `0x0800` | NRes (not at this resolution) |
| `0x07FE` | +Infinity |
| `0x0802` | −Infinity |

The decoder returns `null` for special values instead of a fabricated number, and the UI renders an em dash.

### Sensor Status Annunciation

| Bit | Signal | Severity |
| --- | --- | --- |
| 0 | Low battery at time of measurement | warn |
| 1 | Sensor malfunction or fault | critical |
| 2 | Insufficient sample size | critical |
| 3 | Strip insertion error | critical |
| 4 | Incorrect strip type | critical |
| 5 | Result higher than device can process | warn |
| 6 | Result lower than device can process | warn |
| 7 | Temperature too high | warn |
| 8 | Temperature too low | warn |
| 9 | Read interrupted — strip pulled too soon | critical |
| 10 | General device fault | critical |
| 11 | Time fault — timestamp may be inaccurate | warn |

---

## Data output

### CSV

One row per reading, RFC 4180 quoting, UTF-8 with a BOM so Excel opens it correctly. Columns:

| Column | Description |
| --- | --- |
| `measured_at` | Meter wall-clock timestamp, ISO 8601 |
| `glucose` | Value in the preferred display unit |
| `unit` | `mg/dL` or `mmol/L` |
| `glucose_mg_dl` / `glucose_mmol_l` | Both representations |
| `sample_type` / `sample_type_code` | e.g. Capillary whole blood, `1` |
| `sample_location` / `sample_location_code` | e.g. Finger, `1` |
| `meal` / `meal_code` | Preprandial, Postprandial, Fasting, Casual, Bedtime |
| `tester` | Self, health care professional, laboratory, not available |
| `health` | Health state reported with the record |
| `carbohydrate_g` | Carbohydrate grams (from kg base unit) |
| `medication` / `medication_unit` | Insulin type, amount in mg or mL |
| `hba1c_percent` | HbA1c when the meter attaches it |
| `sensor_status` | Raw 16-bit field |
| `sensor_flags` | Semicolon-separated decoded warnings |
| `sequence` | GLS sequence number |
| `flags` | Measurement flags, hex |
| `raw_measurement_hex` | Exact `0x2A18` payload |
| `raw_context_hex` | Exact `0x2A34` payload |

Filename: `sokerible-YYYYMMDD-HHmm.csv`.

### JSON

```json
{
  "format": "sokerible.readings",
  "version": 1,
  "exported_at": "2026-12-05T19:42:11.000Z",
  "source": {
    "app": "SokeriBLE",
    "service": "0x1808",
    "profile": "Bluetooth SIG Glucose Profile 1.0.1"
  },
  "device": {
    "name": "Contour Next One",
    "id": "…",
    "battery": 84,
    "manufacturer": "…",
    "model": "…",
    "firmware": "…",
    "features": ["Low battery detection", "Multiple bond support"]
  },
  "preferred_unit": "mg/dL",
  "count": 39,
  "readings": [
    {
      "measured_at": "2026-12-05T21:06:00.000Z",
      "time_source": "meter",
      "time_offset_minutes": 0,
      "glucose": 149,
      "unit": "mg/dL",
      "glucose_mg_dl": 149,
      "glucose_mmol_l": 8.3,
      "concentration_base_value": 0.00149,
      "concentration_base_unit": "kg/L",
      "sequence": 39,
      "sample": {
        "type": "Capillary whole blood",
        "type_code": 1,
        "location": "Finger",
        "location_code": 1
      },
      "context": {
        "meal": "Casual",
        "meal_code": 4,
        "tester": "Self",
        "health": "No health issues",
        "carbohydrate_g": 39,
        "hba1c_percent": null
      },
      "sensor_status": 0,
      "sensor_flags": [],
      "flags": "0x13",
      "raw_measurement_hex": "13 27 00 ea 07 0c 05 15 06 00 00 00 95 b0 11 00 00",
      "raw_context_hex": "07 27 00 03 27 d0 04 15"
    }
  ]
}
```

JSON is also available through **Copy JSON**, which writes the same document to the clipboard.

---

## Privacy and security model

| Property | Implementation |
| --- | --- |
| No backend | The deployed artefact is static HTML, CSS and JS. There is no API route to send data to. |
| No third-party requests | Fonts are self-hosted through `@fontsource`; no analytics, tag manager or error reporter is loaded. |
| In-memory session | Readings live in a JavaScript array. There is no `localStorage`, IndexedDB or cookie holding health data. |
| Local files | CSV and JSON are produced with `Blob` + object URLs and a synthetic download link. |
| Read-only | The only GATT write is the standard RACP report request. The app has no delete, no clock write, no calibration write. |
| Minimal permissions | `requestDevice` asks for the Glucose Service only; Battery and Device Information are optional services, requested but tolerated when absent. |
| Untrusted device data | Device names and characteristic strings are HTML-escaped before rendering. |

Threat model notes:

- Web Bluetooth enforces its own permission prompt per origin and per device; SokeriBLE cannot connect silently.
- The page never handles account credentials because there are none.
- A compromised meter can of course send nonsense values; the decoder validates lengths and special values, but it cannot validate medical truth. Verify readings on the meter.

---

## Limitations and non-goals

- **No vendor protocols.** Accu-Chek, Libre and similar devices that use private services are not supported, and adding reverse-engineered protocols is out of scope.
- **GLS only, not CGM.** Continuous glucose monitoring uses CGMS (`0x181F`), a different service with a different record model.
- **No write operations.** The RACP delete procedure is deliberately not implemented; the meter's history is the source of truth.
- **No background sync.** A tab must stay open; browsers do not expose Web Bluetooth to service workers.
- **No iOS Safari.** Web Bluetooth is absent there.
- **Bonding is outside the browser.** If the OS has not paired with the meter, an authenticated RACP write can fail with `NetworkError` or `SecurityError`; SokeriBLE explains this rather than pretending to fix it.
- **Meter clock drift is preserved.** Timestamps come from the meter and are not "corrected".
- **Not every GLS meter advertises the service.** The "scan all devices" path helps, but a meter that never advertises `0x1808` still will not appear in the filtered chooser.
- **Demo is synthetic.** `?demo=1` never touches Bluetooth and must not be read as medical data.

---

## Project structure

```
.
├── index.html                    # Landing page + reader mount point
├── src
│   ├── main.ts                   # Bootstrap, global CTAs, demo URL, sticky header
│   ├── app.ts                    # Reader state machine and rendering
│   ├── styles.css                # Design tokens + all component styles
│   ├── lib
│   │   ├── glucose.ts            # GLS constants, decoders, encoders, conversions
│   │   ├── glucose.test.ts       # Protocol tests (node:test)
│   │   ├── bluetooth.ts          # Web Bluetooth session: GATT, RACP, notifications
│   │   ├── export.ts             # CSV/JSON serialisers, download, clipboard
│   │   ├── demo.ts               # Deterministic sample history
│   │   └── format.ts             # Meter-time formatting, escaping, plurals
│   ├── ui
│   │   ├── chart.ts              # SVG trend chart + distribution maths
│   │   └── toast.ts              # Lightweight status toast
│   └── types
│       └── web-bluetooth.d.ts    # Minimal ambient Web Bluetooth types
├── docs/screenshots              # README images
├── .github/workflows/deploy.yml  # Build, test, deploy to GitHub Pages
├── vite.config.ts                # Relative base for portable static hosting
└── package.json
```

### Design boundaries

- `glucose.ts` is pure: `DataView` in, typed record out. It has no DOM or Bluetooth dependency, which is why it can be tested with `node --test`.
- `bluetooth.ts` owns the session, GATT discovery, notification plumbing and RACP state. It reports readings through callbacks.
- `app.ts` owns presentation state: sort, filter, unit, expanded frame, messages. It never parses bytes itself.
- The chart is a pure string renderer. No chart library, no canvas, no runtime dependency.

---

## Development

```bash
npm install
npm run dev
```

The dev server binds to `127.0.0.1` so Web Bluetooth sees a secure context. On Windows, `npm run dev` uses Vite's `--host 127.0.0.1`.

### Tests

```bash
npm test
```

Nine protocol tests run on Node's built-in test runner (Node 24 strips TypeScript natively):

- full kg/L measurement decode
- timezone-independent meter timestamps and time offset
- mol/L measurement decode
- SFLOAT exponents and special values
- measurement context tags and carbohydrate scaling
- Glucose Feature bitfield
- RACP success / no-records / non-response
- base-unit conversions
- truncated frames rejected instead of guessed

The tests caught two real bugs during development: an SFLOAT mantissa that was scaled one exponent too far, and a context parser that skipped a byte after the flags field. Both are now regression-covered.

### Build

```bash
npm run build
```

`tsc --noEmit` runs first, then Vite emits `dist/`. Typical production output:

| Asset | Size | Gzip |
| --- | --- | --- |
| JavaScript | ~54 kB | ~17 kB |
| CSS | ~37 kB | ~8 kB |
| Fonts (self-hosted, subset) | loaded on demand | — |

`base: './'` keeps the build portable across project sites, custom domains and local preview.

### Adding a device

1. Check whether the meter advertises Glucose Service `0x1808` (a generic BLE scanner helps).
2. If it does but sync fails, log the RACP traffic and compare it with the tables above.
3. If it does not, it is out of scope for this project — a vendor protocol belongs in its own adapter, not in a GLS reader.

---

## Deployment

The workflow at `.github/workflows/deploy.yml` runs on every push to `main`:

1. `npm ci`
2. `npm test`
3. `npm run build`
4. Upload `dist/` as a Pages artefact
5. Deploy with `actions/deploy-pages`

Repository settings required once:

- **Settings → Pages → Source: GitHub Actions**
- **Settings → Actions → General → Workflow permissions:** read and write is not required; the workflow uses the Pages OIDC permissions declared in the file.

The site is served over HTTPS at `https://<user>.github.io/SokeriBLE/`, which satisfies Web Bluetooth's secure-context requirement.

---

## Design notes

The interface is intentionally calm rather than clinical or dashboard-heavy:

- **Palette:** warm paper (`#f8f6f1`), ink (`#121917`), one deep green accent (`#0f5f4e`), amber for lows, terracotta for highs.
- **Typography:** Instrument Serif for display headings; Inter for UI and data; a system monospace for hex frames.
- **Surfaces:** 1px hairlines, 18–24 px radii, shadows used sparingly, no glassmorphism beyond the sticky header.
- **Data integrity cues:** the target band is subtle, warning colours are reserved for actual sensor flags, and every record is traceable to its raw bytes.
- **Accessibility:** visible focus rings, `aria-live` status regions, labelled controls, keyboard-operable disclosures, reduced-motion support, and a skip link.

---

## License and disclaimer

MIT © 2026 Erdal Birinci. See [LICENSE](LICENSE).

**SokeriBLE is not a medical device.** It is a read-only data access tool for meters you own. It does not diagnose, treat, dose, alert or replace your meter. Confirm every value on the device itself and with a qualified clinician before making any treatment decision.

Not affiliated with Roche, Ascensia, Abbott or any other meter manufacturer. Bluetooth is a trademark of the Bluetooth SIG.
