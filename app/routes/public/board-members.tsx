import { Link } from "react-router";

import banner from "~/assets/images/banners/board.jpg";
import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { PageBody } from "~/components/page-body";
import { emeritusBoard } from "~/content/board";
import type { Route } from "./+types/board-members";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Board Members" }];
}

const cardFace = "rounded-[10px] p-[30px] shadow-[0_3px_10px_0_rgb(0_0_0/0.16)] md:absolute md:inset-0 md:backface-hidden";

export default function BoardMembers() {
  return (
    <>
      <Masthead title="Board Members" image={banner} />
      <PageBody>
        <h2>Lume Network board members</h2>
        <p>
          Initial 2025 board members for the USA-based Lume are James Baker, Kim Frerichs, and Nate
          Mladenovic.
        </p>
        <h2>Emeritus board members as of early 2025</h2>
      </PageBody>

      <ul className="container-narrow my-[55px] grid grid-cols-[repeat(auto-fill,250px)] justify-center gap-5 md:grid-cols-[repeat(2,40%)] md:gap-y-6 lg:grid-cols-3">
        {emeritusBoard.map((member) => (
          // On wider screens a card flips over on hover or focus to show its link.
          <li key={member.slug} className="group text-center md:h-[380px] md:perspective-[1000px]">
            <Link
              to={`/board-members/${member.slug}`}
              className="relative block text-ink no-underline hover:text-ink hover:no-underline md:size-full md:transition-transform md:duration-[450ms] md:transform-3d md:group-hover:rotate-y-180 md:group-focus-within:rotate-y-180 motion-reduce:transition-none"
            >
              <div className={`${cardFace} bg-white`}>
                <img
                  src={member.photo}
                  alt=""
                  width={150}
                  height={150}
                  loading="lazy"
                  className="mx-auto mb-6 rounded-full"
                />
                <h3 className="text-[21px] font-bold text-brand-dark">{member.name}</h3>
                <p className="mt-10">{member.country}</p>
              </div>
              <div className={`${cardFace} hidden items-center justify-center bg-brand md:flex md:rotate-y-180`}>
                <span className="btn bg-transparent! border border-white">View profile</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <JoinCta />
    </>
  );
}
