/** Finds out which Google Play Games player a one-time code from the app belongs to. */
export interface PlayGamesCheck {
  /** The player's ID; throws when Google doesn't vouch for the code. */
  playerId(code: string): Promise<string>;
}

export const noPlayGames: PlayGamesCheck = {
  playerId: async () => {
    throw new Error("not set up (PLAY_GAMES_CLIENT_ID, PLAY_GAMES_CLIENT_SECRET)");
  },
};

/**
 * Trades the code for an access token with our game server credential, then asks Google who
 * it is for. The app never tells us an ID itself, so nobody can claim someone else's.
 */
export class GooglePlayGames implements PlayGamesCheck {
  constructor(private clientId: string, private clientSecret: string) {}

  async playerId(code: string): Promise<string> {
    if (!code) throw new Error("no code");
    const auth = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      // Codes from Play Games are issued without a redirect, so it must be sent empty.
      body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: this.clientId, client_secret: this.clientSecret, redirect_uri: "" }),
    });
    if (!auth.ok) throw new Error(`google sign-in answered ${auth.status}`);
    const { access_token } = (await auth.json()) as { access_token: string };
    const me = await fetch("https://games.googleapis.com/games/v1/players/me", { headers: { authorization: `Bearer ${access_token}` } });
    if (!me.ok) throw new Error(`play games answered ${me.status}`);
    const { playerId } = (await me.json()) as { playerId?: string };
    if (!playerId) throw new Error("play games sent no player ID");
    return playerId;
  }
}

export function playGamesFromEnv(): PlayGamesCheck {
  const id = process.env.PLAY_GAMES_CLIENT_ID?.trim();
  const secret = process.env.PLAY_GAMES_CLIENT_SECRET?.trim();
  return id && secret ? new GooglePlayGames(id, secret) : noPlayGames;
}
