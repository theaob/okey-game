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
