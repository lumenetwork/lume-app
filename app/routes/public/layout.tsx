import { isRouteErrorResponse, Outlet } from "react-router";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader } from "~/components/site-header";
import type { Route } from "./+types/layout";

export default function PublicLayout() {
  return (
    <>
      <SiteHeader />
      <main className="min-h-[85vh]">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <>
      <SiteHeader />
      <main className="rich-text container-site min-h-[85vh] pt-16">
        <h2>{notFound ? "Page not found" : "Something went wrong"}</h2>
        <p>{notFound ? "There's no page at this address." : "Please try again in a moment."}</p>
      </main>
      <SiteFooter />
    </>
  );
}
