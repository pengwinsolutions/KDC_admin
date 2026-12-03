/**
 * The panel is a static export: each dynamic route (/patients/[id], …) is built once, as a shell
 * for this placeholder value, and the server (scripts/serve.mjs) answers every /patients/<id> with
 * that shell. The real value is read from the address in the browser (useRouteParams).
 */
export const SHELL_PARAM = '_'

/** `generateStaticParams` for a page under `[name]` segments: one shell. */
export const shellParams = (...names: string[]) => () => [Object.fromEntries(names.map((n) => [n, SHELL_PARAM]))]
