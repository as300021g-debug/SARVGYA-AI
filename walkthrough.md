# Security Summary

**Reviewed Files**: 31
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Key & Public Bundle Risk | `public/assets` (removed) & `server/ai/providers/*` | N/A | Static client bundle assets contained old embedded key strings, while external provider clients could fail permanently on non-auth model errors. | High | Fixed | Removed static `public/assets` bundle and verified zero embedded `AIzaSy` keys across `server`, `src`, and `public`. Restricted permanent auth lockout exclusively to HTTP 401/403 authentication errors. |
| Missing Auth Enforcement on Private & Mutating APIs | `server.ts` & `server/api/actionCenterRoutes.ts` | 32, 5914 | Multiple user-private state endpoints (profile, settings, plugins, memories, timers, reminders, routines, smart-home controls, audit logs, code runner, Action Center) could previously be read or mutated without a verified sign-in token. | High | Fixed | Applied `requireAuth` fail-closed middleware (HTTP `401 UNAUTHENTICATED`) across all private and mutating endpoints, scoped notifications to signed-in users, and partitioned persisted stores per authenticated user ID (`getSystemStateStoreForUser`, `getSmartHomeManagerForUser`, `getActionCenterStoreForUser`, `getAutonomousEngineForUser`). |
| Unauthenticated Stateful MCP Gateway & Orchestrator Context Sharing | `server.ts`, `src/server/mcpServer.ts`, `server/ai/orchestrator/AIOrchestrator.ts`, `server/ai/tools/ToolRegistry.ts` | 1061, 1191, 1203 | `/api/mcp/call` and `/api/mcp/resources/read` could execute stateful RPA/automation tools or read ticket/game session resources without sign-in via a shared singleton, and orchestrator calls read unscoped memory. | High | Fixed | Enforced HTTP `401 UNAUTHENTICATED` on stateful MCP tools and user session URIs across `/api/mcp/call`, `/api/mcp/resources/read`, and `/api/mcp/rpc`, scoped MCP execution to `getMcpServerForUser(uid)`, and propagated authenticated `uid` through `AIOrchestrator` and `ToolRegistry` (skipping private memory lookup for anonymous queries). |
| Missing WebSocket Same-Origin Check (Cross-Site Hijacking) | `server.ts` & `server/middleware/security.ts` | 7293, 255 | WebSocket upgrade requests to `/ws` and `/ws/live` accepted connections from arbitrary browser `Origin` headers. | Medium | Fixed | Added `isAllowedWebSocketOrigin` checking `Origin` against `Host` / `X-Forwarded-Host` before `wss.handleUpgrade(...)`, returning `HTTP 403 Forbidden` for untrusted third-party origins. |
| Webhook SSRF & Stored Secret Disclosure | `server/services/smartHomeManager.ts` | 69, 97 | Smart-home webhook configurations needed strict outbound target checks and secret masking in API payloads. | High | Fixed | Enforced `validateWebhookUrl` blocking loopback (`127.0.0.1`, `localhost`, `::1`), cloud metadata (`169.254.169.254`), private IPv4 ranges, and `.local`/`.internal` hosts, and redacted `authHeaderValue` behind `hasAuthHeader` in `getSanitizedState()`. |
| Code Sandbox Subprocess Isolation | `server/middleware/security.ts` & `server.ts` | 172, 197 | Executing user-submitted Python/JavaScript required guarding against access to host environment secrets, filesystem, and OS modules. | High | Fixed | Enforced `requireAuth`, static AST/pattern blocking (`validateSandboxCode`), and minimal process environment isolation (`getSandboxMinimalEnv` stripping all `process.env` API/DB secrets). |
| Silent Provider Substitution & Fake Media/Telemetry | `server.ts`, `server/ai/providers/DeepSeekProvider.ts`, `server/services/llmKeyManager.ts`, `server/services/liveTransitProvider.ts`, `src/components/CreativeModule.tsx` | Multiple | Unconfigured external providers, paid creative media endpoints (image/video/music), and offline ADS-B flight feeds could return fallback persona text, procedural SVG/WAV/canvas animations, or sample aircraft callsigns. | Medium | Fixed | Implemented fail-closed HTTP `424` responses (`requiresApiKey: true`) for unconfigured OpenAI/Anthropic/DeepSeek/open-weights models, wired native DeepSeek HTTP + streaming adapter, removed synthetic SVG/WAV/HTML5 canvas fallbacks in favor of honest HTTP `503` unavailability responses, and replaced offline flight fallbacks with explicit `dataFreshness: "OFFLINE"` and empty aircraft arrays. |
| Dependency Security Baseline | `package.json` | 16 | Existing dependency lockfile had outdated transitive package versions flagged during dependency audit. | Low | Needs Follow-Up | Verified dependency advisories via read-only lockfile audit (`bun audit`); upstream transitive packages (`@grpc/grpc-js`, `body-parser`, `esbuild` dev-only, `fast-xml-parser`, `glob`, `minimatch`) remain bound to major upstream SDK trees (`firebase`, `express`, `vite`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Per-User Isolation | `server/middleware/security.ts`, `server/services/systemStateStore.ts`, `server/services/smartHomeManager.ts` | Firebase ID tokens are verified via `adminAuth.verifyIdToken` in `attachOptionalAuth`; `requireAuth` rejects unauthenticated requests with HTTP `401`; per-user files live under sanitized user directories (`data/users/<uid>/`). |
| Secret Handling | `.env.example`, `server/ai/quotaGuard.ts` | All LLM keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`) and database credentials remain exclusively server-side in `process.env`; zero secrets exist in `src/` or `public/`. |
| Outbound Network / SSRF Guard | `server/services/smartHomeManager.ts`, `server/ai/actionCenter/permissionGateway.ts` | Both smart-home webhooks and MCP server endpoints validate protocol (`http`/`https`) and block private/loopback/link-local/metadata IP ranges before issuing outbound `fetch`. |
| Sandbox Code Runner | `server/middleware/security.ts` | User snippets run only after Firebase auth, pass `validateSandboxCode` (16KB cap + OS/network/process import blocks), and execute in `getSandboxMinimalEnv()` with zero server credentials. |
| Security Response Headers & Rate Limiting | `server/middleware/security.ts`, `server.ts` | Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, strict `Permissions-Policy`, and fixed-window IP rate limiters. |
| WebSocket Origin & Stateful MCP Isolation | `server/middleware/security.ts`, `src/server/mcpServer.ts`, `server.ts` | WebSocket upgrades reject untrusted cross-origin handshakes with `HTTP 403`; stateful MCP automation tools and session URIs enforce Firebase sign-in and per-UID isolation (`getMcpServerForUser`). |

## PoC Verification

### Unauthenticated Access to Private & Mutating API Endpoints

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In Enforcement on Private State & Execution Endpoints |
| Impact | High |
| Affected File | `server.ts`, `server/api/actionCenterRoutes.ts` |
| Test Scenario | Unauthenticated `GET` and `POST` requests sent directly to `http://localhost:3000/api/user/profile`, `/api/plugins`, `/api/memories`, `/api/smarthome/state`, `/api/assistant/timers`, `/api/orchestrator/approvals`, `/api/audit/logs`, `/api/code/execute`, `/api/agent/jobs`, `/api/ai-entries`, `/api/user-insight-snapshot`, and `/api/action-center/state` without an `Authorization: Bearer` header. |

#### How It Was Fixed
Added `requireAuth` middleware to all private state, memory, smart-home, orchestrator, Action Center, and code execution endpoints so anonymous callers fail closed with HTTP `401`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Anonymous request arrives without a valid Firebase Bearer token (`attachOptionalAuth` leaves `req.authUser` undefined). | Request enters route pipeline unauthenticated |
| 2 | Route hits `requireAuth` (`server/middleware/security.ts:115`) before any state read, disk write, or subprocess spawn. | `req.authUser?.uid` check evaluates falsy |
| 3 | Middleware responds immediately with HTTP `401` `{ success: false, code: "UNAUTHENTICATED" }`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Live requests verified across all 12 protected endpoints on `http://localhost:3000` returned HTTP `401 UNAUTHENTICATED`, matching the `requireAuth` unit test.

### Smart-Home Webhook SSRF & Credential Disclosure

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side Request Forgery & Stored Header Secret Exposure |
| Impact | High |
| Affected File | `server/services/smartHomeManager.ts:69`, `server/services/smartHomeManager.ts:97` |
| Test Scenario | Submitting `http://127.0.0.1:8080/hook`, `http://localhost:3000/api/health`, `http://169.254.169.254/latest/meta-data/`, and `http://192.168.1.10/api` to `validateWebhookUrl`, and adding a webhook with `authHeaderValue: "Bearer super-secret-token"` then calling `getSanitizedState()`. |

#### How It Was Fixed
`validateWebhookUrl` parses URLs strictly and rejects non-HTTP(S) schemes, internal hostnames, loopback addresses, cloud metadata (`169.254.0.0/16`), and private IPv4 subnets; `sanitizeWebhookForResponse` strips `authHeaderValue` and returns only `hasAuthHeader: true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Webhook input arrives at `SmartHomeManager.addWebhook` (after `requireAuth`). | URL & header metadata evaluated |
| 2 | `validateWebhookUrl` (`server/services/smartHomeManager.ts:97`) inspects protocol, hostname, and IPv4 octets. | Internal/metadata IP rejected (`valid: false`) |
| 3 | For approved HTTPS targets, `getSanitizedState()` maps records through `sanitizeWebhookForResponse` (`server/services/smartHomeManager.ts:69`). | `authHeaderValue` omitted; **Handled Safely** |

#### Conclusion
**Fix Verified** - Unit tests (`server/services/productionHardening.test.ts`) confirm all internal/metadata webhook targets are blocked and stored auth header secrets are redacted from state responses.

### Fail-Closed External Model Key Gating & Offline Telemetry Honesty

#### Summary
| Field | Value |
|---|---|
| Issue Type | Silent Provider Substitution & Synthetic Media/Telemetry Fallback |
| Impact | Medium |
| Affected File | `server.ts`, `server/ai/providers/DeepSeekProvider.ts:236`, `server/services/liveTransitProvider.ts:196` |
| Test Scenario | Calling `POST /api/chat` with `model: "gpt-4o"`, `"claude-3-7-sonnet-20250219"`, and `"deepseek-chat"` when external keys are absent; calling `POST /api/music`, `/api/image-gen`, `/api/video-gen`, `/api/vibe/image`, `/api/vibe/video`; and invoking `getLiveOpenSkyFlightsWithMeta()` with simulated network failure. |

#### How It Was Fixed
Disabled silent Gemini substitution when `allowFallback` is not explicitly enabled, added a native DeepSeek adapter (`DeepSeekProvider`), removed procedural SVG/WAV/canvas synthesis fallbacks, and removed synthetic ADS-B flight rows on network outage.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/chat` inspects server key configuration via `isLikelyValidApiKey` / provider availability. | Missing key detected; returns HTTP `424` with `requiresApiKey: true` |
| 2 | Creative routes call live Google media APIs and return HTTP `503` `{ unavailable: true, requiresPaidKey: true }` on quota/billing refusal. | Zero synthetic media generated |
| 3 | `getLiveOpenSkyFlightsWithMeta` catches all upstream timeouts/errors and returns `{ flights: [], isLive: false, dataFreshness: "OFFLINE" }`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified via live HTTP requests against `http://localhost:3000` (HTTP `424` for unconfigured external models, HTTP `503` for quota-gated media) and unit tests (`productionHardening.test.ts`).

### Unauthenticated Stateful MCP Gateway & Cross-Origin WebSocket Upgrade

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In / UID Isolation on MCP Gateway & Missing WebSocket Origin Check |
| Impact | High |
| Affected File | `server.ts`, `src/server/mcpServer.ts`, `server/middleware/security.ts` |
| Test Scenario | Sending unauthenticated `POST /api/mcp/call` (`rpa_ticket_booking_bot`), `POST /api/mcp/resources/read` (`mcp://tickets/availability-matrix`), and `POST /api/mcp/rpc` (`resources/read`), plus attempting a WebSocket upgrade to `ws://localhost:3000/ws` with `Origin: https://evil.example`. |

#### How It Was Fixed
Blocked anonymous execution of stateful MCP automation tools and user-scoped session URIs with HTTP `401`, switched `SarvagyaMcpGateway` and `ToolRegistry` to `getMcpServerForUser(uid)`, propagated optional `uid` through `AIOrchestrator`, and added `isAllowedWebSocketOrigin` on `server.on("upgrade")` rejecting third-party origins with `HTTP 403 Forbidden`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated MCP call or cross-site WebSocket upgrade enters `server.ts` (`POST /api/mcp/call`, `POST /api/mcp/resources/read`, or `server.on("upgrade")`). | Request metadata and `req.authUser?.uid` / `request.headers.origin` inspected |
| 2 | `STATEFUL_MCP_GATEWAY_TOOLS` / user-URI guard (`server.ts:1203`) rejects missing `uid` with HTTP `401`, and `isAllowedWebSocketOrigin` (`server/middleware/security.ts:255`) rejects mismatched `Origin` headers. | Unauthorized access or cross-site handshake blocked immediately |
| 3 | Signed-in requests route cleanly through `getMcpServerForUser(uid)` (`src/server/mcpServer.ts:356`) while same-origin WebSocket clients upgrade cleanly. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified via unit tests (`server/securityAndState.test.ts`) and live HTTP + WebSocket probes against `http://localhost:3000`.

