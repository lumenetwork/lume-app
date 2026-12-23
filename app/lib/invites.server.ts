import { parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";

import { approvePendingApplication } from "~/lib/applications.server";
import type { Db } from "~/lib/db.server";
import {
  deriveInviteStatus,
  generateInviteCode,
  INVITE_LIFETIME_DAYS,
  MAX_ACTIVE_INVITES_PER_USER,
  normalizeInviteCode,
  type InviteStatus,
} from "~/lib/invites";
import { memberName } from "~/lib/member-name.server";
import { grantMembership } from "~/lib/membership.server";
import { fullName } from "~/lib/names";

const INVITE_COOKIE_NAME = "lume_invite";

export function readInviteCookie(request: Request): string | null {
  const cookies = parseCookieHeader(request.headers.get("Cookie") ?? "");
  const entry = cookies.find((c) => c.name === INVITE_COOKIE_NAME);
  return normalizeInviteCode(entry?.value);
}

export function serializeInviteCookie(code: string, requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === "https:";
  return serializeCookieHeader(INVITE_COOKIE_NAME, code, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 30,
    secure: isHttps,
  });
}

export function clearInviteCookie(requestUrl: string): string {
  const isHttps = new URL(requestUrl).protocol === "https:";
  return serializeCookieHeader(INVITE_COOKIE_NAME, "", {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    maxAge: 0,
    secure: isHttps,
  });
}

export type ActiveInviteInfo = {
  id: string;
  code: string;
  note: string;
  inviterId: string;
  inviterName: string;
  inviterStrength: number | null;
  expiresAt: Date;
};

/** Whether invite `i` can still be used, in SQL: nobody has yet, it isn't revoked or expired, and its sender is still a member. */
const isOpen = (sql: Db) => sql`(
  i.redeemed_at is null and i.revoked_at is null and i.expires_at > now()
  and exists(select 1 from public.profiles sender where sender.id = i.created_by and sender.status = 'active')
)`;

/** The invite with this code, if it can still be used. */
export async function getValidInviteByCode(
  sql: Db,
  rawCode: unknown,
): Promise<ActiveInviteInfo | null> {
  const code = normalizeInviteCode(rawCode);
  if (!code) return null;

  const [row] = await sql<ActiveInviteInfo[]>`
    select i.id,
           i.code,
           i.note,
           i.created_by as "inviterId",
           ${memberName(sql)} as "inviterName",
           i.inviter_strength as "inviterStrength",
           i.expires_at as "expiresAt"
    from public.invites i
    join public.profiles p on p.id = i.created_by
    where i.code = ${code} and ${isOpen(sql)}
  `;

  return row ?? null;
}

export async function createInvite(
  sql: Db,
  params: {
    createdBy: string;
    note: string;
    inviterStrength: 1 | 2 | 3 | 4 | null;
    hintedProfileIds?: string[];
  },
): Promise<{ ok: true; code: string; expiresAt: Date } | { ok: false; error: string }> {
  const [countRow] = await sql<{ active: number }[]>`
    select count(*)::int as active
    from public.invites i
    where i.created_by = ${params.createdBy} and ${isOpen(sql)}
  `;
  if ((countRow?.active ?? 0) >= MAX_ACTIVE_INVITES_PER_USER) {
    return {
      ok: false,
      error: `You can have up to ${MAX_ACTIVE_INVITES_PER_USER} open invites at a time. Revoke an unused invite first.`,
    };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateInviteCode();
    try {
      const created = await sql.begin(async (tx) => {
        const expiresAt = new Date(Date.now() + INVITE_LIFETIME_DAYS * 86_400_000);
        const [inv] = await tx<{ id: string; code: string; expiresAt: Date }[]>`
          insert into public.invites (code, created_by, note, inviter_strength, expires_at)
          values (${code}, ${params.createdBy}, ${params.note}, ${params.inviterStrength}, ${expiresAt})
          returning id, code, expires_at as "expiresAt"
        `;
        if (inv && params.hintedProfileIds && params.hintedProfileIds.length > 0) {
          for (const hintedId of params.hintedProfileIds.slice(0, 10)) {
            if (hintedId !== params.createdBy) {
              await tx`
                insert into public.invite_hints (invite_id, suggested_profile_id)
                values (${inv.id}, ${hintedId})
                on conflict do nothing
              `;
            }
          }
        }
        return inv!;
      });
      return { ok: true, code: created.code, expiresAt: created.expiresAt };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (!msg.includes("unique") && !msg.includes("duplicate")) throw error;
    }
  }
  throw new Error("Exhausted invite code generation attempts.");
}

export type CreatorInviteRow = {
  id: string;
  code: string;
  note: string;
  inviterStrength: number | null;
  status: InviteStatus;
  redeemedByName: string | null;
  createdAt: Date;
  expiresAt: Date;
};

export async function listInvitesForCreator(sql: Db, creatorId: string): Promise<CreatorInviteRow[]> {
  const rows = await sql<(Omit<CreatorInviteRow, "status"> & { redeemedAt: Date | null; revokedAt: Date | null })[]>`
    select i.id,
           i.code,
           i.note,
           i.inviter_strength as "inviterStrength",
           i.redeemed_at as "redeemedAt",
           i.revoked_at as "revokedAt",
           i.expires_at as "expiresAt",
           i.created_at as "createdAt",
           nullif(p.display_name, '') as "redeemedByName"
    from public.invites i
    left join public.profiles p on p.id = i.redeemed_by
    where i.created_by = ${creatorId}
    order by i.created_at desc
    limit 100
  `;

  return rows.map(({ redeemedAt, revokedAt, ...invite }) => ({
    ...invite,
    status: deriveInviteStatus({ redeemedAt, revokedAt, expiresAt: invite.expiresAt }),
  }));
}

export async function revokeInvite(
  sql: Db,
  { inviteId, creatorId }: { inviteId: string; creatorId: string },
): Promise<boolean> {
  const rows = await sql`
    update public.invites
    set revoked_at = now()
    where id = ${inviteId}
      and created_by = ${creatorId}
      and redeemed_at is null
      and revoked_at is null
    returning id
  `;
  return rows.length > 0;
}

/**
 * Makes someone an active member with an open invite and uses it up, all or nothing. If its sender said
 * how well they know each other, that becomes a connection on the Network Map. Returns false, changing
 * nothing, when the invite can't be used any more. A deactivated account stays that way.
 */
export async function redeemInvite(
  sql: Db,
  code: string,
  newcomer: { userId: string; email: string; firstName: string; lastName: string },
): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [invite] = await tx<{ id: string; createdBy: string; inviterStrength: number | null }[]>`
      select i.id, i.created_by as "createdBy", i.inviter_strength as "inviterStrength"
      from public.invites i
      where i.code = ${code} and ${isOpen(tx)}
      for update
    `;
    if (!invite) return false;

    const { userId, email, firstName, lastName } = newcomer;
    await tx`
      insert into public.profiles (
        id, email, first_name, last_name, display_name, status, activation_source, joined_at
      )
      values (${userId}, ${email}, ${firstName}, ${lastName}, ${fullName(newcomer)}, 'active', 'member_invite', now())
      on conflict (id) do update
      set status = case when public.profiles.status = 'deactivated' then 'deactivated' else 'active' end,
          activation_source = coalesce(public.profiles.activation_source, 'member_invite'),
          joined_at = coalesce(public.profiles.joined_at, now()),
          updated_at = now()
    `;
    await grantMembership(tx, userId);
    await approvePendingApplication(tx, userId, "Approved by accepting an invite");
    await tx`
      update public.invites set redeemed_by = ${userId}, redeemed_at = now() where id = ${invite.id}
    `;
    if (invite.inviterStrength && invite.createdBy !== userId) {
      await tx`
        insert into public.connections (source_profile_id, target_profile_id, strength, reason, origin)
        values (${invite.createdBy}, ${userId}, ${invite.inviterStrength}, 'Invited to Lume Network', 'invite')
        on conflict do nothing
      `;
    }
    return true;
  });
}
