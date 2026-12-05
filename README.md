# Okey

An original mobile Okey tile game with a cel-shaded pixel-art look. Android first.

- **Modes:** Okey 101 vs bots (single player), Okey 101 online rooms (multiplayer), classic Okey (planned)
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

- `src/core/` pure game logic (tiles, melds, Okey 101 round, AI). No rendering code, so it can run on a server later for online play.
- `src/game/` Phaser scenes and procedurally drawn pixel art.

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

### Deploying the server

```sh
docker build -t okey-server .
docker run -p 8787:8787 okey-server
```

Any host that runs a container and supports WebSockets works (Fly.io, Render,
Railway, a VPS). Put it behind TLS and build the app with the server URL:

```sh
VITE_SERVER_URL=wss://your-server.example npm run build && npx cap sync android
```

Health check: `GET /health`.
