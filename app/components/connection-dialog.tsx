import { useState } from "react";
import { Form, useNavigation } from "react-router";

import {
  CONNECTION_REASON_MAX,
  CONNECTION_STRENGTHS,
  connectionStroke,
} from "~/lib/connections";
import { connectionEdgeColor } from "~/lib/network-map-config";

/**
 * Interactive connection depth (1–4) + context editor with live SVG stroke thickness & color preview.
 */
export function ConnectionDialog({
  targetProfileId,
  targetName,
  existing,
  actionPath,
  onClose,
}: {
  targetProfileId: string;
  targetName: string;
  existing?: { strength: number; reason: string } | null;
  actionPath?: string;
  onClose: () => void;
}) {
  const busy = useNavigation().state !== "idle";
  const [strength, setStrength] = useState<number>(existing?.strength ?? 2);
  const [reason, setReason] = useState<string>(existing?.reason ?? "");

  const strokeWidth = connectionStroke(strength);
  const strokeColor = connectionEdgeColor(false, strength);
  const activeOption = CONNECTION_STRENGTHS.find((s) => s.value === strength);

  return (
    <div
      role="dialog"
      aria-label={`Log connection with ${targetName}`}
      className="rounded-md border border-[#d6e4dc] bg-[#f7faf8] p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-dark">
            {existing ? `Update connection with ${targetName}` : `Connect with ${targetName}`}
          </h3>
          <p className="text-xs text-muted">
            Recorded on Lume’s Network Map (weights determine closeness &amp; edge thickness).
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer text-xs text-muted underline hover:text-ink"
        >
          Close
        </button>
      </div>

      <div className="my-3 rounded border border-[#e3e3e3] bg-white px-3 py-2">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>Preview: {activeOption?.shortLabel}</span>
          <span>Level {strength} / 4</span>
        </div>
        <svg viewBox="0 0 240 24" className="mt-1 h-5 w-full" aria-hidden="true">
          <circle cx="14" cy="12" r="6" fill="#25382e" />
          <path
            d="M 20 12 Q 120 4 220 12"
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          <circle cx="226" cy="12" r="6" fill="#43934a" />
        </svg>
      </div>

      <Form method="post" action={actionPath} className="space-y-3" onSubmit={() => onClose()}>
        <input type="hidden" name="targetProfileId" value={targetProfileId} />

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-bold text-muted">Connection depth</legend>
          {CONNECTION_STRENGTHS.map((opt) => (
            <label key={opt.value} className="flex items-center gap-2 text-xs text-ink">
              <input
                type="radio"
                name="strength"
                value={opt.value}
                checked={strength === opt.value}
                onChange={() => setStrength(opt.value)}
              />
              <span>
                <strong>{opt.value}.</strong> {opt.label}
              </span>
            </label>
          ))}
        </fieldset>

        <label className="block text-xs font-bold text-muted">
          How are we connected? (optional)
          <textarea
            name="reason"
            maxLength={CONNECTION_REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g., Practice pod partners, co-hosted a 2024 Salon…"
            className="field mt-1 h-20 text-sm"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="submit"
            name="intent"
            value="save_connection"
            disabled={busy}
            className="btn disabled:opacity-60"
          >
            {existing ? "Update connection" : "Save connection"}
          </button>

          {existing && (
            <button
              type="submit"
              name="intent"
              value="delete_connection"
              disabled={busy}
              className="cursor-pointer rounded border border-red-300 px-3 py-1.5 text-xs text-red-700 hover:bg-red-50"
            >
              Remove
            </button>
          )}
        </div>
      </Form>
    </div>
  );
}
