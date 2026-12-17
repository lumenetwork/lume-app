/**
 * Sociocratic role definitions and invariants (`AUTH-6`).
 * Admins can grant roles (including Admin) and remove Admin from any Admin while another active
 * Admin remains, so Lume always has one, and must provide a reason whenever any role is removed.
 */

export const ADMIN_ROLE = "admin";
export const CIRCLE_LEAD_ROLE = "circle_lead";
export const TECH_STEWARD_ROLE = "tech_steward";

export const REMOVAL_REASON_MAX = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Parses the Admin widget's grant and remove forms on `/admin/dashboard`. The reason's rules are
 * `checkRoleChange`'s, so this only checks the form's shape.
 */
export function parseAdminRoleForm(
  form: FormData,
): { ok: true; value: { profileId: string; admin: boolean; reason: string } } | { ok: false; error: string } {
  const field = (key: string) => {
    const value = form.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  const intent = field("intent");
  if (intent !== "grant_admin" && intent !== "remove_admin") return { ok: false, error: "Unknown action." };
  const profileId = field("profileId");
  if (!UUID.test(profileId)) return { ok: false, error: "Choose a member." };
  return { ok: true, value: { profileId, admin: intent === "grant_admin", reason: field("reason") } };
}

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
  if (losingAdmin && args.otherAdmins === 0) {
    return {
      ok: false,
      problem: args.isSelf
        ? "You're the only active Admin, so you can't step down until someone else is one."
        : "This is the only active Admin, so Lume would have none.",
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
