import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diff, applyPatch } from './patch.js';

const clone = (v) => JSON.parse(JSON.stringify(v));
const roundTrip = (a, b) => assert.deepEqual(applyPatch(clone(a), diff(a, b)), b);

test('the same snapshot needs no ops', () => {
  const s = { t: 'state', house: { members: [{ id: 'a', rooms: [{ furniture: [{ item: 'sofa', x: 1 }] }] }] } };
  assert.deepEqual(diff(s, clone(s)), []);
});

test('a moved chair is one small op', () => {
  const a = { me: { coins: 5 }, house: { members: [{ rooms: [{ furniture: [{ item: 'chair', x: 1, y: 2 }, { item: 'desk', x: 3, y: 3 }] }] }] } };
  const b = clone(a); b.house.members[0].rooms[0].furniture[0].x = 4;
  assert.deepEqual(diff(a, b), [[0, ['house', 'members', 0, 'rooms', 0, 'furniture', 0, 'x'], 4]]);
  roundTrip(a, b);
});

test('keys added and removed, lists grown and shrunk, types changed', () => {
  const a = { chat: [1, 2, 3], dm: { x: 1 }, list: [{ a: 1 }, { a: 2 }, { a: 3 }], v: [1], n: null, keep: 'k' };
  const b = { list: [{ a: 1 }], v: { now: 'object' }, n: 0, keep: 'k', notes: ['hi'], dm: { x: 1, y: [2] } };
  roundTrip(a, b);
  roundTrip(b, a);
  roundTrip({ list: [] }, { list: [1, 2, 3] });
  roundTrip({ list: [1, 2, 3] }, { list: [] });
});
