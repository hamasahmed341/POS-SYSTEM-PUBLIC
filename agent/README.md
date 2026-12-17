# POS Agent

Windows-first local hardware bridge for the POS system.

## Responsibilities
- Pair a local device with a POS terminal.
- Maintain an authenticated outbound connection to the POS backend.
- Receive print/drawer commands and acknowledge their outcomes.
- Render supplied receipt data; do not calculate POS taxes, discounts, or totals.
- Persist local command state for deduplication and recovery.
- Print to a configured ESC/POS printer and trigger a compatible cash drawer through the printer.

## Workspace
- `packages/agent-core`: Node.js service and command protocol.
- `apps/desktop`: Tauri + React desktop shell.

The backend transport is deliberately behind an interface. The POS repository currently exposes a Next.js app and has no confirmed persistent WebSocket deployment service. Do not assume Next.js route handlers can host a durable socket. The initial integration should use an outbound connection to a separately deployable Node service, or an HTTP long-poll/SSE-compatible adapter if deployment constraints require it.

## Development
Requires Node.js 20+ and Rust toolchain for Tauri.

```sh
npm install
npm run dev
```

The desktop shell is a starter UI; hardware operations and backend pairing are not marked production-ready until connected to real POS endpoints and tested on the target Windows printer.
