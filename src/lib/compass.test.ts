import assert from "node:assert/strict";
import { test } from "node:test";
import { compassHeading } from "./compass";

test("only north-referenced, finite compass readings enable live mode", () => {
  assert.equal(compassHeading({ alpha: 40, absolute: false }, false), null);
  assert.equal(compassHeading({ alpha: null }, true), null);
  assert.equal(compassHeading({ alpha: NaN }, true), null);
  assert.equal(compassHeading({ webkitCompassHeading: Infinity }, false), null);
  assert.equal(compassHeading({ webkitCompassHeading: 280, webkitCompassAccuracy: -1 }, false), null);
  assert.equal(compassHeading({ alpha: 72, absolute: true }, false), 288);
  assert.equal(compassHeading({ alpha: 72 }, true), 288);
  assert.equal(compassHeading({ webkitCompassHeading: 288, webkitCompassAccuracy: 10 }, false), 288);
});

test("screen rotation wraps the heading in both landscape orientations", () => {
  assert.equal(compassHeading({ webkitCompassHeading: 288 }, false, 90), 18);
  assert.equal(compassHeading({ webkitCompassHeading: 10 }, false, -90), 280);
  assert.equal(compassHeading({ alpha: 72 }, true, 90), 18);
});
