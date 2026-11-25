import type { AspectRatioOption } from '../store/useEditorStore';
import type { CropRect } from '../vite-env';

export type CropHandle = 'tl' | 't' | 'tr' | 'r' | 'br' | 'b' | 'bl' | 'l';

export function getAspectNumeric(ratio: AspectRatioOption): number | null {
  switch (ratio) {
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    case '16:9':
      return 16 / 9;
    case 'free':
    default:
      return null;
  }
}

export function makeEvenFloor(n: number, minVal = 2): number {
  const floored = Math.floor(n);
  const even = floored % 2 === 0 ? floored : floored - 1;
  return Math.max(minVal, even);
}

export function clampCropMove(
  crop: CropRect,
  dxSource: number,
  dySource: number,
  sourceW: number,
  sourceH: number
): CropRect {
  const x = Math.round(Math.min(Math.max(crop.x + dxSource, 0), Math.max(0, sourceW - crop.width)));
  const y = Math.round(Math.min(Math.max(crop.y + dySource, 0), Math.max(0, sourceH - crop.height)));
  return {
    x,
    y,
    width: crop.width,
    height: crop.height,
  };
}

export function resizeCropRect(
  start: CropRect,
  handle: CropHandle,
  dxSource: number,
  dySource: number,
  sourceW: number,
  sourceH: number,
  aspect: AspectRatioOption
): CropRect {
  const minSize = 16;
  const ratio = getAspectNumeric(aspect);

  let left = start.x;
  let right = start.x + start.width;
  let top = start.y;
  let bottom = start.y + start.height;

  const movesLeft = handle.includes('l');
  const movesRight = handle.includes('r');
  const movesTop = handle.includes('t');
  const movesBottom = handle.includes('b');

  if (movesLeft) left = Math.min(Math.max(start.x + dxSource, 0), right - minSize);
  if (movesRight) right = Math.max(Math.min(start.x + start.width + dxSource, sourceW), left + minSize);
  if (movesTop) top = Math.min(Math.max(start.y + dySource, 0), bottom - minSize);
  if (movesBottom) bottom = Math.max(Math.min(start.y + start.height + dySource, sourceH), top + minSize);

  if (ratio !== null) {
    let w = right - left;
    let h = bottom - top;

    if (handle === 't' || handle === 'b') {
      w = h * ratio;
      const cx = (left + right) / 2;
      left = cx - w / 2;
      right = cx + w / 2;
      if (left < 0) {
        right -= left;
        left = 0;
      }
      if (right > sourceW) {
        left -= right - sourceW;
        right = sourceW;
      }
      w = Math.min(w, sourceW);
      h = w / ratio;
      if (movesTop) top = bottom - h;
      else bottom = top + h;
    } else if (handle === 'l' || handle === 'r') {
      h = w / ratio;
      const cy = (top + bottom) / 2;
      top = cy - h / 2;
      bottom = cy + h / 2;
      if (top < 0) {
        bottom -= top;
        top = 0;
      }
      if (bottom > sourceH) {
        top -= bottom - sourceH;
        bottom = sourceH;
      }
      h = Math.min(h, sourceH);
      w = h * ratio;
      if (movesLeft) left = right - w;
      else right = left + w;
    } else {
      // Corner handle: match dominant axis then fit within bounds
      if (w / h > ratio) {
        h = w / ratio;
      } else {
        w = h * ratio;
      }
      const maxW = movesLeft ? right : sourceW - left;
      const maxH = movesTop ? bottom : sourceH - top;
      if (w > maxW) {
        w = maxW;
        h = w / ratio;
      }
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
      if (movesLeft) left = right - w;
      else right = left + w;
      if (movesTop) top = bottom - h;
      else bottom = top + h;
    }
  }

  const x = Math.round(Math.max(0, left));
  const y = Math.round(Math.max(0, top));
  let width = makeEvenFloor(Math.min(right - x, sourceW - x), 2);
  let height = makeEvenFloor(Math.min(bottom - y, sourceH - y), 2);

  if (ratio !== null) {
    // Re-snap height/width to even numbers preserving ratio
    const snappedH = makeEvenFloor(Math.min(width / ratio, sourceH - y), 2);
    const snappedW = makeEvenFloor(Math.min(snappedH * ratio, sourceW - x), 2);
    width = snappedW;
    height = snappedH;
  }

  return { x, y, width, height };
}
