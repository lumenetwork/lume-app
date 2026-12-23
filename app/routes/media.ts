import { servicesContext } from "~/context";
import { MEDIA_KEY, MEDIA_TYPES } from "~/lib/media";
import { findViewableMedia } from "~/lib/media.server";
import { notFound } from "~/lib/not-found";
import type { Route } from "./+types/media";

/** A filename in any script, as a header can carry it (RFC 8187). */
const encodeFilename = (name: string) =>
  encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * Serves an uploaded file from R2 by its random key after enforcing `media_objects` scope ACLs.
 * Unknown keys and unauthorized objects both return 404 so private object existence is not leaked.
 */
export async function loader({ params, context }: Route.LoaderArgs) {
  const match = MEDIA_KEY.exec(params.key);
  const kind = match && MEDIA_TYPES[match[1]!];
  if (!kind) return notFound();

  const services = context.get(servicesContext);
  const media = await findViewableMedia(services.db(), params.key, {
    access: await services.access(),
    email: services.viewer?.email ?? null,
  });
  if (!media) return notFound();

  const object = await services.media.get(params.key);
  if (!object) return notFound();

  const filename = encodeFilename(media.filename || params.key);
  const inline = kind.kind === "image" || kind.type === "application/pdf";

  return new Response(object.body, {
    headers: {
      "Content-Type": kind.type,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
      "Cache-Control":
        media.scope === "public" ? "public, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      ETag: object.httpEtag,
    },
  });
}
