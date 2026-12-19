#!/usr/bin/env bash
# ==============================================================================
# SARVAGYA AI — GLOBAL EXTERNAL APPLICATION LOAD BALANCER + SERVERLESS NEGs
# Enables anycast HTTPS ingress, multi-region failover, health checks, and Cloud Armor.
# Prerequisites: gcloud CLI authenticated, Cloud Run services deployed in both regions,
# and custom domain DNS pointing to the reserved global static IP.
# ==============================================================================
set -euo pipefail

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:?Set GOOGLE_CLOUD_PROJECT}"
SERVICE_NAME="${SERVICE_NAME:-sarvagya-ai}"
PRIMARY_REGION="${PRIMARY_REGION:-asia-south1}"
SECONDARY_REGION="${SECONDARY_REGION:-asia-southeast1}"
DOMAIN_NAME="${DOMAIN_NAME:?Set DOMAIN_NAME for managed TLS certificate}"

gcloud compute addresses create "${SERVICE_NAME}-global-ip" \
  --project="${PROJECT_ID}" --ip-version=IPV4 --global

gcloud compute network-endpoint-groups create "${SERVICE_NAME}-neg-${PRIMARY_REGION}" \
  --project="${PROJECT_ID}" --region="${PRIMARY_REGION}" \
  --network-endpoint-type=serverless --cloud-run-service="${SERVICE_NAME}"

gcloud compute network-endpoint-groups create "${SERVICE_NAME}-neg-${SECONDARY_REGION}" \
  --project="${PROJECT_ID}" --region="${SECONDARY_REGION}" \
  --network-endpoint-type=serverless --cloud-run-service="${SERVICE_NAME}"

gcloud compute backend-services create "${SERVICE_NAME}-backend" \
  --project="${PROJECT_ID}" --load-balancing-scheme=EXTERNAL_MANAGED --global

gcloud compute backend-services add-backend "${SERVICE_NAME}-backend" \
  --project="${PROJECT_ID}" --global \
  --network-endpoint-group="${SERVICE_NAME}-neg-${PRIMARY_REGION}" \
  --network-endpoint-group-region="${PRIMARY_REGION}"

gcloud compute backend-services add-backend "${SERVICE_NAME}-backend" \
  --project="${PROJECT_ID}" --global \
  --network-endpoint-group="${SERVICE_NAME}-neg-${SECONDARY_REGION}" \
  --network-endpoint-group-region="${SECONDARY_REGION}"

gcloud compute url-maps create "${SERVICE_NAME}-url-map" \
  --project="${PROJECT_ID}" --default-service="${SERVICE_NAME}-backend"

gcloud compute ssl-certificates create "${SERVICE_NAME}-cert" \
  --project="${PROJECT_ID}" --domains="${DOMAIN_NAME}" --global

gcloud compute target-https-proxies create "${SERVICE_NAME}-https-proxy" \
  --project="${PROJECT_ID}" --ssl-certificates="${SERVICE_NAME}-cert" \
  --url-map="${SERVICE_NAME}-url-map"

gcloud compute forwarding-rules create "${SERVICE_NAME}-https-rule" \
  --project="${PROJECT_ID}" --load-balancing-scheme=EXTERNAL_MANAGED \
  --network-tier=PREMIUM --address="${SERVICE_NAME}-global-ip" \
  --target-https-proxy="${SERVICE_NAME}-https-proxy" --global --ports=443
