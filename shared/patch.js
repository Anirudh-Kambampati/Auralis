// State patches: the server sends each player a snapshot of their house after every change, and most of a
// snapshot is the same as the last one. So once a socket has had a snapshot, the next one goes out as just what
// changed, and the client rebuilds the exact snapshot it would have been sent and handles it as before.
//
// An op is one of:
//   [0, path, value]  set the value at path (a new key, a changed value, or an item added to the end of a list)
//   [1, path]         delete the key at path
//   [2, path, length] shorten the list at path
// Paths are lists of object keys and list indexes. Both sides work on plain JSON (what JSON.parse returns).

const isObj = (v) => v !== null && typeof v === 'object';

/** The ops that turn `a` into `b` (both plain JSON). Empty when they are the same. */
export function diff(a, b, path = [], ops = []) {
  if (a === b) return ops;
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) { ops.push([0, path, b]); return ops; }
  if (Array.isArray(a)) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) diff(a[i], b[i], [...path, i], ops);
    for (let i = n; i < b.length; i++) ops.push([0, [...path, i], b[i]]);
    if (b.length < a.length) ops.push([2, path, b.length]);
    return ops;
  }
  for (const k of Object.keys(a)) if (!(k in b)) ops.push([1, [...path, k]]);
  for (const k of Object.keys(b)) diff(a[k], b[k], [...path, k], ops);
  return ops;
}

/** Applies ops made by diff to `doc` in place, and returns it (a new value when the root itself was replaced). */
export function applyPatch(doc, ops) {
  for (const [kind, path, v] of ops) {
    if (!path.length) { if (kind === 0) doc = v; continue; }
    let at = doc;
    for (let i = 0; i < path.length - 1; i++) at = at[path[i]];
    const k = path[path.length - 1];
    if (kind === 0) at[k] = v;
    else if (kind === 1) delete at[k];
    else at[k].length = v;
  }
  return doc;
}
