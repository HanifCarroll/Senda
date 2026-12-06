import posthog, { type CaptureResult } from "posthog-js";

export const ANALYTICS_HOSTS = new Set(["senda.hanifcarroll.com"]);
export const INTERNAL_BROWSER_KEY = "senda.analytics.internal";
const REFERRER_KEYS = [
  "$referrer",
  "$initial_referrer",
  "$session_referrer",
  "$session_entry_referrer",
] as const;

export function toOriginOnly(value: unknown): unknown {
  if (typeof value !== "string" || !value || value === "$direct") return value;
  try {
    return `${new URL(value).origin}/`;
  } catch {
    return value;
  }
}

const ALLOWED_QUERY_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const URL_KEYS = ["$current_url", "$session_entry_url", "url"] as const;

export function redactSendaPathname(pathname: string): string {
  const parts = pathname.split("/");
  if (parts[1] === "app" && (parts[2] === "projects" || parts[2] === "download") && parts[3]) {
    parts[3] = ":project";
  }
  return parts.join("/");
}

export function redactSendaUrl(value: string): string {
  try {
    const parsed = new URL(value);
    const clean = new URL(redactSendaPathname(parsed.pathname), parsed.origin);
    for (const key of ALLOWED_QUERY_PARAMS) {
      const param = parsed.searchParams.get(key);
      if (param) clean.searchParams.set(key, param);
    }
    return clean.href;
  } catch {
    return redactSendaPathname(value);
  }
}

const SENDA_PROJECT_PATH_RE = /((?:\/|%2f)app(?:\/|%2f)(?:projects|download)(?:\/|%2f))[^/?#&]+/gi;

function redactSendaString(value: string): string {
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return redactSendaUrl(value);
  }
  return value.replace(SENDA_PROJECT_PATH_RE, "$1:project");
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") return redactSendaString(value);
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return sanitizeReferrers(value as Record<string, unknown>);
  }
  return value;
}

export function sanitizeReferrers(
  record?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!record) return record;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if ((REFERRER_KEYS as readonly string[]).includes(key)) {
      next[key] = toOriginOnly(value);
    } else if ((URL_KEYS as readonly string[]).includes(key) && typeof value === "string") {
      next[key] = redactSendaUrl(value);
    } else {
      next[key] = sanitizeValue(value);
    }
  }
  return next;
}

export function sanitizeCaptureEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event) return null;
  const props = sanitizeReferrers(event.properties) ?? {};
  if (typeof props.$pathname === "string") {
    props.$pathname = redactSendaPathname(props.$pathname);
  }
  return {
    ...event,
    properties: props,
    ...(event.$set ? { $set: sanitizeReferrers(event.$set) } : {}),
    ...(event.$set_once ? { $set_once: sanitizeReferrers(event.$set_once) } : {}),
  };
}

export interface BrowserPrivacyEnv {
  hostname: string;
  webdriver?: boolean;
  doNotTrack?: string | null;
  globalPrivacyControl?: boolean;
  internalFlag?: string | null;
}

export function isAnalyticsAllowed(env: BrowserPrivacyEnv): boolean {
  if (!ANALYTICS_HOSTS.has(env.hostname)) return false;
  if (env.webdriver) return false;
  if (env.doNotTrack === "1") return false;
  if (env.globalPrivacyControl) return false;
  if (env.internalFlag === "1") return false;
  return true;
}

function readBrowserEnv(): BrowserPrivacyEnv {
  let internalFlag: string | null = null;
  try {
    internalFlag = window.localStorage.getItem(INTERNAL_BROWSER_KEY);
  } catch {
    internalFlag = null;
  }
  return {
    hostname: window.location.hostname,
    webdriver: navigator.webdriver,
    doNotTrack: navigator.doNotTrack,
    globalPrivacyControl: (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl,
    internalFlag,
  };
}

let initialized = false;
let lastTrackedPath = "";
let demoTracked = false;

export function initSendaAnalytics(token?: string): void {
  if (initialized || typeof window === "undefined" || !token) return;
  if (!isAnalyticsAllowed(readBrowserEnv())) return;
  initialized = true;
  posthog.init(token, {
    api_host: "/_m",
    ui_host: "https://us.posthog.com",
    person_profiles: "identified_only",
    capture_pageview: false,
    capture_pageleave: true,
    autocapture: false,
    disable_surveys: true,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    session_recording: {
      maskAllInputs: true,
      maskInputOptions: { password: true },
      maskCapturedNetworkRequestFn: (request) => {
        if (!request) return null;
        return {
          ...request,
          name: redactSendaUrl(request.name),
        };
      },
    },
    disable_capture_url_hashes: true,
    save_referrer: true,
    save_campaign_params: true,
    respect_dnt: true,
    get_current_url: () => redactSendaUrl(window.location.href),
    before_send: sanitizeCaptureEvent,
  });
}

export function trackPageview(pathname: string): void {
  if (!initialized || typeof window === "undefined") return;
  const redacted = redactSendaPathname(pathname);
  if (redacted === lastTrackedPath) return;
  lastTrackedPath = redacted;
  const cleanUrl = new URL(redacted, window.location.origin);
  const currentParams = new URLSearchParams(window.location.search);
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const val = currentParams.get(key);
    if (val) cleanUrl.searchParams.set(key, val);
  }
  posthog.capture("$pageview", {
    $current_url: cleanUrl.href,
    $pathname: redacted,
    $host: window.location.hostname,
  });
}

export function trackDemoInteracted(): void {
  if (!initialized || demoTracked) return;
  demoTracked = true;
  posthog.capture("demo_interacted", {
    path: redactSendaPathname(window.location.pathname),
  });
}

export function trackSignInClicked(location: string): void {
  if (!initialized) return;
  posthog.capture("sign_in_clicked", { location });
}

export function trackBillingViewed(): void {
  if (!initialized) return;
  posthog.capture("billing_viewed");
}
