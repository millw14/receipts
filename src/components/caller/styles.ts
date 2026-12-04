import "./caller.css";

/**
 * Class names for caller/*, from `caller.css` beside them. Every class there is
 * prefixed `ru-`; `s.folder` reads `ru-folder`. (A plain stylesheet rather than
 * a CSS module: next.config's turbopack rule re-emits every `*.css` as `*.css`,
 * which drops the `.module` suffix and with it the class hashing.)
 */
export const s: Record<string, string> = new Proxy({} as Record<string, string>, {
  get: (_t, k) => (typeof k === "string" ? `ru-${k}` : undefined),
});
