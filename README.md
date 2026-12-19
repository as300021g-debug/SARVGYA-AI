# SARVAGYA AI — Universal Intelligence Platform

SARVAGYA AI is a full-stack React + TypeScript + Express platform unifying Google Gemini multimodal intelligence, multi-provider orchestration, Google Workspace (client-side OAuth), Firebase Auth + Firestore cloud sync, optional Cloud SQL (PostgreSQL + Drizzle ORM), live world telemetry, developer sandboxes, and educational labs.

## Tech Stack

- **Frontend**: React 19, Vite 8, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts, Three.js
- **Backend**: Express (`server.ts`) with Vite middleware in development (`npm run dev`)
- **Primary AI**: `@google/genai` (server-side `GEMINI_API_KEY`, streaming, Search Grounding, Vision, Speech/TTS, Image/Video/Music endpoints)
- **Optional Multi-Model Providers**: OpenAI (`openai` SDK) & Anthropic (`@anthropic-ai/sdk`)
- **Databases & Persistence**:
  - Firebase Authentication + Firestore (`firebase-applet-config.json`, `firestore.rules`)
  - Optional PostgreSQL / Cloud SQL (`src/db/schema.ts`, `drizzle-orm`, graceful local fallback in `src/db/cloudSqlFallback.ts`)
  - Atomic JSON file persistence in `data/` and browser `localStorage`

## Quick Start

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY inside .env
npm run dev
```

The server binds cleanly to `http://localhost:3000`.

## Available Scripts

- `npm run dev` — Start Express + Vite development server on port `3000`
- `npm run build` — Build production client assets into `dist/`
- `npm run start` — Serve production build via `server.ts`
- `npm run lint` / `npm run typecheck` — Type-check server and frontend (`tsc --noEmit`)
- `npm run test` — Run all deterministic `node:test` suites (`*.test.ts`) via `tsx --test`

## Project Documentation

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Frontend, backend, data flow, and persistence architecture
- [`API.md`](./API.md) — HTTP REST endpoints, auth guards, error codes, and WebSocket protocol
- [`IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md) — Verified feature matrix and external requirements
- [`INTEGRATIONS.md`](./INTEGRATIONS.md) — Google Workspace, Firebase, Cloud SQL, Gemini, OpenAI, Anthropic, DeepSeek, and public live APIs
- [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md) — Environment variable reference and configuration guide
- [`TESTING.md`](./TESTING.md) — Automated unit tests, API security checks, and browser verification
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Production build, Docker, and Cloud Run instructions
- [`SECURITY.md`](./SECURITY.md) — SSRF blocking, sandbox isolation, Firestore rules, CSWSH/MCP isolation, and key handling
- [`walkthrough.md`](./walkthrough.md) — Security audit summary and step-by-step verification traces

