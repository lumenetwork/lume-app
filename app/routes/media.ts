import { servicesContext } from "~/context";
import { canViewMediaObject, MEDIA_KEY, MEDIA_TYPES, type MediaScope } from "~/lib/media";
import type { Route } from "./+types/media";

/**
 * Serves an uploaded file from R2 by its random key after enforcing `media_objects` scope ACLs.
 * Unknown keys and unauthorized objects both return 404 so private object existence is not leaked.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const match = MEDIA_KEY.exec(params.key);
  const kind = match && MEDIA_TYPES[match[1]!];
  if (!kind) return new Response("Not found", { status: 404 });

  const services = context.get(servicesContext);
  const [record] = await services.db()<
    { scope: MediaScope; scope_ref_id: string | null; filename: string }[]
  >`
    select scope, scope_ref_id, filename
    from public.media_objects
    where r2_key = ${params.key}
    limit 1
  `;
  if (!record) return new Response("Not found", { status: 404 });

  const principal = await services.access();
  if (!canViewMediaObject({ scope: record.scope, scopeRefId: record.scope_ref_id }, principal)) {
    return new Response("Not found", { status: 404 });
  }

  const object = await services.media.get(params.key);
  if (!object) return new Response("Not found", { status: 404 });

  const filename = (record.filename || object.customMetadata?.filename || params.key).replace(
    /["\\\r\n]/g,
    "",
  );
  const inline = kind.kind === "image" || kind.type === "application/pdf";

  return new Response(object.body, {
    headers: {
      "Content-Type": kind.type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      "Cache-Control":
        record.scope === "public" ? "public, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      ETag: object.httpEtag,
    },
  });
}
