# Okey

An original mobile Okey tile game with a cel-shaded pixel-art look. Android first.

- **Modes:** Okey 101 (in progress), classic Okey (planned)
- **Stack:** TypeScript, Phaser 4, Vite, Vitest, Capacitor for Android

## Develop

```sh
npm install
npm run dev      # play in the browser
npm test         # rules engine and AI tests
npm run build    # type-check and bundle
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
