import { useEffect, useId, useRef, useState } from "react";

import { FieldError } from "~/components/messages";
import {
  FIT_BACKGROUND,
  initialCrop,
  layout,
  moveBy,
  OUTPUT_SIZE,
  ZOOM_MAX,
  zoomTo,
  type Crop,
} from "~/lib/photo-crop";

const FRAME = 0.75;
const INSET = (1 - FRAME) / 2;
const pct = (frames: number) => `${(INSET + frames * FRAME) * 100}%`;

/**
 * Interactive square/circle crop modal (drag + arrow keys + zoom + whole-image fit) exporting
 * an 800×800 JPEG `File` to `onDone`, or `null` when canceled.
 */
export function PhotoCropper({
  file,
  shape = "circle",
  onDone,
}: {
  file: File;
  shape?: "square" | "circle";
  onDone: (photo: File | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  // The object URL as we created it, for the preview's src, rather than read back from the image.
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [saving, setSaving] = useState(false);
  const id = useId();

  useEffect(() => {
    dialog.current?.showModal();
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    img
      .decode()
      .then(() => {
        setImage(img);
        setImageUrl(url);
        setCrop(initialCrop({ width: img.naturalWidth, height: img.naturalHeight }));
      })
      .catch(() => setProblem("This browser can't open that image. Try a JPEG or PNG."));
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const natural = image ? { width: image.naturalWidth, height: image.naturalHeight } : null;
  const place = natural && crop ? layout(natural, crop) : null;
  const toFrames = (pixels: number) =>
    pixels / ((stage.current?.getBoundingClientRect().width ?? 1) * FRAME);

  function close(photo: File | null) {
    dialog.current?.close();
    onDone(photo);
  }

  async function finish() {
    if (!image || !place) return;
    setSaving(true);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = OUTPUT_SIZE;
    const context = canvas.getContext("2d")!;
    context.fillStyle = FIT_BACKGROUND;
    context.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      place.x * OUTPUT_SIZE,
      place.y * OUTPUT_SIZE,
      place.width * OUTPUT_SIZE,
      place.height * OUTPUT_SIZE,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88),
    );
    setSaving(false);
    if (!blob) {
      setProblem("The photo couldn't be prepared. Try another.");
      return;
    }
    close(new File([blob], "photo.jpg", { type: "image/jpeg" }));
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      className="m-auto w-[min(26rem,calc(100%-2rem))] panel p-5 text-ink backdrop:bg-black/60"
      onCancel={(event) => {
        event.preventDefault();
        close(null);
      }}
    >
      <h2 id={`${id}-title`} className="text-lg font-medium text-ink">
        Place your photo
      </h2>
      <p id={`${id}-help`} className="mt-1 text-sm text-ink-muted">
        Drag or use the arrow keys to center the photo inside the dotted{" "}
        {shape === "circle" ? "circle" : "square"}.
      </p>

      {problem ? (
        <FieldError className="mt-4">{problem}</FieldError>
      ) : (
        <>
          <div
            ref={stage}
            role="group"
            tabIndex={crop?.fit ? -1 : 0}
            aria-label="Photo position"
            aria-describedby={`${id}-help`}
            className="relative mx-auto mt-4 aspect-square w-full max-w-80 touch-none select-none overflow-hidden bg-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent data-[movable=true]:cursor-grab data-[movable=true]:active:cursor-grabbing"
            data-movable={Boolean(crop && !crop.fit)}
            onPointerDown={(event) => {
              if (!crop || crop.fit) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (!start || !natural || !crop) return;
              drag.current = { x: event.clientX, y: event.clientY };
              setCrop(
                moveBy(
                  natural,
                  crop,
                  toFrames(event.clientX - start.x),
                  toFrames(event.clientY - start.y),
                ),
              );
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onKeyDown={(event) => {
              if (!natural || !crop || crop.fit) return;
              const step = event.shiftKey ? 0.1 : 0.02;
              const moves: Record<string, [number, number]> = {
                ArrowLeft: [-step, 0],
                ArrowRight: [step, 0],
                ArrowUp: [0, -step],
                ArrowDown: [0, step],
              };
              const move = moves[event.key];
              if (!move) return;
              event.preventDefault();
              setCrop(moveBy(natural, crop, ...move));
            }}
          >
            {crop?.fit && (
              <div
                aria-hidden="true"
                className="absolute"
                style={{ inset: `${INSET * 100}%`, background: FIT_BACKGROUND }}
              />
            )}
            {imageUrl && place ? (
              <img
                src={imageUrl}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  left: pct(place.x),
                  top: pct(place.y),
                  width: `${place.width * FRAME * 100}%`,
                  height: `${place.height * FRAME * 100}%`,
                }}
              />
            ) : (
              <p role="status" className="absolute inset-0 grid place-items-center text-sm text-white">
                Opening photo…
              </p>
            )}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute border-2 border-dashed border-white shadow-[0_0_0_999px_rgba(0,0,0,0.55)] ${shape === "circle" ? "rounded-full" : ""}`}
              style={{ inset: `${INSET * 100}%` }}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <label className="flex flex-1 items-center gap-2 text-ink">
              <span>Zoom</span>
              <input
                type="range"
                min={1}
                max={ZOOM_MAX}
                step={0.01}
                disabled={!natural || Boolean(crop?.fit)}
                value={crop?.zoom ?? 1}
                onChange={(event) => {
                  if (!natural || !crop) return;
                  setCrop(zoomTo(natural, crop, Number(event.target.value)));
                }}
                className="flex-1"
              />
            </label>
            <label className="flex items-center gap-1.5 text-ink">
              <input
                type="checkbox"
                checked={Boolean(crop?.fit)}
                onChange={(event) => {
                  if (!natural || !crop) return;
                  setCrop(event.target.checked ? { ...crop, fit: true } : initialCrop(natural));
                }}
              />
              <span>Fit whole</span>
            </label>
          </div>
        </>
      )}

      <div className="mt-5 flex justify-end gap-3">
        <button
          type="button"
          onClick={() => close(null)}
          className="cursor-pointer border border-border-control px-4 py-2 text-sm text-ink hover:border-accent"
        >
          Cancel
        </button>
        {!problem && (
          <button
            type="button"
            disabled={!place || saving}
            onClick={() => void finish()}
            className="btn"
          >
            {saving ? "Preparing…" : "Use photo"}
          </button>
        )}
      </div>
    </dialog>
  );
}
