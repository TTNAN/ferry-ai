import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickFileInput } from '../dist/index.js';

const inp = (over) => ({ disabled: false, visible: true, accept: '', ...over });

test('hidden zip-friendly input beats a visible avatar picker', () => {
  const avatar = inp({ accept: 'image/*' });
  const real = inp({ visible: false, accept: '.zip,.aictx,application/zip' });
  assert.equal(pickFileInput([avatar, real]), real);
});

test('a hidden unrestricted input is eligible (chat sites hide the real one)', () => {
  const hidden = inp({ visible: false });
  assert.equal(pickFileInput([hidden]), hidden);
});

test('visibility is only a tiebreak, never a requirement', () => {
  const hiddenZip = inp({ visible: false, accept: 'application/zip' });
  const visibleZip = inp({ visible: true, accept: 'application/zip' });
  assert.equal(pickFileInput([hiddenZip, visibleZip]), visibleZip);
});

test('disabled inputs are never eligible; image-only ranks last', () => {
  const disabled = inp({ disabled: true, accept: 'application/zip' });
  const imageOnly = inp({ accept: 'image/png,image/jpeg' });
  const plain = inp({ visible: false });
  assert.equal(pickFileInput([disabled, imageOnly, plain]), plain);
  assert.equal(pickFileInput([disabled, imageOnly]), imageOnly);
  assert.equal(pickFileInput([disabled]), undefined);
});
