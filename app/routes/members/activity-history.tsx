import { Link, redirect } from "react-router";

import { servicesContext } from "~/context";
import { getActivityHistory } from "~/lib/activity-history.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/activity-history";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Your History" }];
}

export async function loader({ context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const history = await getActivityHistory(services.db(), services.viewer!.userId);
  // Only members who claimed an archive record have a history from before the relaunch.
  if (!history) throw redirect("/dashboard");
  return history;
}

function Section({ title, empty, children }: { title: string; empty: boolean; children: React.ReactNode }) {
  if (empty) return null;
  return (
    <section className="bg-surface-alt p-6">
      <h2 className="text-heading-3">{title}</h2>
      <ul className="mt-4 divide-y divide-border-subtle">{children}</ul>
    </section>
  );
}

export default function ActivityHistory({ loaderData }: Route.ComponentProps) {
  const { summary, threads, posts, events, resources, connections } = loaderData;
  const nothing = !threads.length && !posts.length && !events.length && !resources.length && !connections.length;

  return (
    <div className="space-y-8">
      <section className="bg-surface-alt p-8">
        <h1 className="text-heading-1">Your history</h1>
        <p className="mt-2 text-ink">
          What you did in Lume before the relaunch, now attached to your profile.
          {summary.firstJoined ? ` You first joined in ${summary.firstJoined}.` : ""}
        </p>
        <p className="mt-4">
          <Link to="/dashboard">Back to your dashboard</Link>
        </p>
      </section>

      {nothing && (
        <section className="bg-surface-alt p-6">
          <p className="text-sm text-ink">We didn&rsquo;t find posts, events or connections to bring over.</p>
        </section>
      )}

      <Section title="Connections" empty={!connections.length}>
        {connections.map((c) => (
          <li key={c.id} className="py-2 text-sm text-ink">
            {c.name}
          </li>
        ))}
      </Section>

      <Section title="Discussions you started" empty={!threads.length}>
        {threads.map((t) => (
          <li key={t.id} className="py-3 text-sm">
            <p className="font-medium text-ink">{t.title}</p>
            <p className="text-ink-muted">{[t.category, t.date].filter(Boolean).join(" · ")}</p>
          </li>
        ))}
      </Section>

      <Section title="Forum posts" empty={!posts.length}>
        {posts.map((p) => (
          <li key={p.id} className="py-3 text-sm">
            <p className="text-ink-muted">
              In <span className="font-medium text-ink">{p.threadTitle}</span>
              {p.date ? ` · ${p.date}` : ""}
            </p>
            <p className="mt-1 text-ink">{p.excerpt}</p>
          </li>
        ))}
      </Section>

      <Section title="Events you hosted" empty={!events.length}>
        {events.map((e) => (
          <li key={e.id} className="py-3 text-sm">
            <p className="font-medium text-ink">{e.title}</p>
            <p className="text-ink-muted">{e.date}</p>
          </li>
        ))}
      </Section>

      <Section title="Resources you shared" empty={!resources.length}>
        {resources.map((r) => (
          <li key={r.id} className="py-3 text-sm">
            <p className="font-medium text-ink">
              {r.url ? (
                <a href={r.url} className="link" target="_blank" rel="noopener noreferrer">
                  {r.title}
                </a>
              ) : (
                r.title
              )}
            </p>
            <p className="text-ink-muted">{[r.kind, r.date].filter(Boolean).join(" · ")}</p>
          </li>
        ))}
      </Section>
    </div>
  );
}
