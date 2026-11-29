import assert from "node:assert/strict";
import test from "node:test";
import { getFlipTransform, isFlipRectVisible } from "./flip.ts";
import type { FlipRect } from "./flip.ts";

const first: FlipRect = { x: 28, y: 150, width: 42, height: 18 };
const last: FlipRect = { x: 20, y: 500, width: 84, height: 36 };

test("Last の左上と寸法を First に合わせる", () => {
  assert.deepEqual(getFlipTransform(first, last), {
    translateX: 8,
    translateY: -350,
    scaleX: 0.5,
    scaleY: 0.5,
  });
});

test("縦と横の拡縮率を別々に計算する", () => {
  assert.deepEqual(getFlipTransform({ ...first, height: 9 }, last), {
    translateX: 8,
    translateY: -350,
    scaleX: 0.5,
    scaleY: 0.25,
  });
});

test("大きさのない矩形や不正な座標からは逆変換を作らない", () => {
  assert.equal(getFlipTransform({ ...first, height: 0 }, last), null);
  assert.equal(getFlipTransform(first, { ...last, width: -1 }), null);
  assert.equal(getFlipTransform({ ...first, x: NaN }, last), null);
});

test("画面に一部でも収まる選択元だけを使う", () => {
  assert.equal(isFlipRectVisible(first, 390, 844), true);
  assert.equal(isFlipRectVisible({ ...first, x: -30 }, 390, 844), true);
  assert.equal(isFlipRectVisible({ ...first, x: -42 }, 390, 844), false);
  assert.equal(isFlipRectVisible({ ...first, x: 390 }, 390, 844), false);
  assert.equal(isFlipRectVisible({ ...first, y: 844 }, 390, 844), false);
  assert.equal(isFlipRectVisible({ ...first, width: 0 }, 390, 844), false);
});
