# SARVAGYA AI — Deployment Guide

## Production Build & Local Start

```bash
npm install
npm run typecheck
npm run lint
npm run test
npm run build
NODE_ENV=production PORT=3000 npm run start
```

- `npm run build` outputs the compiled SPA bundle to `dist/`.
- `npm run start` launches `server.ts` (`tsx server.ts`), which serves `dist/` static files and all `/api/*` + WebSocket routes on `PORT` (default `3000`, `8080` in Docker/Cloud Run).

## Container Deployment (Docker & Cloud Run)

A production multi-stage `Dockerfile` and `cloudbuild.yaml` are included in the repository root:

- **Base Image**: `node:22-alpine`
- **Build Step**: `npm ci && npm run build`
- **Runtime**: `ENV NODE_ENV=production`, `ENV PORT=8080`, `ENV DISABLE_HMR=true`, `EXPOSE 8080`, `CMD ["npx", "tsx", "server.ts"]`
- **Cloud Build**: Builds and pushes to Artifact Registry (`asia-south1`), and deploys `sarvagya-ai` to Cloud Run primary (`asia-south1`) and failover (`asia-southeast1`) regions with Secret Manager secrets (`GEMINI_API_KEY`, `INTERNAL_JOB_SECRET`), `--min-instances=1`, and `REQUIRE_DURABLE_PERSISTENCE=true`.

## Production Secrets & Databases

1. Supply `GEMINI_API_KEY` and `INTERNAL_JOB_SECRET` (plus optional `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `GOOGLE_PAGESPEED_API_KEY`) as Cloud Run Secret Manager / runtime environment variables — never bundle them in `VITE_*` variables.
2. Deploy `firestore.rules` to Firebase before enabling production traffic.
3. Configure Cloud SQL PostgreSQL (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`) before enabling `REQUIRE_DURABLE_PERSISTENCE=true` on multi-instance Cloud Run revisions, and push Drizzle schema (`src/db/drizzle.config.ts`).
