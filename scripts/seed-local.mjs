#!/usr/bin/env node
// Fills the local Supabase database from `npm run db:start` with sample members, an Admin, a
// pending applicant, an unclaimed archive record, an invite, desires and events, so every page of
// the app has something to show. Safe to run again: it adds only what's missing.
//
// It reads the local API and database addresses from `supabase status` and refuses any address
// that isn't this computer, so it can never write to the hosted database.

import { execSync } from "node:child_process";

import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

function localStatus() {
  let raw;
  try {
    // A fixed command, run through the shell so Windows finds npx.cmd.
    raw = execSync("npx supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("Local Supabase isn't running. Start it with `npm run db:start`.");
  }
  const status = JSON.parse(raw);
  for (const key of ["API_URL", "DB_URL"]) {
    const host = new URL(status[key]).hostname;
    if (!LOCAL_HOSTS.has(host)) throw new Error(`Refusing to seed: ${key} points at ${host}, not this computer.`);
  }
  return status;
}

// Fixed IDs, so a second run finds the rows the first one made.
const id = (n) => `5eed0000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const MEMBERS = [
  {
    email: "ada@example.org",
    firstName: "Ada",
    lastName: "Rivera",
    location: "London",
    countryCode: "GB",
    timeZone: "Europe/London",
    shortBio: "Developmental coach and Lume steward.",
    roles: ["admin"],
    answers: {
      practices_modalities: ["Developmental coaching", "Group facilitation"],
      theoretical_lineages: ["Constructive-Developmental / Kegan", "Sociocracy"],
      skills_offerings: ["1:1 coaching & mentoring", "Governance & sociocratic facilitation"],
      areas_to_collaborate: ["Research collaboration", "Co-hosting a Lume Salon"],
      growing_edge: "How groups hold disagreement without collapsing into consensus.",
    },
  },
  {
    email: "ben@example.org",
    firstName: "Ben",
    lastName: "Okafor",
    location: "New York",
    countryCode: "US",
    timeZone: "America/New_York",
    shortBio: "Leadership development in public health.",
    roles: ["circle_lead"],
    answers: {
      practices_modalities: ["Executive & leadership development", "Organizational transformation"],
      theoretical_lineages: ["Action Inquiry / Torbert", "Complexity / Cynefin"],
      skills_offerings: ["Salon & workshop hosting", "Curriculum & program design"],
      areas_to_collaborate: ["Practice & inquiry pods", "Peer supervision"],
      growing_edge: "Bringing developmental ideas to teams under real pressure.",
    },
  },
  {
    email: "chloe@example.org",
    firstName: "Chloé",
    lastName: "Martin",
    location: "Lyon",
    countryCode: "FR",
    timeZone: "Europe/Paris",
    shortBio: "Researcher in adult learning.",
    roles: [],
    answers: {
      practices_modalities: ["Research & academia", "Developmental assessment & scoring"],
      theoretical_lineages: ["Ego Development / Loevinger / Cook-Greuter / STAGES", "Adult Learning"],
      skills_offerings: ["Qualitative & developmental research", "Writing & editorial"],
      areas_to_collaborate: ["Co-writing & publishing", "Research collaboration"],
      growing_edge: "Scoring interviews across languages.",
    },
  },
  {
    email: "dev@example.org",
    firstName: "Dev",
    lastName: "Patel",
    location: "Bengaluru",
    countryCode: "IN",
    timeZone: "Asia/Kolkata",
    shortBio: "Somatic practitioner and facilitator.",
    roles: [],
    answers: {
      practices_modalities: ["Somatic & embodied practice", "Group facilitation"],
      theoretical_lineages: ["Integral"],
      skills_offerings: ["Community weaving"],
      areas_to_collaborate: ["Local or regional chapter", "Practice & inquiry pods"],
      growing_edge: "What the body knows before the mind catches up.",
    },
  },
  {
    email: "emi@example.org",
    firstName: "Emi",
    lastName: "Tanaka",
    location: "Wellington",
    countryCode: "NZ",
    timeZone: "Pacific/Auckland",
    shortBio: "Organizational consultant.",
    roles: [],
    answers: {
      practices_modalities: ["Organizational transformation"],
      theoretical_lineages: ["Lectica / Fischer", "Complexity / Cynefin"],
      skills_offerings: ["Curriculum & program design"],
      areas_to_collaborate: ["Co-hosting a Lume Salon"],
      growing_edge: "Designing roles that grow the people in them.",
    },
  },
];

const APPLICANT = {
  email: "frank@example.org",
  firstName: "Frank",
  lastName: "Osei",
  location: "Accra",
  countryCode: "GH",
  introduction: "I run leadership programs and would love to learn alongside others in the field.",
};

const ARCHIVED = { email: "gita@example.org", displayName: "Gita Sharma", legacyId: "seed-1" };
const INVITE_CODE = "LUMEDEV234";

const status = localStatus();
const admin = createClient(status.API_URL, status.SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const sql = postgres(status.DB_URL, { max: 1, onnotice: () => {} });

try {
  // Sign-in accounts go through Supabase Auth's admin API, so they're complete accounts that can
  // receive sign-in links. Everything else is plain SQL.
  const userIds = {};
  for (const person of [...MEMBERS, APPLICANT]) {
    const [existing] = await sql`select id from auth.users where email = ${person.email}`;
    if (existing) {
      userIds[person.email] = existing.id;
      continue;
    }
    const { data, error } = await admin.auth.admin.createUser({ email: person.email, email_confirm: true });
    if (error) throw new Error(`Creating ${person.email}: ${error.message}`);
    userIds[person.email] = data.user.id;
  }
  const uid = (email) => userIds[email];
  const adaId = uid("ada@example.org");

  await sql.begin(async (tx) => {
    for (const m of MEMBERS) {
      await tx`
        insert into public.profiles (
          id, email, first_name, last_name, display_name, short_bio, introduction, location,
          country_code, time_zone, status, activation_source, agreements_accepted_at,
          profile_completed_at, introduction_completed_at, onboarding_completed_at
        ) values (
          ${uid(m.email)}, ${m.email}, ${m.firstName}, ${m.lastName}, ${`${m.firstName} ${m.lastName}`},
          ${m.shortBio}, ${`Hello, I'm ${m.firstName}. ${m.answers.growing_edge}`}, ${m.location},
          ${m.countryCode}, ${m.timeZone}, 'active', 'admin_approved', now(), now(), now(), now()
        )
        on conflict (id) do nothing
      `;
      await tx`insert into public.member_preferences (profile_id) values (${uid(m.email)}) on conflict do nothing`;
      const [period] = await tx`select 1 from public.membership_periods where profile_id = ${uid(m.email)}`;
      if (!period) {
        await tx`
          insert into public.membership_periods (profile_id, ends_at, kind)
          values (${uid(m.email)}, now() + interval '1 year', 'complimentary_relaunch')
        `;
      }
      for (const role of m.roles) {
        const [granted] = await tx`
          insert into public.user_roles (profile_id, role_key, granted_by)
          values (${uid(m.email)}, ${role}, ${adaId})
          on conflict do nothing
          returning role_key
        `;
        if (granted) {
          await tx`
            insert into public.role_audit_log (profile_id, role_key, role_name, action, actor_id)
            select ${uid(m.email)}, key, name, 'granted', ${adaId} from public.roles where key = ${role}
          `;
        }
      }
      for (const [questionKey, answer] of Object.entries(m.answers)) {
        const [question] = await tx`select id, kind from public.survey_questions where question_key = ${questionKey}`;
        if (!question) continue;
        const selected = Array.isArray(answer) ? answer : [];
        const text = Array.isArray(answer) ? "" : answer;
        await tx`
          insert into public.profile_answers (profile_id, question_id, selected_values, text_value)
          values (${uid(m.email)}, ${question.id}, ${selected}::text[], ${text})
          on conflict do nothing
        `;
      }
    }

    await tx`
      insert into public.organizations (id, slug, name, website_url, description, created_by)
      values
        (${id(101)}, 'growth-edge-institute', 'Growth Edge Institute', 'https://example.org', 'Research and practice on adult development.', ${adaId}),
        (${id(102)}, 'developmental-coaching-collective', 'Developmental Coaching Collective', null, 'Coaches working from developmental frameworks.', ${uid("ben@example.org")})
      on conflict do nothing
    `;
    await tx`
      insert into public.profile_organizations (profile_id, organization_id, role_title)
      values
        (${adaId}, ${id(101)}, 'Fellow'),
        (${uid("chloe@example.org")}, ${id(101)}, 'Research lead'),
        (${uid("ben@example.org")}, ${id(102)}, 'Founder'),
        (${uid("emi@example.org")}, ${id(102)}, 'Member')
      on conflict do nothing
    `;

    const links = [
      ["ada@example.org", "ben@example.org", 3],
      ["ada@example.org", "chloe@example.org", 3],
      ["ben@example.org", "chloe@example.org", 2],
      ["chloe@example.org", "dev@example.org", 4],
      ["dev@example.org", "emi@example.org", 1],
      ["emi@example.org", "ada@example.org", 2],
    ];
    for (const [from, to, strength] of links) {
      await tx`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason)
        values (${uid(from)}, ${uid(to)}, ${strength}, 'Met at a Lume Gather')
        on conflict do nothing
      `;
    }

    // A pending applicant for Admins to review.
    await tx`
      insert into public.profiles (id, email, first_name, last_name, display_name, location, country_code, introduction, status, agreements_accepted_at)
      values (${uid(APPLICANT.email)}, ${APPLICANT.email}, ${APPLICANT.firstName}, ${APPLICANT.lastName},
              ${`${APPLICANT.firstName} ${APPLICANT.lastName}`}, ${APPLICANT.location}, ${APPLICANT.countryCode},
              ${APPLICANT.introduction}, 'pending', now())
      on conflict (id) do nothing
    `;
    await tx`
      insert into public.applications (profile_id, introduction, location, country_code)
      values (${uid(APPLICANT.email)}, ${APPLICANT.introduction}, ${APPLICANT.location}, ${APPLICANT.countryCode})
      on conflict do nothing
    `;

    // A member of the old platform who hasn't claimed their record yet, connected to Ben.
    await tx`
      insert into public.user_archive (id, legacy_source, legacy_id, email, first_name, last_name, display_name, location, country_code, legacy_joined_at)
      values (${id(201)}, 'lume_sql', ${ARCHIVED.legacyId}, ${ARCHIVED.email}, 'Gita', 'Sharma', ${ARCHIVED.displayName}, 'Toronto', 'CA', '2014-05-01')
      on conflict do nothing
    `;
    await tx`
      insert into public.connections (source_archive_id, target_profile_id, strength, reason, origin)
      values (${id(201)}, ${uid("ben@example.org")}, 3, 'Co-hosted a 2016 Gather session', 'sumapp')
      on conflict do nothing
    `;

    await tx`
      insert into public.invites (id, code, created_by, note, inviter_strength, expires_at)
      values (${id(301)}, ${INVITE_CODE}, ${adaId}, 'Come join us!', 3, now() + interval '30 days')
      on conflict do nothing
    `;

    await tx`
      insert into public.desires (id, author_id, title, body, category, color, pos_x, pos_y, status)
      values
        (${id(401)}, ${uid("ben@example.org")}, 'Salon on Immunity to Change', 'An evening working through our own competing commitments.', 'learning', 'yellow', 400, 300, 'scheduled'),
        (${id(402)}, ${uid("chloe@example.org")}, 'Reading group: In Over Our Heads', 'A chapter every two weeks.', 'learning', 'blue', 900, 420, 'open'),
        (${id(403)}, ${uid("dev@example.org")}, 'Embodied practice morning', 'Movement and reflection before a Gather day.', 'practice', 'green', 650, 750, 'open'),
        (${id(404)}, ${uid("emi@example.org")}, 'Peer supervision pod for consultants', 'Monthly, small and confidential.', 'support', 'purple', 1250, 300, 'open')
      on conflict do nothing
    `;
    for (const [desire, voter] of [
      [401, "ada@example.org"], [401, "chloe@example.org"], [402, "ada@example.org"],
      [402, "emi@example.org"], [403, "ben@example.org"], [404, "ada@example.org"],
    ]) {
      await tx`insert into public.desire_votes (desire_id, profile_id) values (${id(desire)}, ${uid(voter)}) on conflict do nothing`;
    }
    await tx`
      insert into public.desire_links (id, from_desire_id, to_desire_id, created_by)
      values (${id(451)}, ${id(401)}, ${id(402)}, ${adaId})
      on conflict do nothing
    `;
    await tx`
      insert into public.desire_comments (id, desire_id, author_id, body)
      values (${id(471)}, ${id(402)}, ${uid("ben@example.org")}, 'I''d join this, especially the later chapters.')
      on conflict do nothing
    `;

    await tx`
      insert into public.events (id, title, description, category, starts_at, duration_minutes, time_zone, location_kind, meeting_url, venue_text, host_id, origin_desire_ids)
      values
        (${id(501)}, 'Salon: Immunity to Change', 'Grew out of a desire on the wall.', 'salon',
         date_trunc('hour', now()) + interval '7 days', 90, 'America/New_York', 'online', 'https://example.org/meet/salon', null,
         ${uid("ben@example.org")}, array[${id(401)}]::uuid[]),
        (${id(502)}, 'Somatic practice workshop', 'Half a day of movement and reflection.', 'workshop',
         date_trunc('hour', now()) + interval '21 days', 180, 'Asia/Kolkata', 'in_person', null, 'Community hall, Bengaluru',
         ${uid("dev@example.org")}, '{}'),
        (${id(503)}, 'Welcome call for new members', 'A past event, for the calendar''s history.', 'social',
         date_trunc('hour', now()) - interval '14 days', 60, 'Europe/London', 'online', 'https://example.org/meet/welcome', null,
         ${adaId}, '{}')
      on conflict do nothing
    `;
    await tx`update public.desires set promoted_event_id = ${id(501)} where id = ${id(401)} and promoted_event_id is null`;
    await tx`insert into public.event_cohosts (event_id, profile_id) values (${id(501)}, ${adaId}) on conflict do nothing`;
    for (const [event, member] of [
      [501, "chloe@example.org"], [501, "emi@example.org"], [502, "ada@example.org"], [503, "ben@example.org"],
    ]) {
      await tx`insert into public.event_rsvps (event_id, profile_id) values (${id(event)}, ${uid(member)}) on conflict do nothing`;
    }
  });

  console.log(`Seeded the local database.

Sign in at http://localhost:5173/sign-in, then open the link from ${status.MAILPIT_URL}:
  ada@example.org     Admin
  ben@example.org     Circle Lead
  chloe@, dev@, emi@example.org   members
  frank@example.org   pending applicant
  gita@example.org    no account yet: signing in leads to claiming her archive record
Invite code: ${INVITE_CODE} (http://localhost:5173/join?invite=${INVITE_CODE})`);
} finally {
  await sql.end();
}
