import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createServerAnalytics,
  handlePosthogProxy,
  resolvePosthogUpstream,
} from "../src/cloudflare/analytics.js";
import { CloudProjects } from "../src/cloudflare/projects.js";
import { CloudBilling } from "../src/cloudflare/billing.js";

describe("senda cloudflare analytics", () => {
  it("resolves PostHog ingestion and static asset routes", () => {
    assert.equal(
      resolvePosthogUpstream("/_m/static/array.js"),
      "https://us-assets.i.posthog.com/static/array.js",
    );
    assert.equal(resolvePosthogUpstream("/_m/e/", "?v=1"), "https://us.i.posthog.com/e/?v=1");
    assert.equal(resolvePosthogUpstream("/api/projects"), null);
  });

  it("strips cookies, authorization, origin, and referer headers and rejects unsupported methods", async () => {
    let forwardedUrl = "";
    let forwardedHeaders = null;
    const req = new Request("https://senda.hanifcarroll.com/_m/e/?ip=1", {
      method: "POST",
      headers: {
        cookie: "better-auth.session_token=secret",
        authorization: "Bearer token",
        origin: "https://evil.example",
        referer: "https://senda.hanifcarroll.com/app/projects/12345?token=secret",
        "cf-connecting-ip": "203.0.113.5",
        "content-type": "application/json",
      },
      body: JSON.stringify({ event: "$pageview" }),
    });
    const res = await handlePosthogProxy(req, async (url, init) => {
      forwardedUrl = String(url);
      forwardedHeaders = new Headers(init.headers);
      return new Response("ok", {
        status: 200,
        headers: { "set-cookie": "ignored=1" },
      });
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("set-cookie"), null);
    assert.equal(forwardedUrl, "https://us.i.posthog.com/e/?ip=1");
    assert.equal(forwardedHeaders.get("cookie"), null);
    assert.equal(forwardedHeaders.get("authorization"), null);
    assert.equal(forwardedHeaders.get("origin"), null);
    assert.equal(forwardedHeaders.get("referer"), null);
    assert.equal(forwardedHeaders.get("x-forwarded-for"), "203.0.113.5");

    const rejected = await handlePosthogProxy(
      new Request("https://senda.hanifcarroll.com/_m/e/", { method: "DELETE" }),
    );
    assert.equal(rejected.status, 405);
  });

  it("sends server-side events when configured and is a no-op when unconfigured", async () => {
    const calls = [];
    const disabled = createServerAnalytics({}, null, async () => {
      calls.push("should-not-run");
      return new Response("ok");
    });
    disabled.capture("project_created", "user-1");
    assert.equal(calls.length, 0);

    let pending;
    const enabled = createServerAnalytics(
      { POSTHOG_PROJECT_TOKEN: "test-project-token" },
      (p) => {
        pending = p;
      },
      async (url, init) => {
        calls.push({ url, body: JSON.parse(init.body) });
        return new Response("ok");
      },
    );
    enabled.capture("subscription_started", "user-1", { plan: "pro" }, "sub-1");
    await pending;
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.event, "subscription_started");
    assert.equal(calls[0].body.distinct_id, "user-1");
    assert.equal(calls[0].body.properties.$insert_id, "sub-1");
  });

  it("retains the worker analytics client inside CloudProjects and CloudBilling", () => {
    const calls = [];
    const analytics = { capture: (...args) => calls.push(args) };
    const projects = new CloudProjects({}, {}, { analytics });
    const billing = new CloudBilling({ DB: {} }, "https://senda.hanifcarroll.com", { analytics });
    assert.equal(projects.analytics, analytics);
    assert.equal(billing.analytics, analytics);
    projects.analytics.capture("project_created", "user-1");
    billing.analytics.capture("checkout_started", "user-1");
    assert.deepEqual(calls, [
      ["project_created", "user-1"],
      ["checkout_started", "user-1"],
    ]);
  });
});
