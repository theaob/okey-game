/** Device-local look and sound options, saved in localStorage. */
const KEY = "okey.settings";

type Settings = { sound: boolean; crt: boolean };

function load(): Settings {
  const def: Settings = { sound: true, crt: true };
  try {
    return { ...def, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>) };
  } catch {
    return def;
  }
}

export const settings: Settings = load();

export function saveSettings(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* private mode */
  }
}
