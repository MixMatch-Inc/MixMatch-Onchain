/** Only same-site relative paths are accepted as post-login destinations (prevents open redirects). */
export function safeNext(n?: string): string { return n && /^\/(?!\/)[\w\-./?=&%]*$/.test(n) && !n.startsWith("/auth") ? n : "/discover"; }
