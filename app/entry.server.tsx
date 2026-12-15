/**
 * React Router's server entry for Cloudflare Workers, injecting the per-response CSP nonce
 * (`app/lib/security-headers.ts`) onto inline scripts emitted during SSR.
 */
import type { EntryContext, RouterContextProvider } from "react-router";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";

import { type RequestServices, servicesContext } from "~/context";
import { applySecurityHeaders, createNonce } from "~/lib/security-headers";

function servicesOf(loadContext: RouterContextProvider): RequestServices | null {
  try {
    return loadContext.get(servicesContext);
  } catch {
    return null;
  }
}

export const streamTimeout = 5_000;

export default async function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  loadContext: RouterContextProvider,
) {
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, {
      status: responseStatusCode,
      headers: responseHeaders,
    });
  }

  const services = servicesOf(loadContext);
  const nonce = services?.nonce ?? createNonce();
  if (!services) {
    applySecurityHeaders(responseHeaders, { nonce, csp: !import.meta.env.DEV });
  }

  let shellRendered = false;
  const userAgent = request.headers.get("user-agent");

  const body = await renderToReadableStream(
    <ServerRouter context={routerContext} url={request.url} nonce={nonce} />,
    {
      nonce,
      signal: AbortSignal.timeout(streamTimeout + 1000),
      onError(error: unknown) {
        responseStatusCode = 500;
        if (shellRendered) {
          console.error(error);
        }
      },
    },
  );
  shellRendered = true;

  if ((userAgent && isbot(userAgent)) || routerContext.isSpaMode) {
    await body.allReady;
  }

  responseHeaders.set("Content-Type", "text/html");
  return new Response(body, {
    headers: responseHeaders,
    status: responseStatusCode,
  });
}
