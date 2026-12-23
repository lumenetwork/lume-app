import { useState } from "react";
import { Link } from "react-router";

import { ConnectionDialog } from "~/components/connection-dialog";

/**
 * What a member can do about another they've selected, on the Directory or the Network Map: open their
 * profile, and log how they know them. Only the profile link shows for the viewer themselves. Give it
 * the member's ID as its `key`, so the form closes when the selection changes.
 */
export function ConnectionControls({
  member,
  isSelf,
  connection,
  className = "",
  children,
}: {
  member: { id: string; displayName: string };
  isSelf: boolean;
  connection: { strength: number; reason: string } | null;
  className?: string;
  /** Shown under the buttons, above the form. */
  children?: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <>
      <div className={`flex flex-wrap gap-2 ${className}`}>
        <Link to={`/members/${member.id}`} draggable={false} className="btn">
          View full profile
        </Link>
        {!isSelf && (
          <button
            type="button"
            onClick={() => setEditing((open) => !open)}
            className="cursor-pointer border border-accent px-3 py-2 text-sm font-medium text-accent hover:bg-accent hover:text-white"
          >
            {connection ? "Update connection" : "Log connection"}
          </button>
        )}
      </div>
      {children}
      {editing && (
        <ConnectionDialog
          targetProfileId={member.id}
          targetName={member.displayName}
          existing={connection}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}
