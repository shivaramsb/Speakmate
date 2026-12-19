# SpeakMate

Practice spoken English with real people in short voice calls, matched by level.

Built with **React Native + Expo** (Android and iOS), **Supabase** (login, database) and **LiveKit** (voice calls).

## Features

### Done
- **Login**: Continue with Google, or email with a 6-digit code; plus profile setup (first name and English level: beginner, intermediate or advanced)
- **18+ confirmation** and acceptance of the Terms of Use and Privacy Policy
- **Partner matching**: "Find a partner" pairs two people at the same level who are searching at the same time; prefers a different native language and shared interests
- **About you** (after sign-up, editable in Profile): interests, occupation, goals, native language (private); partner card in calls ("You both like …"); AI practice personalised
- **Private voice calls** for each pair, with secure call tokens issued by the server
- **Call screen**: partner's name, call timer, mute, end call, speaking indicators, "partner didn't join" and "partner left" handling
- **Topic cards**: both people see the same conversation prompt for their level; either can tap "Next topic"
- **After each call**: talk time, XP earned, 👍/👎 partner rating, block or report, "Find another partner"
- **Friends and "Call again"**: after a random call of 1+ minute, "Add as friend"; both must accept. Friends tab with requests, chat (text only) and direct calls that ring with Answer/Decline
  - Safety: requests only to people you called in the last 7 days (no search); declined requests can't be resent for 30 days and the sender isn't told; max 30 pending; links blocked and 20 messages a minute; warning before sharing phone numbers, emails or social accounts; safety banner; Block, Report and Remove in the chat; notifications never show message text; friend calls rate-limited; suspended users can't message or call; deleting the account deletes friends and messages
- **Privacy & safety settings** (Profile): "Who can call me" (friends / nobody; the Call button is hidden and the server refuses calls); **women-only matching** for women (self-declared gender, set once, never shown; works both ways; women reported as "Fake profile" by 2+ people are left out of women-only calls; partner alerts follow the same rule)
- **Online now** (Home): how many people at your level are online and how many are looking for a partner right now (counts only, respects blocks and women-only), plus the 3 busiest hours for calls at your level in your local time (last 14 days)
- **Saved phrases** (📒): "☆ Save" on every correction and useful phrase in feedback reports; My phrases list; quick daily review (up to 10 cards, spaced repetition 1/3/7/14/30/60 days, 🔊 listen); "Daily review" card on Home
- **Weekly leaderboard** (🏆): top 20 by this week's XP in your league, at your level or among friends, your rank always shown, resets Monday 00:00 UTC; opt-out in Privacy & safety
- **Leagues**: Bronze → Silver → Gold → Diamond. Each week the top 5 (with XP) move up; the bottom 5 and anyone without XP move down (pg_cron Monday 00:05 UTC, plus a safety net when the board is opened); ▲/▼ zones on the board, "You moved up" banner
- **Anti XP farming**: on leaderboards, calls with the same partner count for at most 35 XP a week
- **Weekly recap push** (Sunday 7 PM India time, pg_cron + pg_net to the Expo push API): minutes, league rank and a nudge; on/off in Profile
- **Daily review reminder**: local notification at 8 AM / 1 PM / 6 PM / 9 PM / off, only on days with phrases due
- **"Say it"** in phrase review: speech recognition checks how close you were
- **Phrases to try** in calls: 1–2 of your saved phrases under the topic card (only you see them)
- **Share a badge**: tap an earned badge for a branded card, shared as an image (react-native-view-shot + expo-sharing; text on web)
- **Badges**: 18 badges for calls, minutes, streaks, friends, leagues, saved phrases and reviews; "🎉 New badge" banner on Home
- **Group rooms** (👨‍👩‍👧 English club): 3–5 people at the same level
  - Start a room with **your own name** (+ optional description) or a suggested topic; **Public** (your level) or **Friends only**; your friends get a push (max once an hour)
  - In the room: people cards with speaking light and talk time, ✋ raise hand queue, 👏😂👍❤️🤔 reactions, "need an idea?" topic card, gentle "let others speak" nudge, mute/leave, XP summary at the end
  - Host: 🔒 lock room, turn off someone's mic, remove someone (server-side via the group-room function)
  - Safety: room names checked on the server (no links, phone numbers, emails, social handles, dating/sexual words); room rules to agree once; new accounts (under 1 day, no calls) and low-rated users can't start rooms; same block/suspension/women-only rules as calls; mute for me, block, report anyone; 2 reports remove someone; report a room (2 reports hide it); max 5 rooms an hour
  - Time in rooms counts for XP, streaks and leagues (max 35 leaderboard XP per room per week)
- **Invite a friend** (🎁): personal 6-letter code to share; the friend gets 7 days of Premium immediately, the inviter gets 7 days (with a push) when the friend finishes their first 2+ minute call; codes usable in the first 14 days, max 10 rewards; free days kept separate from paid subscriptions (premium_grants)
- **Call history** (📜): last 50 calls with partner, date, talk time and topics talked about; "Call again" and 💬 for friends, "Add friend" (within 7 days), "Block"
- **Store rating prompt**: after a 👍 call of 3+ minutes, once you've had 3+ calls, at most every 90 days (expo-store-review; the store decides whether to show it)
- **Progress**: XP and levels, daily streaks (2+ minute call per day), total minutes talked
- **Safety**:
  - Report during or after a call (reporting also blocks)
  - Block, plus a Blocked users list with unblock
  - Automatic 7-day suspension after reports from 3 different people
  - Low-rated users are matched last
- **🛡️ Admin dashboard** (Profile → Admin dashboard, only for accounts in the `admins` table): overview counts; report queue grouped by person (most reporters and serious reasons first); person page with reports, where they happened, call length, reporter's report count (spots false reporters), ratings, blocks and admin history; dismiss / warn (push) / suspend 1-7-30 days / ban / lift; dismiss a single report; find anyone by name or email; suspended list (automatic vs admin); reported group rooms (restore or close); audit log of every admin action. Every admin function is checked on the server. Add an admin once in the SQL Editor: `insert into public.admins (user_id) select id from auth.users where email = 'you@example.com';`
- **Push notifications**: "Someone wants to practise!" alert to people at the same level when someone is waiting for a partner (rate-limited), daily 7 PM streak reminders, on/off switches in Profile; tapping an alert opens partner search
- **AI practice partner** ("Sam", Claude): voice conversation on a topic for your level when nobody is online or anytime; speech-to-text with pause detection, natural voice, tap a line to replay it slower, or type instead; offered automatically after 15 s of searching
- **AI feedback** after an AI session: fluency score, corrections, useful phrases and a tip
- **AI feedback on real calls** (opt-in during the call): records only your own microphone (LiveKit track egress), partner is notified, Deepgram speech-to-text, Claude report; audio deleted right after (or when you leave without asking)
- **AI cost limits** (server-enforced; conversations are not stored): Free 15 AI replies + 1 feedback report a day, Premium 150 + 10
- **SpeakMate Premium** (RevenueCat): Premium screen with store prices, subscribe, restore, manage; server keeps status in sync via webhook and an instant sync after purchase. Waiting for Play Console products and RevenueCat keys (shows "coming soon" until then)
- **Account**: change level, blocked users, sign out, delete account (in the app or via the website)
- **Website** ([docs/](docs/), GitHub Pages): Privacy Policy, Terms of Use, account deletion
- **Automatic cleanup** (pg_cron, nightly 02:30 UTC, `cleanup_old_data()`): messages deleted after 90 days (30 days once people are no longer friends; kept while a report between them is open, max 180 days); unanswered and declined friend requests after 30 days; stale partner-queue entries after 1 hour
- **Over-the-air updates** (EAS Update): channels `development` / `preview` / `production`, runtime version by fingerprint (a JS-only change can be sent as an update, a native change needs a new build); "A new version is ready, Restart now" banner on Home. Publish: `npx eas-cli@latest update --channel production --environment production --message "Fix ..."`
- **Branding**: teal and coral theme, light and dark mode, two-bubble app icon and splash screen
- **Web version** for testing on a PC (calls work in Chrome)

### In progress
- Phone number login (needs a paid SMS provider)
- Sign in with Apple (needed for the iPhone release)

## Setup

1. Install [Node.js LTS](https://nodejs.org), then run `npm install`.
2. Copy `.env.example` to `.env` and fill in your Supabase URL and publishable key.
3. Copy `.env.server.example` to `.env.server` and fill in your LiveKit API key and secret and your Anthropic (Claude) API key.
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
| `npm run token` | Prints a 24-hour LiveKit test token |
| `npm run calls` | Shows live calls and who is sending audio |
| `npm run brand` | Regenerates the app icon, splash and favicon |
| `npx expo lint` | Lint |
| `npx tsc --noEmit` | Typecheck |

## Project layout

- `src/app/` — screens (Expo Router: every file is a route)
- `src/components/` — reusable UI
- `src/lib/` — Supabase client, auth, LiveKit setup
- `supabase/migrations/` — database SQL
- `scripts/` — developer scripts
