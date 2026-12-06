/** Nicknames this player chose to hide. Kept on the device; the server never knows. */
const KEY = "okey.hiddenNames";

function load(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

const hidden = load();

export const HIDDEN_LABEL = "Hidden";

export function isHidden(name: string): boolean {
  return hidden.has(name);
}

export function setHidden(name: string, on: boolean): void {
  if (on) hidden.add(name);
  else hidden.delete(name);
  localStorage.setItem(KEY, JSON.stringify([...hidden]));
}
