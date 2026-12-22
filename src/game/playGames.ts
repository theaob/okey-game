import { Capacitor, registerPlugin } from "@capacitor/core";

/** Our own Android plugin: android/app/src/main/java/…/PlayGamesPlugin.java. */
interface PlayGamesPlugin {
  available(): Promise<{ available: boolean }>;
  serverCode(opts: { ask: boolean }): Promise<{ code?: string }>;
}

const PlayGames = registerPlugin<PlayGamesPlugin>("PlayGames");

export async function playGamesAvailable(): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return false;
  try {
    return (await PlayGames.available()).available;
  } catch {
    return false;
  }
}

/** A one-time code for the server to check, or null when nobody is signed in. */
export async function playGamesCode(ask: boolean): Promise<string | null> {
  return (await PlayGames.serverCode({ ask })).code || null;
}
