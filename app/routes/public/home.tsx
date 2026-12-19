import converseImage from "~/assets/images/activity-converse.png";
import gatherImage from "~/assets/images/activity-gather.png";
import shareImage from "~/assets/images/activity-share.png";
import introImage from "~/assets/images/home-intro.png";
import { JoinCta } from "~/components/join-cta";
import { VideoLightbox } from "~/components/video-lightbox";
import type { Route } from "./+types/home";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network" }];
}

const activities = [
  {
    title: "Converse",
    image: converseImage,
    text: "We hold monthly calls hosted by members on a broad range of adult development topics",
  },
  {
    title: "Share",
    image: shareImage,
    text: "Through Lume we collectively build theory, collaborate on research and writing, create and share practices, perspectives, theories, and insights on adult development",
  },
  {
    title: "Gather",
    image: gatherImage,
    text: "Every 18-months we Gather in person for a rich immersive exploration of adult development. We network, hug old friends and make new connections as we explore our own growth edges",
  },
];

export default function Home() {
  return (
    <>
      <section
        className="mb-[110px] bg-[image:var(--intro-image)] bg-size-[100%_auto] bg-position-[100%_150px] bg-no-repeat md:bg-size-[60%_auto] md:bg-right-top"
        style={{ "--intro-image": `url(${introImage})` } as React.CSSProperties}
      >
        <div className="container-site">
          <h1 className="px-[5vw] pt-[calc(11vw-0.4em)] pb-[70vw] text-center text-display font-bold text-brand md:w-[45%] md:px-0 md:pt-[calc(8vw-0.4em)] md:pb-[23vw] md:text-left">
            <span className="block">for Adult Development</span>
            <span className="mt-[0.6em] block">for humanity</span>
            <span className="mt-[0.6em] block">evolving on January 20</span>
          </h1>
          <div className="md:flex md:items-start md:justify-between">
            <div className="mb-9 md:mb-0 md:w-[45%]">
              <VideoLightbox videoId="pQpybfAzmM4" title="Adult Development Map" />
            </div>
            <div className="space-y-7 md:w-1/2 md:pt-[8vw]">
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
            </div>
          </div>
        </div>
      </section>

      <JoinCta />

      <section className="mt-[55px] pt-[137.5px] pb-[82.5px]">
        <ul className="container-site grid gap-y-24 md:grid-cols-3">
          {activities.map(({ title, image, text }) => (
            <li key={title} className="relative pt-10 pl-[100px]">
              <img src={image} alt="" className="absolute top-[-86px] left-[-100px]" />
              <div className="relative pr-6 pb-6">
                <h3 className="text-heading-3 font-medium text-brand-dark">{title}</h3>
                <p className="mt-4">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
