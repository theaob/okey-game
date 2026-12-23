# The AoB's Okey

An original mobile Okey tile game with a cel-shaded pixel-art look. Android first.

**Name:** the game (title screen, store listing) is *The AoB's Okey*; the Android launcher label stays a short *Okey* (`capacitor.config.ts` `appName` and `android/app/src/main/res/values/strings.xml`). Set the Play Console app title to *The AoB's Okey* by hand.

- **Modes:** classic Okey vs bots (single player) or in online rooms (multiplayer). Okey 101 is parked: its engine and tests remain in `src/core/`, but players can't pick it. Add `"101"` to `PLAYABLE_MODES` in `src/core/match.ts` to bring it back.
- **Stack:** TypeScript, Phaser 4, Vite, Vitest, Capacitor for Android

## Develop

```sh
npm install
npm run dev      # play in the browser
npm test         # rules engine and AI tests
npm run build    # type-check and bundle
npm run server   # room server on ws://localhost:8787 (for online play)
```

## Layout

- `src/core/` pure game logic (tiles, melds, Okey 101 and classic rounds, AI). No rendering code, so the server runs the same engine.
- `src/game/` Phaser scenes and procedurally drawn pixel art.

## Classic Okey rules

- 14 tiles each; the starter gets 15 and opens by discarding. Draw from the pile or take the left player's discard, then discard.
- Go out by discarding your 15th tile while the other 14 form sets and runs (12-13-1 is fine, 13-1-2 is not) or seven pairs. Drop a tile on the pile, or tap FINISH to go out (it throws an okey when it can).
- Everyone starts on 20 points. When someone goes out, each other player loses 2, doubled for finishing by discarding an okey and doubled for seven pairs. Showing a tile identical to the indicator on your first turn (tap the indicator) costs every other player 1.
- If the pile runs out, nobody scores. The game ends when someone reaches 0; the highest total wins.

## Android

CI builds a debug APK on every push and pull request. Download it from the
workflow run's **okey-debug-apk** artifact and install it on a device.

To build locally you need the Android SDK and JDK 21:

```sh
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug
```

## Online multiplayer

The room server (`server/`) is authoritative: it deals, validates every move
with the same `src/core` engine, and only sends each player their own rack.

- Players pick a nickname, then create a room or join one with a 4-letter code.
- Empty seats are filled with bots when the host starts.
- Each turn has a 30 second limit; on timeout the AI plays that turn.
- If someone drops, the AI covers their turns and they can rejoin the same
  seat (a device token in local storage identifies them).
- After the app is closed, the menu offers to rejoin a game that still has your seat.
- A player who lets a turn time out gets 10 seconds per turn until they play again.
- If everyone drops, the game pauses and waits 3 minutes for someone to return.

### Deploying the server

The server ships as a Docker image. CI builds and smoke-tests it on every PR
that touches it, and publishes it to GitHub Container Registry on pushes to
`main` (`latest` and `sha-<commit>` tags) and on `v*` tags.

```sh
# Pull and run the published image (log in first if the package is private:
# echo $TOKEN | docker login ghcr.io -u theaob --password-stdin)
docker run -d --name okey -p 8787:8787 -v okey-data:/data --restart unless-stopped ghcr.io/theaob/okey-server:latest

# Or build locally
docker build -t okey-server .
docker run -p 8787:8787 okey-server

# Or with compose
docker compose up -d
```

Any host that runs containers and supports WebSockets works (Fly.io, Render,
Railway, a VPS). Put it behind TLS (a reverse proxy like Caddy, or the host's
built-in HTTPS) and build the app with the server URL:

```sh
VITE_SERVER_URL=wss://your-server.example npm run build && npx cap sync android
```

Health check: `GET /health`.

The hosted server is `wss://okey.onurbaykal.com`. CI builds the APK against it
(override with the `VITE_SERVER_URL` repository variable) and its `live-server`
job checks it with `npm run smoke -- wss://okey.onurbaykal.com`, which hits
`/health` and creates a room over WebSocket.

## Coins, unlockables and gifts

Everything is cosmetic and never affects who wins.

- **Coins:** start with 100, earn some every round (more online than against
  bots), a daily bonus of 50, or buy coin packs through Google Play.
- **Unlockables:** tile skins and table felts. Some unlock by level or wins,
  others cost coins. See `src/core/economy.ts` for the catalog and prices.
- **Gifts:** in an online room, tap a player's badge to send tea, simit, a
  rose or a trophy. Everyone at the table sees it fly over.
- **Hookah:** tap the hookah beside your rack to take a puff. Everyone at the table
  sees the smoke. It is free and is not sold in the shop: Google Play doesn't allow
  apps that facilitate tobacco sales, so keep it out of coins and coin packs.

Profiles live on the server, keyed by a device token, and are saved to
`$DATA_DIR/profiles.json` (`/data` in the Docker image, so mount a volume).

### Keeping progress

A profile belongs to a token stored on the phone. When the player is signed in to
Google Play Games, the server ties their Play Games ID to that token, and a new install
gets the same profile back. If the new install already has progress of its own, Settings
lets the player choose. Without the setup below the game works, but a reinstall starts over.

1. Play Console: **Grow users > Play Games Services > Setup and management > Configuration**.
   Create the project. The project number shown there is `PLAY_GAMES_APP_ID`.
2. Configure the OAuth consent screen, with the `games` and `games_lite` scopes.
3. Add an **Android** credential for `com.onurbaykal.okey` with the SHA-1 of the *app
   signing key* (**Test and release > Setup > App signing**), and one more for the upload key.
4. Add a **Game server** credential with a **Web application** OAuth client. Its ID is
   `PLAY_GAMES_CLIENT_ID`, its secret `PLAY_GAMES_CLIENT_SECRET`.
5. Add yourself under **Testers**, and publish the Play Games settings before the game.

| Where | Set |
|---|---|
| GitHub repository variables (app build) | `PLAY_GAMES_APP_ID`, `PLAY_GAMES_CLIENT_ID` |
| Server `.env` | `PLAY_GAMES_CLIENT_ID`, `PLAY_GAMES_CLIENT_SECRET` |

### Languages

The game is in English and Turkish. It follows the phone's language, and Settings can
switch it. Wrap new text in `t("…")` and add the Turkish to `src/game/i18n.ts`; a test
fails if one is missing.

### Reporting nicknames

Nicknames are free text, so in an online game players can tap another
player's badge and pick **Report name** (or **Hide name**, which only hides it
on their own phone). Bots can't be reported, and each player can file at most
20 reports a day.

Reports are appended to `$DATA_DIR/reports.jsonl` and logged as `report: ...`
lines. To review them, give the server an `ADMIN_TOKEN` (the admin endpoints
answer 503 "admin is off" without it). Letters and digits avoid quoting trouble:

```sh
openssl rand -hex 24                          # make a key
echo "ADMIN_TOKEN=<that key>" > .env          # next to docker-compose.yml
docker compose pull && docker compose up -d
docker compose logs okey-server | grep admin  # should say "admin endpoints on"
```

If the key has symbols: in `.env` wrap it in single quotes, and write any `$`
as `$$` if you put it straight into `docker-compose.yml`.

Then open the report list in a browser (URL-encode the key if it has symbols):

    https://okey.onurbaykal.com/admin/reports?key=<ADMIN_TOKEN>

or use curl with a header:

```sh
# Reported players, most reported first, plus every report
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://okey.onurbaykal.com/admin/reports
# Replace a player's nickname with PLAYER, now and on every later visit
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://okey.onurbaykal.com/admin/ban?token=<player token>"
# Undo it
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://okey.onurbaykal.com/admin/unban?token=<player token>"
```

Name bans are kept in `$DATA_DIR/name-bans.json`.

### Play Billing setup

1. In Play Console, create one-time consumable products `coins_500`,
   `coins_1200`, `coins_3000` and set their prices.
2. Create a Google Cloud service account, grant it access to the app in
   Play Console (View financial data), and give the server its JSON key:

| Env var | Purpose |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Service account key (JSON string) used to verify purchases |
| `ANDROID_PACKAGE` | App id, default `com.onurbaykal.okey` |
| `ALLOW_TEST_PURCHASES=1` | Dev only: accept fake `test-` tokens (what the web build sends) |
| `DATA_DIR` | Where profiles, reports and name bans are stored |
| `ADMIN_TOKEN` | Turns on the `/admin/*` report endpoints; use a long random string |

The server verifies every purchase token with Google and credits each token
only once. Without either verifier configured, purchases are refused.

## Privacy policy

The privacy policy linked from the Google Play listing lives in `server/privacy.ts`
and is published two ways:

- **GitHub Pages** (the URL to give Play): https://theaob.github.io/okey-game/privacy/
  and `/gizlilik/` (Turkish). The `Pages` workflow builds it with
  `npx tsx tools/pages/build.ts` on every change to those files. One-time setup:
  Settings > Pages > Source: GitHub Actions. The `CONTACT_EMAIL` repository
  variable sets the contact address.
- **The room server** also serves `/privacy` and `/gizlilik`, with its own
  `CONTACT_EMAIL` env var (see `docker-compose.yml`).

Without a contact address the page points to the developer email on the Play page.
The Play Data safety form is filled in from the same facts, so update both if
the app starts storing something new.
