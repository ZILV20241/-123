#!/usr/bin/env bash
# Build both app variants against the same revision, without a deployment.
set -euo pipefail
cd "$(dirname "$0")/../.."
npm ci --no-audit --no-fund
npm --prefix scarlet ci --no-audit --no-fund
node tests/gateway.mjs
node tests/intake.mjs
npm run test:scarlet
python3 scarlet/tests/maintenance_test.py
npm run build
npm run build:scarlet
