import carolynBanner from "~/assets/images/banners/profile-carolyn-coughlin.jpg";
import dianaBanner from "~/assets/images/banners/profile-diana-manks.jpg";
import jimBanner from "~/assets/images/banners/profile-jim-wicks.jpg";
import keithBanner from "~/assets/images/banners/profile-keith-johnston.jpg";
import naryanBanner from "~/assets/images/banners/profile-naryan-wong.png";
import sharedBanner from "~/assets/images/banners/profile-shared.jpg";
import carolynPhoto from "~/assets/images/board/carolyn-coughlin.jpg";
import denisePhoto from "~/assets/images/board/denise-vaneck-mcclennen.jpg";
import dianaPhoto from "~/assets/images/board/diana-manks.jpg";
import jimPhoto from "~/assets/images/board/jim-wicks.jpg";
import keithPhoto from "~/assets/images/board/keith-johnston.jpg";
import naryanPhoto from "~/assets/images/board/naryan-wong.jpg";
import susanPhoto from "~/assets/images/board/susan-burggraf.jpg";

export type BoardMember = {
  slug: string;
  name: string;
  country: string;
  photo: string;
  /** The profile page's banner. */
  banner: string;
  bio: string[];
};

/** Emeritus board members, in the order the Meet the Board page lists them. */
export const emeritusBoard: BoardMember[] = [
  {
    slug: "carolyn-coughlin",
    name: "Carolyn Coughlin",
    country: "USA",
    photo: carolynPhoto,
    banner: carolynBanner,
    bio: [
      "Carolyn is one of the three LUME founding members, and as such is a permanent member of our Board, and our current Chair.",
      "She was introduced to the idea of adult development about 15 years ago shortly after leaving her career as a management consultant, and it was love at first sight. She is passionate about supporting people, through adult development not only to grow into their biggest selves, but also to live as fully as they can. Carolyn has a deep interest in and training in somatics, and is passionate about supporting women.",
    ],
  },
  {
    slug: "keith-johnston",
    name: "Keith Johnston",
    country: "New Zealand",
    photo: keithPhoto,
    banner: keithBanner,
    bio: [
      "Keith is one of the three LUME founding members, and as such is a permanent member of our Board.",
      "Keith is fascinated by people, organizations, leaders, and the worlds around them. He is challenged by how much we will need to change to live well with seven to nine billion other people clustered together on a small planet, and how those changes will stretch all of our capabilities as leaders.",
      "He is a thinker, theorist, blogger, voracious reader, and a superb facilitator.",
    ],
  },
  {
    slug: "jim-wicks",
    name: "Jim Wicks",
    country: "Ireland",
    photo: jimPhoto,
    banner: jimBanner,
    bio: [
      "Jim has the honour of being the first member to join LUME and works closely with the founders. Jim is a permanent Board member and is relied on to ensure we meet our legal and fiscal responsibilities.",
      "Jim’s passion is creating the contexts where people can thrive, whether that is as a leader, facilitator, coach or parent – he takes great joy in seeing the success of others. It is important to Jim that he and others have the opportunity to learn and grow and that those opportunities are as widely available as possible.",
    ],
  },
  {
    slug: "diana-manks",
    name: "Diana Manks",
    country: "New Zealand",
    photo: dianaPhoto,
    banner: dianaBanner,
    bio: ["Diana is the secretary to the LUME Board. She manages our Charity requirements and finances."],
  },
  {
    slug: "naryan-wong",
    name: "Naryan Wong",
    country: "Canada",
    photo: naryanPhoto,
    banner: naryanBanner,
    bio: [
      "Naryan is currently working at the intersection of adult development and community – exploring practical ways of creating deliberately developmental communities. He currently has two ‘labs’ for this exploration: creating a decentralized sense-making community within a 50k person corporation, and building a ‘meta-network’ of groups each working on various facets of development. His exploration over the past 5 years has brought him to appreciate the perspectives of the Rationality community, Authentic Relating, Effective Altruism, Metamodernism, meditation, psychedelics, complexity and more.",
      "Naryan is excited to continue learning from others in the adult development world, and to strengthen the emerging network of groups working for the good of humanity. What is possible for us when we combine our wisdoms, and act together to create a better world?",
    ],
  },
  {
    slug: "denise-vaneck-mcclennen",
    name: "Denise (VanEck) McClennen",
    country: "USA",
    photo: denisePhoto,
    banner: sharedBanner,
    bio: [
      "Denise is the owner of Thought Design Learning Studio in Rockford, Michigan in the US, which began in 2013 as an experiment in the design of learning experiences for adults.",
      "Denise integrates her interest in adult development, applied neuroscience and organizational psychology into her practices as teacher, facilitator and coach.",
      "She is the designer of Failure Laboratory workshops and specializes in helping people leverage failure as a tool for development.",
      "Denise’s brood includes her husband Jack, five adult kids and seven grandkids.",
    ],
  },
  {
    slug: "susan-burggraf",
    name: "Susan Burggraf",
    country: "USA",
    photo: susanPhoto,
    banner: sharedBanner,
    bio: [],
  },
];
