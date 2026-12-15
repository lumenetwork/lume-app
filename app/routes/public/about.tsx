import banner from "~/assets/images/banners/about.jpg";
import { JoinCta } from "~/components/join-cta";
import { Masthead } from "~/components/masthead";
import { PageBody } from "~/components/page-body";
import type { Route } from "./+types/about";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – About" }];
}

export default function About() {
  return (
    <>
      <Masthead title="About" image={banner} />
      <PageBody>
        <h2>A global forum for members to converse, learn, share, discuss, ponder and wonder.</h2>
        <p>
          We are diverse in many ways but grounded by our deep interest in adult development. Some of us
          are researching and writing. Some of us are having insights with clients, during workshops, or
          as we sit on airplanes. Many of us are so busy doing the work and we wish we had more time to
          reflect on it. Many of us feel more alone in the enterprise than we’d like to, and crave
          conversations with others in the field. We know there are enough of us out there, working away
          at our practice and deepening our understanding of the key theories that are most important to
          us, to make a real difference in the world. We believe our individual impact will be
          increased—geometrically perhaps—when we spent more time together sharing our perspectives,
          theories, practices, and insights.
        </p>
        <p>
          Lume members bring diverse opinions, practices, and perspectives; thinking and learning
          together, supporting each of us on our own growing edges, to learn more about how to be better
          company for the growth of our clients.
        </p>
        <p>
          Through Lume we collectively build theory, collaborate on research and writing, create and
          share practices, perspectives, theories, and insights on adult development. These
          collaborations support Lume members to make a real difference in the world; working with
          clients, supporting and inspiring individuals and organizations to grow or transform.
        </p>
        <h2>Membership includes members with opportunities to:</h2>
        <ul>
          <li>Participate in monthly calls hosted by members</li>
          <li>Converse with members in our forum</li>
          <li>
            Create or join local chapters – an opportunity for members in the same part of the world to
            connect in person
          </li>
          <li>
            Create or join practice groups to explore specific areas of interest and to provide a place
            for learning
          </li>
          <li>Participate in research, so we keep up to date with what’s happening in the adult development field</li>
          <li>Share resources</li>
          <li>
            Gather in person about every 18 months for a mostly open-space conference. Since 2012 we have
            gathered in Sydney, Cambridge, Wellington, San Diego, Melbourne, Baltimore, online (twice), and
            Seattle.
          </li>
        </ul>
        <p>
          We welcome members who value holding their expertise lightly, connecting with an open mind –
          above all we value curiosity, inquiry and respect, along with a commitment to keep Lume a
          welcoming and safe environment for personal growth and practice.
        </p>
        <p>
          Lume (then known as Growth Edge Network) became a New Zealand registered charity in 2014. In
          2025, Lume converted to a United States entity, and is currently applying for 501(c)(3) –
          509(a)(2) status.
        </p>
        <h4>
          Lume is an evolving community, shaped by its members. In this video, the founders describe their
          ‘founding impulse’ – the initial reason they started the community.
        </h4>
        <iframe
          src="https://www.youtube-nocookie.com/embed/c9IunkwZtwo"
          title="Lume's founders on its founding impulse"
          loading="lazy"
          allow="encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          // At most the video's own 640px width, centred, as the old site showed it.
          className="mx-auto mt-4 aspect-video w-full max-w-[640px]"
        />
      </PageBody>
      <JoinCta />
    </>
  );
}
