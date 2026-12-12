import { createFileRoute, Outlet } from "@tanstack/react-router";
export const Route = createFileRoute("/app")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, follow" }, { property: "og:url", content: "https://senda.hanifcarroll.com/app" }] }),
  component: () => <Outlet />,
});
