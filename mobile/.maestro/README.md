# Maestro chat flows

```bash
export PATH="$PATH:$HOME/.maestro/bin"
# Boot a simulator with Alenio installed, then:
maestro test mobile/.maestro/chat-open.yaml
maestro test mobile/.maestro/dm-composer-smoke.yaml
```

App id: `com.vibecode.alenio-9iqp9v`

Point the build at the Chat QA backend (`EXPO_PUBLIC_BACKEND_URL`) and sign in as a QA user for full DM/call coverage. Daily media join is out of scope for headless Maestro.
