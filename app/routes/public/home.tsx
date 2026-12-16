import { Link } from "react-router";

import { HeroShapes, ShapeMark } from "~/components/brand-shapes";
import { JoinCta } from "~/components/join-cta";
import { Reveal } from "~/components/reveal";
import { SectionHeading } from "~/components/section-heading";
import { VideoLightbox } from "~/components/video-lightbox";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network" }];
}

const programmes = [
  {
    title: "Converse",
    meta: "Monthly calls",
    mark: "arch",
    text: "We hold monthly calls hosted by members on a broad range of adult development topics.",
  },
  {
    title: "Share",
    meta: "Ongoing",
    mark: "bowl",
    text: "Together we build theory, collaborate on research and writing, and create and share practices, perspectives and insights on adult development.",
  },
  {
    title: "Gather",
    meta: "Every 18 months",
    mark: "disc",
    text: "We gather in person for a rich, immersive exploration of adult development. We network, hug old friends and make new connections as we explore our own growth edges.",
  },
] as const;

export default function Home() {
  return (
    <>
      <section className="container-site grid items-center gap-12 py-16 md:grid-cols-[7fr_5fr] md:py-24">
        <div>
          <h1 className="text-display">
            An international collective for people with a deep interest in adult development
          </h1>
          <p className="mt-6 max-w-[36rem] text-body-lg text-ink-muted">
            Practitioners, researchers and the curious, in more than a dozen countries, thinking and
            learning together about how adults grow.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <Link to="/apply-to-join" className="btn">
              Join us
            </Link>
            <Link to="/about" className="btn btn-secondary">
              About Lume
            </Link>
          </div>
        </div>
        <HeroShapes className="mx-auto w-full max-w-[420px] max-md:max-w-[280px]" />
      </section>

      <section aria-labelledby="who-we-are" className="container-site mt-8">
        <Reveal>
          <SectionHeading id="who-we-are" title="Who we are" />
        </Reveal>
        <div className="grid gap-12 md:grid-cols-2">
          <Reveal index={1}>
            <VideoLightbox videoId="pQpybfAzmM4" title="Adult Development Map" />
          </Reveal>
          <Reveal index={2} className="max-w-[42rem] space-y-6">
            <p>
              The Lume Network is a space for people who have a deep interest in adult development, and
              who crave conversations with others who are curious about the way adults grow and change
              over time—and how to support that growth. We think and learn together about how to best
              support transformational change, with individuals and in all kinds of organizations, all
              over the world. We believe that the world is ever increasing in complexity, and deepening
              our understanding of the theory and practice of supporting increasing self-complexity
              might just help make the world a better place.
            </p>
            <p>
              Founded in 2011 by Jennifer Garvey Berger, Carolyn Coughlin and Keith Johnston, the
              thinking behind Lume is that there are lots of us, all over the world, who are supporting
              people to grow or transform in some way. We’re using some adult development principles
              along with some other psychological or change principles; we’re putting together
              different pieces of different theories and different approaches from our different
              experiences. What we wanted was a place where people could share their curiosity and
              questions as well as their expertise, where we could build ideas together, and where we
              would deepen our experience, our capacities and our possibilities as we deepened our
              relationships.
            </p>
            <p>
              In 2025, after 14 years, leadership was passed on and Lume converted to a United States
              entity, where it is currently applying for 501(c)(3) – 509(a)(2) status. Today we are over
              150 practitioners, researchers, and enthusiasts of adult development living in over a
              dozen countries, growing both ourselves and the field with inquiries on the advancing edge
              of theory and application, in a volatile world urgently in need of expanded perspectival
              capacity.
            </p>
          </Reveal>
        </div>
      </section>

      <section aria-labelledby="what-we-do" className="container-site mt-16">
        <Reveal>
          <SectionHeading id="what-we-do" title="What we do" />
        </Reveal>
        <ul className="grid gap-6 md:grid-cols-3">
          {programmes.map(({ title, meta, mark, text }, index) => (
            <Reveal as="li" key={title} index={index + 1} className="card h-full">
              <ShapeMark kind={mark} />
              <span className="mt-3 text-sm text-ink-muted">{meta}</span>
              <h3 className="text-heading-3">{title}</h3>
              <p>{text}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      <JoinCta />
    </>
  );
}
