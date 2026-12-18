# SpeakMate

Practice spoken English with real people in short voice calls, matched by level.

Built with **React Native + Expo** (Android and iOS), **Supabase** (login, database) and **LiveKit** (voice calls).

## Setup

1. Install [Node.js LTS](https://nodejs.org), then run `npm install`.
2. Copy `.env.example` to `.env` and fill in your Supabase and LiveKit values.
3. Copy `.env.server.example` to `.env.server` and fill in your LiveKit API key and secret.
   This file is secret: it is git-ignored and is never bundled into the app.
4. Set up Supabase: see [supabase/SETUP.md](supabase/SETUP.md).

## Run on an Android phone

The app uses native modules (LiveKit), so it needs a **development build**, not Expo Go.

```bash
npx eas-cli@latest build --profile development --platform android   # only when native libraries change
npx expo start                                                     # daily: start the dev server
```

Install the APK from the build page on your phone, open SpeakMate and connect to the dev server.

## Useful commands

| Command | What it does |
|---|---|
| `npm run token` | Writes a 24-hour LiveKit test token into `.env` |
| `npm run token -- phone2` | Prints a test token for a second participant |
| `npx expo lint` | Lint |
| `npx tsc --noEmit` | Typecheck |

## Project layout

- `src/app/` — screens (Expo Router: every file is a route)
- `src/components/` — reusable UI
- `src/lib/` — Supabase client, auth, LiveKit setup
- `supabase/migrations/` — database SQL
- `scripts/` — developer scripts
