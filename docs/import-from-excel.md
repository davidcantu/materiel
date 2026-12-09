# Spreadsheet import / export

Materiel uses **Excel `.xlsx` workbooks** for bulk data — not a user-facing JSON file format.

## Export spreadsheet

**Settings → Data → Export spreadsheet…** writes a `.xlsx` workbook with tabs:

| Sheet            | Contents                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| **Summary**      | Brand-styled dashboard: lifetime rounds, this year, builds, inventory; yearly bar graphic; top barrels |
| **Inventory**    | All parts (includes **Muzzle type**; filterable header row)                                            |
| **Builds**       | Complete systems                                                                                       |
| **Logs**         | Session history (includes Year column)                                                                 |
| **Round Counts** | Lifetime rounds by tracked part + yearly totals from logs                                              |
| **Ammo**         | On-hand ammo lots                                                                                      |

Lifetime / yearly round totals on Summary and Round Counts are calculated from **shooting logs** (logs drive wear). Part `totalRoundCount` values are also listed for wear components.

## Blank template + import

**Settings → Data** supports:

1. **Download blank template…** — Read me tab + Inventory / Builds / Logs / Ammo headers; one sample Inventory row and one sample Ammo row (same headers as export).
2. **Import spreadsheet…** — pick a `.xlsx` (blank template, edited template, Google Sheets download, or a Materiel export).

Import rules:

- Headers on Inventory / Builds / Logs / Ammo must match export column names.
- Part IDs on Inventory must match Action/Primary, Barrel, Chassis/Furniture, Optic, and Suppressor cells on Builds.
- Log **Build ID** should match Builds **ID** (or use a unique **Barrel ID** when that barrel has exactly one build).
- Existing part / build / ammo IDs are **reused**; new rows are created.
- **Summary** and **Round Counts** sheets are ignored (derived / display-only).
- Bolt builds without Chassis get a shared placeholder chassis.

### Simple vs Advanced

- **Simple (wear-first):** fill **Inventory** (Barrel, Action, Pistol, Lower, Trigger, Suppressor). Skip **Builds** until Advanced. Add **Logs** once builds exist (or import Builds later).
- **Advanced:** also fill **Builds** (Action/Primary + Barrel; Chassis/Furniture optional). Prefer Log **Build ID**.

### Required columns

| Sheet     | Required                                                                                     |
| --------- | -------------------------------------------------------------------------------------------- |
| Inventory | ID, Type, Manufacturer (Serial for Action / Lower / Pistol / Frame / serialized Suppressors) |
| Builds    | Name, Action/Primary, Barrel                                                                 |
| Logs      | Date (YYYY-MM-DD), Location, Rounds, plus Build ID and/or Barrel ID                          |
| Ammo      | Type (Factory\|Handload), Cartridge, Qty, Acquired (YYYY-MM-DD)                              |

**Muzzle type** on Inventory: `Suppressor` or `Brake` for Suppressor rows.

## Why builds need furniture

Builds require **Action + Barrel + Chassis** (bolt) or equivalent core slots. Shooting logs attach to **builds**, not bare parts. Missing furniture can use the placeholder chassis; swap a real chassis later in the app.

## Nonstandard sheets

If a spreadsheet does **not** match Materiel headers, reshape columns to match this template (or export once and copy headers), then Import spreadsheet. There is no Settings JSON import path.
