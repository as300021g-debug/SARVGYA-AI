# SARVAGYA AI — HTTP & WebSocket API Reference

All REST endpoints are served by Express (`server.ts`) on port `3000`. Private and mutating endpoints verify Firebase ID tokens via `Authorization: Bearer <idToken>` (`attachOptionalAuth` + `requireAuth`) and isolate per-user state under `data/users/<uid>/`.

---

## Standard Error & Honesty Status Codes

| HTTP Status | Meaning | Typical Cause |
| --- | --- | --- |
| `400 Bad Request` | Invalid payload or blocked sandbox code | Missing required fields, invalid URL scheme, or blocked `validateSandboxCode` pattern |
| `401 Unauthorized` | Sign-in required (`UNAUTHENTICATED`) | Calling private, mutating, stateful MCP, Action Center, or sandbox execution endpoints without a verified Firebase Bearer token |
| `403 Forbidden` | SSRF policy or cross-origin block | Target resolves to loopback/private/metadata IP (`validatePublicHttpUrl`), or cross-site WebSocket `Origin` mismatch |
| `413 Payload Too Large` | Upload size exceeded | Attachment exceeds `10 MB` limit on multimodal endpoints |
| `424 Failed Dependency` | External AI provider key missing (`requiresApiKey: true`) | Requesting OpenAI, Anthropic, DeepSeek, or open-weights model when its key is unset and `allowFallback` is false |
| `429 Too Many Requests` | Rate limit triggered | Fixed-window IP limiter exceeded (`Retry-After` header set) |
| `502 Bad Gateway` | Upstream network failure | External website or API timed out or returned non-2xx |
| `503 Service Unavailable` | Paid quota / unconfigured media or offline local daemon | Paid Gemini Imagen/Veo/Lyria quota unavailable (`requiresPaidKey: true`) or local Ollama daemon offline |

---

## 1. Health, Diagnostics & Maintenance

- `GET /api/health` — Live process uptime, storage mode (`postgresql` vs `local_persistent_fallback`), configured AI provider flags, and runtime environment diagnostics.
- `GET /api/connectivity/monitor` — 9-state diagnostics snapshot across Application Infrastructure, Google Infrastructure, AI Providers, and 11 World Data Domains (`CONNECTED`, `CONFIGURATION_REQUIRED`, `AUTHENTICATION_FAILED`, `RATE_LIMITED`, `PROVIDER_OFFLINE`, `CONNECTION_ERROR`, `STALE_DATA`, `UNAVAILABLE`, `CONNECTING`).
- `POST /api/connectivity/test` — Executes live network/DNS, AI catalog, Google Search grounding, or data-provider probes for `target` (`all`, `internet`, `google`, `ai`, `providers`, or specific adapter ID).
- `POST /api/jobs/maintenance` — Cloud Scheduler maintenance endpoint (requires `X-Cloud-Scheduler-Secret` matching `INTERNAL_JOB_SECRET` when configured in production).

---

## 2. AI Chat, Multi-Model Routing & Grounding

- `GET /api/models/providers` — Lists configured providers, catalog models, and live availability states.
- `POST /api/chat` — Unified Gemini, Multi-Model Ensemble, and external LLM chat endpoint (supports SSE streaming when `stream: true`). Fails closed with `424` for unconfigured external providers unless `allowFallback: true`.
- `POST /api/council` — Multi-model council synthesis across active providers.
- `POST /api/orchestrator/chat` — Intent-classified orchestration with optional authenticated UID memory/tool scoping (`AIOrchestrator`).
- `POST /api/agent/execute-specialist` — Executes domain specialist reasoning tasks (`researcher`, `coder`, `analyst`, etc.).
- `POST /api/ai/agent-tools` — Structured math plotting, Kanban decomposition, data tables, and schema extraction.
- `POST /api/ai/note-assist` — Structured note summary, action items, spelling fixes, and Markdown formatting for Google Keep notes.
- `POST /api/web/search` — Live Google Search Grounding + RSS/Wikipedia/Europe PMC web intelligence with citations and timestamps.
- `POST /api/web/extract` — SSRF-protected server-side URL extraction (`validatePublicHttpUrl`).
- `POST /api/research/deep` — Multi-step grounded research synthesis.

---

## 3. Multimodal, Vision, Speech & Creative Media

- `POST /api/ai/vision-analyze`, `POST /api/ai/circle-search`, `POST /api/transcribe` — Multimodal analysis & audio transcription (enforces 10 MB upload cap & strict MIME allowlists).
- `POST /api/tts`, `POST /api/ai/translate`, `POST /api/ai/writing-tools` — Speech synthesis, translation, and writing transformations.
- `POST /api/image-gen`, `POST /api/video-gen`, `POST /api/music`, `POST /api/vibe/image`, `POST /api/vibe/video` — Calls live Google GenAI media APIs; returns `503` when billing/quota is unavailable.

---

## 4. Private User State, Memory, Smart Home & Action Center (`requireAuth`)

All endpoints below enforce `requireAuth` (`401 UNAUTHENTICATED`) and isolate data per verified `req.authUser.uid`:

- **User & System State**: `GET/POST /api/user/profile`, `GET/PUT /api/user/preferences`, `GET/POST/PATCH/DELETE /api/plugins`, `GET/POST/DELETE /api/memories`, `GET /api/memory/list`, `POST /api/memory/add`, `GET /api/memory/search`, `PATCH/DELETE /api/memory/:id`, `GET/POST/DELETE /api/assistant/timers`, `GET/POST/DELETE /api/assistant/reminders`, `GET/POST/DELETE /api/assistant/routines`
- **Smart Home & Webhooks**: `GET /api/smarthome/state`, `POST /api/smarthome/devices/:id/toggle`, `POST/DELETE /api/smarthome/webhooks` (`validateWebhookUrl` blocks private/metadata IPs and redacts auth header secrets)
- **Code Execution Sandbox**: `POST /api/code/execute` (runs `validateSandboxCode` + `getSandboxMinimalEnv`)
- **Action Center (`/api/action-center/*`)**: Tasks, approval gates, workflows, notifications, emergency kill-switch, and audit logs (`server/api/actionCenterRoutes.ts`)
- **Cloud SQL Proxy (`/api/cloudsql/*`)**: `GET /api/cloudsql/status`, `POST /api/cloudsql/sync-user`, `GET/POST/DELETE /api/cloudsql/entries` (strict `req.authUser.uid === owner.uid` check)

---

## 5. MCP (Model Context Protocol) Gateway

- `GET /api/mcp/tools`, `GET /api/mcp/resources`, `GET /api/mcp/hardware-status` — Public catalog discovery and host OS hardware diagnostics (`HOST_OS_RUNTIME`).
- `POST /api/mcp/hybrid-query` — Hybrid online Gemini vs local Ollama (`localhost:11434`) router; returns `503` when offline daemon is unreachable.
- `POST /api/mcp/rpc`, `POST /api/mcp/call`, `POST /api/mcp/resources/read` — Public telemetry tools/URIs execute openly; stateful automation tools (`stractiai_screen_automation`, `botplayers_rl_agent`, `sima_3d_multiworld_agent`, `rpa_ticket_booking_bot`) and session URIs (`mcp://games/*`, `mcp://tickets/*`) require Firebase authentication (`401`) and route through `getMcpServerForUser(uid)`.
- `POST /api/mcp/game/action`, `POST /api/mcp/tickets/book`, `POST /api/mcp/tickets/verify-otp` — Auth-required (`401`) per-UID isolated sandbox automation endpoints with CSPRNG 6-digit OTP verification.

---

## 6. Live World Telemetry, Transit & Developer Tools

- `GET /api/weather/live` — Live Open-Meteo weather & geocoding observations.
- `GET /api/earth-pulse/live` — USGS earthquakes, NASA EONET natural events, air quality, and World Bank macro indicators.
- `GET /api/space/live`, `GET /api/space/satellites` — WhereTheISS live position, CelesTrak NORAD GP orbital propagation, NOAA SWPC Kp-index, and orbital launch schedule.
- `GET /api/flights/live` — ADSB.fi / ADSB.lol / OpenSky live transponder mesh (`dataFreshness: "OFFLINE"` with `0` flights when unreachable).
- `GET /api/market/stocks`, `GET /api/stocks/ohlcv` — Live Yahoo Finance quotes and candlestick OHLCV bars.
- `POST /api/dev/pagespeed` — SSRF-hardened PageSpeed & live HTML audit.
- `POST /api/youtube/research` — Strict YouTube host allowlist research & metadata inspection.

---

## 7. WebSocket Protocol (`/ws` & `/ws/live`)

- **Origin Security**: Handshake verifies `Origin` against `Host` / `X-Forwarded-Host` via `isAllowedWebSocketOrigin()`; cross-site browser origins are rejected with `HTTP 403 Forbidden`.
- **Messages**: Emits `SYSTEM_READY` on connect; handles `PING` (`PONG`), `START_LIVE_SESSION`, `STOP_LIVE_SESSION`, `LIVE_TEXT`, `AUDIO_FRAME`, `VISION_FRAME`, and `SARVAGYA_ORCHESTRATE` streaming events.
