# Alenio Chat Quality Assurance Report

| | |
|---|---|
| **Product** | Alenio — Chat (direct messages, groups, video calls) |
| **Audit date** | November 30, 2026 (updated same day after signed-in smoke) |
| **Environment** | Isolated local test database only (not production) |
| **Prepared by** | Automated QA audit + signed-in Simulator smoke |

---

## 1. Executive summary

**Verdict: Chat/call backend behavior is solid. Single-user signed-in mobile smoke now passes. Two-person live UI and signed-in web chat remain open.**

Video call session rules (one active call per conversation, one “call started” notify per person, leave/rejoin without re-ringing) were tested automatically and **passed**.

On **iPhone Tester 1**, the app was pointed at the local QA API and signed in as **QA Alice**. Manual smoke confirmed: QA inbox (Bob / Carol / Trio), send DM, join video call (LIVE room), and **Leave with no re-ring**. Visible Maestro + Playwright were re-run afterward and passed.

**Bottom line:** The call-session bugs this audit targeted look fixed. Remaining gap for full release sign-off is mainly **two-person live UI** (Alice + Bob) and **signed-in web send**.

---

## 2. What we tested

| Area | What we checked |
|------|-----------------|
| **Video calls (server)** | One call per chat; no duplicate start notifications; leave, grace period, rejoin; group calls; strangers blocked from joining |
| **Video calls (device smoke)** | Alice starts call in QA Bob DM → LIVE “Waiting for the other person…” → Leave → no re-ring |
| **Messages (server)** | Send, reply, react, delete; “delete for me” history cutoff; DM uniqueness; permissions and blocks |
| **Messages (device smoke)** | Alice opens QA inbox and sends a DM in Alice↔Bob |
| **Mobile UI (Maestro)** | Open Chat tab; DM composer smoke (optional steps for QA card / send) |
| **Web UI (Playwright)** | Developer preview unlock, login screen, unauthenticated chat route (headed + video/trace) |

Testing used three fixture people (Alice, Bob, Carol) on a throwaway local database. No production users or data were touched. No deploy or push was made.

---

## 3. Results at a glance

| Category | Outcome |
|----------|---------|
| Backend call logic | **Pass** — 64 automated unit checks |
| Mobile helper unit checks | **Pass** — 23 automated checks |
| Multi-user database integration | **Pass** — 7 of 7 applicable checks |
| Web UI smoke (visible browser) | **Pass** — 3 of 3 checks |
| Mobile UI — open Chat (Maestro) | **Pass** |
| Mobile UI — QA Alice sign-in + inbox | **Pass** (manual) |
| Mobile UI — send a DM as QA Alice | **Pass** (manual) |
| Mobile UI — video join + leave clean | **Pass** (manual) |
| Mobile UI — DM composer (Maestro) | **Completed** (soft/optional asserts; many optional taps warned) |
| Web UI — send a chat while signed in | **Not completed** |
| Two-person live sync on two Simulators | **Not completed** |
| Push notifications to real devices | **Not run** (intentionally; no Expo tokens on QA users) |
| Typing indicators | **Not found** in the product API |
| Message edit | **Not found** as a dedicated API |

Automated failures in the final visible E2E run: **none**.

---

## 4. What is working

1. **One video call per conversation** — Starting a call twice (including at the same time) keeps a single live session.
2. **One start notification per person** — Peers are claimed once; rejoining during the empty-room grace window does not send another push/invite.
3. **Groups** — A group call notifies each other member once.
4. **Security** — A user who is not in the conversation cannot join that call session.
5. **Core messaging data paths** — Create message, reply, react, delete, and delete-for-me cutoff behave as expected in the test database.
6. **Web entry** — After the developer preview password, login UI loads and can be driven in a headed browser (with video and traces saved).
7. **Local QA stack** — `CHAT_QA_DATABASE_URL` keeps the API on `alenio_chat_qa`; Alice/Bob email+password auth works; `/api/video/room` mints Daily rooms when `DAILY_API_KEY` is set.
8. **Signed-in mobile smoke (Alice)** — Inbox shows seeded chats; DM send works; video joins LIVE; leave does not re-ring.

---

## 5. Gaps and risks

| Severity | Finding | Impact | Recommendation |
|----------|---------|--------|----------------|
| **High** | Only one phone Simulator used for live UI | No two-person sync / Join-banner proof on screen | Boot a second Simulator as Bob; Alice sends / starts call |
| **Medium** | Web not signed into QA Alice against local API | Signed-in web send/receive unverified | Point web at local API, sign in Alice, send DM |
| **Medium** | Live push delivery and deep links were not exercised | Unread/call push UX on a closed app is unverified here | Optional: register one QA device token only; never use production users |
| **Medium** | Live WebSocket event tests were not automated | Real-time delivery under flaky networks is unverified here | Add a short websocket integration test against the local API |
| **Low** | No message-edit API | “Edit message” is unsupported unless done another way | Confirm product intent: unsupported vs build edit |
| **Low** | No typing-indicator API found | “X is typing…” may be missing or client-only | Confirm whether this is in scope for chat V1 |

Harness-only issues found during the audit (screenshot path, web preview gate, web `.env` clobbering local DB, missing local Daily key) were **fixed in harness/scripts** and are not product defects.

---

## 6. Evidence

| Item | Location |
|------|----------|
| This report | `CHAT_QA_REPORT.md` |
| How to run the harness | `docs/chat-qa-harness.md` |
| Simulator screenshots | `tmp/chat-qa/screenshots/` / Maestro debug |
| Browser videos, traces, screenshots | `tmp/chat-qa/playwright-artifacts/` / `playwright-*.png` |
| Visible E2E logs | `tmp/chat-qa/maestro-*.log`, `playwright-headed.log` |

**QA login (local only):**

| User | Email | Password |
|------|-------|----------|
| Alice | `qa.alice@alenio-chat-qa.invalid` | `ChatQaAlice1!` |
| Bob | `qa.bob@alenio-chat-qa.invalid` | `ChatQaBob1!` |

Watch a browser recording trace:

```bash
cd web && bunx playwright show-trace ../tmp/chat-qa/playwright-artifacts/<test-folder>/trace.zip
```

---

## 7. Recommended next steps

1. Second Simulator as Bob — live DM receive + Join call banner.  
2. Signed-in web Alice against local QA API — send a DM.  
3. Decide product stance on message edit and typing indicators.  
4. Only then treat chat as fully release-ready.  
5. When done testing: restore `mobile/.env` `EXPO_PUBLIC_BACKEND_URL` to Railway Dev.

---

## 8. Re-running tests

**Watch it live** (Simulator + headed browser, mobile then web):

```bash
./scripts/chat-qa-e2e-visible.sh
```

 **Background / CI style** (headless browser; still saves video and traces):

```bash
./scripts/chat-qa-e2e-background.sh
```

**Local QA API** (required for signed-in mobile):

```bash
cd backend
export CHAT_QA_DATABASE_URL='postgresql://franklott@127.0.0.1:5432/alenio_chat_qa?schema=public'
export BACKEND_URL=http://127.0.0.1:3000
export BETTER_AUTH_SECRET='chat-qa-local-secret-do-not-use-prod-32chars'
# plus DAILY_API_KEY for video rooms
bun run src/index.ts
```

**Logic only** (no UI):

```bash
cd backend && bun run test:chat && bun run test:chat:integration
cd mobile && bun run test:chat
```

---

*Confidential — internal QA. Test data only; production was not modified.*
