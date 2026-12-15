/**
 * Sociocratic role definitions and invariants (`AUTH-6`).
 * Admins can grant roles (including Admin), remove Admin only from themselves while another
 * active Admin remains, and must provide a reason whenever any role is removed.
 */

export const ADMIN_ROLE = "admin";
export const CIRCLE_LEAD_ROLE = "circle_lead";
export const TECH_STEWARD_ROLE = "tech_steward";

export const REMOVAL_REASON_MAX = 300;

export type RoleInfo = {
  key: string;
  name: string;
  builtIn: boolean;
};

export function checkRoleChange(args: {
  current: readonly string[];
  next: readonly string[];
  isSelf: boolean;
  otherAdmins: number;
  reason?: string;
  targetDeactivated?: boolean;
}): { ok: true } | { ok: false; problem: string } {
  const losingAdmin = args.current.includes(ADMIN_ROLE) && !args.next.includes(ADMIN_ROLE);
  if (losingAdmin && !args.isSelf) {
    return { ok: false, problem: "Admins can't remove Admin status from someone else." };
  }
  if (losingAdmin && args.otherAdmins === 0) {
    return {
      ok: false,
      problem: "You're the only active Admin, so you can't step down until someone else is one.",
    };
  }

  const addingRole = args.next.some((k) => !args.current.includes(k));
  if (args.targetDeactivated && addingRole) {
    return {
      ok: false,
      problem: "This account is deactivated. Reactivate it before granting a role.",
    };
  }

  const removingRole = args.current.some((k) => !args.next.includes(k));
  if (removingRole) {
    const reason = args.reason?.trim() ?? "";
    if (!reason) return { ok: false, problem: "Say why you're removing this role." };
    if ([...reason].length > REMOVAL_REASON_MAX) {
      return { ok: false, problem: `Keep the reason to ${REMOVAL_REASON_MAX} characters.` };
    }
  }

  return { ok: true };
}
