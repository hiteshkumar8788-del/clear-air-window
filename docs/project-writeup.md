# Clear Air Window — Complete Project Documentation

> **Core Idea:** Don’t just tell people how polluted the air is—help everyday people decide **when** outdoor air is comparatively cleaner, **where** readings are genuinely trustworthy, and act on live air-quality guidance in **English or हिंदी** across desktop and mobile devices.

![Clear Air Window — System & AWS Architecture](./images/system-aws-architecture.jpg)

---

## 1. About the Project

Air pollution across Indian cities shifts rapidly by **hour** and by **micro-location**, especially during winter smog episodes. Most AQI dashboards fail everyday users in four ways:
1. **No actionable timing:** Raw pollutant numbers (`PM2.5`, `PM10`, `NO₂`, `O₃`) do not tell parents, elders, joggers, or commuters *which upcoming hours* are comparatively cleaner.
2. **The unequal-sensor "False-Low Trap":** When one ground or park sits next to a fresh local monitor and another relies on a sensor kilometers away that last reported hours ago, raw AQI comparison makes stale distant readings appear falsely cleaner than fresh local ones.
3. **Missing local towns & coordinate gaps:** Smaller towns and localities (such as Bargadwa or Mirzapur) are frequently omitted or misresolved by metro-only apps.
4. **Desktop-heavy friction on phones:** Since most people check air quality on mobile devices, cramped multi-column tables and full-page skeleton resets make daily planning frustrating.

### Live Application Showcase

#### AQI Hero Dashboard, Dynamic Character & Pollutants (`Light Theme`)
Surfaces **US EPA AQI**, circular gauge progress, mood-matched character illustrations, meteorological context (`temperature`, `humidity`, `wind speed/direction`, `UV index`), and primary pollutants cleanly at a glance.

![Overview Hero, Dynamic AQI Portrait, Weather Strip, and Pollutants](./images/overview-hero-light.png)

#### Best Time Window Engine (`Winter · Xmas Theme`)
Evaluates upcoming hourly Open-Meteo forecasts across **1h, 2h, and 3h** activity durations (`backend/shared/engine/recommendationEngine.ts`), ranks comparatively lower `PM2.5` periods across distinct parts of the day, and highlights the top window directly on the 24-hour trajectory curve—shown here in the **Winter · Xmas** theme (`festive`) with floating snow crystals.

![Best Time Window Engine and 24h Curve in Winter Xmas Theme](./images/best-time-festive.png)

#### Interactive Map Explorer & Uncertainty-Aware Two-Pin Comparison
In **Explore air quality around you**, clicking **My Location** or **Analyze** smoothly updates the Leaflet map pointer and **Selected Pin Details** card in place without refreshing the whole page (`frontend/src/components/maps/ExploreMapSection.tsx`).

![Explore Air Quality Around You — In-Place Leaflet Map Explorer](./images/explore-map-in-place.png)

Directly below it, **Compare Any Two Locations (Where is the air cleaner & more reliable?)** lets users drag two pins or type two addresses across **Right Now**, preset (`6–8 AM`, `12–2 PM`, `12–4 PM`, `4–6 PM`), or custom time windows (`frontend/src/components/analytics/LocationUncertaintyComparison.tsx`). Under the hood, `aqiEngine.ts` applies CPCB NAQI normalization, multiplicative regional drift correction, multi-station IDW fusion, disagreement variance scoring, and a `3h / 5km` hard reliability gate—presented cleanly via `4 km` coverage rings, solid vs. dashed connector lines, `[low, high]` range bars, and color-coded **`% reliability`** badges.

![Two-Pin Uncertainty Comparison Map and Highlighted Reliability Cards](./images/two-pin-uncertainty-comparison.png)

#### Hourly Forecast, 7-Day Historical Trends & Visual AQI Scale Guide
- **Forecast View (`frontend/src/pages/ForecastPage.tsx`):** Pairs **How will the air change?** (`12h / 24h / 48h` Recharts line chart) directly with **Understand your air quality trends.** (`7 days` default historical bar analytics).
- **Cartoon AQI Scale Guide (`frontend/src/components/layout/Footer.tsx`):** Interactive metric tabs (`AQI (US)`, `PM2.5`, `PM10`, `O₃`, `CO`, `SO₂`, `NO₂`) paired with illustrated tier cards highlighting the active city's level (`Dark Theme` below).

![Hourly Forecast Chart and Breakdown Cards](./images/forecast-and-trends.png)

![City Comparison and Cartoon AQI Scale Guide in Dark Theme](./images/dark-theme-aqi-scale-footer.png)

#### Mobile-First UX: Bilingual Voice AI & Scroll-Spy Navigation
- **Persistent Text & Voice AI (`frontend/src/components/assistant/AiChatWidget.tsx`):** Answers lifestyle, weather, and two-pin comparison questions via typing or speech (`SpeechRecognition` / `speechSynthesis`) in **English and हिंदी**, with chat state persisted across views (`AppContext`) and container-only scroll control so ending speech never scrolls the webpage away.
- **Mobile Scroll-Spy (`frontend/src/components/layout/Navbar.tsx`):** Highlights the matching section tab (`Home` → `Best Time` → `Forecast` → `Map`) dynamically while scrolling down the Home page.

| Bilingual Mobile AI Chat (Voice + Text) | Mobile Home Scroll-Spy (`Map` Highlighted) |
| :---: | :---: |
| ![Mobile AI Voice Chat](./images/mobile-voice-ai-chat.png) | ![Mobile Home Scroll-Spy Map Tab](./images/mobile-scrollspy-map.png) |

---

## 2. Tech Stack and Architecture

- **Frontend (`frontend/`):** React `18.3`, TypeScript `5.7`, Vite `6`, Tailwind CSS `3.4`, React Router `v7`, Framer Motion `15`, Leaflet `1.9` (OpenStreetMap + Nominatim), Recharts `2.15`, Lucide React, Axios, Web Speech APIs, and offline Open-Meteo browser resilience (`frontend/src/services/staticFallback.ts`).
- **Backend & Compute (`backend/`):** Node.js `20`, TypeScript `5.7`, `esbuild` `0.24` (`scripts/build-lambdas.mjs` & `scripts/build-server.mjs`), AWS SDK v3, Express `4.21` Lambda adapter (`dev-server/index.ts`), and `22` unit/integration tests (`tsx --test`).
- **External Data Sources:** Open-Meteo Air Quality, Weather & Geocoding APIs; OpenStreetMap tiles & Nominatim reverse geocoding; optional CPCB station enrichment (`data.gov.in`).
- **Architecture Summary:** See [architecture.md](./architecture.md) for the complete Mermaid topology and endpoint breakdown.

---

## 3. How You Have Used AWS

![Clear Air Window — AWS Serverless Execution & Fallback Pipeline](./images/aws-serverless-pipeline.jpg)

The backend is built around an **AWS Serverless Architecture** defined in [`infrastructure/template.yaml`](../infrastructure/template.yaml) and [`infrastructure/samconfig.toml`](../infrastructure/samconfig.toml) (`ap-south-1`), using official **AWS SDK v3** clients cleanly encapsulated behind local/Render fallbacks:

- **Amazon API Gateway (`HTTP API`) & AWS Lambda (`Node.js 20` + `esbuild`):** Exposes `10` REST routes under `/Prod` (`/api/health`, `/api/air-quality`, `/api/forecast`, `/api/history`, `/api/recommendations`, `/api/locations/search`, `/api/locations/compare`, `/api/preferences`, `/api/alerts`, `/api/alerts/evaluate`, `/api/assistant`) plus `ScheduledRefreshFunction` (`11` minified ESM Lambda bundles verified on every GitHub CI push).
- **Amazon DynamoDB:** Three `PAY_PER_REQUEST` tables—`AirQualityCacheTable` (`location_key` + `timestamp`, `expires_at` TTL), `UserPreferencesTable` (`user_id`), and `AlertsTable` (`user_id` + `alert_id`) via `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` (`backend/shared/cache/cacheStore.ts`), with seamless in-memory fallback outside AWS.
- **Amazon Bedrock:** Powers grounded conversational reasoning in `backend/shared/aws/bedrockAssistant.ts` (`@aws-sdk/client-bedrock-runtime`, `ConverseCommand`, default model `amazon.nova-lite-v1:0`) injected with live forecast, trend, and `TwoPinComparisonSnapshot` context, paired with deterministic bilingual fallback.
- **Amazon EventBridge & Amazon SNS:** `PeriodicAirQualityRefresh` invokes `ScheduledRefreshFunction` every `30 minutes` (`rate(30 minutes)`) to keep caches warm and evaluate alert rules against `PollutionAlertsTopic` (`@aws-sdk/client-sns` in `backend/shared/aws/snsAlerts.ts`).
- **Amazon CloudWatch:** Structured JSON Lambda logging (`LogFormat: JSON`), custom count metrics (`AirQualityCacheHit`, `AirQualityCacheMiss`, `AlertsEvaluated`, `AlertsTriggered`, `AssistantQueries` under namespace `ClearAirWindow` in `backend/shared/aws/cloudwatchMetrics.ts`), and `ApiGatewayErrorAlarm` on HTTP `5xx` errors.
- **AWS SAM & AWS Amplify:** Full IaC deployment templates ([`infrastructure/template.yaml`](../infrastructure/template.yaml), [`infrastructure/samconfig.toml`](../infrastructure/samconfig.toml), [`amplify.yml`](../amplify.yml)) paired with live Render ([`render.yaml`](../render.yaml)), Vercel ([`vercel.json`](../vercel.json)), and GitHub Pages ([`.github/workflows/ci-and-pages.yml`](../.github/workflows/ci-and-pages.yml)) hosting.

---

## 4. Learning and Growth

- **Designing Uncertainty-Aware UX Without Jargon:** Converting geostatistical concepts (multiplicative winter drift, IDW station fusion, disagreement variance, and Upper Confidence Bounds in `aqiEngine.ts`) into visual `4 km` rings, solid vs. dashed connector lines, range bars, and `% reliability` pills taught us how thoughtful UI turns raw math into immediate decisions.
- **Portable Serverless Engineering:** Wrapping AWS Lambda handlers inside an Express adapter (`backend/dev-server/index.ts`) and environment-aware storage/AI fallbacks let us maintain full AWS Serverless IaC readiness while iterating quickly locally, testing cleanly (`22` automated tests), and hosting across Render, Vercel, and GitHub Pages.
- **Real-Device Mobile Refinement:** Hunting down genuine mobile bugs—removing full-page skeleton wipes on map interactions, scoping AI chat scroll strictly inside the message container during speech input, resolving regional localities like Bargadwa/Mirzapur, and syncing bottom navigation with Home scroll-spy—made the platform far more dependable on everyday phones.
