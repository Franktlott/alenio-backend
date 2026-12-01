#!/usr/bin/env bash
# Visible Chat QA E2E — watch Simulator + headed Chromium.
# Runs mobile (Maestro) then web (Playwright) sequentially.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p tmp/chat-qa
export PATH="${PATH}:${HOME}/.maestro/bin"
export MAESTRO_CLI_NO_ANALYTICS=true
export MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

DEVICE_UDID="${CHAT_QA_SIM_UDID:-8B9DC0C5-EC54-4AFD-BCA1-CF4BCF36A1A5}"
APP_ID="${CHAT_QA_IOS_APP_ID:-com.vibecode.alenio-9iqp9v}"

echo "==> Opening Simulator (visible)"
XCODE_DEV="$(xcode-select -p 2>/dev/null || true)"
SIM_APP=""
if [[ -n "$XCODE_DEV" ]]; then
  SIM_APP="$(find "$XCODE_DEV" -name Simulator.app -type d 2>/dev/null | head -1 || true)"
fi
if [[ -n "$SIM_APP" ]]; then
  open "$SIM_APP" || true
else
  open -a Simulator 2>/dev/null || true
fi
xcrun simctl boot "$DEVICE_UDID" 2>/dev/null || true
xcrun simctl bootstatus "$DEVICE_UDID" -b
# Bring Simulator to front so you can watch the taps.
osascript -e 'tell application "Simulator" to activate' 2>/dev/null || true
xcrun simctl ui "$DEVICE_UDID" appearance light 2>/dev/null || true

echo "==> Maestro (visible device) — chat-open"
maestro --device "$DEVICE_UDID" test \
  --debug-output "$ROOT/tmp/chat-qa/maestro-debug" \
  mobile/.maestro/chat-open.yaml \
  | tee tmp/chat-qa/maestro-chat-open.log

echo "==> Maestro (visible device) — dm-composer-smoke"
maestro --device "$DEVICE_UDID" test \
  --debug-output "$ROOT/tmp/chat-qa/maestro-debug" \
  mobile/.maestro/dm-composer-smoke.yaml \
  | tee tmp/chat-qa/maestro-dm-composer.log

echo "==> Playwright headed (Chromium window + video/trace/screenshots)"
cd "$ROOT/web"
export CHAT_QA_HEADED=1
bunx playwright test --headed --project=chromium \
  | tee "$ROOT/tmp/chat-qa/playwright-headed.log"

echo "==> Artifacts under tmp/chat-qa/"
ls -la "$ROOT/tmp/chat-qa" | head -40
echo "Done (visible E2E)."
