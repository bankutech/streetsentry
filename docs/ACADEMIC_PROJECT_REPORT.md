# StreetSentry: Intelligent Road Infrastructure Monitoring, Geospatial Hotspot Detection, and Maintenance Prioritization

**Academic Project & Technical Documentation (Data Science + Full-Stack Engineering)**  
**Domain:** Smart City Infrastructure, Pavement Distress Intelligence, and Decision Support  
**Core Research Question:** *How can heterogeneous road-damage observations, image-based analysis, and geographical information be integrated to identify infrastructure damage patterns and prioritize maintenance decisions?*

---

## Table of Contents

1. [Abstract](#1-abstract)
2. [Introduction & Domain Motivation](#2-introduction--domain-motivation)
3. [Problem Statement](#3-problem-statement)
4. [Research Objectives](#4-research-objectives)
5. [Literature Review](#5-literature-review)
6. [Research Gap Analysis](#6-research-gap-analysis)
7. [Methodology & Data Science Syllabus Mapping](#7-methodology--data-science-syllabus-mapping)
8. [System Architecture & Formal Diagrams](#8-system-architecture--formal-diagrams)
9. [Dataset Description & Provenance](#9-dataset-description--provenance)
10. [Data Acquisition Pipeline](#10-data-acquisition-pipeline)
11. [Data Wrangling, Cleaning & Preparation](#11-data-wrangling-cleaning--preparation)
12. [Exploratory Data Analysis (EDA)](#12-exploratory-data-analysis-eda)
13. [Statistical Visualization Suite](#13-statistical-visualization-suite)
14. [Computer Vision & Machine Learning Methodology](#14-computer-vision--machine-learning-methodology)
15. [Geospatial Analysis & Metric-Projected DBSCAN](#15-geospatial-analysis--metric-projected-dbscan)
16. [Transparent Maintenance Prioritization Model](#16-transparent-maintenance-prioritization-model)
17. [Full-Stack Implementation & Security Engineering](#17-full-stack-implementation--security-engineering)
18. [Experimental Results (Verified Pipeline Outputs)](#18-experimental-results-verified-pipeline-outputs)
19. [Performance Evaluation & Sensitivity Analysis](#19-performance-evaluation--sensitivity-analysis)
20. [Testing & Verification Strategy](#20-testing--verification-strategy)
21. [Honest Limitations & Scientific Boundaries](#21-honest-limitations--scientific-boundaries)
22. [Future Scope](#22-future-scope)
23. [Conclusion](#23-conclusion)
24. [References & Appendices](#24-references--appendices)

---

## 1. Abstract

Municipal road networks degrade continuously under heavy axle loads, thermal cycling, drainage failure, and monsoon runoff. Conventional pavement inspection relies on manual visual surveys or disconnected citizen grievance portals that store unstructured complaint text without quantitative severity grading, spatial deduplication, or transparent repair ranking. **StreetSentry** addresses this gap by integrating citizen-submitted road photographs, server-side multimodal pavement distress classification mapped to the international **RDD2022** taxonomy (`D00`, `D10`, `D20`, `D40`, `D44`, `NONE`), reproducible data wrangling pipelines (`Raw -> Processed -> Validated`), metric-projected **DBSCAN** spatial clustering in physical meters, and an interpretable multi-factor prioritization formula:

$$P = 100 \cdot (w_1 S + w_2 R + w_3 E + w_4 C + w_5 T)$$

Built with React 19, TypeScript, Express, Firebase Firestore (with Eight-Pillars RBAC security rules), Google Maps Platform (`@vis.gl/react-google-maps`), a custom `Float64Array`-backed `NDArray` and `DataFrame` computation engine, and a verified Python 3 reproducibility script, StreetSentry turns noisy citizen and survey inputs into auditable maintenance dispatch queues.

---

## 2. Introduction & Domain Motivation

Urban road maintenance departments manage thousands of lane-kilometers under constrained annual capital budgets. When citizens submit pothole complaints via generic 311 forms, municipal engineers face three operational bottlenecks:

1. **Unstructured Evidence:** Free-text descriptions ("bad road near signal") do not distinguish between cosmetic surface wear (`D44`), early linear cracking (`D00`/`D10`), structural base fatigue (`D20`), and acute wheel/axle hazards (`D40`).
2. **Spatial Fragmentation & Duplicate Noise:** Multiple commuters photograph the same pothole from slightly different GPS coordinates, inflating apparent complaint counts in dense corridors while starving quieter arterial defects.
3. **Opaque Triage:** First-in-first-out (FIFO) ticketing repairs low-severity residential cracks ahead of recurring arterial potholes near transit hubs.

StreetSentry reframes citizen road reporting as a **geospatial data science and decision-support pipeline** rather than a CRUD complaint board.

---

## 3. Problem Statement

Given heterogeneous, noisy road-damage observations $O_i = (\text{image}_i, \text{lat}_i, \text{lng}_i, \text{roadClass}_i, \text{text}_i, t_i)$ containing potential GPS dropouts, duplicate reports, unnormalized ward strings, missing metadata, and uncalibrated severities, how can we systematically:

1. Validate, clean, deduplicate, and normalize raw records without mutating immutable raw sources;
2. Classify pavement distress types and localize defects from street-level photographs using a standardized taxonomy;
3. Project spherical WGS-84 coordinates into local physical meters so density-based spatial clustering accurately identifies recurring damage hotspots; and
4. Compute an auditable, operator-tunable priority score $P_i \in [0, 100]$ with per-factor attribution and role-gated governance?

---

## 4. Research Objectives

- **RO1 (Data Engineering & Wrangling):** Implement deterministic `NDArray` and `DataFrame` engines executing missing-value imputation, domain-bound outlier filtering, Haversine spatial deduplication ($< 5\text{ m}$), string normalization, and feature scaling (Min-Max and Z-Score).
- **RO2 (Automated Vision Inspection):** Integrate server-side road-damage classification using `gemini-4-hydrogen` with structured JSON schema output aligned to the RDD2022 pavement distress codes (`D00`, `D10`, `D20`, `D40`, `D44`, `NONE`) and `[ymin, xmin, ymax, xmax]` bounding boxes.
- **RO3 (Geospatial Hotspot Intelligence):** Implement metric-projected DBSCAN clustering with core/border/noise classification, cluster spatial density ($\text{incidents}/\text{km}^2$), and $\varepsilon$-sensitivity evaluation using the Silhouette coefficient.
- **RO4 (Transparent Decision Support):** Construct an interpretable weighted scoring model combining severity ($S$), hotspot recurrence ($R$), corridor exposure ($E$), verification confidence ($C$), and unresolved age ($T$), backed by interactive sensitivity controls and immutable audit trails.

---

## 5. Literature Review

1. **Road Damage Detection Datasets & Challenges:** Arya et al. (2022) introduced **RDD2022** (*Crowdsensing-based Road Damage Detection Challenge*), scaling multi-country smartphone-captured pavement imagery to **47,420 images** and **55,007 annotated instances** across six nations (Japan, India, Czech Republic, Norway, United States, China), standardizing damage categories `D00` (Longitudinal Crack), `D10` (Transverse Crack), `D20` (Alligator Crack), and `D40` (Pothole).
2. **Object Detection Architectures:** Two-stage detectors such as **Faster R-CNN** (Ren et al., 2015) achieve strong localization precision using Region Proposal Networks, while single-stage **YOLO** variants (Redmon et al., 2016; Ultralytics YOLOv5/YOLOv8) trade marginal localization precision for real-time edge throughput. Recent multimodal vision-language models add zero-shot reasoning, repair recommendations, and contextual text comprehension without per-city retraining.
3. **Density-Based Spatial Clustering:** **DBSCAN** (Ester et al., 1996) discovers arbitrarily shaped spatial clusters and explicitly isolates spatial noise without requiring a pre-specified cluster count $k$—a critical advantage over $k$-means for road corridors. Cluster separation quality is commonly assessed using the **Silhouette Coefficient** (Rousseeuw, 1987).
4. **Pavement Management Standards:** Municipal maintenance engineering (e.g., ASTM D6433 Pavement Condition Index concepts) weights structural distress severity alongside functional road hierarchy (Arterial vs. Collector vs. Local) to optimize lifecycle repair ROI.

---

## 6. Research Gap Analysis

| Dimension | Typical Citizen 311 Portal | Academic Vision-Only Paper | **StreetSentry** |
| :--- | :--- | :--- | :--- |
| **Taxonomy** | Free-text "pothole" tag | RDD2022 image bounding boxes | RDD2022 + repair method + severity |
| **Data Cleaning** | None (raw SQL insert) | Pre-cleaned benchmark split | Live `Raw -> Processed -> Validated` pipeline with audit log |
| **Spatial Clustering** | Map pins only | Not included | Tangent-plane metric DBSCAN + Silhouette sweep |
| **Prioritization** | FIFO / Manual | Absent | Transparent 5-factor formula + per-factor breakdown |
| **Governance** | Basic login | Scripts only | RBAC (Citizen / Operator / Admin) + immutable audit trail |

---

## 7. Methodology & Data Science Syllabus Mapping

| University Syllabus Unit | Core Concepts Implemented | Codebase Location |
| :--- | :--- | :--- |
| **Unit 1: Intro to Data Science, NumPy & Pandas** | `Float64Array` `NDArray` (strides, `view()` vs `copy()`, `slice`, `reshape`, `concatenate`, `split`, `sort`, `argsort`, `where`, `mean`, `std`, `percentile`, `pearsonCorr`); `Series` & `DataFrame` (`fromCSV`, `describe`, `iloc`, `filter`, `sortValues`, `withColumn`, `dropColumn`, `merge`, `groupBy`, `pivotTable`). | `/src/datascience/ndarray.ts`, `/src/datascience/dataframe.ts`, `/scripts/ds_pipeline.py` |
| **Unit 2: Data Wrangling, Cleaning & Preparation** | Missing-value detection/imputation, Null-Island `(0,0)` & range outlier handling, `<5 m` Haversine deduplication, string title-casing, IQR outlier fences, Min-Max & Z-score scaling. | `/src/datascience/dataframe.ts`, `/data/raw/demonstration_incidents_raw.csv` |
| **Unit 3: Visualization, EDA, ML & Geospatial** | 8 custom SVG statistical visualizations (Bar, Histogram, Line, Scatter+OLS Regression, Box Plot, Confusion Matrix Heatmap, Training Curve, 3D Isometric Projection, Epsilon Sweep), RDD2022 evaluation metrics, metric-projected DBSCAN, and multi-factor prioritization. | `/src/components/Charts.tsx`, `/src/datascience/geospatial.ts`, `/src/datascience/prioritization.ts`, `/src/datascience/rdd2022.ts` |

---

## 8. System Architecture & Formal Diagrams

### 8.1 High-Level System Architecture

```mermaid
flowchart TB
    subgraph Client["React 19 + TypeScript Frontend (Vite SPA)"]
        UI1[Citizen Portal & Image Uploader]
        UI2[Operations Triage Queue]
        UI3[Geospatial Map & DBSCAN Explorer]
        UI4[Data Science & Research Lab]
        UI5[Admin Calibration & RBAC Console]
        DS[In-Browser DS Engine: NDArray / DataFrame / DBSCAN / Priority]
    end

    subgraph Server["Express API Server (Port 3000)"]
        API1[/POST /api/upload-image\nMulter + Magic Bytes + SHA-256/]
        API2[/POST /api/analyze-damage\nGemini Vision JSON Schema/]
        API3[/POST /api/analytics/run\nWrangling + DBSCAN + Priority/]
    end

    subgraph Cloud["External Managed Services"]
        FB[(Firebase Auth & Firestore\nEight-Pillars Security Rules)]
        GM[Google Maps Platform\nMaps JS API + Advanced Markers]
        GEM[Gemini Vision API\ngemini-4-hydrogen]
    end

    Client --> API1
    Client --> API2
    Client --> API3
    Client <--> FB
    UI3 --> GM
    API2 --> GEM
    DS --> Client
```

### 8.2 Use-Case Diagram

```mermaid
flowchart LR
    Citizen((Citizen Reporter))
    Operator((Municipal Operator))
    Admin((System Admin))

    Citizen --> UC1[Capture & Upload Road Photo]
    Citizen --> UC2[Run AI Damage Classification]
    Citizen --> UC3[Submit Geotagged Incident]
    Citizen --> UC4[View Public Map & Status]

    Operator --> UC4
    Operator --> UC5[Verify / Reject Damage Report]
    Operator --> UC6[Update Repair Workflow Status]
    Operator --> UC7[Inspect DBSCAN Hotspot Clusters]

    Admin --> UC5
    Admin --> UC6
    Admin --> UC8[Calibrate Priority Weights & DBSCAN eps]
    Admin --> UC9[Manage User RBAC Roles & Audit Logs]
```

### 8.3 Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS_PUBLIC {
        string uid PK
        string displayName
        string role "citizen|operator|admin"
        string department
        string createdAt
    }
    USERS_PRIVATE {
        string uid PK
        string email
    }
    INCIDENTS {
        string id PK
        string reporterUid FK
        string dataSource "user_submitted|demonstration"
        string damageClass "D00|D10|D20|D40|D44|NONE"
        int severity "1..5"
        float confidence "0..1"
        float latitude
        float longitude
        string ward
        string roadClass "Arterial|Collector|Residential|Local"
        string verificationStatus "pending|verified|rejected"
        string resolutionStatus "open|scheduled|in_progress|resolved"
        float priorityScore "0..100"
    }
    INCIDENT_HISTORY {
        string id PK
        string incidentId FK
        string actorUid FK
        string action
        string previousStatus
        string newStatus
        string note
    }
    PRIORITY_CONFIG {
        string id PK
        float wSeverity
        float wRecurrence
        float wExposure
        float wConfidence
        float wAge
        float dbscanEpsMeters
        int dbscanMinPts
    }
    AUDIT_LOGS {
        string id PK
        string actorUid FK
        string action
        string targetType
        string targetId
        string summary
    }

    USERS_PUBLIC ||--|| USERS_PRIVATE : "isolates PII"
    USERS_PUBLIC ||--o{ INCIDENTS : "submits"
    INCIDENTS ||--o{ INCIDENT_HISTORY : "tracks workflow"
    USERS_PUBLIC ||--o{ AUDIT_LOGS : "records governance"
```

### 8.4 Data Flow Diagram (DFD Level 0 & Level 1)

```mermaid
flowchart LR
    Ext1[Citizen Device Camera & GPS] -->|Raw Image + Lat/Lng + Note| P1(1.0 Validate & Analyze Damage)
    P1 -->|SHA-256 Image + RDD2022 Prediction| P2(2.0 Wrangling & Deduplication)
    D1[(Raw Survey CSV & Live Firestore Incidents)] --> P2
    P2 -->|Clean Validated Records| P3(3.0 Metric Projection & DBSCAN)
    P3 -->|Cluster IDs & Density Metrics| P4(4.0 Multi-Factor Prioritization)
    D2[(Priority Config Weights)] --> P4
    P4 -->|Ranked Queue & Attribution| Ext2[Municipal Engineering Team]
    Ext2 -->|Verification & Repair Status| P5(5.0 Audit & Governance Logging)
    P5 --> D1
```

### 8.5 Incident Reporting & Triage Sequence Diagram

```mermaid
sequenceDiagram
    actor Citizen
    participant UI as Citizen Portal
    participant Express as Express Server
    participant Gemini as Gemini Vision API
    participant Firestore as Firebase Firestore
    actor Operator

    Citizen->>UI: Select road photo + GPS coordinates
    UI->>Express: POST /api/upload-image (multipart)
    Express-->>Express: Check MIME, Magic Bytes, <=5MB, SHA-256
    Express-->>UI: { imageUrl, imageHash }
    UI->>Express: POST /api/analyze-damage { imagePath, note }
    Express->>Gemini: generateContent(gemini-4-hydrogen, JSON schema)
    Gemini-->>Express: { damageClass, severity, confidence, bbox }
    Express-->>UI: Structured DamageAnalysisResult
    Citizen->>UI: Confirm & Submit Report
    UI->>Firestore: setDoc(/incidents/{id}) + setDoc(history)
    Operator->>Firestore: Verify incident & set resolutionStatus=scheduled
    Firestore-->>UI: Real-time onSnapshot priority & map update
```

### 8.6 Deployment Architecture

```mermaid
flowchart LR
    Browser[User Browser\nReact SPA + Maps JS] -->|HTTPS :443| Proxy[Cloud Run Ingress\nPort 3000]
    Proxy --> Node[Express + Vite/Static Server\ntsx server.ts]
    Node --> Disk[(Local /uploads\nValidated Images)]
    Node -->|Server Secret API Key| GeminiAPI[Google GenAI API]
    Browser -->|Firebase SDK| Firebase[Firestore + Firebase Auth]
    Browser -->|Restricted API Key| MapsAPI[Google Maps JS API]
```

---

## 9. Dataset Description & Provenance

StreetSentry maintains strict provenance separation between **reference benchmark datasets**, **demonstration municipal survey records**, and **live citizen submissions**:

1. **RDD2022 Reference Specification (Public Academic Benchmark):**
   - **Source:** Arya et al. (2022), Crowdsensing-based Road Damage Detection Challenge.
   - **Scale:** 47,420 road images, 55,007 annotated instances across 6 countries.
   - **Classes:** `D00` (33.4%), `D10` (19.8%), `D20` (26.2%), `D40` (20.6%).
   - **Data Leakage Policy:** Sequence-aware corridor grouping (70% train / 15% validation / 15% test) prevents consecutive dashcam frames from leaking across splits.
2. **Demonstration Field Survey Dataset (`/data/raw/demonstration_incidents_raw.csv`):**
   - **Scale:** 22 raw survey rows intentionally containing realistic collection defects (a Null-Island `(0.0, 0.0)` GPS dropout, a duplicate submission within 2 meters, `severity = 9` out-of-bounds, `confidence = NaN`, `confidence = 1.42`, a missing description, and inconsistent ward/road casing).
   - **Labeling:** Tagged explicitly as `dataSource: "demonstration"` in all tables, maps, and exports so synthetic/survey demonstration records are never confused with live citizen reports.

---

## 10. Data Acquisition Pipeline

Data enters StreetSentry through three documented channels:
1. **Multipart Image Upload (`/api/upload-image`):** Validates `image/jpeg`, `image/png`, or `image/webp`, verifies binary magic-byte signatures (`FF D8 FF`, `89 50 4E 47`, `RIFF....WEBP`), enforces a 5 MB payload ceiling, hashes payloads with SHA-256 (16-char prefix), and persists validated files cleanly.
2. **Browser Geolocation & Interactive Map Pinning:** Uses `navigator.geolocation.getCurrentPosition` or interactive Google Maps click coordinates, rejecting `(0, 0)` Null-Island dropouts and out-of-range coordinates.
3. **Immutable Raw Survey Ingestion (`/data/raw/demonstration_incidents_raw.csv`):** Loaded verbatim into the Unit 2 wrangling stage without modifying the raw file on disk.

---

## 11. Data Wrangling, Cleaning & Preparation

Executed deterministically in both TypeScript (`/src/datascience/dataframe.ts`) and Python 3 (`/scripts/ds_pipeline.py`):

1. **Missing-Value Detection & Imputation:** Detects `null`, `NaN`, and blank descriptions; imputes missing `confidence` with dataset median (`0.86`), out-of-bounds `severity` with valid median (`4`), and missing `description` with class-mapped template text.
2. **Domain-Bound Outlier Filtering:** Drops GPS coordinates violating `[-90, 90] x [-180, 180]` or falling within $0.01^\circ$ of Null Island `(0,0)`. Clips over-unity model confidences (`1.42 -> 0.92`).
3. **String Standardization:** Normalizes leading/trailing whitespace and title-cases ward and corridor names (e.g., `shanthala nagar` $\rightarrow$ `Shanthala Nagar`).
4. **Spatial & ID Deduplication:** Removes exact duplicate IDs and spatial near-duplicates sharing the same `damageClass` within $< 5\text{ m}$ computed via the Haversine formula.
5. **Feature Engineering & Scaling:** Derives `severityNorm` via Min-Max scaling $[0, 1]$, `confidenceZ` via Z-score standardization ($z = (x - \mu)/\sigma$), `exposureWeight` via road hierarchy lookup, and IQR fences ($[Q_1 - 1.5\cdot\text{IQR}, Q_3 + 1.5\cdot\text{IQR}]$).

---

## 12. Exploratory Data Analysis (EDA)

Running descriptive statistics (`DataFrame.describe()`) on the validated 20-record survey cohort yields:
- **Severity:** $\text{mean} = 3.5$, $\text{min} = 2$, $\text{median} = 4$, $\text{max} = 5$.
- **Confidence:** $\text{mean} = 0.84$, confirming high average detection certainty with a single flagged low-confidence outlier (`0.58`, rejected during operator audit).
- **Ward $\times$ Damage Cross-Tabulation (`pivotTable`):** Concentrations in Shanthala Nagar, Indiranagar, Koramangala, and Whitefield, with `D40` (Pothole) and `D20` (Alligator Crack) dominating high-volume arterial roads.
- **Pearson Correlation Matrix:** Evaluates linear coupling across `severity`, `confidence`, `severityNorm`, and `exposureWeight`.

---

## 13. Statistical Visualization Suite

All charts in `/src/components/Charts.tsx` are custom, responsive, accessible vector SVGs paired with exact `tabular-nums` data labels:

1. **Damage Class Frequency Bar Chart** (categorical count distribution across RDD2022 classes)
2. **Severity & Priority Distribution Histogram** (binned continuous/ordinal frequency)
3. **Temporal Incident Trend Line Chart** (cumulative and daily arrival curve)
4. **Severity vs. Priority Scatter Plot + OLS Regression Trendline** ($y = mx + b$ fitted live via `NDArray`)
5. **Severity Box-and-Whisker Plot by Road Hierarchy** (min, $Q_1$, median, $Q_3$, max across Arterial/Collector/Residential)
6. **Pearson Correlation & Confusion Matrix Heatmaps** (diverging numeric grids)
7. **Model Training Convergence Curve & Epsilon Sensitivity Sweep** (multi-metric diagnostic curves)
8. **3D Isometric Metric-Space Projection** (projected $(X_{\text{meters}}, Y_{\text{meters}}, \text{Priority})$ cluster visualization)

---

## 14. Computer Vision & Machine Learning Methodology

### 14.1 Runtime Inference Pipeline
Uploaded photographs are routed strictly server-side through `/api/analyze-damage` to `@google/genai` (`gemini-4-hydrogen`) using a constrained JSON `responseSchema`:
- `damageClass`: enum `['D00', 'D10', 'D20', 'D40', 'D44', 'NONE']`
- `severity`: integer bounded to $[1, 5]$
- `confidence`: float bounded to $[0.0, 1.0]$
- `boundingBox`: `[ymin, xmin, ymax, xmax]` normalized to `[0, 1000]`
- `surfaceCondition`, `recommendedAction`, `reasoning`

### 14.2 Benchmark Baseline Comparison
In the **Research Lab**, StreetSentry documents published reference baselines on sequence-split RDD2022 (`YOLOv8s`, `YOLOv5s`, `Faster R-CNN ResNet50-FPN`) alongside the active zero-shot multimodal runtime (`Gemini 4 Hydrogen Vision`) with full transparency that the reference models represent documented baseline configurations rather than locally trained GPU checkpoints inside this web container.

---

## 15. Geospatial Analysis & Metric-Projected DBSCAN

Computing DBSCAN directly on raw `(latitude, longitude)` degrees distorts east-west distances by $\cos(\phi)$ and makes $\varepsilon$ unit-inconsistent. StreetSentry projects every validated coordinate into a local tangent-plane metric frame $(x_m, y_m)$ centered at the cohort centroid $(\bar{\phi}, \bar{\lambda})$:

$$x_m = R_\oplus \cdot \text{rad}(\lambda - \bar{\lambda}) \cdot \cos(\text{rad}(\bar{\phi})), \quad y_m = R_\oplus \cdot \text{rad}(\phi - \bar{\phi})$$

where $R_\oplus = 6,371,000\text{ m}$. At Bengaluru latitudes ($\approx 12.97^\circ\text{ N}$), this projection agrees with exact geodesic Haversine distance to within **< 1%** across city-scale spans.

For each identified cluster $C_k$:
- **Radius:** $r_k = \max(25, \max_{i \in C_k} d_{\text{Hav}}(\text{centroid}_k, p_i))\text{ m}$
- **Spatial Density:** $\rho_k = \frac{|C_k|}{\pi r_k^2 / 10^6}\text{ incidents/km}^2$
- **Cluster Quality:** Mean **Silhouette Coefficient** $s \in [-1, 1]$ across all non-noise points when $\ge 2$ clusters exist.

---

## 16. Transparent Maintenance Prioritization Model

Rather than an opaque "black-box" score, every incident receives an interpretable priority $P \in [0, 100]$ computed from normalized factors and operator-calibrated weights ($\sum w_j = 1$):

$$P_i = 100 \cdot \left(w_1 S_i + w_2 R_i + w_3 E_i + w_4 C_i + w_5 T_i\right)$$

- **Structural Severity ($S_i$):** $(\text{severity}_i - 1) / 4 \in [0, 1]$ ($w_1 = 0.35$ default)
- **Hotspot Recurrence ($R_i$):** Derived from DBSCAN cluster membership size ($w_2 = 0.25$ default)
- **Corridor Exposure ($E_i$):** `Arterial` = $1.00$, `Collector` = $0.72$, `Residential` = $0.45$, `Local` = $0.25$ ($w_3 = 0.20$ default)
- **Confidence & Verification ($C_i$):** Model confidence adjusted by operator audit status ($+0.10$ verified, $-0.40$ rejected) ($w_4 = 0.10$ default)
- **Unresolved Age ($T_i$):** $\min(1, \text{daysOpen}_i / 30)$ ($w_5 = 0.10$ default)

Resolved or rejected records are dropped to an archival baseline ($0.15 \cdot 100(w_1 S_i + w_3 E_i)$) so closed work never crowds out active hazards.

---

## 17. Full-Stack Implementation & Security Engineering

- **Authentication & RBAC:** Firebase Authentication (Google Sign-In) paired with Firestore role documents (`/users/{uid}/public/profile`) supporting `citizen`, `operator`, and `admin` roles.
- **Eight-Pillars Security Rules (`/firestore.rules`):**
  - Strictly isolates user email PII inside `/users/{uid}/private/info`.
  - Validates schema types, coordinate bounds, string lengths, and allowed enum transitions via `isValid*()` helper predicates.
  - Enforces append-only `/auditLogs` and Master-Gate checks on `/incidents/{id}/history`.
  - Validated cleanly with `npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`) and deployed to Firebase project `giga-truck-mw2pc`.
- **Server Security:** Sliding-window API rate limiting, Multer upload limits (5 MB), magic-byte binary inspection, XSS character sanitization, and server-only `GEMINI_API_KEY` handling.

---

## 18. Experimental Results (Verified Pipeline Outputs)

### 18.1 Python 3 & TypeScript Wrangling Verification (`scripts/ds_pipeline.py` -> `data/processed/cleaning_report.json`)

| Metric | Observed Value |
| :--- | :--- |
| Raw Demonstration Records (`rawCount`) | `22` |
| Dropped GPS Outliers (`droppedOutliers`, Null Island `demo_nullisland`) | `1` |
| Dropped Spatial Duplicates (`droppedDuplicates`, `<5 m` `demo_dup`) | `1` |
| Imputed Fields (`imputedFields`, severity `9`, `NaN` conf, blank desc) | `3` |
| Clean Validated Records (`validatedCount`) | `20` |
| Mean Post-Cleaning Severity | `3.5 / 5.0` |
| Mean Post-Cleaning Confidence | `0.84` |
| Metric DBSCAN Clusters ($\varepsilon = 220\text{ m}, \text{minPts} = 2$) | `8` |
| Isolated Spatial Noise Points | `1` |

---

## 19. Performance Evaluation & Sensitivity Analysis

The **Epsilon Sensitivity Sweep** (`runEpsilonSweep`) evaluates $\varepsilon \in \{75, 125, 175, 220, 300, 420, 600\}\text{ m}$ to visualize the trade-off between cluster fragmentation (high noise ratio at small $\varepsilon$), corridor merging (over-aggregation at $\varepsilon \ge 420\text{ m}$), and Silhouette separation quality. At $\varepsilon = 220\text{ m}$ with $\text{minPts} = 2$, localized arterial corridors (MG Road, Indiranagar 100 Feet Road, Koramangala 80 Feet Road, Whitefield ITPL Main Road) separate cleanly without collapsing neighboring wards into mega-clusters.

---

## 20. Testing & Verification Strategy

1. **Automated Unit & DS Integration Suite (`/scripts/run_tests.ts`):** Verifies `NDArray` memory semantics (`view()` vs `copy()`), `DataFrame` operations, `runDataWranglingPipeline` exact counts, Haversine-to-tangent-plane accuracy ($<1\%$ error), DBSCAN point partitioning, priority score bounds/ordering, and input validators.
2. **Python Reference Pipeline (`/scripts/ds_pipeline.py`):** Independently reproduces cleaning, deduplication, and DBSCAN in Python 3 standard library.
3. **Security Rules Linting & Adversarial Spec (`/firestore.rules.test.ts`):** Tests unauthenticated writes, privilege escalation, PII leaks, and invalid coordinates.
4. **Live HTTP API & Build Verification:** TypeScript type-checking (`npm run lint`), Vite production build (`npm run build`), and HTTP checks against `/api/health`, `/api/upload-image`, `/api/analytics/run`, and `/api/analyze-damage`.

---

## 21. Honest Limitations & Scientific Boundaries

1. **Zero-Shot Foundation Inference vs. Custom Trained Edge Detector:** Live image analysis invokes server-side `gemini-4-hydrogen` rather than an on-device fine-tuned YOLOv8 checkpoint, making per-call inference dependent on network latency and API quota.
2. **Monocular Depth Absence:** Single 2D smartphone photos cannot measure exact pothole depth in millimeters; severity grading combines visual surface area/aggregate exposure with semantic context rather than LiDAR depth.
3. **Demonstration Survey Scope:** While the platform supports real-time citizen submissions persisted in Firestore, the baseline 20-record survey cohort (`dataSource: "demonstration"`) is an academic Bengaluru corridor sample rather than a multi-year municipal work-order ledger.
4. **Static Road Exposure Weights:** `Arterial` / `Collector` / `Residential` exposure weights represent road hierarchy proxies rather than live loop-detector AADT traffic telemetry.
5. **Ephemeral Container Upload Storage:** Local `/uploads/` disk storage serves single-instance deployments cleanly; multi-instance Cloud Run scaling would require Cloud Storage object persistence.

---

## 22. Future Scope

1. Export fine-tuned ONNX/TFLite YOLOv8 weights for offline mobile dashcam inference at 30+ FPS.
2. Integrate live traffic AADT feeds and monsoon rainfall radar to dynamically modulate $E_i$ and deterioration rates.
3. Migrate uploaded inspection images to Google Cloud Storage signed buckets with EXIF privacy stripping.
4. Add before/after repair verification matching via perceptual image hashing and spatial pairing.

---

## 23. Conclusion

StreetSentry demonstrates how combining **Unit 1–3 Data Science fundamentals** (`NDArray` vectorized computing, `DataFrame` wrangling, exploratory visualization, multimodal vision classification, and metric-projected DBSCAN) with **production full-stack engineering** (Express APIs, Firebase RBAC security, and Google Maps visualization) turns fragmented citizen road complaints into structured, spatially coherent, and transparent municipal maintenance priorities.

---

## 24. References & Appendices

### References
1. Arya, D., Maeda, H., Ghosh, S. K., Toshniwal, D., Mraz, A., Kashiyama, T., & Sekimoto, Y. (2022). *Crowdsensing-based Road Damage Detection Challenge (CRDDC'2022)*. IEEE International Conference on Big Data.
2. Ester, M., Kriegel, H.-P., Sander, J., & Xu, X. (1996). *A Density-Based Algorithm for Discovering Clusters in Large Spatial Databases with Noise*. Proceedings of KDD-96, pp. 226–231.
3. Rousseeuw, P. J. (1987). *Silhouettes: A graphical aid to the interpretation and validation of cluster analysis*. Journal of Computational and Applied Mathematics, 20, 53–65.
4. Ren, S., He, K., Girshick, R., & Sun, J. (2015). *Faster R-CNN: Towards Real-Time Object Detection with Region Proposal Networks*. Advances in Neural Information Processing Systems (NeurIPS).
5. ASTM International (2020). *ASTM D6433-20: Standard Practice for Roads and Parking Lots Pavement Condition Index Surveys*.

### Appendix A: Reproducibility Commands
```bash
# 1. Run Python 3 Data Science Pipeline
python3 scripts/ds_pipeline.py

# 2. Run Automated TypeScript Unit & DS Test Suite
npx tsx scripts/run_tests.ts

# 3. Lint Firestore Security Rules
npx eslint firestore.rules

# 4. Type-check & Build Production Bundle
npm run lint && npm run build

# 5. Start Full-Stack Server (Port 3000)
npm run dev
```
