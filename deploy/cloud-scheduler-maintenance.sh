#!/usr/bin/env bash
# ==============================================================================
# SARVAGYA AI — CLOUD SCHEDULER PERIODIC CONNECTIVITY & CATALOG MAINTENANCE JOB
# Invokes POST /api/jobs/maintenance every 5 minutes using INTERNAL_JOB_SECRET.
# ==============================================================================
set -euo pipefail

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:?Set GOOGLE_CLOUD_PROJECT}"
REGION="${SCHEDULER_REGION:-asia-south1}"
TARGET_URL="${APP_BASE_URL:?Set APP_BASE_URL (e.g. https://sarvagya.example.com)}/api/jobs/maintenance"
JOB_SECRET="${INTERNAL_JOB_SECRET:?Set INTERNAL_JOB_SECRET}"

gcloud scheduler jobs create http sarvagya-connectivity-maintenance \
  --project="${PROJECT_ID}" \
  --location="${REGION}" \
  --schedule="*/5 * * * *" \
  --uri="${TARGET_URL}" \
  --http-method=POST \
  --headers="Content-Type=application/json,X-Cloud-Scheduler-Secret=${JOB_SECRET}" \
  --message-body='{"source":"cloud-scheduler"}' \
  --attempt-deadline=60s
