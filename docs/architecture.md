# Clear Air Window — System & AWS Architecture

![Clear Air Window — Complete System & AWS Architecture](./images/system-aws-architecture.jpg)

---

## End-to-End Architecture Flow

```mermaid
flowchart LR
    subgraph Client["Frontend Web App (React 18 + Vite + TypeScript)"]
        SPA["8 Routes + Shared AppContext"]
        Engine["Two-Pin Engine (aqiEngine.ts + aqiService.ts)"]
        UI["Hero · Recharts · Leaflet Maps · 3 Themes · Cartoon Guide"]
        VoiceAI["Bilingual Ask Me & Voice AI (EN / Hindi)"]
        Fallback["Browser Static Fallback (staticFallback.ts)"]
    end

    subgraph External["External Environmental & Geo APIs"]
        OpenMeteo["Open-Meteo Air Quality, Weather & Geocoding"]
        OSM["OpenStreetMap Tiles & Nominatim"]
        CPCB["CPCB / data.gov.in (Optional)"]
    end

    subgraph Gateway["Backend Gateway & Adapter"]
        APIGW["Amazon API Gateway (HTTP API /Prod)"]
        Express["Express Lambda Adapter (dev-server/index.ts)"]
    end

    subgraph AWS["AWS Serverless Stack (ap-south-1 · Node.js 20)"]
        Lambdas["10 HTTP Lambda Functions (esbuild)"]
        Scheduler["ScheduledRefreshFunction (EventBridge 30m)"]
        DDB["3 Amazon DynamoDB Tables (Cache · Prefs · Alerts)"]
        Bedrock["Amazon Bedrock (Nova Lite ConverseCommand)"]
        SNS["Amazon SNS (PollutionAlertsTopic)"]
        CW["Amazon CloudWatch (Metrics & 5xx Alarm)"]
    end

    SPA -->|HTTPS JSON| APIGW
    SPA -->|Local / Render| Express
    SPA -.->|Offline / Static Fallback| Fallback
    Fallback -.-> OpenMeteo
    Fallback -.-> OSM

    APIGW --> Lambdas
    Express --> Lambdas

    Lambdas --> DDB
    Lambdas --> Bedrock
    Lambdas --> SNS
    Lambdas --> CW
    Lambdas --> OpenMeteo
    Lambdas --> OSM
    Lambdas --> CPCB

    Scheduler --> DDB
    Scheduler --> SNS
    Scheduler --> CW
    Scheduler --> OpenMeteo
```

---

## 1. Presentation Layer (`frontend/`)

- **Core Stack:** React 18, TypeScript, Vite 6, Tailwind CSS, Framer Motion, React Router v7, Recharts, Leaflet, Lucide React, and Axios (`frontend/package.json`).
- **8 Routes (`frontend/src/App.tsx`):** `/` (`OverviewPage`), `/best-time` (`BestTimePage`), `/forecast` (`ForecastPage`), `/explore` (`ExplorePage`), `/history` (`HistoryPage`), `/city/:cityId` (`CityDashboardPage`), `/settings` (`SettingsPage`), and `/assistant` (`AiChatPage`).
- **Themes & Mobile Navigation:** Three themes (`Light`, `Dark`, and `Winter · Xmas` with snow crystals), desktop header nav + floating **Ask Me** popup (`FloatingAskMeWidget`), mobile bottom navigation with live **Home scroll-spy** (`Home` → `Best Time` → `Forecast` → `Map` in `frontend/src/components/layout/Navbar.tsx`), and an interactive **AQI Scale & Health Guide** footer (`frontend/src/components/layout/Footer.tsx`).
- **Spatio-Temporal Engine (`frontend/src/lib/aqiEngine.ts` + `aqiService.ts`):** Computes drift-corrected multi-station IDW fusion, uncertainty margins, `3h / 5km` reliability gating, and preset/custom time-slot comparisons for any two pinned or typed addresses.
- **Static Browser Resilience (`frontend/src/services/staticFallback.ts`):** Automatically falls back to direct Open-Meteo / Nominatim browser calls when deployed statically without an active backend URL.

---

## 2. Application & Compute Layer (`backend/`)

![Clear Air Window — AWS Serverless Execution & Fallback Pipeline](./images/aws-serverless-pipeline.jpg)

- **Serverless Handlers (`backend/functions/`):** Eleven single-purpose `Node.js 20` ESM TypeScript AWS Lambda handlers compiled via `esbuild` (`backend/scripts/build-lambdas.mjs`):
  - `get-health` (`GET /api/health`)
  - `get-air-quality` (`GET /api/air-quality`)
  - `get-forecast` (`GET /api/forecast`)
  - `get-history` (`GET /api/history`)
  - `get-recommendations` (`GET /api/recommendations`)
  - `search-locations` (`GET /api/locations/search`)
  - `compare-locations` (`GET /api/locations/compare`)
  - `preferences` (`GET | POST /api/preferences`)
  - `alerts` (`GET | POST | DELETE /api/alerts`, `POST /api/alerts/evaluate`)
  - `assistant` (`POST /api/assistant`)
  - `scheduled-refresh` (EventBridge `rate(30 minutes)`)
- **Dual Runtime Adapter (`backend/dev-server/index.ts`):** Wraps the exact same 10 HTTP Lambda handlers behind Express (`dist/server/index.mjs` via `backend/scripts/build-server.mjs`) for local development and Render (`render.yaml`).

---

## 3. AWS Infrastructure & Data Layer (`infrastructure/template.yaml`)

- **Amazon API Gateway (`ClearAirApi`):** HTTP API (`Prod` stage) with CORS configured across `GET`, `POST`, `DELETE`, and `OPTIONS`.
- **Amazon DynamoDB (3 Tables, `PAY_PER_REQUEST`):**
  - `AirQualityCacheTable` (`location_key` PK, `timestamp` SK, `expires_at` TTL)
  - `UserPreferencesTable` (`user_id` PK)
  - `AlertsTable` (`user_id` PK, `alert_id` SK)
  - Clean in-memory fallback (`backend/shared/cache/cacheStore.ts`) when cloud table names are unset.
- **Amazon Bedrock (`backend/shared/aws/bedrockAssistant.ts`):** Uses `@aws-sdk/client-bedrock-runtime` (`ConverseCommand`, default model `amazon.nova-lite-v1:0`) grounded with live forecast, trend, and `TwoPinComparisonSnapshot` context—with bilingual English/हिंदी deterministic fallback.
- **Amazon EventBridge & Amazon SNS (`backend/shared/aws/snsAlerts.ts`):** `PeriodicAirQualityRefresh` runs every `30 minutes` to warm caches and evaluate alert rules against `PollutionAlertsTopic`.
- **Amazon CloudWatch (`backend/shared/aws/cloudwatchMetrics.ts`):** Emits structured JSON Lambda logs (`LogFormat: JSON`), custom metrics (`AirQualityCacheHit`, `AirQualityCacheMiss`, `AlertsEvaluated`, `AlertsTriggered`, `AssistantQueries` under `ClearAirWindow`), and `ApiGatewayErrorAlarm` on HTTP `5xx` errors.
- **IaC & Hosting:** Packaged with AWS SAM (`infrastructure/template.yaml`, `infrastructure/samconfig.toml` in `ap-south-1`), AWS Amplify (`amplify.yml`), Vercel (`vercel.json`), Render (`render.yaml`), and GitHub Actions CI + GitHub Pages (`.github/workflows/ci-and-pages.yml`).
