import type { ContactMessage } from "~/lib/contact";
import type { Db } from "~/lib/db.server";
import { isoDay } from "~/lib/iso-day";
import type { PostmarkMessage, SendEmailResult } from "~/lib/postmark.server";

type Send = (message: Omit<PostmarkMessage, "from">) => Promise<SendEmailResult>;

/** The email the team gets for a contact-form message; replying answers the sender. */
export function contactEmail(contact: ContactMessage, to: string): Omit<PostmarkMessage, "from"> {
  const name = `${contact.firstName} ${contact.lastName}`;
  return {
    to,
    // Quoted, since a comma would end the address: "Ada Rivera, PhD".
    replyTo: `"${name.replace(/["\\]/g, "")}" <${contact.email}>`,
    subject: `Lume contact from ${name}`,
    textBody: [`Name: ${name}`, `Email: ${contact.email}`, contact.phone ? `Phone: ${contact.phone}` : null, "", contact.message]
      .filter((line) => line !== null)
      .join("\n"),
    stream: "outbound",
    tag: "contact-form",
  };
}

/**
 * Saves a contact-form message, then emails it to the team. A message that saved counts as
 * received even if the email fails, since the admin dashboard lists it either way, so the sender
 * isn't asked to send it again. Without a database (offline local development with email also
 * unconfigured), sending alone decides.
 */
export async function receiveContactMessage(
  sql: Db,
  send: Send,
  contact: ContactMessage,
  options: { to: string; requireSave: boolean },
): Promise<{ received: boolean; emailed: boolean }> {
  let id: string | null = null;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into public.contact_submissions (first_name, last_name, email, phone, message)
      values (${contact.firstName}, ${contact.lastName}, ${contact.email}, ${contact.phone}, ${contact.message})
      returning id
    `;
    id = row?.id ?? null;
  } catch (error) {
    if (options.requireSave) throw error;
  }

  const delivery = await send(contactEmail(contact, options.to));
  if (delivery.ok && id) {
    await sql`update public.contact_submissions set delivered_at = now() where id = ${id}`;
  }
  return { received: Boolean(id) || delivery.ok, emailed: delivery.ok };
}

export type ContactSubmission = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  date: string;
  emailed: boolean;
};

/** The newest contact-form messages, for the admin dashboard. */
export async function listRecentContactSubmissions(sql: Db, limit = 20): Promise<ContactSubmission[]> {
  const rows = await sql<(Omit<ContactSubmission, "date"> & { createdAt: Date })[]>`
    select id,
           first_name || ' ' || last_name as name,
           email,
           phone,
           message,
           delivered_at is not null as emailed,
           created_at as "createdAt"
    from public.contact_submissions
    order by created_at desc, id
    limit ${limit}
  `;
  return rows.map(({ createdAt, ...r }) => ({ ...r, date: isoDay(createdAt) }));
}
