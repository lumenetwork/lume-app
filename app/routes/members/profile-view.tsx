import { Link, useSearchParams } from "react-router";

import { countries } from "~/content/countries";
import { servicesContext } from "~/context";
import { loadMemberDesires } from "~/lib/desire-wall.server";
import { mediaUrl } from "~/lib/media";
import { getMemberProfileView } from "~/lib/profiles.server";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/profile-view";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

const COUNTRY_NAME = new Map(countries);

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Lume Network – ${loaderData?.member.displayName ?? "Member Profile"}` }];
}

export async function loader({ params, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const member = await getMemberProfileView(services.db(), params.profileId);
  if (!member) throw new Response("Not found", { status: 404 });
  const desires = await loadMemberDesires(services.db(), member.id);

  return {
    member,
    desires,
    isSelf: services.viewer?.userId === member.id,
  };
}

export default function MemberProfilePage({ loaderData }: Route.ComponentProps) {
  const { member, isSelf, desires } = loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get("tab");
  const tab = rawTab === "activity" || rawTab === "desires" ? rawTab : "about";
  const countryLabel = member.countryCode ? COUNTRY_NAME.get(member.countryCode) ?? member.countryCode : null;
  const initials = `${member.firstName[0] ?? ""}${member.lastName[0] ?? ""}`.toUpperCase() || member.displayName.slice(0, 2).toUpperCase();

  return (
    <div className="space-y-6">
      <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex flex-wrap items-start gap-5">
            {member.avatarR2Key ? (
              <img
                src={mediaUrl(member.avatarR2Key)}
                alt={member.displayName}
                className="h-24 w-24 rounded-full border border-[#e3e3e3] object-cover"
              />
            ) : (
              <div className="grid h-24 w-24 place-items-center rounded-full bg-brand/15 text-2xl font-bold text-brand-dark">
                {initials}
              </div>
            )}

            <div className="space-y-1.5">
              <h1 className="text-heading-1 font-medium text-brand-dark">{member.displayName}</h1>
              {member.shortBio && <p className="max-w-2xl text-ink">{member.shortBio}</p>}
              <p className="text-sm text-muted">
                {[member.location, countryLabel, member.timeZone].filter(Boolean).join(" · ")}
              </p>

              {member.affiliations.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {member.affiliations.map((aff) => (
                    <span
                      key={aff.organizationId}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce3de] bg-[#f7faf8] px-3 py-1 text-xs text-brand-dark"
                    >
                      <strong>{aff.name}</strong>
                      {aff.roleTitle && <span className="text-muted">· {aff.roleTitle}</span>}
                    </span>
                  ))}
                </div>
              )}

              {(member.email || member.contactLinks.length > 0) && (
                <div className="flex flex-wrap items-center gap-4 pt-2 text-sm">
                  {member.email && (
                    <a href={`mailto:${member.email}`} className="font-medium text-brand hover:underline">
                      {member.email}
                    </a>
                  )}
                  {member.contactLinks.map((link, idx) => (
                    <a
                      key={idx}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="text-brand hover:underline"
                    >
                      {link.label}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSelf ? (
              <Link to="/settings/profile" className="btn no-underline">
                Edit profile
              </Link>
            ) : (
              <Link
                to={`/directory?selected=${encodeURIComponent(member.id)}`}
                className="rounded border border-[#ccc] px-3 py-2 text-sm text-ink no-underline hover:border-brand"
              >
                Open in Directory
              </Link>
            )}
          </div>
        </div>
      </section>

      <div role="tablist" aria-label="Profile sections" className="flex gap-2 border-b border-[#e3e3e3]">
        {(
          [
            { id: "about", label: "About" },
            { id: "activity", label: "Circles & Activity" },
            { id: "desires", label: "Desires / Wishes" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              if (item.id === "about") next.delete("tab");
              else next.set("tab", item.id);
              setSearchParams(next, { replace: true });
            }}
            className={`cursor-pointer border-b-2 px-4 py-2.5 text-sm font-medium ${
              tab === item.id
                ? "border-brand text-brand-dark"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "about" && (
        <div className="space-y-6">
          {member.introduction && (
            <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
              <h2 className="text-heading-3 font-medium text-brand-dark">Introduction</h2>
              <p className="mt-2 whitespace-pre-line text-ink">{member.introduction}</p>
            </section>
          )}

          {member.surveySections.map((section) => (
            <section
              key={section.questionId}
              className="rounded-md border border-[#e3e3e3] bg-white p-6"
            >
              <h2 className="text-heading-3 font-medium text-brand-dark">{section.label}</h2>
              {section.selectedValues.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {section.selectedValues.map((val) => (
                    <span
                      key={val}
                      className="rounded-full bg-brand/10 px-3 py-1 text-xs font-medium text-brand-dark"
                    >
                      {val}
                    </span>
                  ))}
                </div>
              )}
              {section.otherText && (
                <p className="mt-2 text-sm text-ink">
                  <strong>Other:</strong> {section.otherText}
                </p>
              )}
              {section.textValue && (
                <p className="mt-2 whitespace-pre-line text-ink">{section.textValue}</p>
              )}
            </section>
          ))}

          {!member.introduction && member.surveySections.length === 0 && (
            <section className="rounded-md border border-[#e3e3e3] bg-white p-6 text-sm text-muted">
              No additional profile details shared yet.
            </section>
          )}
        </div>
      )}

      {tab === "activity" && (
        <section className="space-y-4 rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">Circles &amp; Activity</h2>
          <p className="text-sm text-muted">
            Participant in the Lume Network General Circle.
          </p>

          {!member.showActivity ? (
            <p className="text-sm text-muted">
              This member has chosen to keep recent activity private.
            </p>
          ) : member.activityItems.length === 0 ? (
            <p className="text-sm text-muted">No recent forum posts or shared resources recorded.</p>
          ) : (
            <ul className="divide-y divide-[#eee]">
              {member.activityItems.map((item) => (
                <li key={item.id} className="py-3">
                  <p className="text-xs font-bold uppercase text-brand">
                    {item.kind === "forum_post" ? "Forum post" : "Shared resource"} ·{" "}
                    {item.occurredAt.toISOString().slice(0, 10)}
                  </p>
                  <p className="mt-1 font-medium text-ink">{item.title}</p>
                  {item.excerpt && <p className="mt-1 text-sm text-muted">{item.excerpt}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "desires" && (
        <section className="rounded-md border border-[#e3e3e3] bg-white p-6">
          <h2 className="text-heading-3 font-medium text-brand-dark">Desires / Wishes</h2>
          {desires.length ? (
            <ul className="mt-3 divide-y divide-[#eee]">
              {desires.map((d) => (
                <li key={d.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                  <Link to={`/desires?desire=${d.id}`}>{d.title}</Link>
                  <span className="shrink-0 text-muted">
                    +{d.votes}
                    {d.status === "scheduled" && " · Salon scheduled"}
                    {d.status === "circle_formed" && " · Circle formed"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">
              {member.firstName || member.displayName} hasn't posted to the <Link to="/desires">Desire Wall</Link> yet.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
