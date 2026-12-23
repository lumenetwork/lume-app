import { data } from "react-router";

import { parseConnectionMutationForm } from "~/lib/connections";
import { deleteMemberConnection, saveMemberConnection } from "~/lib/connections.server";
import type { Db } from "~/lib/db.server";

/** Handles `<ConnectionDialog>`'s form, on the Directory and the Network Map alike. */
export async function connectionFormAction(request: Request, sql: Db, viewerId: string, savedMessage: string) {
  const parsed = parseConnectionMutationForm(await request.formData());
  if (!parsed.ok) return data({ connectionError: parsed.error }, { status: 400 });

  const { targetProfileId, ...change } = parsed.value;
  if (change.action === "delete") {
    await deleteMemberConnection(sql, viewerId, targetProfileId);
    return { connectionStatus: "Connection removed." };
  }
  if (!(await saveMemberConnection(sql, viewerId, targetProfileId, change))) {
    return data({ connectionError: "That member could not be found." }, { status: 404 });
  }
  return { connectionStatus: savedMessage };
}
