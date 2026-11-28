/**
 * Ephemeral action callback registry for Redux-backed toast buttons.
 *
 * Keeps Redux state 100% serializable (only `actionId` and `actionLabel` strings
 * live in `state.messages`) while letting any component attach an Undo or
 * quick-action handler to a toast.
 */

const actionRegistry = new Map();
let nextActionSeq = 1;

export const registerToastAction = (fn) => {
  if (typeof fn !== 'function') return null;
  const id = `ta_${nextActionSeq++}`;
  actionRegistry.set(id, fn);
  return id;
};

export const invokeToastAction = (id) => {
  if (!id || !actionRegistry.has(id)) return;
  const fn = actionRegistry.get(id);
  actionRegistry.delete(id);
  fn();
};

export const clearToastAction = (id) => {
  if (id) actionRegistry.delete(id);
};
