# Keyspex Tutorials

Coaching-class and multi-branch institute management application built with **Expo + React Native + TypeScript** (`mobile/`), **Node.js + Express 5 + TypeScript** (`server/`), and **MongoDB** (Atlas / local Docker replica set / zero-setup in-memory dev server).

> **Current Release Focus:** Class Owner experience (`OWNER` role) across Phases 0–5. Future `TEACHER`, `STUDENT`, and `PARENT` experiences are modeled in the backend schema/RBAC architecture and deliberately deferred until requested.

---

## 2-Command Quick Start (Clone & Run)

After cloning the repository, open **two terminals** at the repo root (`Keyspex-Tutorials-app/`):

**Terminal 1 — Backend API (auto-installs dependencies on first run & starts in-memory MongoDB):**
```bash
npm run dev:memory
```

**Terminal 2 — Web / Expo App (auto-installs dependencies on first run):**
```bash
npm run web
```

### Testing & Development Login Credentials

Displayed directly on the login screen in dev mode (`__DEV__`):
- **Owner Email:** `owner@keyspex.local`
- **Password:** `OwnerStrongPass!2026`

*(In-memory data created under `npm run dev:memory` resets when Terminal 1 stops. For persistent storage, follow the Production / Persistent Setup below.)*

---

## Palette & Design System

- **Primary Blue:** `#1769D2` (Deep Blue `#124A9C`)
- **White / Light Background:** `#FFFFFF` / `#F3F7FC`
- **Accent Orange:** `#FF9638` (Deep Orange `#D97214`)
- **Design Direction:** Clean minimalism, selective glassmorphism (`expo-blur`), non-color-alone semantic badges (icon + text), reduced-motion-aware animations.

---

## Persistent Database Setup (MongoDB Atlas or Docker)

1. Copy [.env.example](./.env.example) into `server/.env` (and optionally `mobile/.env` if running on a physical device). Supply `MONGODB_URI` and 32+ character `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`.
2. Start MongoDB locally via Docker Compose (if not using Atlas):
   ```bash
   docker compose up -d
   ```
3. Install dependencies, provision an Owner account, and start the server + mobile app:
   ```bash
   npm run setup
   npm --prefix server run seed:owner
   npm run dev
   ```
   And in a second terminal:
   ```bash
   npm run start
   ```
   - Android emulator default API base URL: `http://10.0.2.2:4000/api/v1`
   - iOS simulator / Web default API base URL: `http://localhost:4000/api/v1`
   - Physical phone (Expo Go): set `EXPO_PUBLIC_API_URL=http://<YOUR_PC_LAN_IP>:4000/api/v1` in `mobile/.env`

Health check: `GET http://localhost:4000/api/v1/health`

---

## Verification Commands

Run across both workspaces from the repository root:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Or per workspace (`server/` or `mobile/`):
- Backend: `npm --prefix server run typecheck`, `npm --prefix server run lint`, `npm --prefix server test`, `npm --prefix server run build`
- Mobile: `npm --prefix mobile run typecheck`, `npm --prefix mobile run lint`, `npm --prefix mobile test`

---

## Open Product Decisions (`Context.md` §14)

Configurable defaults and explicit `TODO — product decision required` guards are in place for:
- Student-code generation rules (`Institute.settings.studentCodePrefix` + sequence)
- Student branch transfers when fee balances exist (`409 BRANCH_TRANSFER_POLICY_REQUIRED` guard)
- Discounts, late fees, refunds, and formal tax receipt formatting
- Teacher & parent credential delivery channels (`temporaryCredentialNotice` returned once on provisioning)
- WhatsApp/SMS BSP selection (`NotificationProvider` abstraction defaulting to `stub` dry-run; UPI links are marked initiation-only)
- Duplicate-resolution mode during import (`CREATE_ONLY` default; opt-in `UPDATE_EXISTING`)

See [docs/API.md](./docs/API.md) for the complete REST API specification.
