import { Link } from "react-router";

import banner from "~/assets/images/banners/board.jpg";
import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { PageBody } from "~/components/page-body";
import { Reveal } from "~/components/reveal";
import { emeritusBoard } from "~/content/board";
import type { Route } from "./+types/board-members";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Meet the board" }];
}

export default function BoardMembers() {
  return (
    <>
      <Masthead title="Meet the board" image={banner} />
      <PageBody>
        <h2>Lume Network board members</h2>
        <p>
          Initial 2025 board members for the USA-based Lume are James Baker, Kim Frerichs, and Nate
          Mladenovic.
        </p>
        <h2>Emeritus board members as of early 2025</h2>
      </PageBody>

      <ul className="mx-auto mt-8 grid max-w-[62rem] px-6 md:px-12 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {emeritusBoard.map((member, index) => (
          <Reveal as="li" key={member.slug} index={Math.min(index, 5)}>
            <Link to={`/board-members/${member.slug}`} className="card h-full items-start">
              <img
                src={member.photo}
                alt=""
                width={96}
                height={96}
                loading="lazy"
                className="size-24 rounded-full object-cover"
              />
              <h3 className="mt-3 text-heading-3">{member.name}</h3>
              <span className="text-sm text-ink-muted">{member.country}</span>
              <span className="card-cta mt-auto pt-2">
                View profile <span className="card-cta-arrow" aria-hidden>→</span>
              </span>
            </Link>
          </Reveal>
        ))}
      </ul>

      <JoinCta />
    </>
  );
}
