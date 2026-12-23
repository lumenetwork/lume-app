/** A member's first and last name together, or whichever there is. */
export const fullName = (member: { firstName: string; lastName: string }): string =>
  `${member.firstName} ${member.lastName}`.trim();
