/**
 * React Router's server entry for Cloudflare Workers, injecting the per-response CSP nonce
 * (`app/lib/security-headers.ts`) onto inline scripts emitted during SSR.
 */
import type { EntryContext, HandleErrorFunction, RouterContextProvider } from "react-router";
import { isRouteErrorResponse, ServerRouter } from "react-router";
import { isbot } from "isbot";
import { renderToReadableStream } from "react-dom/server";

import { type RequestServices, servicesContext } from "~/context";
import { describeError } from "~/lib/log-error";
import { applySecurityHeaders, createNonce } from "~/lib/security-headers";

function servicesOf(loadContext: RouterContextProvider): RequestServices | null {
  try {
    return loadContext.get(servicesContext);
  } catch {
    return null;
  }
}

/**
 * Logs each error React Router catches on the server, with its causes, as one event in Workers
 * Logs (and the dev server's terminal locally).
 */
export const handleError: HandleErrorFunction = (error, { request }) => {
  // React Router aborts requests the visitor left, such as a navigation they clicked away from.
  if (request.signal.aborted) return;
  const { pathname } = new URL(request.url);
  if (isRouteErrorResponse(error)) {
    console.warn({ status: error.status, method: request.method, path: pathname });
    return;
  }
  console.error({ method: request.method, path: pathname, error: describeError(error) });
};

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
        // Errors while the shell renders reject and reach handleError; these come later.
        if (shellRendered) {
          console.error({ path: new URL(request.url).pathname, error: describeError(error) });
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
