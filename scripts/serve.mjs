// Serves the panel's static export (out/), which is the whole app: every page renders in the browser.
//   npm run build && npm start        (PORT, default 3100)
//
// - Dynamic routes are exported once, as shells for the placeholder "_" (src/lib/static-params.ts):
//   /patients/123 is answered with out/patients/_.html, and the data files the client router fetches
//   for /patients/123 with the "_" ones. The page reads 123 from the address (src/lib/static-route.ts).
// - Security headers (CSP and the rest) are set here: a static export can't set headers itself.
// - Old addresses redirect: /membership/… → /subscriptions/…, /my/membership → /my/subscription, /partner → /pharmacy-portal, / → /login.
// No dependencies, so it runs on any Node 20+ host as is.
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..', 'out')
const PORT = Number(process.env.PORT) || 3100
const SHELL = '_'
const PROD = process.env.NODE_ENV !== 'development'

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.txt': 'text/x-component', '.xml': 'application/xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.map': 'application/json',
}

// ------------------------------------------------------------------ security headers

const origin = (raw, ws = false) => {
  if (!raw) return ''
  try {
    const u = new URL(raw)
    return ws ? `${u.protocol}//${u.host} ${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}` : u.origin
  } catch {
    return ''
  }
}
/**
 * The API address the pages were built with. `next build` reads it from the environment or, failing that,
 * .env.production; this server must allow the same origin in the CSP, or the browser blocks every API call.
 */
function builtApiUrl() {
  if (process.env.NEXT_PUBLIC_KDC_API_URL) return process.env.NEXT_PUBLIC_KDC_API_URL
  const file = resolve(import.meta.dirname, '..', '.env.production')
  if (!existsSync(file)) return ''
  const line = readFileSync(file, 'utf8').match(/^\s*NEXT_PUBLIC_KDC_API_URL\s*=\s*['"]?([^'"\s#]+)/m)
  return line ? line[1] : ''
}
/** The API (NEXT_PUBLIC_KDC_API_URL, as built) and the self-hosted LiveKit server, if any (KDC_LIVEKIT_URL). */
const API = origin(builtApiUrl())
const LIVEKIT = [
  'wss://*.livekit.cloud https://*.livekit.cloud',
  origin(process.env.KDC_LIVEKIT_URL, true),
  // VideoSDK: its REST API and signalling hosts (docs.videosdk.live/help_docs/firewall-setup).
  'https://api.videosdk.live wss://*.rm.videosdk.live https://*.rm.videosdk.live',
].filter(Boolean).join(' ')
// Cashfree checkout (patient portal): its JS SDK, and its modal, which the SDK opens by POSTing into an iframe.
const CASHFREE = { script: 'https://sdk.cashfree.com', other: 'https://*.cashfree.com' }

/**
 * Next's inline hydration scripts need script-src 'unsafe-inline' (no per-request nonces in a
 * static site). The Admin console and Partner portal talk only to the API; the patient portal (/my)
 * also pays through Cashfree and joins calls on LiveKit or VideoSDK.
 */
function csp(patient) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${patient ? ` ${CASHFREE.script}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${API ? ` ${API}` : ''}${patient ? ` ${CASHFREE.other}` : ''}`,
    "font-src 'self' data:",
    `connect-src 'self'${API ? ` ${API}` : ''}${patient ? ` ${CASHFREE.other} ${LIVEKIT}` : ''}`,
    `frame-src 'self' blob:${patient ? ` ${CASHFREE.other}` : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self'${patient ? ` ${CASHFREE.other}` : ''}`,
    "frame-ancestors 'none'",
    ...(PROD ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}
const CSP = { admin: csp(false), patient: csp(true) }

function securityHeaders(res, path) {
  const patient = path === '/my' || path.startsWith('/my/')
  res.setHeader('Content-Security-Policy', patient ? CSP.patient : CSP.admin)
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader(
    'Permissions-Policy',
    patient
      ? 'camera=(self), microphone=(self), geolocation=(), payment=(self "https://sdk.cashfree.com" "https://sandbox.cashfree.com" "https://api.cashfree.com")'
      : path.startsWith('/pharmacy-portal')
        ? 'camera=(), microphone=(), geolocation=(self), payment=()' // "Use my location" for the shop's map pin
        : 'camera=(), microphone=(), geolocation=(), payment=()',
  )
  if (PROD) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains')
}

// ------------------------------------------------------------------ files

/** The exported tree, read once at start (the export doesn't change while serving). */
function index(dir) {
  const node = new Map()
  for (const entry of readdirSync(dir, { withFileTypes: true })) node.set(entry.name, entry.isDirectory() ? index(join(dir, entry.name)) : true)
  return node
}
const TREE = index(ROOT)

/**
 * The file for a request path: each part must exist, or else the shell "_" at that level stands in
 * for it (a dynamic segment), keeping any extension (123.txt → _.txt) or the rest of a data-file
 * name (123.<…>.txt is not used by Next; segment data lives in folders, which this also covers).
 */
function resolveFile(parts) {
  let node = TREE
  const out = []
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const last = i === parts.length - 1
    let name = node.has(part) ? part : null
    if (!name && last) {
      const ext = extname(part)
      if (ext && node.has(SHELL + ext)) name = SHELL + ext
    }
    if (!name && node.has(SHELL) && node.get(SHELL) !== true) name = SHELL
    if (!name) return null
    out.push(name)
    const next = node.get(name)
    if (next === true) return last ? out : null
    node = next
  }
  return null
}

/** A page address → its exported HTML: /x → x.html, / → index.html, with shells for dynamic parts. */
function pageFile(parts) {
  if (!parts.length) return ['index.html']
  const head = parts.slice(0, -1)
  const last = parts.at(-1)
  return resolveFile([...head, `${last}.html`]) ?? resolveFile([...head, last, 'index.html']) ?? (() => {
    // The last part itself dynamic: /patients/123 → patients/_.html
    const dir = head.length ? resolveFile([...head, SHELL + '.html']) : null
    return dir
  })()
}

function send(res, status, file, path, extra = {}) {
  const full = join(ROOT, ...file)
  if (!full.startsWith(ROOT + sep)) return notFound(res, path)
  const type = TYPES[extname(full)] ?? 'application/octet-stream'
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': statSync(full).size,
    // Hashed build assets never change; pages and data must be re-checked so a deploy shows at once.
    'Cache-Control': file[0] === '_next' && file[1] === 'static' ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...extra,
  })
  createReadStream(full).pipe(res)
}

function notFound(res, path) {
  // Unknown addresses inside the patient portal get its own "not found" page, in its frame.
  const mine = path.startsWith('/my/') ? resolveFile(['my', `${SHELL}.html`]) : null
  const file = mine ?? (TREE.has('404.html') ? ['404.html'] : null)
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Not found')
  }
  return send(res, 404, file, path)
}

function redirect(res, to, status = 308) {
  res.writeHead(status, { Location: to, 'Cache-Control': 'no-store' })
  res.end()
}

// ------------------------------------------------------------------ server

createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' })
    return res.end()
  }
  let url
  try {
    url = new URL(req.url ?? '/', 'http://panel.invalid')
  } catch {
    res.writeHead(400)
    return res.end()
  }
  const path = url.pathname.replace(/\/+$/, '') || '/'
  securityHeaders(res, path)

  // Old addresses (formerly the app's proxy and server-side redirects).
  if (path === '/') return redirect(res, `/login${url.search}`, 307)
  if (path === '/partner') return redirect(res, '/pharmacy-portal', 307)
  if (path === '/membership' || path.startsWith('/membership/')) return redirect(res, `/subscriptions${path.slice('/membership'.length)}${url.search}`)
  if (path === '/my/membership') return redirect(res, `/my/subscription${url.search}`)

  let parts
  try {
    parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return notFound(res, path)
  }
  if (parts.some((p) => p === '..' || p === '.' || p.includes('/') || p.includes('\\') || p.includes('\0'))) return notFound(res, path)

  // A file (assets, data files the client router fetches, images): as is, or through a shell.
  const file = extname(parts.at(-1) ?? '') ? resolveFile(parts) : null
  if (file) return send(res, 200, file, path)
  if (parts[0] === '_next' || extname(parts.at(-1) ?? '')) return notFound(res, path)

  const page = pageFile(parts)
  if (page) {
    // The patient portal's catch-all shell is its "not found" page: say so.
    const status = page.length === 2 && page[0] === 'my' && page[1] === `${SHELL}.html` ? 404 : 200
    return send(res, status, page, path)
  }
  return notFound(res, path)
}).listen(PORT, () => console.log(`KDC+ panel on http://localhost:${PORT} (static export in out/)`))
