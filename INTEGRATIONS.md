# SARVAGYA AI — External Integrations

## 1. AI & LLM Providers

- **Google Gemini (`@google/genai`)**: Server-side via `GEMINI_API_KEY`. Powers streaming chat, Google Search Grounding, structured extraction, Vision analysis, Speech/TTS, Image/Video/Music generation, and Deep Research endpoints.
- **OpenAI, Anthropic & DeepSeek (Optional)**: Server-side via `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `DEEPSEEK_API_KEY`. When keys are missing, `/api/models/providers` reports `CONFIGURATION_REQUIRED` and direct model calls fail closed (`424`) unless explicit fallback is requested.

## 2. Google Firebase & Workspace

- **Firebase Auth & Firestore**: Configured via `firebase-applet-config.json` (`projectId: gen-lang-client-0638132824`, `firestoreDatabaseId: ai-studio-sarvagyaai-601cf65b-44ce-4dce-bc39-58c0af00b77b`). Rules in `firestore.rules` lock every subcollection (`users/{uid}/notes`, `chats`, `memories`, `ac_tasks`, `ac_approvals`, `ac_workflows`) strictly to `request.auth.uid == userId`.
- **Google Workspace Client OAuth**: In-memory browser OAuth access tokens (never stored in `localStorage`) with one-click token revocation for Gmail, Drive, Docs, Sheets, Calendar, Tasks, and Chat.
- **Google Maps (`@vis.gl/react-google-maps`)**: Optional `VITE_GOOGLE_MAPS_API_KEY` unlocks Google Maps City View; OpenStreetMap / Leaflet Universal Explorer and OSRM routing remain active without a Maps key.
- **Google PageSpeed Insights**: `/api/dev/pagespeed` uses optional `GOOGLE_PAGESPEED_API_KEY` or `GOOGLE_API_KEY` for higher API quota alongside SSRF-hardened live HTML auditing.

## 3. Public Live Telemetry Feeds (Server-Proxied or Direct HTTPS)

- **Earth & Space**: USGS Earthquake GeoJSON feed, NASA EONET v3 natural events, Open-Meteo Air Quality, World Bank indicators, WhereTheISS / Open Notify ISS telemetry, CelesTrak NORAD GP propagation, NOAA SWPC Kp-index, Space Devs Launch Library 2
- **Transit & Weather**: ADSB.fi / ADSB.lol / OpenSky Network live aircraft states (fails cleanly to `OFFLINE` with `0` flights on outage), Open-Meteo real-time weather & geocoding, OSRM driving/cycling/walking routing, Indian Railway published timetable corridor estimator (`CALCULATED_ESTIMATE`)
- **Finance, Science & News**: Yahoo Finance exchange quotes & OHLCV candles, CoinGecko market prices, Europe PMC / PubMed / arXiv / Wikipedia / Google & Bing News RSS
- **Web URL Extractor & PageSpeed**: Server-side SSRF-protected HTTP fetch (`validatePublicHttpUrl`) blocking loopback, private IPv4/IPv6, cloud metadata (`169.254.169.254`), and `.local` / `.internal` hostnames.

## 4. Relational Database (Optional Cloud SQL / PostgreSQL)

Configured via `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` with Drizzle ORM (`src/db/schema.ts`, `src/db/drizzle.config.ts`). See `/api/cloudsql/status` for live connectivity status and `local_persistent_fallback` diagnostics.

