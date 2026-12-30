import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ReviewApp } from "@/components/review-app";
import { api } from "@/lib/api";
import type { Review, Section } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
export const Route = createFileRoute("/example")({
  head: () => ({
    meta: [
      { title: "Interactive BPMN example · Senda" },
      {
        name: "description",
        content:
          "Explore an interactive BPMN 2.0 onboarding diagram in Senda. Click any step to inspect the source interview quote, open questions, and revisions.",
      },
      { property: "og:title", content: "Interactive BPMN example · Senda" },
      {
        property: "og:description",
        content:
          "Explore an interactive BPMN 2.0 onboarding diagram in Senda. Click any step to inspect the source interview quote, open questions, and revisions.",
      },
      { property: "og:url", content: "https://senda.hanifcarroll.com/example" },
    ],
    links: [{ rel: "canonical", href: "https://senda.hanifcarroll.com/example" }],
  }),
  validateSearch: (s: Record<string, unknown>) => ({
    draft: s.draft === true || s.draft === "true",
    view: typeof s.view === "string" ? s.view : undefined,
    element: typeof s.element === "string" ? s.element : undefined,
    section: ["diagram", "walkthrough", "questions", "sources", "checks"].includes(
      String(s.section),
    )
      ? (s.section as Section)
      : undefined,
    source: typeof s.source === "string" ? s.source : undefined,
    segment: typeof s.segment === "string" ? s.segment : undefined,
  }),
  component: Example,
});
function Example() {
  const search = Route.useSearch(),
    navigate = Route.useNavigate(),
    [review, setReview] = useState<any>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    void api(`/examples/onboarding-${search.draft ? "draft" : "final"}.json`, { signal: c.signal })
      .then(setReview)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => c.abort();
  }, [search.draft]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-background px-4 py-3 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="font-medium">Explore client onboarding</p>
          <p className="text-muted-foreground">Click any step to read the interview quote behind it</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void navigate({
                search: {
                  draft: !search.draft,
                  view: undefined,
                  element: undefined,
                  section: "diagram",
                  source: undefined,
                  segment: undefined,
                },
              })
            }
          >
            {search.draft ? "See revised process" : "See first draft"}
          </Button>
          <Button size="sm" asChild>
            <a href="/app">Map your own interview free</a>
          </Button>
        </div>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Example unavailable</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : review ? (
        <ReviewApp
          review={review as Review}
          revisionId={String(review.revision)}
          reviews={review.history.filter((h: any) => [2, 5].includes(h.revision))}
          location={search}
          updateLocation={(patch) =>
            navigate({ search: (previous) => ({ ...previous, ...patch }), resetScroll: false })
          }
          changeReview={(id) =>
            void navigate({
              search: (previous) => ({
                ...previous,
                draft: Number(id) === 2,
                view: undefined,
                element: undefined,
              }),
            })
          }
          refresh={() => window.location.reload()}
        />
      ) : (
        <>
          <Skeleton className="mx-auto mt-10 h-96 max-w-6xl" />
          <noscript>
            <section className="mx-auto max-w-3xl px-5 py-8 text-sm leading-relaxed text-muted-foreground">
              <h1 className="text-xl font-semibold text-foreground">Interactive BPMN 2.0 onboarding example</h1>
              <p className="mt-3">
                This Senda example compares a first-draft onboarding process diagram against a finalized As-is and
                To-be workflow built from stakeholder interviews. Enable JavaScript to inspect every lane, step,
                open clarification question, and revision side by side, and click any activity to jump directly to the
                interview quote that supports it.
              </p>
              <p className="mt-3">
                <a href="/" className="underline">Return to Senda overview</a>
              </p>
            </section>
          </noscript>
        </>
      )}
    </>
  );
}
