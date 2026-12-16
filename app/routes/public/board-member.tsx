import { data } from "react-router";

import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { emeritusBoard } from "~/content/board";
import type { Route } from "./+types/board-member";

export function loader({ params }: Route.LoaderArgs) {
  const member = emeritusBoard.find(({ slug }) => slug === params.slug);
  if (!member) throw data(null, { status: 404 });
  return { member };
}

export function meta({ loaderData }: Route.MetaArgs) {
  return [{ title: `Lume Network – ${loaderData?.member.name ?? "Page not found"}` }];
}

export default function BoardMember({ loaderData: { member } }: Route.ComponentProps) {
  return (
    <>
      <Masthead title={member.name} image={member.banner} />
      <div className="mx-auto mt-16 max-w-[62rem] px-6 md:px-12 sm:flex sm:items-start sm:justify-between">
        <div className="text-center sm:w-[32%]">
          <img
            src={member.photo}
            alt={member.name}
            width={500}
            height={500}
            className="mb-4 aspect-square w-[90%] max-w-[240px] rounded-full object-cover max-sm:mx-auto"
          />
          <p className="mt-6 text-sm text-ink-muted">{member.country}</p>
        </div>
        <div className="rich-text max-sm:mt-10 sm:w-[64%]">
          <h2>{member.name}</h2>
          {member.bio.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </div>
      <JoinCta />
    </>
  );
}
