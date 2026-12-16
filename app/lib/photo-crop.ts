/**
 * Square avatar cropper geometry shared between `<PhotoCropper />` and unit tests.
 * Coordinates are normalized in "frames" (where 1 = side length of the square crop frame).
 */

export type Crop = { zoom: number; x: number; y: number; fit: boolean };
export type Layout = { x: number; y: number; width: number; height: number };

export const ZOOM_MAX = 4;
/** Output image size (px × px) uploaded as a square JPEG. */
export const OUTPUT_SIZE = 800;
/** Background color behind photos shown whole (`fit = true`), matching Lume's forest dark green. */
export const FIT_BACKGROUND = "#25382e";

export function photoSize(
  natural: { width: number; height: number },
  crop: Pick<Crop, "zoom" | "fit">,
) {
  const { width, height } = natural;
  const scale = crop.fit ? 1 / Math.max(width, height) : crop.zoom / Math.min(width, height);
  return { width: width * scale, height: height * scale };
}

export function clampOffset(size: { width: number; height: number }, x: number, y: number) {
  return {
    x: Math.min(0, Math.max(1 - size.width, x)),
    y: Math.min(0, Math.max(1 - size.height, y)),
  };
}

export function layout(natural: { width: number; height: number }, crop: Crop): Layout {
  const size = photoSize(natural, crop);
  if (crop.fit) return { x: (1 - size.width) / 2, y: (1 - size.height) / 2, ...size };
  return { ...clampOffset(size, crop.x, crop.y), ...size };
}

export function initialCrop(natural: { width: number; height: number }): Crop {
  const size = photoSize(natural, { zoom: 1, fit: false });
  return { zoom: 1, fit: false, x: (1 - size.width) / 2, y: (1 - size.height) / 2 };
}

export function zoomTo(
  natural: { width: number; height: number },
  crop: Crop,
  zoom: number,
): Crop {
  const next = Math.min(ZOOM_MAX, Math.max(1, zoom));
  const ratio = next / crop.zoom;
  const x = 0.5 - (0.5 - crop.x) * ratio;
  const y = 0.5 - (0.5 - crop.y) * ratio;
  return {
    ...crop,
    fit: false,
    zoom: next,
    ...clampOffset(photoSize(natural, { zoom: next, fit: false }), x, y),
  };
}

export function moveBy(
  natural: { width: number; height: number },
  crop: Crop,
  dx: number,
  dy: number,
): Crop {
  return { ...crop, ...clampOffset(photoSize(natural, crop), crop.x + dx, crop.y + dy) };
}
