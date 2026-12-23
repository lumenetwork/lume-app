import { expect, test } from "vitest";

import { renderHtml } from "~/lib/test-render";
import EventDetailPage from "./event-detail";

const access = { viewerId: "me", isAdmin: false, hostId: "host", cohostIds: [], hasRsvp: false, status: "scheduled" };
const loaderData = {
  event: {
    id: "1", title: "Salon", description: "", category: "salon", startsAt: "2030-01-01T12:00:00.000Z", durationMinutes: 60, timezone: "UTC",
    locationKind: "online", meetingUrl: null, venueText: null, isExternalCrosspost: false, externalUrl: null, status: "scheduled",
  },
  access,
  host: { id: "host", name: "Hana" },
  cohosts: [], attendees: [], originDesires: [],
  addToCalendar: { google: "", outlook: "", ics: "" },
  zone: "UTC", ended: false, canEdit: false, isHost: false, viewerRsvp: false,
};
const render = (changes: object) =>
  renderHtml(<EventDetailPage {...({ loaderData: { ...loaderData, ...changes } } as unknown as React.ComponentProps<typeof EventDetailPage>)} />);

test("offers the meeting link for an RSVP only to someone it would show it to", () => {
  const offer = "RSVP to see the meeting link.";
  expect(render({})).toContain(offer);
  // They'd see the link already, so the event hasn't got one.
  expect(render({ access: { ...access, hasRsvp: true }, viewerRsvp: true })).not.toContain(offer);
  expect(render({ access: { ...access, viewerId: "host" }, isHost: true })).not.toContain(offer);
  expect(render({ ended: true })).not.toContain(offer);
});
