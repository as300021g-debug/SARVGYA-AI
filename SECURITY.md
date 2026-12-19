# SARVAGYA AI — Security Architecture & Controls

## 1. Secret Isolation

- All LLM keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) and database credentials (`SQL_PASSWORD`, `SQL_ADMIN_PASSWORD`) live strictly server-side (`server.ts`, `server/`, `src/db/`).
- Only public client configuration (`firebase-applet-config.json`, optional `VITE_GOOGLE_MAPS_API_KEY`) is accessible to browser bundles.

## 2. SSRF Protection (`validatePublicHttpUrl` & `classifyUrlFetchError`)

All server-side URL fetch tools (`/api/web/extract`, `/api/dev/pagespeed`) validate target URLs before making outbound requests:

- Rejects non-HTTP(S) schemes with `400 InvalidUrlError`.
- Blocks loopback (`localhost`, `127.0.0.0/8`, `::1`), private RFC-1918 networks (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local / cloud metadata IPs (`169.254.169.254`), `.local`, and `.internal` hostnames with `403 SsrfBlockedError`.
- Resolves DNS records prior to connecting when applicable and returns `502 UpstreamFetchError` on external network failures.

## 3. Code Execution Sandbox Isolation

- `/api/code/execute` runs `validateSandboxCode` (16 KB size limit, blocking `os`, `subprocess`, `socket`, `fs`, `child_process`, `process.env`, `eval`, dynamic `import()`, `/proc`, `/etc`, `.env`).
- Subprocesses execute with `getSandboxMinimalEnv()` (no `GEMINI_API_KEY`, database secrets, or parent environment leakage) and strict rate limiting.

## 4. Upload & Input Validation

- Client utilities (`validateAttachmentMeta`) and server endpoints (`/api/transcribe`, `/api/ai/vision-analyze`, `/api/ai/circle-search`) enforce a hard **10 MB** file size limit (`413`) and MIME type allowlist (`400`).
- `pickAllowedFields` strips `__proto__`, `constructor`, and `prototype` keys from JSON payloads.
- Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`) and fixed-window IP rate limiters apply globally across `/api/*`.

## 5. Firestore Access Control (`firestore.rules`)

- Default deny-all rule (`allow read, write: if false`).
- Every user document and subcollection (`notes`, `chats`, `memories`, `ac_tasks`, `ac_approvals`, `ac_workflows`) requires `request.auth.uid == userId`, validates strict field schemas/length caps, and preserves immutable `ownerId`/`authorId`/`createdAt` fields.

## 6. WebSocket CSWSH & Stateful MCP Isolation

- WebSocket upgrades (`/ws`, `/ws/live`) validate `Origin` against `Host` and `X-Forwarded-Host` via `isAllowedWebSocketOrigin()` and reject third-party origins with `HTTP 403 Forbidden`.
- Stateful MCP automation tools (`stractiai_screen_automation`, `botplayers_rl_agent`, `sima_3d_multiworld_agent`, `rpa_ticket_booking_bot`) and user session URIs (`mcp://games/*`, `mcp://tickets/*`) enforce Firebase sign-in (`401 UNAUTHENTICATED`) across `/api/mcp/rpc`, `/api/mcp/call`, `/api/mcp/resources/read`, `/api/mcp/game/action`, and `/api/mcp/tickets/*` and isolate persisted session data per user (`data/users/<uid>/`).

