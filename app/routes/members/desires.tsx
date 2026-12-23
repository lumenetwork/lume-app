import { useCallback, useEffect, useRef, useState } from "react";
import { data, useFetcher, useSearchParams } from "react-router";

import { DesireWallCanvas } from "~/components/desire-wall/canvas";
import { DesireDetailDrawer, DesireFields } from "~/components/desire-wall/detail-drawer";
import { MapTabs } from "~/components/map-tabs";
import { servicesContext } from "~/context";
import { clampPosition, NOTE_HEIGHT, NOTE_WIDTH, parseDesireWallForm } from "~/lib/desire-wall";
import { applyDesireWallMutation, loadDesireDetail, loadDesireWall } from "~/lib/desire-wall.server";
import { isUuid } from "~/lib/uuid";
import { requireOnboardedMember } from "~/middleware/services.server";
import type { Route } from "./+types/desires";

export const middleware: Route.MiddlewareFunction[] = [requireOnboardedMember];

export function meta({}: Route.MetaArgs) {
  return [{ title: "Lume Network – Desire Map" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const services = context.get(servicesContext);
  const viewerId = services.viewer!.userId;
  const sql = services.db();
  const access = await services.access();
  const wall = await loadDesireWall(sql, viewerId);

  const selected = new URL(request.url).searchParams.get("desire");
  const detail =
    selected && isUuid(selected) && wall.desires.some((d) => d.id === selected)
      ? await loadDesireDetail(sql, selected)
      : null;

  return { ...wall, detail, viewer: { id: viewerId, isAdmin: access.isAdmin } };
}

export async function action({ request, context }: Route.ActionArgs) {
  const services = context.get(servicesContext);
  const access = await services.access();
  const parsed = parseDesireWallForm(await request.formData());
  if (!parsed.ok) return data({ error: parsed.error }, { status: 400 });

  const result = await applyDesireWallMutation(
    services.db(),
    { id: services.viewer!.userId, isAdmin: access.isAdmin },
    parsed.value,
  );
  if (!result.ok) return data({ error: result.error }, { status: result.status });
  return { status: result.message, desireId: result.desireId ?? null, intent: parsed.value.intent };
}

export default function DesireWallPage({ loaderData }: Route.ComponentProps) {
  const { desires, links, detail, viewer } = loaderData;
  const [searchParams, setSearchParams] = useSearchParams();
  const [linkFromId, setLinkFromId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const center = useRef({ x: 1500, y: 900 });
  const createFetcher = useFetcher<typeof action>();
  const createForm = useRef<HTMLFormElement>(null);

  const selectedId = searchParams.get("desire");
  const selected = desires.find((d) => d.id === selectedId) ?? null;

  const select = useCallback(
    (id: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("desire", id);
          else next.delete("desire");
          return next;
        },
        { preventScrollReset: true, replace: true },
      );
    },
    [setSearchParams],
  );

  const onViewCenterChange = useCallback((point: { x: number; y: number }) => {
    center.current = point;
  }, []);

  // A new note opens in the drawer once it's saved.
  useEffect(() => {
    const result = createFetcher.data;
    if (createFetcher.state === "idle" && result && "desireId" in result && result.desireId) {
      createForm.current?.reset();
      setComposing(false);
      select(result.desireId);
    }
  }, [createFetcher.state, createFetcher.data, select]);

  const landing = clampPosition(center.current.x - NOTE_WIDTH / 2, center.current.y - NOTE_HEIGHT / 2);

  return (
    <div className="space-y-5">
      <MapTabs />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-heading-1">Desire Map</h1>
          <p className="mt-1 max-w-2xl text-ink">
            Post what you wish the network would explore, +1 the wishes you share, and draw arrows between
            related ones. Popular desires grow, and any member can turn one into a Salon.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setComposing((v) => !v)}
          className="btn"
          aria-expanded={composing}
        >
          {composing ? "Close" : "Post a desire"}
        </button>
      </div>

      {composing && (
        <createFetcher.Form method="post" ref={createForm} className="max-w-xl space-y-3 panel p-5">
          <input type="hidden" name="intent" value="create" />
          <input type="hidden" name="posX" value={landing.x} />
          <input type="hidden" name="posY" value={landing.y} />
          <DesireFields />
          {createFetcher.data && "error" in createFetcher.data && (
            <p role="alert" className="field-error">{createFetcher.data.error}</p>
          )}
          <button
            type="submit"
            disabled={createFetcher.state !== "idle"}
            className="btn btn-sm"
          >
            Put it on the wall
          </button>
        </createFetcher.Form>
      )}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <DesireWallCanvas
            desires={desires}
            links={links}
            viewer={viewer}
            selectedId={selected?.id ?? null}
            onSelect={select}
            linkFromId={linkFromId}
            onLinkDone={() => setLinkFromId(null)}
            onViewCenterChange={onViewCenterChange}
          />
          <p className="mt-2 text-xs text-ink-muted">
            Drag the background to pan, scroll to zoom. Drag your own notes to move them.
          </p>
        </div>

        {selected && detail && (
          <DesireDetailDrawer
            note={selected}
            detail={detail}
            desires={desires}
            links={links}
            viewer={viewer}
            onClose={() => select(null)}
            onStartLink={() => setLinkFromId(selected.id)}
          />
        )}
      </div>
    </div>
  );
}
