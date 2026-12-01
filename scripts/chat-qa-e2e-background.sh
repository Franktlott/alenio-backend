#!/usr/bin/env bash
# Background / CI-style Chat QA E2E (Simulator may stay open but Playwright is headless).
# Still writes screenshots, video, and traces to tmp/chat-qa/.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p tmp/chat-qa
export PATH="${PATH}:${HOME}/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=true
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
unset CHAT_QA_HEADED || true

DEVICE_UDID="${CHAT_QA_SIM_UDID:-8B9DC0C5-EC54-4AFD-BCA1-CF4BCF36A1A5}"

echo "==> Maestro (background log) — chat-open"
xcrun simctl boot "$DEVICE_UDID" 2>/dev/null || true
maestro --device "$DEVICE_UDID" test \
  --debug-output "$ROOT/tmp/chat-qa/maestro-debug" \
  mobile/.maestro/chat-open.yaml \
  > tmp/chat-qa/maestro-chat-open.log 2>&1

echo "==> Maestro — dm-composer-smoke"
maestro --device "$DEVICE_UDID" test \
  --debug-output "$ROOT/tmp/chat-qa/maestro-debug" \
  mobile/.maestro/dm-composer-smoke.yaml \
  > tmp/chat-qa/maestro-dm-composer.log 2>&1

echo "==> Playwright headless"
cd "$ROOT/web"
bunx playwright test --project=chromium \
  > "$ROOT/tmp/chat-qa/playwright-headless.log" 2>&1

echo "==> Artifacts under tmp/chat-qa/"
ls -la "$ROOT/tmp/chat-qa" | head -40
echo "Done (background E2E)."
