# SmartTour Web (step 1)
Installable web app (PWA) for the SmartTour route order. Static files only. Data stays in the browser (localStorage); nothing is uploaded.
- Import `.smarttour` (JSON, zip, BOM, UTF-16), schedule rules per stop, official house points offline (ALKIS), straight-line ordering (deterministic iterated local search), export.
- No key in this page. The ORS field in Settings is stored only in the visitor's browser and is not used yet. No road routing in this version.
- Address data: GeoBasis-DE / LVermGeo SH, CC BY 4.0 (modified: converted to WGS84, subset of Kreise 58 and 59).
- Tests: `node test.mjs` (synthetic). `node test_alkis.mjs <file.smarttour>` runs against a local tour file; no tour data belongs in this repo.
