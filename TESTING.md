# SARVAGYA AI — Testing & Verification Guide

## 1. Automated Unit Tests

All logic, freshness derivations, upload validators, SSRF guards, sandbox rules, and model routing utilities have deterministic `node:test` suites (`*.test.ts`):

```bash
npm run test
```

Key individual suites can also be run directly with `tsx`:

```bash
npx --yes tsx --test server/ai/actionCenter/actionCenter.test.ts
npx --yes tsx --test server/services/auditHonesty.test.ts
npx --yes tsx --test server/services/realityRegression.test.ts
npx --yes tsx --test server/services/liveWebGrounding.test.ts
npx --yes tsx --test server/services/globalConnectivityEngine.test.ts
npx --yes tsx --test server/securityAndState.test.ts
npx --yes tsx --test server/services/runtimeHardening.test.ts
npx --yes tsx --test server/services/productionHardening.test.ts
```

## 2. Static Type Checking & Production Build

```bash
npm run typecheck
npm run lint
npm run build
```

All scripts must exit with code `0` before deployment. Confirm zero secrets appear in `dist/` after building.

## 3. Live HTTP API & Security Verification

Start the server (`npm run dev` or `npm run start`) on port `3000` and verify:

- `GET /api/health` -> `200 OK`
- `POST /api/web/extract` with `http://127.0.0.1:3000/api/health` -> `403 Forbidden` (SSRF blocked)
- `POST /api/web/extract` with `ftp://example.com` -> `400 Bad Request` (Invalid protocol)
- `POST /api/code/execute` with `{"language":"python","code":"import os"}` -> `400` (Sandbox block)
- `POST /api/code/execute` with `{"language":"python","code":"print(2+2)"}` -> `200` with `4`
- CRUD checks on `/api/memories`, `/api/plugins`, `/api/action-center/tasks`, `/api/smarthome/state`
- Oversized or unsupported uploads on `/api/ai/vision-analyze` -> `400` / `413`

## 4. Browser E2E Inspection

Verify rendered views in headless Chromium (`playwright-cli`) at both desktop (`1440×900`) and mobile (`390×844`) viewports, checking for zero console errors, zero 5xx network responses, honest `DataFreshnessBadge` states, interactive milestone/lab state changes, and iframe preview cleanliness.
