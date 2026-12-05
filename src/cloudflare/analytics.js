export const PROXY_PREFIX = "/_m";
const ALLOWED_METHODS = new Set(["GET", "POST", "HEAD", "OPTIONS"]);
const STRIPPED_REQUEST_HEADERS = new Set([
  "authorization",
  "cookie",
  "host",
  "origin",
  "referer",
  "x-forwarded-host",
]);
const POSTHOG_CAPTURE_URL = "https://us.i.posthog.com/capture/";

export function resolvePosthogUpstream(pathname, search = "") {
  if (pathname !== PROXY_PREFIX && !pathname.startsWith(`${PROXY_PREFIX}/`)) {
    return null;
  }
  const suffix = pathname.slice(PROXY_PREFIX.length) || "/";
  const host = suffix.startsWith("/static/")
    ? "https://us-assets.i.posthog.com"
    : "https://us.i.posthog.com";
  return `${host}${suffix}${search}`;
}

export function buildUpstreamHeaders(incoming, requestUrl) {
  const headers = new Headers();
  incoming.forEach((value, key) => {
    if (!STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });
  const clientIp = incoming.get("cf-connecting-ip");
  if (clientIp && !headers.has("x-forwarded-for")) {
    headers.set("x-forwarded-for", clientIp);
  }
  headers.set("x-forwarded-host", requestUrl.host);
  headers.set("x-forwarded-proto", "https");
  return headers;
}

export async function handlePosthogProxy(request, fetcher = fetch) {
  const url = new URL(request.url);
  const upstream = resolvePosthogUpstream(url.pathname, url.search);
  if (!upstream) return new Response("Not Found", { status: 404 });
  if (!ALLOWED_METHODS.has(request.method)) {
    return new Response("Method Not Allowed", { status: 405 });
  }
  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const proxied = await fetcher(upstream, {
    method: request.method,
    headers: buildUpstreamHeaders(request.headers, url),
    body: hasBody ? request.body : undefined,
    redirect: "manual",
  });
  const responseHeaders = new Headers(proxied.headers);
  responseHeaders.delete("set-cookie");
  return new Response(proxied.body, {
    status: proxied.status,
    statusText: proxied.statusText,
    headers: responseHeaders,
  });
}

export function createServerAnalytics(env, waitUntil, fetcher = fetch) {
  const apiKey = env?.POSTHOG_PROJECT_TOKEN?.trim() || "";
  return {
    capture(event, distinctId, properties = {}, insertId) {
      if (!apiKey || !event || !distinctId) return;
      const cleaned = {};
      for (const [key, value] of Object.entries(properties)) {
        if (value !== undefined && value !== null && value !== "") {
          cleaned[key] = value;
        }
      }
      if (insertId) cleaned.$insert_id = insertId;
      const run = fetcher(POSTHOG_CAPTURE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: apiKey,
          event,
          distinct_id: distinctId,
          properties: cleaned,
        }),
      }).catch(() => {});
      if (waitUntil) waitUntil(run);
    },
  };
}
