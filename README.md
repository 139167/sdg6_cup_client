# AquaPulse 水脉杯

[**English**](README.md) | [简体中文](README.zh-CN.md)

**A Bluetooth smart cup that grades surface water against GB 3838-2002**
Four low-cost sensors → ESP32 BLE → Nuxt 3 client/BFF → random-forest pipeline → analytics dashboard

[![Nuxt 3](https://img.shields.io/badge/Nuxt-3.17.7-00DC82?logo=nuxt&logoColor=white)](https://nuxt.com/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![scikit-learn](https://img.shields.io/badge/scikit--learn-RandomForest-F7931E?logo=scikitlearn&logoColor=white)](https://scikit-learn.org/)
[![ESP32-S3 BLE](https://img.shields.io/badge/ESP32--S3-BLE-000000?logo=espressif&logoColor=white)](#11-hardware-deployment-and-security)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> **Project**: Peking University "A-Plan", SDG-6 (Clean Water) track — two-person hackathon build.
>
> **Authors**: Xiaotong Mi (宓孝同, MMiter) and Haozhe Li (李昊哲, FQO3)
>
> **Hardware / stack**: ESP32-S3 BLE bridge + Arduino Pro Mini sensor board / Nuxt 3.17.7 + Nitro / FastAPI + scikit-learn / SQLite + AMap / FastAPI LLM and LSTM services
>
> **Design docs**: [API_DESIGN.md](API_DESIGN.md) · [ANALYTICS_DESIGN.md](ANALYTICS_DESIGN.md) · [项目总架构设计.md](项目总架构设计.md)

This repository is the cleaned public snapshot of the team repository. It contains the cup firmware (Pro Mini acquisition plus an ESP32-S3 BLE bridge), a Nuxt 3 web client with a thin BFF, a FastAPI random-forest grader for four sensor parameters, a Nuxt 3 analytics platform with SQLite, AMap and K-means, and two FastAPI services for LLM proposals and LSTM trend analysis. The cleaned training set and the trained model are included, so the pipeline and dashboard can be run without hardware; the client has a demo mode for the same reason.

---

## Table of contents

- [1. Background and goals](#1-background-and-goals)
- [2. Architecture overview](#2-architecture-overview)
- [3. Key results and what it delivers](#3-key-results-and-what-it-delivers)
- [4. Repository layout](#4-repository-layout)
- [5. Code structure](#5-code-structure)
- [6. Interfaces and configuration](#6-interfaces-and-configuration)
- [7. Quick start](#7-quick-start)
- [8. Reproducing and usage](#8-reproducing-and-usage)
- [9. Code-documentation mapping](#9-code-documentation-mapping)
- [10. Data and model provenance](#10-data-and-model-provenance)
- [11. Hardware, deployment and security](#11-hardware-deployment-and-security)
- [12. Limitations and future work](#12-limitations-and-future-work)
- [13. Citation, license and acknowledgements](#13-citation-license-and-acknowledgements)

---

## 1. Background and goals

SDG-6 asks for clean water and sanitation, but routine water testing is still laboratory-bound: a sample is collected, transported and measured with instruments that cost far more than a household is willing to spend. A cup with four cheap sensors cannot replace that laboratory. It can, however, act as a screening device that tells a user whether the water is worth a proper test, and it can turn many individual screenings into a public map.

The hackathon build asks four questions:

1. Can four low-cost parameters — water temperature, pH, electrical conductivity (EC) and turbidity — carry enough information for a useful GB 3838-2002 screening grade?
2. Can the whole path run in a browser with no native app: BLE in, grade out, no local model?
3. Can the high-frequency live display be decoupled from data collection, so that only user-confirmed, stable samples are persisted?
4. Can individual readings become a regional dashboard, an LLM-written proposal and an LSTM trend analysis?

The project is also a two-person division-of-labour artifact. The ownership below is derived from the repository history, not from an earlier README table:

| Member | Git identity | Commits on `main` | Paths touched | Owns |
|---|---|---:|---|---|
| 宓孝同 Xiaotong Mi | `MMiter` (cleanup commit authored as `Xiaotong Mi`) | 41 + 1 = 42 | `WaterQuality/**` (data, pipeline, SHAP), `Services/LLM/**`, `Services/LSTM/**`, `part3-analytics-platform/src/services/kmeansCluster.js`, `part3-analytics-platform/pages/index.vue`, most docs | Data collection, random-forest pipeline, SHAP, LLM service, LSTM service, K-means, documentation |
| 李昊哲 Haozhe Li | `FQO3` | 53 | `firmware/**`, `client/**`, `part3-analytics-platform/**` (seed, map, build), `API_DESIGN.md` | Firmware, Nuxt client and BFF, analytics dashboard, seed data |

Counted with `git shortlog -sn main` on 2026-12-12: **`main` has 95 commits — FQO3 53, MMiter 41, Xiaotong Mi 1**; `origin/main` has 94 (FQO3 53, MMiter 41). The single extra commit is the public-release cleanup, authored as `Xiaotong Mi` with the same email as `MMiter`. The previous README's "94 commits" therefore described `origin/main`, not the current local `main`. Path ownership comes from `git log --format='%an' --name-only main`.

## 2. Architecture overview

```mermaid
flowchart LR
    subgraph CUP["Cup"]
        PM["Arduino Pro Mini<br/>pH / EC / turbidity / water level"]
        ESP["ESP32-S3<br/>UART1 to BLE bridge"]
        PM -- "JSON line, 115200 baud" --> ESP
    end
    subgraph EDGE["Edge"]
        CL["Nuxt 3 client :3000<br/>Web Bluetooth / Web Serial"]
        BFF["Nuxt BFF<br/>server/api"]
        CL --> BFF
    end
    subgraph MODEL["Model"]
        RF["FastAPI pipeline :8080<br/>RandomForest, 4 features"]
    end
    subgraph BACK["Analytics"]
        API["Analytics backend :4000<br/>Nuxt Nitro + SQLite"]
        DASH["Dashboard<br/>AMap + K-means"]
        LLM["LLM service :8090"]
        LSTM["LSTM service :8091"]
    end
    ESP -- "0xFFE1 Notify" --> CL
    BFF -- "A: POST /predict" --> RF
    BFF -- "B: POST /predict" --> RF
    RF -- "grade / confidence" --> BFF
    BFF -- "B: POST /reports + X-API-Key" --> API
    API --> DASH
    API --> LLM
    API --> LSTM
```

| Layer | Implementation | Responsibility |
|---|---|---|
| Cup | `firmware/cup_promini/`, `firmware/cup_ble/` | Read three analog sensors and the water-level probe, convert to engineering units, emit one JSON line per 700 ms, forward it over BLE |
| Edge client | `client/` (Nuxt 3.17.7) | Web Bluetooth/Serial input, three-frame median, live GB display, 20-sample capture, history |
| BFF | `client/server/api/` | Hide the backend URL and API key, proxy `/api/evaluate`, `/api/reports`, `/api/geocode` |
| Grader | `WaterQuality/Water Quality Pipeline/app.py` | Load the joblib model, return grade, grade index, confidence and class probabilities |
| Analytics backend | `part3-analytics-platform/` (Nuxt Nitro, SQLite) | Persist reports, enforce the 20-sample/authenticity rules, aggregate by region, serve the dashboard |
| Analysis services | `Services/LLM/`, `Services/LSTM/` | Markdown proposals from region/point/cluster snapshots; anomaly, next-step trend and rolling LSTM retraining |
| Dashboard | `part3-analytics-platform/pages/index.vue` | AMap map, KPI cards, report stream, K-means overlay, LLM/LSTM controls |

### 2.1 Two independent call chains

The client deliberately splits "show a grade" from "keep a record". Only chain B writes a report.

| | Chain A: real-time grading | Chain B: report submission |
|---|---|---|
| Trigger | every second BLE/serial/demo frame after the first three | user clicks "submit report" after the capture state machine finishes |
| Frequency | high (one 3-frame call per two frames, about 1.4 s) | low (once per user action) |
| Persisted | no | yes, `reports` table |
| Data path | client → `POST /api/evaluate` → BFF → pipeline `POST /predict` | client (20 × `POST /api/evaluate` during capture) → `POST /api/reports` → BFF → pipeline `POST /predict` → analytics `POST /api/v1/reports` |
| Response | `{grade, grade_index, confidence, probabilities}` | `{report_id, grade, grade_index, ...}` from the analytics backend |
| Purpose | overwrite the live GB display, append a point to the local rating timeline | history list, map point, dashboard KPI, LLM/LSTM input |

The BFF is a proxy, not a second grader: `evaluate.post.ts` forwards `body.metrics` to the pipeline and wraps the bare pipeline object in `{code, message, data}`; `reports.post.ts` first gets the grade, then forwards the report to the analytics backend with `X-API-Key`. The API key and the real backend URL never reach the browser. There is **no MQTT, WebSocket or message broker** in the running code; BLE GATT Notify is the only cup transport, and the dashboard refreshes on demand and polls LSTM job status.

## 3. Key results and what it delivers

| Fact | Verified value | Where |
|---|---|---|
| Sensor frame rate | 700 ms per frame (`SAMPLE_INTERVAL_MS = 700`) | `firmware/cup_promini/cup_promini.ino`, `firmware/cup_ble_bw16/cup_ble_bw16.ino` |
| Client aggregation | per-field median of 3 frames; `wet` copied from the latest frame | `client/composables/useBle.ts`, `useSerial.ts`, `useWqi.ts` |
| Capture | 20 valid samples, 5-frame stability window, CV gate, 2σ outlier filter, 60-reading cap | `client/composables/useCapture.ts` |
| Grader | RandomForest, 400 trees, `class_weight='balanced'`, 4 features | `WaterQuality/Water Quality Pipeline/train.save.py` |
| Documented model metrics | Acc 74.1%, QWK 0.869, MAE 0.316, Fano ceiling 78.8% | `WaterQuality/Water Quality Pipeline/README.md`, `WaterQuality/Water Quality Pipeline/Data Report/Analysis For Four Factors.txt` |
| Dataset | 26,008 data lines / 26,007 non-empty records after cleaning | `WaterQuality/Data/Merge.csv` |
| Dashboard seed | 12 Beijing districts × 18 points = 216 seed reports, 20 raw samples each | `part3-analytics-platform/src/seed.js` |
| Commits | `main` 95 (53 / 41 / 1), `origin/main` 94 | `git shortlog -sn main` |

What a reader can actually do with it:

- Run the full grade path with no hardware: demo mode generates the same `Metrics` frames every 700 ms and feeds the same BFF and pipeline.
- Run the hardware path with a Pro Mini plus an ESP32-S3, or with the direct-ADC ESP32 sketch, and watch the GB grade change in the browser.
- Submit a 20-sample report with location, water type and authenticity confirmation; see it on the AMap dashboard as a live point.
- Execute geo/water-quality K-means over the reports and render convex-hull clusters.
- Ask the LLM service for a region, point or cluster proposal; ask the LSTM service for an anomaly check, next-step trend or region analysis.

No field accuracy, detection range, latency or battery-life benchmark was run. The model metrics above are held-out split numbers quoted from the documents (the Fano ceiling is a theoretical bound), not re-measured for this README; §10 records the older evaluation artifacts and their conflicts.

## 4. Repository layout

```
sdg6_cup_client/
├── README.md / README.zh-CN.md     English / Chinese
├── LICENSE                         MIT, both authors
├── .gitignore                      excludes config/amap.json, .env, caches
├── config/amap.example.json        AMap key template; copy to config/amap.json (git-ignored)
├── API_DESIGN.md                   BLE GATT + REST contract
├── ANALYTICS_DESIGN.md             Dashboard and LLM design (design-stage document)
├── 项目总架构设计.md                Three-end architecture note
├── client/                         Nuxt 3.17.7 client + BFF, port 3000
│   ├── components/                 MetricCard.vue
│   ├── composables/                useBle / useSerial / useWqi / useEvaluate / useCapture / useReports / useRatingHistory
│   ├── pages/                      index.vue (dashboard), history.vue (redirect), index排版参考.vue (layout draft)
│   ├── server/api/                 5 BFF routes: evaluate, reports, reports/[id], geocode
│   ├── types/                      reading.ts (GB grades, payloads, capture aggregate)
│   ├── nuxt.config.ts              runtimeConfig, dev server 0.0.0.0:3000, Nitro node-server
│   ├── package.json / package-lock.json / pnpm-lock.yaml
│   ├── .env.example                backend, pipeline, demo mode (no AMap key: see config/)
│   └── ecosystem.config.cjs        pm2 dev entry
├── part3-analytics-platform/       Nuxt 3.15.1 + Nitro analytics, port 4000
│   ├── pages/                      index.vue (AMap dashboard)
│   ├── server/api/v1/              18 REST routes
│   ├── server/utils/               response envelope, mappers, snapshots
│   ├── src/                        db/config/seed + K-means, AMap, LLM and LSTM clients
│   ├── scripts/                    reset-db, clear-data, check helpers
│   ├── data/                       runtime SQLite (only gitignored WAL/SHM files present)
│   ├── nuxt.config.ts / package.json / .env.example
│   ├── ORCHESTRATION_API.md        LLM/LSTM orchestration contract
│   ├── P3_API_DESIGN.md            Dashboard/report/map API design
│   └── PART3_PROJECT_EXPLANATION.md
├── Services/
│   ├── LLM/                        FastAPI :8090, proposal generation + SQLite cache
│   └── LSTM/                       FastAPI :8091, anomaly/trend + rolling retraining
├── WaterQuality/                   about 81 MB on disk (see warning below)
│   ├── RawData/                    25 hourly CNEMC CSVs (35,010 records) + scraper/cleaner
│   ├── Data/                       25 cleaned CSVs, Merge.csv, 数据集excel版.xlsx
│   ├── Water Quality Pipeline/     RF training/eval/API, 70 MB model, reports, 4-feature SHAP plots
│   ├── SHAP Analysis/              4- and 9-feature SHAP scripts; 10 nine-feature figures
│   └── TOPSIS-Rejected/            abandoned TOPSIS prototype
└── firmware/
    ├── cup_ble/                    ESP32-S3 BLE bridge (UART1 → 0xFFE1)
    ├── cup_ble_bw16/               ESP32 direct-ADC firmware (folder name is legacy)
    ├── cup_promini/                Pro Mini acquisition, JSON lines
    └── 参考程序/                    vendor reference sketches for pH / TDS / turbidity
```

> **Data size warning.** `WaterQuality/` is **81 MB** on disk. The raw and cleaned CSV data together are about **8.1 MB** (`RawData` 3.7 MB + `Data` 4.4 MB), the Excel workbook is 1.7 MB, and `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib` alone is **70 MB**. The 26,007-record `Merge.csv` is 1.4 MB. Clone or download with that in mind; the rest of the repository is small.
>
> `git status` additionally shows one untracked local export, `【2026-07】git提交记录_分工物证.txt`; it is not part of the repository and is not required by any command below.

## 5. Code structure

### 5.1 Layers

| Layer | Files | Responsibility |
|---|---|---|
| **Firmware** | `firmware/cup_promini/`, `firmware/cup_ble/`, `firmware/cup_ble_bw16/` | 21-sample median ADC, pH/EC/turbidity conversion, water-level `wet`, JSON line at 115200, BLE Notify on `0xFFE1` |
| **Edge client** | `client/pages/index.vue`, `client/composables/`, `client/components/MetricCard.vue`, `client/types/reading.ts` | BLE/Serial/demo input, 3-frame median, live grade, capture state machine, report submission, rating chart |
| **BFF** | `client/server/api/` | Proxy chain A and B, inject `X-API-Key`, server-side AMap inverse geocoding, uniform `{code, message, data}` envelope |
| **Grader** | `WaterQuality/Water Quality Pipeline/app.py`, `WaterQuality/Water Quality Pipeline/models/*.joblib` | Load model once, `/predict`, `/health`, `/info` |
| **Research pipeline** | `WaterQuality/Water Quality Pipeline/train.save.py`, `main.py`, `compare.py`, `evaluate.py` | Fit/save RF, Fano diagnosis, entropy-weight TOPSIS baseline, feature-subset benchmark, batch evaluation |
| **Analytics backend** | `part3-analytics-platform/server/api/v1/`, `part3-analytics-platform/src/` | Report validation and persistence, region/map/dashboard aggregation, K-means runs, LLM/LSTM orchestration |
| **Dashboard** | `part3-analytics-platform/pages/index.vue` | AMap markers and polygons, KPI strip, report stream, cluster and insight panels |
| **LLM service** | `Services/LLM/` | Prompt building from region/point/cluster snapshots, OpenAI-compatible call, SQLite record cache |
| **LSTM service** | `Services/LSTM/` | Rolling sequence store, anomaly score, next-reading trend, background retraining, hot-swap |
| **Data** | `WaterQuality/RawData/`, `WaterQuality/Data/`, `WaterQuality/SHAP Analysis/` | Scraped hourly CSVs, cleaned merge, Excel copy, SHAP figures |

### 5.2 Data flow

```mermaid
flowchart LR
    S["pH / EC / turbidity / water level"] --> PM["Pro Mini<br/>21-sample median"]
    PM -->|"JSON line 115200"| ESP["ESP32-S3 BLE bridge"]
    ESP -->|"0xFFE1 Notify"| CL["Nuxt client<br/>rawMetrics + frame buffer"]
    CL -->|"per-field median of 3"| BM["batchedMetrics"]
    BM --> EV["POST /api/evaluate"]
    EV --> BFF["Nuxt BFF"]
    BFF --> RF["FastAPI /predict"]
    RF -->|"grade / confidence"| EV
    BM --> CAP["Capture state machine<br/>20 valid samples"]
    CAP -->|"POST /api/reports"| BFF2["BFF: grade + X-API-Key"]
    BFF2 --> RF
    BFF2 --> API["Analytics /api/v1/reports"]
    API --> DB[("SQLite reports")]
    DB --> MAP["AMap points / districts"]
    DB --> K["K-means clusters"]
    DB --> LLM["LLM :8090"]
    DB --> LSTM["LSTM :8091"]
```

### 5.3 Core modules

| File | Description |
|---|---|
| `client/composables/useBle.ts` | Web Bluetooth wrapper. Requests service `0xFFE0`, subscribes to `0xFFE1`, parses JSON into `Metrics`, keeps `rawMetrics` for display and a sliding 3-frame buffer for `batchedMetrics`; passes `wet` through from the latest frame |
| `client/composables/useSerial.ts` | Web Serial fallback for the Pro Mini (115200 baud). Same JSON shape and same 3-frame median; ignores `#` debug lines |
| `client/composables/useWqi.ts` | Demo source: `random` or `stable` frames every 700 ms, same 3-frame median, `wet` simulated |
| `client/composables/useEvaluate.ts` | Chain A: watches `batchedMetrics`, posts to `/api/evaluate`, keeps the last grade and appends a timestamped point to `ratingTimeline` |
| `client/composables/useCapture.ts` | `idle → collecting → done/error`: 5-frame CV stability, `mean ± 2σ` outlier rejection, 20 valid samples, per-sample grading, mode grade (ties go to the worse class), median representative reading |
| `client/composables/useReports.ts` | Chain B: submit, list and detail calls against the BFF |
| `client/server/api/evaluate.post.ts` | BFF chain A. Forwards only `metrics` to `${pipelineBaseUrl}/predict`; wraps the result |
| `client/server/api/reports.post.ts` | BFF chain B. Calls the pipeline, normalises `body.capture`, lifts `raw_samples`, `grade` and `grade_index` to the top level, forwards to `${backendBaseUrl}/reports` with `X-API-Key` |
| `client/server/api/geocode.get.ts` | BFF inverse geocoding via AMap `restapi.amap.com/v3/geocode/regeo`; the key stays on the server and the fallback address is `未知区域` |
| `WaterQuality/Water Quality Pipeline/train.save.py` | Reads `WaterQuality/Data/Merge.csv` (as `./Data/Merge.csv`), stratifies an 80/20 split, fits `StandardScaler` + `RandomForestClassifier(n_estimators=400, class_weight='balanced')`, saves model and metadata |
| `WaterQuality/Water Quality Pipeline/app.py` | FastAPI service on 8080; `PredictRequest` is `temperature, ph, ec, turbidity` (plus ignored `wet`), `PredictResponse` is grade/index/confidence/probabilities |
| `WaterQuality/Water Quality Pipeline/main.py` | Information-theory diagnosis (mutual information + Fano bound via `brentq`), entropy-weight TOPSIS baseline, RF, optional `mord.LogisticAT` |
| `WaterQuality/Water Quality Pipeline/compare.py` | Three feature subsets (4, 3 without temperature, all 9) through Fano + TOPSIS + RF + ordinal; the committed result is `WaterQuality/Water Quality Pipeline/experiment_comparison.csv` |
| `part3-analytics-platform/src/services/kmeansCluster.js` | Z-scored K-means over `[lat, lng]` (constrained by a maximum radius) and over `[tds, ec, turbidity, ph]`; convex-hull polygons, haversine distances, AMap reverse geocoding |
| `part3-analytics-platform/server/utils/snapshots.js` | Builds region, point and cluster snapshots, starts LSTM jobs, maps database rows to API shapes |
| `Services/LLM/app.py` | FastAPI on 8090: `POST /api/v1/insights/generate`, record list/detail/delete, health; prompt builders for region, point and cluster scopes |
| `Services/LSTM/app.py` | FastAPI on 8091: read ingest/query, manual and automatic training, status, database clear, LLM-backed region analysis |

## 6. Interfaces and configuration

### 6.1 BLE GATT and the three-frame aggregate

| Item | Value |
|---|---|
| Service UUID | `0xFFE0` (`0000ffe0-0000-1000-8000-00805f9b34fb`) |
| Measurement characteristic | `0xFFE1` (`0000ffe1-0000-1000-8000-00805f9b34fb`), **Notify** |
| Advertised name | `AquaCup-01` (ESP32-S3 bridge) |
| Frame interval | 700 ms |
| Payload | UTF-8 JSON, one object per notification |
| Water level | `wet: true` when the two probes conduct; `wet: false` frames are discarded by the capture state machine |
| Serial fallback | 115200 baud, one JSON object per line, `#` lines ignored |

```json
{"tds":320,"ph":7.20,"temperature":25.0,"turbidity":1.30,"ec":640,"wet":true}
```

The buffer keeps only the newest frame after each aggregation. After the first three frames, a new aggregate is therefore produced **every second frame** (about 1.4 s): the client appends the next two frames and takes the **median of the three values of each numeric field**; `wet` is taken from the newest frame, not voted. This suppresses a single bad ADC sample without hiding a persistent shift. The payload is larger than the 20-byte default BLE MTU, so the link relies on browser/OS MTU negotiation; there is no explicit MTU request in `useBle.ts`, no sequence number, no checksum and no application-level fragmentation.

### 6.2 GB 3838-2002 grade table

| Index | Label | Meaning in this project |
|---:|---|---|
| 0 | Ⅰ类 | Source water / national nature reserve |
| 1 | Ⅱ类 | First-grade protection zone of a centralised drinking-water source |
| 2 | Ⅲ类 | Second-grade protection zone of a centralised drinking-water source |
| 3 | Ⅳ类 | General industrial water-use area |
| 4 | Ⅴ类 | Agricultural water-use area |
| 5 | 劣Ⅵ类 | Polluted water body |

The model is trained to predict these six ordered classes; `grade_index` is the array position, not a continuous score. Two domain caveats apply. First, GB 3838-2002 is a **surface-water environmental standard**, not the drinking-water standard GB 5749-2022: classes Ⅰ–Ⅲ describe source-water quality and are not a potability certificate. Second, the standard names its worst class **劣Ⅴ类**, while the code, the model order and the UI use **劣Ⅵ类**; the numbering 0–5 is unaffected.

### 6.3 Random-forest configuration

| Parameter | Value |
|---|---|
| Features, in order | `水温(℃)`, `pH(无量纲)`, `电导率(μS/cm)`, `浊度(NTU)` |
| Estimators / depth | 400 / unlimited |
| Class weight | `balanced` |
| Preprocessing | `StandardScaler` fitted on the training split |
| Split | 80/20, stratified, `random_state=42` |
| Artefacts | `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib` (70 MB), `WaterQuality/Water Quality Pipeline/models/water_metadata.joblib` |
| Reported held-out metrics | Acc 74.1%, ±1 97.3%, QWK 0.869, MAE 0.316 (see §9 for the ±1 discrepancy) |
| Information ceiling | Fano bound 78.8%; mutual information 0.475 bits (EC), 0.275 (pH), 0.171 (turbidity), 0.129 (temperature) |

### 6.4 Environment variables

| Service | Variables |
|---|---|
| `client` | `BACKEND_BASE_URL` (analytics base, example `http://localhost:4000/api/v1`), `BACKEND_API_KEY`, `PIPELINE_BASE_URL` (default `http://localhost:8080`), `NUXT_PUBLIC_DEMO_MODE` (`true`/`false`), `NUXT_PUBLIC_AMAP_KEY` (optional override; the key normally comes from `config/amap.json` → `webServiceKey`, read server-side by the BFF) |
| `part3-analytics-platform` | `PORT` (4000), `NODE_ENV`, `DB_PATH` (`./data/analytics.sqlite`), `DEFAULT_CITY` (`beijing`), `ALLOW_SHORT_SAMPLES` (must stay `false` for a real demo), `AMAP_KEY` / `AMAP_WEB_KEY` (optional overrides; normally `config/amap.json` → `webServiceKey` / `webApiKey`), `AMAP_REVERSE_URL`, `AMAP_TIMEOUT_MS`, `LLM_SERVICE_URL` (8090), `LLM_TIMEOUT_MS`, `LLM_CACHE_TTL_HOURS`, `LSTM_SERVICE_URL` (8091), `LSTM_TIMEOUT_MS` |
| `Services/LLM` | `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL` (`https://api.xinyunai.net/v1`), `MODEL` (`gpt-5.5`), `MAX_TOKENS` (2048), `TEMPERATURE` (0.6), `REQUEST_TIMEOUT` (30 s), `CACHE_TTL` (21600 s) |
| `Services/LSTM` | `LSTM_DB_PATH`, `MODEL_DIR`, `SEQ_LEN` (8), `MIN_TRAIN_POINTS` (20), `TRAIN_EVERY_NEW_POINTS` (10), `MAX_TRAIN_POINTS` (5000), `RANDOM_KEEP_RATIO` (0.8), `TRAIN_EPOCHS` (20), `BATCH_SIZE` (64), `ANOMALY_Z_THRESHOLD` (2.5), `TREND_DEADBAND_RATIO` (0.01), `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `MODEL` |

No secret is committed: both AMap keys live in `config/amap.json`, which is git-ignored, and only the placeholder `config/amap.example.json` is tracked. Copy the template to `config/amap.json` and paste your own keys — the client BFF and the analytics platform both read that file. The real key that was once present in `client/.env.example` is not in the current tree.

### 6.5 API routes

| Service | Routes |
|---|---|
| Pipeline :8080 | `POST /predict`, `GET /health`, `GET /info` |
| Client BFF :3000 | `POST /api/evaluate`, `POST /api/reports`, `GET /api/reports`, `GET /api/reports/{id}`, `GET /api/geocode` |
| Analytics :4000 | `GET /api/v1/health`; `GET/POST /api/v1/reports`, `GET /api/v1/reports/{report_id}`; `GET /api/v1/map/points`, `GET /api/v1/map/districts`; `GET /api/v1/dashboard/overview`, `GET /api/v1/dashboard/trend`; `POST /api/v1/insights/generate`, `GET /api/v1/insights/records`, `GET /api/v1/insights/records/{id}`, `DELETE /api/v1/insights/records`; `GET /api/v1/analysis/clusters`, `POST /api/v1/analysis/clusters/kmeans`; `GET/POST /api/v1/analysis/lstm/jobs`, `GET /api/v1/analysis/lstm/jobs/{job_id}`; `GET /api/v1/geo/reverse` |
| LLM :8090 | `POST /api/v1/insights/generate`, `GET /api/v1/insights/records`, `GET /api/v1/insights/records/{id}`, `DELETE /api/v1/insights/records`, `GET /health` |
| LSTM :8091 | `POST /api/v1/lstm/readings`, `GET /api/v1/lstm/readings`, `POST /api/v1/lstm/train`, `GET /api/v1/lstm/status`, `POST /api/v1/lstm/admin/clear-database`, `POST /api/v1/lstm/analysis/generate`, `GET /health` |

The pipeline speaks a bare object, while every other service uses the `{code, message, data}` envelope; the BFF is the adapter. The core prediction contract is:

```json
POST http://localhost:8080/predict
{"temperature":22.5,"ph":7.2,"ec":350,"turbidity":15,"wet":false}

{"grade":"Ⅲ类","grade_index":2,"confidence":0.8721,
 "probabilities":{"Ⅰ类":0.0,"Ⅱ类":0.0473,"Ⅲ类":0.8721,"Ⅳ类":0.0684,"Ⅴ类":0.0122,"劣Ⅵ类":0.0}}
```

`wet` is accepted and ignored by the model; only the four features above enter the forest. The report contract adds `device_id`, `location {lat, lng, region}`, `water_type` (one of `tap/river/lake/well/purified/mineral/boiled/other`), `authenticity_confirmed`, `capture {raw_samples, metrics, grade, grade_index, grade_agreement, stability}`, `user_note` and `measured_at`. The analytics backend rejects a report unless it has exactly 20 `raw_samples` (unless `ALLOW_SHORT_SAMPLES=true`) and `authenticity_confirmed === true`.

## 7. Quick start

Prerequisites:

- Node.js **>= 20.19.0** (declared in `client/package.json`); npm or pnpm. Both `package-lock.json` and `pnpm-lock.yaml` are tracked, so pick one package manager and stay with it.
- Python 3 with `fastapi`, `uvicorn`, `joblib`, `scikit-learn`, `pandas` and `numpy`. The pipeline has no `requirements.txt`; the LLM README was tested with `/usr/bin/python3` (3.9).
- Chrome or Edge on `localhost` or HTTPS for Web Bluetooth/Web Serial. Other browsers will show "unsupported".
- Optional: an AMap Web Service key for real inverse geocoding; otherwise addresses fall back to `未知区域`.

```bash
git clone https://github.com/139167/sdg6_cup_client.git
cd sdg6_cup_client

python3 -m venv .venv && source .venv/bin/activate
pip install fastapi "uvicorn[standard]" joblib scikit-learn pandas numpy
```

**0. Paste your AMap keys (optional, but needed for real addresses and the live map).**

```bash
cp config/amap.example.json config/amap.json
$EDITOR config/amap.json      # webServiceKey = Web Service key, webApiKey = JS API key
```

`config/amap.json` is git-ignored. Without it the BFF returns `未知区域` and the dashboard falls back to its scatter view; nothing else breaks. Environment variables (`NUXT_PUBLIC_AMAP_KEY`, `AMAP_KEY`, `AMAP_WEB_KEY`) still override the file.

**1. Start the grader (port 8080).** The 70 MB joblib model is tracked, so no training is needed.

```bash
cd "WaterQuality/Water Quality Pipeline"
python -m uvicorn app:app --host 0.0.0.0 --port 8080
curl http://localhost:8080/health          # {"status":"ok","model":"4feat"}
```

**2. Start the analytics backend (port 4000).**

```bash
cd part3-analytics-platform
npm install
cp .env.example .env
npm run seed                               # 216 seed reports, 12 Beijing districts
npm run dev                                # http://localhost:4000
```

**3. Start the client (port 3000).**

```bash
cd client
npm install
cp .env.example .env
npm run dev                                # http://localhost:3000
```

Open `http://localhost:3000`, leave **Demo mode** on (the example env sets `NUXT_PUBLIC_DEMO_MODE=true`) and click through: live grade → start recording → wait for 20 stable samples → submit report. To use hardware, turn Demo mode off and connect the cup in Chrome/Edge, or switch the link mode to Serial and pick the Pro Mini port at 115200.

The analytics `npm run dev` goes through `scripts/run-nuxt.mjs`, which locates `nuxi`; if it cannot resolve it after an npm install, use `npm run dev:plain`.

> The two report **GET** proxies currently append `/api/v1` to `BACKEND_BASE_URL`, while `reports.post.ts` treats it as already ending in `/api/v1` (see §12). With the example value, evaluation and submission work, but history loading through the BFF is expected to fail until one side is fixed.

Optional services, in separate terminals:

```bash
cd Services/LLM
pip install -r requirements.txt
cp .env.example .env                       # set DEEPSEEK_API_KEY
python -m uvicorn app:app --host 0.0.0.0 --port 8090

cd Services/LSTM
pip install -r requirements.txt
cp .env.example .env
python -m uvicorn app:app --host 0.0.0.0 --port 8091
```

## 8. Reproducing and usage

| Task | Command | Output |
|---|---|---|
| Train and save the 4-feature forest | `cd WaterQuality && python "Water Quality Pipeline/train.save.py"` | `WaterQuality/Water Quality Pipeline/models/water_rf_4feat.joblib`, `WaterQuality/Water Quality Pipeline/models/water_metadata.joblib` |
| Print the stored metrics | `cd "WaterQuality/Water Quality Pipeline" && python evaluate.py` | Acc / ±1 / QWK / MAE read from the saved metadata |
| Evaluate a labelled CSV | `cd "WaterQuality/Water Quality Pipeline" && python evaluate.py --csv models/test/test.csv` | `<name>_predicted.csv` with grade, confidence, per-class probabilities |
| Fano + TOPSIS + RF + ordinal | `cd WaterQuality && python "Water Quality Pipeline/main.py"` | Console report (mutual information, Fano bound, TOPSIS weights, confusion matrix) |
| Feature-subset benchmark | `cd WaterQuality && python "Water Quality Pipeline/compare.py"` | Console report; the recorded run is `WaterQuality/Water Quality Pipeline/experiment_comparison.csv` |
| Four-feature SHAP (committed) | `cd WaterQuality && python "Water Quality Pipeline/models/shap report/main.py"` | `shap_global_importance.png`, `shap_per_class.png`, `shap_beeswarm_worst.png` in the same folder |
| Nine-feature SHAP figures | `cd WaterQuality && python "SHAP Analysis/Full Analysis.py"` | Interactive figures; committed copies in `WaterQuality/SHAP Analysis/Full Factor/` (9 features) |
| Seed the dashboard | `cd part3-analytics-platform && npm run seed` | 216 `is_seed=1` reports in the SQLite database selected by `DB_PATH` |
| Reset the dashboard database | `cd part3-analytics-platform && node scripts/reset-db.mjs && node scripts/clear-data.mjs --seed` | Empty schema then 216 seed reports |
| K-means over reports | `curl -X POST http://localhost:4000/api/v1/analysis/clusters/kmeans -H 'Content-Type: application/json' -d '{"water_k":4,"geo_max_radius_m":1000}'` | Geo and water-quality clusters with polygons and members |
| LSTM reading | `curl -X POST http://localhost:8091/api/v1/lstm/readings -H 'Content-Type: application/json' -d '{"device_id":"cup-001","metrics":{"temperature":25.3,"ph":7.2,"ec":684,"turbidity":1.2}}'` | Anomaly flag, next-step trend, training status |
| LLM region proposal | `curl -X POST http://localhost:8090/api/v1/insights/generate -H 'Content-Type: application/json' -d '{"scope":"region","region":"海淀区","region_snapshot":{...}}'` | Markdown proposal, cached record id |
| Flash firmware | Open `firmware/cup_promini/cup_promini.ino` and `firmware/cup_ble/cup_ble.ino` in Arduino IDE | Pro Mini JSON source; ESP32-S3 BLE device `AquaCup-01` |

Two path assumptions are easy to miss. `train.save.py` and `compare.py` read `WaterQuality/Data/Merge.csv` through `./Data/Merge.csv`, so run them from `WaterQuality/`, not from inside `Water Quality Pipeline/`. The FastAPI app resolves its model relative to `app.py`, so it can be started from anywhere. The dashboard's seed command is idempotent (`INSERT OR IGNORE` on `report_id`), so re-running it does not turn 216 points into 432.

The SHAP commands additionally need `shap`, `matplotlib` and `seaborn`; they are not part of the quick-start install. `mord` is optional and only enables the ordinal-regression baseline in `main.py` / `compare.py`.

## 9. Code-documentation mapping

| Documentation claim | Code / data | Status |
|---|---|---|
| GB 3838-2002 six-grade output | `client/types/reading.ts`, `WaterQuality/Water Quality Pipeline/app.py` | ✅ Implemented (worst class labelled 劣Ⅵ类, see §6.2) |
| BLE service `0xFFE0`, measurement `0xFFE1` Notify | `firmware/cup_ble/cup_ble.ino`, `client/composables/useBle.ts` | ✅ Match |
| Three-frame median aggregation | `useBle.ts`, `useSerial.ts`, `useWqi.ts` | ✅ Implemented in all three input paths |
| 20 stable samples, CV gate, 2σ outlier filter | `client/composables/useCapture.ts` | ✅ Implemented |
| Random forest 400 trees, 4 features | `WaterQuality/Water Quality Pipeline/train.save.py` | ✅ Implemented |
| Acc 74.1%, ±1 97.3% | `WaterQuality/Water Quality Pipeline/README.md`, `API_DESIGN.md` | ⚠️ Acc matches the 74.1% in `WaterQuality/Water Quality Pipeline/Data Report/`; ±1 is **95.1%** in that report and `WaterQuality/Water Quality Pipeline/experiment_comparison.csv`, not 97.3% |
| `Merge.csv` row count | `WaterQuality/Data/Merge.csv`, `WaterQuality/Water Quality Pipeline/README.md` | ✅ Corrected to 26,008 data lines / 26,007 records; the previously quoted 4,308 was the first scrape batch |
| Pipeline files `api.py`, `model.main.py`, `model.compare.py` | Actual files `app.py`, `main.py`, `compare.py` | ⚠️ `WaterQuality/Water Quality Pipeline/README.md` uses old names |
| Express backend on :4000 | `part3-analytics-platform/src/index.js` (legacy Express) | ⚠️ The running backend is Nuxt Nitro under `part3-analytics-platform/server/api/v1/`; Express routes are kept for reference |
| `ANALYTICS_DESIGN.md`: design-only, React + deck.gl dashboard | `part3-analytics-platform/pages/index.vue` | ⚠️ Shipped as Nuxt 3 + Vue 3 + AMap JS API; the design document is not the implementation |
| LLM uses DeepSeek | `Services/LLM/.env.example` | ⚠️ Default is `gpt-5.5` through the `api.xinyunai.net` relay; `MODEL` can be changed to a DeepSeek model if the key supports it |
| `POST /reports` returns `llm_report` | `client/server/api/reports.post.ts`, `part3-analytics-platform/server/api/v1/reports.post.js` | ⚠️ Report insert does not call the LLM; `llm_report` is produced separately by `/api/v1/insights/generate` |
| History page at `/history` | `client/pages/history.vue` | ✅ Redirects to `/#reports`; history is folded into the index page |
| Demo mode without hardware | `client/composables/useWqi.ts`, `NUXT_PUBLIC_DEMO_MODE` | ✅ Same frame shape and same 3-frame median as BLE |
| No real AMap key in the repo | `config/amap.example.json`, `client/nuxt.config.ts`, `part3-analytics-platform/src/config.js` | ✅ Only a placeholder template is tracked; `config/amap.json` is git-ignored and read at startup |
| `analytics.sqlite` and `pnpm-lock 2.yaml` tracked | Git index | ✅ Not tracked in the current index; no SQLite file and no stray `pnpm-lock 2.yaml` remains |

## 10. Data and model provenance

### 10.1 From the public monitoring platform to `Merge.csv`

`WaterQuality/RawData/FetchData.py` scrapes the national surface-water automatic monitoring platform (`https://szzdjc.cnemc.cn:8070/GJZ/...`, `POST /GJZ/Ajax/Publish.ashx`) into hourly CSVs. The tree contains **25 hourly snapshots**, from `2026-07-21-1100.csv` to `2026-07-22-1200.csv` (2026-07-21 12:00 is absent), with **35,010 records** in total and 16 columns (province, basin, section, time, grade, nine water-quality parameters, chlorophyll-a, algae density).

`WaterQuality/RawData/DataProcessing.py` converts `--` to `NaN`, drops the six non-model columns (`省份`, `流域`, `断面名称`, `监测时间`, `叶绿素α(mg/L)`, `藻密度(cells/L)`), and drops every remaining row with a missing value. The committed script hard-codes one hourly file (`2026-07-22-1200.csv`); the other 24 cleaned CSVs follow the same recipe, and the cleaned set is merged into `WaterQuality/Data/Merge.csv`:

- **26,008 data lines / 26,007 non-empty records** after the header. The file contains one blank separator line at line 4,310, which is why `wc -l` reports 26,009 and why older documents quote 4,308 (the first batch before the separator).
- 10 columns: the label `水质类别` plus the nine measured parameters.
- Class counts: Ⅱ类 8,562, Ⅲ类 6,556, Ⅳ类 5,305, Ⅴ类 2,149, 劣Ⅵ类 2,081, Ⅰ类 1,354.
- `WaterQuality/Data/数据集excel版.xlsx` is a 1.7 MB Excel copy of the same data.

This provenance matters: the `WaterQuality/Water Quality Pipeline/Data Report/*.txt` outputs were produced when `Merge.csv` still held only 4,308 rows (the first batch), before the remaining hourly files were appended. The 74.1% accuracy is a documented metric from that earlier snapshot, not a fresh evaluation of the 26,007-record file.

### 10.2 Model and SHAP artifacts

`WaterQuality/Water Quality Pipeline/train.save.py` is the script that produces the served model; `main.py` is the research pipeline that reports the Fano bound and the TOPSIS baseline; `compare.py` produces the 4/3/9-feature comparison. `WaterQuality/Water Quality Pipeline/models/test/test.csv` (20,562 labelled rows) and `WaterQuality/Water Quality Pipeline/models/test/test_predicted.csv` are committed evaluation artifacts, but `WaterQuality/Water Quality Pipeline/Data Report/Model Predict Report.txt` reports 6,428 samples at 95.6% — those two artifacts were not regenerated during the cleanup and their provenance is unresolved. Treat the 74.1% figure as the only documented held-out result.

The four-feature committed plots come from `WaterQuality/Water Quality Pipeline/models/shap report/main.py`, which reproduces the 400-tree model on a 75/25 split and explains it with `shap.TreeExplainer`. `SHAP Analysis/Partial Analysis.py` repeats the four-feature analysis with a smaller 300-tree/depth-12 forest, and `Full Analysis.py` does the nine-feature version with the same smaller forest. `WaterQuality/Water Quality Pipeline/Data Report/SHAP Report.txt` records a four-feature run at 82.3% on a 1,607-sample SHAP tensor (an earlier snapshot), with mean |SHAP| shares pH 34.1%, EC 30.0%, turbidity 18.4% and temperature 17.4% — a different model from the served 80/20 one, so the percentages describe feature attribution, not model accuracy. The committed four-feature plots are in `WaterQuality/Water Quality Pipeline/models/shap report/`; the nine-feature plots are in `WaterQuality/SHAP Analysis/Full Factor/`.

### 10.3 Data terms

The scraped data comes from a public government monitoring platform and `FetchData.py` states that it is for study and research only. The repository's MIT license covers the authors' code, not the upstream data; check the platform's terms before redistributing `WaterQuality/RawData/` or `WaterQuality/Data/Merge.csv`. The vendor reference sketches under `firmware/参考程序/` also keep their original terms.

## 11. Hardware, deployment and security

### 11.1 Wiring and firmware roles

| Signal | Pro Mini pin | ESP32-S3 pin | Notes |
|---|---|---|---|
| pH (PH4502C `Po`) | `A0` | — | 5 V sensor, 10-bit ADC on the Pro Mini |
| TDS / EC | `A1` | — | EC polynomial, TDS = EC × 0.5 |
| Turbidity | `A2` | — | `NTU = -865.68 × V + 3347.19` after temperature correction |
| Water level | `D7` | — | Two probes; conducting to VCC means `wet = true` |
| Pro Mini TX → ESP32 RX | `D1` | `GPIO18` (UART1 RX) | 115200, 8N1; 5 V → 3.3 V divider or level shifter recommended |
| Pro Mini RX ← ESP32 TX | `D0` | `GPIO17` (UART1 TX) | Optional, the bridge does not send commands |

The direct-ADC variant (`firmware/cup_ble_bw16/`, despite the folder name it is now ESP32 code for a NodeMCU-32S) uses `GPIO34` for pH, `GPIO35` for TDS/EC, `GPIO32` for turbidity and `GPIO27` for the water level, all on ADC1 to avoid the Wi-Fi/BLE conflict on ADC2.

The firmware reads 21 ADC samples and takes the median of the sorted array, then converts. The Pro Mini build currently uses **synthetic pH and temperature** (`fakePh()`, `fakeTemperature()`) instead of calibrated readings; EC and turbidity are computed from real ADC values. The ESP32 direct build fixes temperature at 25 °C. Calibration constants in the sketches (`PH_NEUTRAL_VOLTAGE = 2.294`, `PH_VOLTS_PER_PH = 0.18`, `TURBIDITY_K_VALUE = 3347.19`, `TDS_FACTOR = 0.5`) are starting points, not a completed calibration.

### 11.2 Deployment constraints

- **Web Bluetooth and Web Serial work only in Chromium browsers, on `localhost` or HTTPS.** A plain-HTTP LAN deployment will connect to the page but not to the cup.
- The client dev server listens on `0.0.0.0:3000`, the analytics platform on `0.0.0.0:4000`, the pipeline on `0.0.0.0:8080`; the browser only needs the client, while the client server must reach the pipeline and the analytics backend.
- The dashboard loads the AMap JS API from `webapi.amap.com` with `config/amap.json` → `webApiKey` (or `AMAP_WEB_KEY` / `AMAP_KEY`); without a key it renders the fallback scatter view rather than failing.
- Security posture: the backend API key is server-side only (`BACKEND_API_KEY` consumed by the BFF); the AMap Web Service key used by the client BFF is server-side only (`amapKey` in `nuxt.config.ts`, read from `config/amap.json`); the dashboard's `AMAP_WEB_KEY` is a browser key and must be restricted by domain; the LLM key lives in the gitignored `.env` created from `Services/LLM/.env.example`; no secret is committed. Authentication is a single static `X-API-Key`; there is no user account, rate limit or TLS between the local services. Do not expose port 4000 or 8080 directly to the internet without adding those.

## 12. Limitations and future work

1. **Sensor fidelity is the largest gap.** The Pro Mini build fakes pH and temperature; the ESP32 build fixes temperature at 25 °C. EC and turbidity use single-point constants, and no standard-solution calibration (pH 4.00/6.86, 342 ppm or 1413 µS/cm, formazin turbidity) is recorded. The water-level probe is read on D7/GPIO27, but its physical wiring is not validated here. The grade is a screening result, not a measurement.
2. **GB 3838-2002 is not a drinking-water standard.** Classes Ⅰ–Ⅲ indicate source-water quality; they do not certify potability. The UI's informal taglines ("矿泉感", "能救", …) are presentation, not regulatory language.
3. **The model is information-limited.** Four cheap parameters give 74.1% accuracy against a 78.8% Fano ceiling. The ±1 tolerance is documented as both 97.3% and 95.1%, and no evaluation on the 26,007-record file is documented. The nine-feature comparison (99.1%) is not deployable on the cup.
4. **Some evaluation artifacts are older than the data.** `WaterQuality/Data/Merge.csv` has 26,007 records, while the `Data Report/*.txt` outputs date from the 4,308-row first batch; the `WaterQuality/Water Quality Pipeline/models/test` artifacts hold 20,562 rows while the printed report says 6,428 samples. The 26,008 figure counts the blank separator line.
5. **The BLE payload has no integrity layer.** JSON over the default 20-byte MTU relies on OS negotiation, with no sequence number, checksum, fragmentation or retry. A dropped notification is simply a missing frame; the 3-frame median hides one bad frame but cannot detect a lost one.
6. **Report submission has no offline queue.** `onSubmit` alerts on failure and keeps nothing locally; a failed upload must be repeated manually. There is no local cache or background sync.
7. **The per-report LLM report is not wired.** `POST /api/reports` returns the analytics report record; the LLM proposal is generated separately by `/api/v1/insights/generate` and cached. `API_DESIGN.md`'s `llm_report` field in the submission response is aspirational.
8. **The GET proxies are inconsistent with the POST proxy.** `client/server/api/reports.get.ts` and `client/server/api/reports/[id].get.ts` append `/api/v1` to a base that already includes it, so history loading is expected to fail with the example env. Fix one side or normalise the base URL.
9. **The analytics backend is a single-user demo.** SQLite, one static API key, no roles, no rate limiting, no WebSocket (the dashboard refreshes on demand and polls LSTM jobs), and the Express code under `part3-analytics-platform/src/routes/` is legacy rather than the running server.
10. **K-means is descriptive, not validated.** `k` is chosen by a size/radius heuristic; there is no silhouette score, stability test or ground truth. Cluster polygons are padded convex hulls, not administrative boundaries.
11. **There is no automated test or CI.** The repository has no test runner, no lint gate and no end-to-end latency/field trial. Every number in this README is a static configuration, a document claim or a direct count.
12. **The cleanup is a working-tree commit, not a history rewrite.** `main` is one commit ahead of `origin/main`; the old real AMap key remains in earlier history even though it is gone from the current tree. Rotate that key if the repository is made public with history intact.
13. **The scraper disables TLS verification.** `WaterQuality/RawData/FetchData.py` sets `session.verify = False` because the monitoring endpoint uses a legacy certificate. That is a deliberate exception for one known host, not a pattern to copy into other requests.
14. **The grading endpoint is single-row only.** `POST /predict` accepts one `PredictRequest`; there is no batch route, so bulk evaluation goes through `evaluate.py` or a client-side loop.

Future work, in the order that would most improve the project: calibrate pH/EC/turbidity against standard solutions and add a real temperature probe (DS18B20); regenerate the dataset, model and reports from the 26,007-record `Merge.csv` and unify the numbers; add sequence numbers/CRC or a compact binary frame; add an offline retry queue; fix and test the BFF GET paths; turn `/reports` plus LLM generation into one asynchronous job; add a small test suite for the capture state machine and the API contracts; move SQLite to PostgreSQL and add authentication before any multi-user deployment.

## 13. Citation, license and acknowledgements

### Citation

```bibtex
@misc{aquapulse2026,
  author       = {Mi, Xiaotong and Li, Haozhe},
  title        = {AquaPulse 水脉杯: a BLE water-quality cup and analytics stack},
  year         = {2026},
  howpublished = {Peking University A-Plan, SDG-6 track},
  url          = {https://github.com/139167/sdg6_cup_client}
}
```

### License

The authors' code is released under the **MIT License**, copyright 2026 Xiaotong Mi and Haozhe Li; see [LICENSE](LICENSE). The license does not cover the scraped monitoring data under `WaterQuality/RawData/` and `WaterQuality/Data/`, nor the vendor reference sketches under `firmware/参考程序/`; those keep their upstream terms.

### Acknowledgements

Built for the Peking University "A-Plan" SDG-6 track by a two-person team. The training data comes from the national surface-water automatic monitoring platform of the China National Environmental Monitoring Centre; the dashboard uses AMap; the stack relies on Nuxt, Vue, FastAPI, scikit-learn, SHAP, better-sqlite3 and PyTorch. Thanks to the maintainers of those projects.
