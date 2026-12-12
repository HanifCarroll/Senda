import { Brand } from "@/components/brand";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy · Senda" },
      {
        name: "description",
        content:
          "How Senda handles account sign-in, interview transcripts, BPMN diagrams, session analytics, and AI provider data.",
      },
      { property: "og:title", content: "Privacy · Senda" },
      {
        property: "og:description",
        content:
          "How Senda handles account sign-in, interview transcripts, BPMN diagrams, session analytics, and AI provider data.",
      },
      { property: "og:url", content: "https://senda.hanifcarroll.com/privacy" },
    ],
    links: [{ rel: "canonical", href: "https://senda.hanifcarroll.com/privacy" }],
  }),
  component: Privacy,
});

function Privacy() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-5 py-12 sm:px-8">
      <a href="/" aria-label="Senda home" className="w-fit"><Brand className="h-10" /></a>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">Privacy</h1>
        <p className="text-sm text-muted-foreground">Updated 6 December 2026</p>
        <p className="leading-relaxed">
          Senda is operated by HC Studio LLC, with support from Hanif Carroll. It stores process transcripts, supporting evidence,
          and separate As-is and To-be diagrams so you can review and revise them with your own agent.
        </p>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Your account</h2>
        <p className="leading-relaxed">
          Email sign-in uses your email address and a single-use link. Google sign-in gives Senda
          your Google account identifier, name, email address, email verification status, and profile
          picture. Senda stores account and authentication records, including the tokens returned
          during Google sign-in, to authenticate you and connect sign-in methods to the same account.
          It requests only basic identity permissions, without access to Gmail, Drive, or Calendar.
          Google account data is not sold or used for advertising.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Your process and its history</h2>
        <p className="leading-relaxed">
          Senda stores the sources you add, clarification answers, process models, saved revisions,
          and agent permissions. Projects are private to your account and the agents you authorize.
          Earlier revisions remain stored so you can inspect how the model changed. Closing your
          browser or removing a Google connection does not delete your Senda account or project history.
          Active projects and accounts have no automatic expiry. When you delete a project, it is hidden
          immediately and kept privately for a seven-day restore window. After that, scheduled cleanup
          permanently removes its sources, models, revisions, cached reviews and built-in conversations.
          Usage and billing records remain; deletion does not reset AI allowances.
          A minimal project record also remains so old requests can be recognized as deleted.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Your connected agent</h2>
        <p className="leading-relaxed">
          An agent can read or update the projects you approve. Sources and models it reads are
          shared with that agent and its provider.
          Disconnecting agents prevents further access through those connections; it cannot remove
          information an agent has already received. Your agent provider has its own privacy and
          retention practices.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">The Senda agent</h2>
        <p className="leading-relaxed">
          When you use the built-in Senda agent, your messages and relevant process sources and
          models are sent to OpenAI to draft or revise your diagrams. Conversations and usage
          records are saved with your account on Cloudflare so you can continue the work later.
          API credentials remain on the server. OpenAI processes these requests under its own
          privacy and retention practices.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Hosting, email, and cookies</h2>
        <p className="leading-relaxed">
          The hosted app runs on Cloudflare. Account and permission records are stored in Cloudflare
          D1, and project snapshots are stored in a private Cloudflare R2 bucket. Cloudflare Email
          Service delivers sign-in messages. Google processes authentication when you choose Google
          sign-in. These services process information needed to deliver the app, such as network
          requests and email delivery details. Authentication records can include IP addresses and
          browser information. Operational logs help diagnose errors; request query strings are redacted.
        </p>
        <p className="leading-relaxed">
          Senda uses cookies to keep you signed in, complete authentication, and support product
          analytics. It does not use advertising cookies or cross-site trackers. To understand page
          visits and product usage in the browser, Senda uses PostHog (proxied through{" "}
          <code>/_m</code> on this domain, keeping referring domains rather than full referring
          URLs, redacting project URLs, and respecting Do Not Track and Global Privacy Control)
          alongside cookieless Cloudflare Web Analytics. PostHog records session replays by default
          (with no consent banner) with all form inputs and password fields masked; visible text
          already rendered on screen is part of the recorded view. Separately, Senda’s servers send core account milestones (sign-up, project
          creation, checkout start, and subscription activation) directly to PostHog keyed to your
          internal account identifier, regardless of browser Do Not Track or Global Privacy Control
          settings. Email addresses, project titles, transcripts, diagrams, and agent messages are
          never sent to analytics.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Subscriptions and payments</h2>
        <p className="leading-relaxed">Stripe processes subscription payments for HC Studio LLC. Senda stores Stripe customer and subscription identifiers, payment status and billing periods to manage access. Card details are entered on Stripe’s hosted pages and are not stored by Senda. Stripe has its own privacy and retention practices.</p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Access, correction, and deletion</h2>
        <p className="leading-relaxed">
          You can download diagrams from your projects and choose Delete project from a project’s menu.
          Restore it from Recently deleted in Your processes within seven days if your plan has room.
          Deleting a project revokes its agent permissions; share it again after restoring if you want
          your connected agent to continue. For access to your account data, corrections, or deletion
          of your account, contact{" "}
          <a className="underline underline-offset-4" href="mailto:hanifcarroll@gmail.com">
            hanifcarroll@gmail.com
          </a>{" "}
          using your account email. Account deletion requests are handled manually and require verification
          of account ownership. Copies already exported or received by an agent are held separately
          from Senda. You can also remove Senda’s Google connection in your Google Account settings.
        </p>
      </section>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Changes to these practices will be reflected on this page with an updated date.
      </p>
    </main>
  );
}
