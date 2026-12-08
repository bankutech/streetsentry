# StreetSentry — Road Infrastructure Intelligence & Prioritization Platform

StreetSentry is a research-oriented Data Science and full-stack smart city platform that combines citizen-submitted road photographs, server-side **Gemini Vision** damage classification mapped to the **RDD2022** taxonomy (`D00`, `D10`, `D20`, `D40`, `D44`, `NONE`), reproducible `Raw -> Processed -> Validated` data wrangling, **metric-projected DBSCAN** hotspot clustering on Google Maps, and transparent multi-factor maintenance prioritization.

## Key Capabilities

- **Citizen Portal & Guided Damage Submission:** Camera/file upload with magic-byte & 5 MB validation, SHA-256 hashing, server-side AI pavement inspection (`gemini-4-hydrogen`), bounding-box overlay, GPS capture, and Firestore persistence.
- **Operations Triage Queue:** Real-time ranked maintenance backlog with operator verification (`pending` / `verified` / `rejected`), workflow tracking (`open` / `scheduled` / `in_progress` / `resolved`), and per-factor priority attribution breakdowns.
- **Geospatial Hotspot Map:** Interactive Google Maps visualization (`@vis.gl/react-google-maps`) with severity-coded markers, DBSCAN hotspot centroid circles, cluster spatial density ($\text{incidents}/\text{km}^2$), and live $\varepsilon$-radius tuning.
- **Data Science & Research Lab (Units 1–3):** Interactive inspector for the `NDArray` & `DataFrame` engines, data cleaning audit log, 8 custom SVG statistical charts, RDD2022 benchmark baselines, and $\varepsilon$-sensitivity sweeps.
- **Admin & RBAC Console:** Live calibration of prioritization weights ($w_1 \dots w_5$) and DBSCAN parameters, user role management (`citizen` / `operator` / `admin`), and append-only audit logs.

## Environment Variables

See `.env.example`:

- `GEMINI_API_KEY` — Server-side Gemini API key (configured via AI Studio Secrets; never exposed to browser clients).
- `VITE_GOOGLE_MAPS_API_KEY` — Google Maps JavaScript API key for interactive map rendering (graceful metric-plane fallback activates automatically if absent).
- `APP_URL` — Public application URL.

## Running & Verifying Locally

```bash
# Install dependencies
npm install

# Run automated Data Science, DBSCAN, prioritization, and validation tests
npx tsx scripts/run_tests.ts

# Run reproducible Python 3 data wrangling & DBSCAN pipeline
python3 scripts/ds_pipeline.py

# Lint Firestore security rules
npx eslint firestore.rules

# Type-check & build frontend bundle
npm run lint && npm run build

# Start Express + Vite dev server on port 3000
npm run dev
```

## Academic Documentation

Full 24-section academic documentation including System Architecture, Use-Case, ER, DFD, Sequence, and Deployment diagrams is located at [`docs/ACADEMIC_PROJECT_REPORT.md`](./docs/ACADEMIC_PROJECT_REPORT.md).
