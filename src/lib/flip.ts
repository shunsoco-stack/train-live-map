export interface FlipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function isValidRect({ x, y, width, height }: FlipRect): boolean {
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0;
}

export function isFlipRectVisible(
  rect: FlipRect,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  return (
    isValidRect(rect) &&
    rect.x < viewportWidth &&
    rect.y < viewportHeight &&
    rect.x + rect.width > 0 &&
    rect.y + rect.height > 0
  );
}

/** 左上を原点に、Last の矩形を First に重ねる逆変換。 */
export function getFlipTransform(first: FlipRect, last: FlipRect) {
  if (!isValidRect(first) || !isValidRect(last)) return null;

  return {
    translateX: first.x - last.x,
    translateY: first.y - last.y,
    scaleX: first.width / last.width,
    scaleY: first.height / last.height,
  };
}
