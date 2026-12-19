# SARVAGYA AI — System Architecture

## High-Level Topology

SARVAGYA AI runs as a single Node.js (`server.ts`) full-stack server on port `3000`:

1. **Development**: Express mounts `vite.middlewares` (`DISABLE_HMR=true` supported for iframe containers).
2. **Production**: Express serves compiled static assets from `dist/` and handles all `/api/*` endpoints.

## Directory Layout

- `server.ts` — Express server entry point, security headers, rate limiters, AI/media/telemetry/state HTTP API routes, WebSocket upgrades
- `server/`
  - `api/` — Modular route handlers (`actionCenterRoutes.ts`, `systemOrchestrator.ts`)
  - `ai/` — `ModelRouter`, `AstraProvider` (OpenAI), `ClaudeProvider` (Anthropic), `quotaGuard.ts`
  - `middleware/` — Security headers, rate limiting, optional Firebase Bearer auth (`attachOptionalAuth`), `pickAllowedFields`, HTML escaping, sandbox code validator (`validateSandboxCode`)
  - `services/` — Gemini powerhouse, live web grounding, semantic memory, assistant manager, telemetry & transit providers, atomic JSON persistence (`systemStateStore.ts`)
- `src/`
  - `App.tsx` — Root workspace shell, sidebar navigation, theme switcher, command palette, session state
  - `components/` — Top-level modules (`DashboardModule`, `ChatModule`, `ActionCenterWorkspace`, `OmniCoreHardwareHub`, `BusinessJobModule`, `InteractiveLabsModule`, `MemoryKnowledgeModule`, `SpaceTransitModule`, `GlobalEarthPulse`, etc.)
  - `components/workspaces/` — Specialized studios (`FullStackStudio`, `VisionAudioDocLab`, `AgentWorkbench`, `LiveVoiceAgent`, `SpeechTranslateStudio`, `StructuredPromptStudio`)
  - `components/visual/` — Reusable data/chart/3D/simulation renderers and `DataFreshnessBadge`
  - `lib/` — Pure logic utilities + unit tests (`freshnessUtils`, `attachmentUtils`, `chatUtils`, `ventureMath`, `honestyRegistry`, Firebase clients)
  - `server/` — TypeScript modules shared by `server.ts` (`ecosystemBridge.ts`, `agentOS.ts`, `mcpServer.ts`, `worldTelemetry.ts`)
  - `db/` — Drizzle PostgreSQL schema (`schema.ts`), pool config (`index.ts`), and JSON fallback (`cloudSqlFallback.ts`)

## Persistence Strategy

1. **Firebase Firestore**: Authenticated user profiles, Keep notes, personal memories, chats, Action Center tasks/approvals/workflows (enforced by `firestore.rules`).
2. **Optional Cloud SQL (PostgreSQL)**: Activated automatically when `SQL_HOST`, `SQL_USER`, and `SQL_DB_NAME` are present and reachable; degrades safely without crashing when unconfigured.
3. **Server State Store (`data/`)**: Local durable storage for assistant timers/reminders, plugins, memories, and smart-home webhook/device state.
4. **Browser `localStorage`**: Client chat history, model settings, interactive venture milestones, and offline cache.
