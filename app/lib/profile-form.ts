/** Parsing the forms on `/settings/profile`: the member's profile, and their private mailing address. */
import { z } from "zod";

import { parseContactLinkFields } from "~/lib/contact-links";
import { isChecked, multilineField, parseFields, textField, textFields } from "~/lib/form-fields";
import { IMAGE_KEY } from "~/lib/media";
import { introductionField, locationField, nameFields, shortBioField, timeZoneField } from "~/lib/person-fields";
import { ROLE_TITLE_MAX } from "~/lib/profile-limits";
import { isUuid } from "~/lib/uuid";

const profileSchema = z.object({
  ...nameFields,
  location: locationField,
  countryCode: z.string().length(2, "Select a valid country."),
  timeZone: timeZoneField("Enter a time zone."),
  shortBio: shortBioField.transform((bio) => bio || null),
  introduction: introductionField,
  avatarR2Key: z
    .string()
    .refine((key) => key === "" || IMAGE_KEY.test(key), "Invalid avatar image key.")
    .transform((key) => key || null),
});

export type OrgAffiliationInput = { organizationId: string; roleTitle: string };

/** The organizations listed in the form, each once. */
function parseAffiliationFields(form: FormData): OrgAffiliationInput[] {
  const roles = textFields(form, "affiliationRoleTitle");
  const byId = new Map<string, OrgAffiliationInput>();
  textFields(form, "affiliationOrgId").forEach((organizationId, i) => {
    if (!isUuid(organizationId) || byId.has(organizationId)) return;
    byId.set(organizationId, { organizationId, roleTitle: (roles[i] ?? "").slice(0, ROLE_TITLE_MAX) });
  });
  return [...byId.values()];
}

export function parseProfileEditForm(form: FormData) {
  const parsed = parseFields(profileSchema, {
    firstName: textField(form, "firstName"),
    lastName: textField(form, "lastName"),
    location: textField(form, "location"),
    countryCode: textField(form, "countryCode").toUpperCase(),
    timeZone: textField(form, "timeZone"),
    shortBio: textField(form, "shortBio"),
    introduction: multilineField(form, "introduction"),
    avatarR2Key: textField(form, "avatarR2Key"),
  });
  const contactLinks = parseContactLinkFields(form);

  if (!parsed.ok || !contactLinks) {
    const errors: ProfileFormErrors = parsed.ok ? {} : parsed.errors;
    if (!contactLinks) errors.contactLinks = "All contact links must be valid public http(s) URLs.";
    return { ok: false as const, errors };
  }
  return {
    ok: true as const,
    value: {
      ...parsed.value,
      showEmail: isChecked(form, "showEmail"),
      contactLinks,
      affiliations: parseAffiliationFields(form),
    },
  };
}

type ProfileFormErrors = Partial<Record<keyof z.output<typeof profileSchema> | "contactLinks", string>>;
export type ParsedProfileEdit = Extract<ReturnType<typeof parseProfileEditForm>, { ok: true }>["value"];

export type PrivateAddressInput = {
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateRegion: string;
  postalCode: string;
  countryCode: string;
};

export function parsePrivateAddressForm(form: FormData):
  | { ok: true; value: PrivateAddressInput }
  | { ok: false; error: string } {
  const addressLine1 = textField(form, "addressLine1").slice(0, 200);
  const addressLine2 = textField(form, "addressLine2").slice(0, 200);
  const city = textField(form, "city").slice(0, 120);
  const stateRegion = textField(form, "stateRegion").slice(0, 120);
  const postalCode = textField(form, "postalCode").slice(0, 40);
  const hasAny = Boolean(addressLine1 || addressLine2 || city || stateRegion || postalCode);
  // Blank until the member picks one, and blank again when they clear the address.
  const countryCode = hasAny ? textField(form, "addressCountryCode").toUpperCase().slice(0, 2) : "";

  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) {
    return { ok: false, error: "Select a valid 2-letter country code." };
  }
  if (hasAny && (!addressLine1 || !city)) {
    return { ok: false, error: "Enter at least Street Line 1 and City to save your mailing address." };
  }

  return {
    ok: true,
    value: { addressLine1, addressLine2, city, stateRegion, postalCode, countryCode },
  };
}
