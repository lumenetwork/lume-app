import { isRouteErrorResponse, Outlet } from "react-router";

import { SiteFooter } from "~/components/site-footer";
import { SiteHeader, type HeaderAccountState } from "~/components/site-header";
import { StaleErrorNotice } from "~/components/stale-error-notice";
import { useStaleErrorPage } from "~/components/use-stale-tab";
import { servicesContext } from "~/context";
import type { Route } from "./+types/layout";

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  const accountState: HeaderAccountState =
    access.status === "active"
      ? "active"
      : services.viewer
        ? "signed_in"
        : "signed_out";
  return { accountState };
}

export default function PublicLayout({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <SiteHeader accountState={loaderData.accountState} />
      <main className="min-h-[85vh]">
        <Outlet />
      </main>
      <SiteFooter />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const { stale, reloading } = useStaleErrorPage();
  return (
    <>
      <SiteHeader accountState="signed_out" />
      <main className="rich-text container-site min-h-[85vh] pt-16">
        <h2>{notFound ? "Page not found" : "Something went wrong"}</h2>
        <p>{notFound ? "There's no page at this address." : "Please try again in a moment."}</p>
        <StaleErrorNotice stale={stale} reloading={reloading} />
      </main>
      <SiteFooter />
    </>
  );
}
