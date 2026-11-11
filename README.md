# KDC+ Admin Panel

The operations console for KDC+ (consultations, pharmacy, diagnostics and KDC+ Plus membership). It is a standalone, frontend-only Next.js app. There is no backend: every screen reads and writes fictional mock data through typed service functions.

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

Open <http://localhost:3100>. Sign in with any valid email and a password of 8 or more characters.

## Check and build

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm run build       # production build into .next/
npm run start       # serve the production build on port 3100
```

## Deploy

### Vercel

1. Import the repository and set **Root Directory** to `KDC-PLUS/admin-panel`.
2. Leave the framework preset as Next.js, with the default build command and output.
3. No environment variables are needed.

Or from this folder: `npx vercel --prod`.

### Generic Node host

```bash
npm ci
npm run build
PORT=3100 npx next start -p "$PORT"
```

Put a reverse proxy (Nginx, Caddy) in front for TLS, and keep the process alive with systemd or PM2. Only `.next/`, `public/`, `package.json`, `package-lock.json`, `next.config.ts` and `node_modules/` are needed at runtime.

## How it is organised

```
public/brand/          KDC+ logos, unmodified
src/app/               Routes: (auth)/login and (admin)/...
src/components/ui/     shadcn-style primitives built on Radix
src/components/data/   DataTable, status badges, panels, stat tiles
src/components/charts/ Recharts wrappers
src/components/layout/ Sidebar, top bar, route guard, global dialogs
src/features/<module>/ One folder per screen area
src/services/          Typed async functions, one file per module
src/store/             Zustand: session, UI flags, dialogs
src/hooks/             Data loading and list state
src/types/             Domain types
src/mock-data/         Deterministic seed data
```

### Connecting the real backend

Screens never touch the mock arrays. They call functions in `src/services/`, and each function carries a comment naming its future REST endpoint, for example:

```ts
/** GET /v1/patients */
export const listPatients = (params: ListParams) => ...
```

To move a module to the NestJS API, replace that function's body with a `fetch` that returns the same type. Every list uses one contract (`ListParams` in, `Paged<T>` out), which maps to `?q=&page=&limit=&sort=key:dir&<filter>=value`.

### Mock data behaviour

- All data is fictional and generated from fixed seeds, so it is identical on every load.
- The demo clock is fixed at Monday 5 Oct 2026, 11:30 AM IST, matching the doctor app's "today". See `src/lib/clock.ts`.
- Changes are stored in this browser's `localStorage` as differences from the seed, so they survive a reload but are not shared between people or browsers.
- **Settings > Demo data** can reset everything, and can make every service call fail to show the error states.
- The session is mock, kept in `localStorage`. Roles are displayed and editable, but permissions are not enforced in the UI yet.

### Design tokens

Colours, radii, type ramp and shadows live in `src/app/globals.css` under `@theme`, copied from the blueprint's `tailwind.config.js`. Keep the colour rules: critical red for failures, destructive actions and allergies only; vital green for success only; gold for KDC+ Plus only; and every status shows a word as well as a colour.

### Why TypeScript 6 and ESLint 9

`typescript-eslint`, which `eslint-config-next` depends on, supports TypeScript below 6.1, and the React ESLint plugins support ESLint up to 9. Everything else is on the latest stable release.
