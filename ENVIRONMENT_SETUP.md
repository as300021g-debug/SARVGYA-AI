# SARVAGYA AI — Environment Setup Guide

## Independent Non-Blocking Startup & Placeholder Rejection

All external API keys and optional cloud databases are **optional at startup**. SARVAGYA AI boots cleanly without crashing when providers are unconfigured, keeping zero-key live feeds (Open-Meteo Weather, USGS/NASA EONET, ISS/CelesTrak/NOAA, ADSB.fi/OpenSky, OSRM Routing, Google News RSS, YouTube oEmbed, PageSpeed Direct Probe, Firestore/Atomic JSON) active independently.

- Leave unconfigured variables **empty** (`""`) or unset.
- **Never** enter same-name placeholders (such as `INDIAN_RAILWAYS_API_KEY=INDIAN_RAILWAYS_API_KEY`) or generic templates (`YOUR_API_KEY`, `PLACEHOLDER`, `CHANGE_ME`, `REPLACE_ME`). SARVAGYA detects and rejects placeholder values automatically (`PLACEHOLDER_VALUE`) and validates URL/host formats (`INVALID_CONFIGURATION`) before any external request is sent.
- Inspect redacted live configuration status anytime via `GET /api/config/providers` or **Security & Privacy Center**.

## Required & Optional Environment Variables

Copy `.env.example` to `.env` in the workspace root (`.env` is gitignored — never commit secrets).

| Variable | Side | Required? | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Server | **Recommended** | Enables all `@google/genai` server endpoints (chat, grounding, vision, speech, code studio) |
| `PORT` | Server | No (default `3000`) | HTTP listen port for Express + Vite |
| `NODE_ENV` | Server | No | `development` or `production` |
| `DISABLE_HMR` | Server | No | Set `true` in headless/iframe environments to prevent stale Vite WebSocket noise |
| `DISABLE_BACKGROUND_POLLING` | Server | No | Set `true` (automatically skipped in `NODE_TEST_CONTEXT`) to disable periodic collectors |
| `OPENAI_API_KEY` | Server | Optional | Direct OpenAI SDK execution |
| `OPENAI_MODEL` | Server | Optional (`gpt-4o`) | Default OpenAI model name |
| `ANTHROPIC_API_KEY` | Server | Optional | Direct Anthropic SDK execution |
| `ANTHROPIC_MODEL` | Server | Optional (`claude-sonnet-4-20250514`) | Default Anthropic model name |
| `DEEPSEEK_API_KEY` | Server | Optional | Native DeepSeek HTTP/streaming execution |
| `DEEPSEEK_MODEL` | Server | Optional (`deepseek-chat`) | Default DeepSeek model name |
| `DEEPSEEK_BASE_URL` | Server | Optional | Valid HTTPS custom OpenAI-compatible DeepSeek endpoint URL |
| `GOOGLE_PAGESPEED_API_KEY` / `GOOGLE_API_KEY` | Server | Optional | Increases quota for `/api/dev/pagespeed` |
| `YOUTUBE_DATA_API_KEY` | Server | Optional | Enables YouTube Data API v3 video stats & search in `/api/youtube/research` |
| `GCS_BUCKET_NAME`, `GCS_ACCESS_TOKEN` | Server | Optional | Default Google Cloud Storage bucket & optional bearer token for private buckets |
| `GOOGLE_MAPS_API_KEY` | Server | Optional | Upgrades `/api/maps/route` to Google Routes API v2 |
| `VITE_GOOGLE_MAPS_API_KEY` | Client | Optional | Enables Google Maps JavaScript City & Explorer Map views |
| `INDIAN_RAILWAYS_API_KEY`, `INDIAN_RAILWAYS_API_HOST`, `INDIAN_RAILWAYS_LIVE_URL`, `INDIAN_RAILWAYS_PNR_URL` | Server | Optional | Authorized Indian Railways partner NTES & PNR API (`https://` endpoints required) |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Server | Optional | Enables PostgreSQL / Cloud SQL persistence (`users` & `entries` tables) |
| `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | CLI/Schema | Optional | Used by Drizzle Kit (`src/db/drizzle.config.ts`) for schema pushes |
| `CLOUD_SQL_INSTANCE_NAME`, `CLOUD_SQL_REGION` | Deploy | Optional | Cloud Run Cloud SQL connection metadata |
| `GOOGLE_CLOUD_PROJECT` | Server/Deploy | Optional | Explicit Google Cloud project identifier displayed by Cloud SQL & GCS diagnostics |
| `REQUIRE_DURABLE_PERSISTENCE` | Server | Optional (`false`) | Set `true` on multi-instance Cloud Run to reject ephemeral local JSON fallback |
| `INTERNAL_JOB_SECRET` | Server | Optional | Shared secret validating Cloud Scheduler calls to `POST /api/jobs/maintenance` |

## Firebase Setup

Client Firebase configuration lives in `firebase-applet-config.json`. Server-side ID token verification uses `src/lib/firebase-admin.ts` inside `attachOptionalAuth` and fail-closed `requireAuth` middleware.

