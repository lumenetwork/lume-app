import { formatUpdateDate, networkUpdates } from "~/lib/network-updates";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/network-updates";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Updates" }];
}

export default function NetworkUpdates() {
  return (
    <div className="space-y-8">
      <h1 className="text-heading-1">Updates</h1>

      {networkUpdates.map((update) => (
        <article key={update.youtubeId} className="panel space-y-4 p-6">
          <header>
            <time dateTime={update.date} className="text-sm text-ink-muted">
              {formatUpdateDate(update.date)}
            </time>
            <h2 className="mt-1 text-heading-2">{update.title}</h2>
          </header>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${update.youtubeId}`}
            title={update.title}
            loading="lazy"
            allow="encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="aspect-video w-full max-w-[42rem]"
          />
          {update.paragraphs.map((text) => (
            <p key={text} className="max-w-[42rem] text-ink">
              {text}
            </p>
          ))}
        </article>
      ))}
    </div>
  );
}
