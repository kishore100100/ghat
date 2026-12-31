import test from 'node:test'; import assert from 'node:assert';
import { slide } from '../src/controls.js';
test('the steering pad is gentle near the middle, full at the edge and the same both ways', () => {
  assert.equal(slide(0), 0); assert.equal(slide(.1), 0); assert.equal(slide(1), 1); assert.equal(slide(-3), -1);
  assert.ok(slide(.5) > .2 && slide(.5) < .5); assert.equal(slide(-.6), -slide(.6));
});
