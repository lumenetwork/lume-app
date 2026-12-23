
import { servicesContext } from "~/context";
import { applySuppressionEvent, parseSubscriptionChangePayload } from "~/lib/email-suppressions.server";
import { verifyWebhookBasicAuth } from "~/lib/postmark.server";
import type { Route } from "./+types/postmark-suppressions";

export function loader() {
  return new Response("Method not allowed", { status: 405 });
}

export async function action({ request, context }: Route.ActionArgs) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const services = context.get(servicesContext);
  const expectedAuth = services.settings.postmarkWebhookAuth;
  if (!expectedAuth) {
    return new Response("Webhook not configured", { status: 503 });
  }

  const authorized = await verifyWebhookBasicAuth(
    request.headers.get("Authorization"),
    expectedAuth,
  );
  if (!authorized) {
    return new Response("Unauthorized", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Postmark Webhook"' },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  const parsed = parseSubscriptionChangePayload(body);
  if (!parsed.ok) {
    return new Response(parsed.error, { status: 400 });
  }

  await applySuppressionEvent(services.db(), parsed.event);
  return Response.json({ ok: true });
}
