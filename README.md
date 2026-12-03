# KDC+ Admin Panel

The operations console for KDC+ (consultations, pharmacy, diagnostics and KDC+ Plus subscriptions), built with Next.js as a **fully client-side app**: `next build` writes a static export (`out/`), every page renders in the browser and talks to the KDC+ API directly, and there is no Next.js server. It runs in one of two modes, fixed when it is built:

- **Live:** every screen works with the KDC+ backend (`../kdc-backend`). Set `NEXT_PUBLIC_KDC_API_URL`.
- **Demo:** fictional data in the browser, as before the backend existed. Leave the variable unset. Never use the demo with real people's data. `npm run build` refuses to build the demo unless `KDC_ALLOW_DEMO=1` is set, so a missing variable can't ship a demo by accident.

## Requirements

- Node.js 20.9 or newer (built and tested on Node 22)
- npm 10 or newer
- Internet access at build time, because `next/font` downloads Inter and Manrope from Google Fonts

## Install

```bash
npm install
```

## Develop

```bash
npm run dev
```

Open <http://localhost:3100>. In demo mode, sign in with any valid email and a password of 8 or more characters.

For live mode, run the backend and point the panel at it:

```bash
NEXT_PUBLIC_KDC_API_URL=http://localhost:4000/api/v1 npm run dev
```

The backend's `CORS_ORIGINS` must include the panel's address (e.g. `http://localhost:3100`), and the panel and API must be on the same site (`localhost` for both, not `127.0.0.1` for one): the sign-in cookie is the API's, SameSite=Strict. Admins sign in with their KDC+ admin account. New admins, and anyone who forgot their password, use **Forgot password, or new here?** to get an emailed code.

## Check and build

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run build       # static export into out/ (webpack: Turbopack's PostCSS workers need local sockets that sandboxed hosts like Hostinger block)
npm run start       # serve out/ on port 3100 (PORT=… to change) with scripts/serve.mjs
```

## Deploy

The build is plain files; `scripts/serve.mjs` (no dependencies) serves them on any Node 20+ host, Hostinger's Node.js apps included:

```bash
npm ci
NEXT_PUBLIC_KDC_API_URL=https://api.kdcplus.com/api/v1 npm run build   # → out/
NODE_ENV=production NEXT_PUBLIC_KDC_API_URL=https://api.kdcplus.com/api/v1 PORT=3100 npm start
```

What the server does, since a static export can't:

- **Dynamic routes.** Each one (`/patients/[id]`, …) is exported once as a shell for the placeholder `_`; `/patients/123` (and the data files the in-app router fetches for it) is answered with that shell, and the page reads `123` from the address (`src/lib/static-route.ts`). Unknown `/my/…` addresses get the patient portal's own "not found" page (404).
- **Security headers:** CSP (with Cashfree, LiveKit and VideoSDK on `/my` only), X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy and, with `NODE_ENV=production`, HSTS. Hashed assets in `/_next/static` are cached as immutable; pages are revalidated so a deploy shows at once.
- **Old addresses:** `/` → `/login`, `/partner` → `/pharmacy-portal`, `/membership/…` → `/subscriptions/…`, `/my/membership` → `/my/subscription`.

Any other static host works too if it can do the same: route `/<route>/<anything>` to `/<route>/_.html` (and `…/<anything>/…` data files to the `_` ones), and set the headers above.

### Sign-in sessions

Each portal's refresh token is kept by the **API** in an httpOnly, SameSite=Strict cookie (`/api/v1/web-session/<admin|partner|patient>`); page scripts never read it, and the access token stays in memory. So:

- The panel and the API must be on the **same site**, e.g. `admin.kdcplus.com` and `api.kdcplus.com` (not two unrelated domains).
- The backend's `CORS_ORIGINS` must list the panel's origin exactly (`https://admin.kdcplus.com`).
- Serve both over HTTPS: the cookie is `Secure` in staging and production.

### Environment variables

| Variable | When | Value |
| --- | --- | --- |
| `NEXT_PUBLIC_KDC_API_URL` | Build **and** serve | The backend's public API base, e.g. `https://api.kdcplus.com/api/v1`. Baked into the app at build time; read again by `serve.mjs` for the CSP. Unset at build: the demo (needs `KDC_ALLOW_DEMO=1`). |
| `KDC_LIVEKIT_URL` | Serve, optional | A self-hosted LiveKit server (`wss://…`) for patient calls, added to `/my`'s CSP. LiveKit Cloud is always allowed. |
| `NODE_ENV` | Serve | `production` turns on HSTS and `upgrade-insecure-requests`. |
| `PORT` | Serve | Default 3100. |

## How it is organised

```
public/brand/          KDC+ logos, unmodified
src/app/               Routes: (auth)/login, (admin)/... and session/[action] (the session cookie)
src/components/ui/     shadcn-style primitives built on Radix
src/components/data/   DataTable, status badges, panels, stat tiles
src/components/charts/ Recharts wrappers
src/components/layout/ Sidebar, top bar, route guard, global dialogs
src/features/<module>/ One folder per screen area
src/services/          Typed async functions per module: live/ (backend) and mock/ (demo)
src/lib/api/           HTTP client, sign-in and session, list paging
src/store/             Zustand: session, UI flags, dialogs
src/hooks/             Data loading and list state
src/types/             Domain types
src/mock-data/         Deterministic seed data
```

### How live mode works

- **Services:** screens call functions in `src/services/`. Each `x.service.ts` picks `live/x.service.ts` (the backend) or `mock/x.service.ts` (the demo); the type checker keeps the two identical in shape. HTTP goes through `src/lib/api/http.ts`, which unwraps the backend's `{code, message, data, errors}` envelope and turns failures into readable messages.
- **Sign-in and the session:**
  - The browser signs in with the backend directly, so the backend records the admin's own address. Two-factor accounts then enter the emailed code.
  - The refresh token goes to the API's `/web-session/<portal>/adopt`, which keeps it in an httpOnly, `SameSite=Strict` cookie (`Secure` in production) limited to that portal's `/api/v1/web-session/<portal>` path. Scripts never keep it.
  - The short-lived access token stays in memory. A reload restores the session from the cookie.
  - Refreshes run one at a time across tabs (Web Locks), and the API shares one refresh between identical requests arriving within 10 s. A refresh token works once, and reusing it signs the account out everywhere.
  - **Several API servers** need sticky sessions in front of them, because that sharing is kept in each API process's memory.
  - If the backend can't be reached, the admin stays signed in and sees a "can't reach the server" message.
- **Permissions:** the sidebar, quick jump and pages follow the admin's role (from `GET /me`). A page their role can't open says so, and support staff land on their first screen instead of the dashboard.
- **Reference lists:** specialties, categories and staff pick-lists load once after sign-in (`src/services/live/reference.service.ts`). Cities and their councils are a fixed list.
- **Exports:** report CSVs come from the server (and are recorded there). Table exports page through the list, 100 rows per call.
- **Demo-only actions are hidden in live mode:** the demo-data tab, messaging one patient, deleting admins and lab tests. The server keeps those records and uses block, activate or deactivate instead.
- **Security headers:** pages refuse framing and sniffing (`next.config.ts`).

### Mock data behaviour (demo mode)

- All data is fictional and generated from fixed seeds, so it is identical on every load.
- The demo clock is fixed at Monday 5 Oct 2026, 11:30 AM IST, matching the doctor app's "today" (live mode uses the real time). See `src/lib/clock.ts`.
- Changes are stored in this browser's `localStorage` as differences from the seed, so they survive a reload but are not shared between people or browsers.
- **Settings > Demo data** can reset everything, and can make every service call fail to show the error states.
- The demo session is kept in `localStorage`, and every role sees everything.

### Design tokens

Colours, radii, type ramp and shadows live in `src/app/globals.css` under `@theme`, copied from the blueprint's `tailwind.config.js`. Keep the colour rules: critical red for failures, destructive actions and allergies only; vital green for success only; gold for KDC+ Plus only; and every status shows a word as well as a colour.

### Why TypeScript 6 and ESLint 9

`typescript-eslint`, which `eslint-config-next` depends on, supports TypeScript below 6.1, and the React ESLint plugins support ESLint up to 9. Everything else is on the latest stable release.
