# Chat QA harness

Isolated local stack for chat / call regression. **Never** use production `DATABASE_URL`.

## Prerequisites

- Homebrew PostgreSQL 16 (`brew services start postgresql@16`)
- Bun
- Optional: Maestro CLI, Playwright (see CHAT_QA_REPORT.md)

## One-time DB setup

```bash
brew services start postgresql@16
createdb alenio_chat_qa   # or: psql -d postgres -c 'CREATE DATABASE alenio_chat_qa'

cd backend
export DATABASE_URL='postgresql://franklott@127.0.0.1:5432/alenio_chat_qa?schema=public'
bunx prisma db push --accept-data-loss
bun run scripts/seed-chat-qa.ts --confirm-dev
```

Fixtures:

| Id | Role |
|----|------|
| `chat-qa-alice` | QA Alice |
| `chat-qa-bob` | QA Bob |
| `chat-qa-carol` | QA Carol |
| `chat-qa-dm-alice-bob` | 1:1 |
| `chat-qa-dm-alice-carol` | 1:1 |
| `chat-qa-group-trio` | Group |

## Unit / integration tests

```bash
cd backend
bun run test:chat

# Real DB multi-user suite (requires seeded alenio_chat_qa):
CHAT_QA_INTEGRATION=1 \
DATABASE_URL='postgresql://franklott@127.0.0.1:5432/alenio_chat_qa?schema=public' \
bun test src/lib/chat-qa.integration.test.ts
```

```bash
cd mobile
bun run test:chat
```

## Local API (optional HTTP / UI)

```bash
cd backend
export CHAT_QA_DATABASE_URL='postgresql://franklott@127.0.0.1:5432/alenio_chat_qa?schema=public'
export BACKEND_URL=http://127.0.0.1:3000
export BETTER_AUTH_SECRET='chat-qa-local-secret-do-not-use-prod-32chars'
bun run src/index.ts
```

`CHAT_QA_DATABASE_URL` wins over `web/.env` Neon URLs (see `applyEnvFromWeb`).

Point Expo / web at `EXPO_PUBLIC_BACKEND_URL` / Vite proxy → `http://127.0.0.1:3000`.

### Simulator sign-in (Alice)

1. Start the local API as above; `/health` must show `alenio_chat_qa`, not Neon.
2. In `mobile/.env` set `EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:3000`, then restart Expo (`r` in the Metro terminal, or stop/start).
3. Sign in with:
   - Email: `qa.alice@alenio-chat-qa.invalid`
   - Password: `ChatQaAlice1!`
4. Open **Chat** — you should see QA Bob / Carol DMs from the seed.

## Visible vs background E2E

Watch Simulator + Chromium (sequential: Maestro then Playwright):

```bash
chmod +x scripts/chat-qa-e2e-visible.sh
./scripts/chat-qa-e2e-visible.sh
```

Background / CI-style (headless Playwright; Maestro still uses a booted sim):

```bash
chmod +x scripts/chat-qa-e2e-background.sh
./scripts/chat-qa-e2e-background.sh
```

Artifacts (screenshots, video, traces, Maestro debug): `tmp/chat-qa/`.

Individual commands:

```bash
# Maestro visible (Simulator must already be booted / on screen)
export PATH="$PATH:$HOME/.maestro/bin"
export CHAT_QA_SIM_UDID=8B9DC0C5-EC54-4AFD-BCA1-CF4BCF36A1A5   # iPhone Tester 1
maestro --device "$CHAT_QA_SIM_UDID" test \
  --debug-output tmp/chat-qa/maestro-debug \
  mobile/.maestro/chat-open.yaml

# Playwright headed (Chromium window + video/trace/screenshots on every test)
cd web && CHAT_QA_HEADED=1 bunx playwright test --headed

# Playwright headless (still records video/trace/screenshots)
cd web && bunx playwright test

# Open a recorded trace
cd web && bunx playwright show-trace ../tmp/chat-qa/playwright-artifacts/<dir>/trace.zip
```

## Stop

```bash
# stop API (Ctrl+C)
brew services stop postgresql@16   # optional
# drop DB when done: dropdb alenio_chat_qa
```
