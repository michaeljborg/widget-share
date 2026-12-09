# widget-share

Friends send each other game-style "mission card" messages, and each mission appears on both people's iPhone home-screen widgets.

```
┌──────────────────────────────────────────┐
│ [pic]  PICK UP DINNER                    │
│ +♥ Jordan will appreciate this          │
│ Tacos on the way home. Extra salsa.      │
└──────────────────────────────────────────┘
```

- **Widget** (`scriptable/mission-card.js`): runs in the free [Scriptable](https://scriptable.app) app and shows the latest mission. Tap it to send one, or tap its ↻ to check for a new one straight away.
- **Compose** (`scriptable/send-mission.js`): a form inside Scriptable with a picture, title, description and a pink/blue colour scheme, plus a live preview.
- **API** (`api/`): Vercel serverless functions backed by Neon Postgres.

No Apple developer account is needed.

## Project layout

```
api/          Vercel functions: GET /api/latest, GET /api/pictures, POST /api/send
lib/          Shared server code (database, auth, validation)
public/       Static files served by Vercel (the card's background picture)
db/schema.sql Tables: users, friend_groups, group_members, missions
scripts/      Setup commands and a local dev server
scriptable/   mission-card.js and send-mission.js (go on each iPhone),
              widget-share-test.js (try the UI on a phone without a server)
test/         Tests (npm test)
vercel.json   Vercel settings: the API's region
```

## Setup

### 1. Database (Neon)

1. In your own Neon account (neon.tech), create a new project just for this app in **AWS US East 2 (Ohio)**. `vercel.json` runs the API in Vercel's Cleveland region (`cle1`) to sit next to it; if you pick another Neon region, change `regions` in `vercel.json` to the nearest Vercel region.
   Don't add Neon from Vercel's Marketplace instead: that puts the database in a separate Vercel-managed Neon organisation that you can only open through Vercel and can't move projects in or out of.
2. Copy its **pooled** connection string. The host contains `-pooler`.
3. Create the tables from this repo (needs Node 22 or later):
   ```sh
   cp .env.example .env        # then paste the connection string into .env
   npm install
   npm run db:migrate
   ```

### 2. People

Create an account for each person. Each command prints that person's personal token **once**:

```sh
npm run user:create -- --name "Jordan"
npm run user:create -- --name "Riley"
```

Names are set here and show in "+♥ <name> will appreciate this". Both people go into the same group (`main`), so they see each other's missions. Send each person their token privately.

### 3. API (Vercel)

1. Import this GitHub repo as a new Vercel project. No build settings are needed. If Vercel can't see the repo, give its GitHub app access under GitHub → Settings → Applications → Vercel → Configure.
2. Add the environment variable `DATABASE_URL` with the same pooled Neon connection string, for Production, Preview and Development.
3. Deploy (every push to `main` deploys), and note the project's production URL (e.g. `https://widget-share.vercel.app`). Use that URL on the phones, not a single deployment's URL: those sit behind Vercel's login by default.
4. Check it: opening `https://<your-app>/background.jpg` in a browser should show the map picture, and `https://<your-app>/api/latest` should answer `{"error":"Invalid or missing token"}`.

### 4. Each iPhone

1. Install **Scriptable** from the App Store.
2. Create two scripts named exactly `mission-card` and `send-mission`, and paste in the matching files from `scriptable/`.
3. Run `send-mission` once, then enter the Vercel URL and your token.
4. Add a **Medium** Scriptable widget to the home screen (the only size the card is built for). Long-press it → **Edit Widget** → Script: `mission-card`.

The card's background picture (`public/background.jpg`) is downloaded from your server the first time and kept on the phone.

Tapping the widget opens `send-mission`. Tapping the ↻ at its top right reloads the widget in place with the latest mission (needs Scriptable 1.8.1 or later and iOS 17 or later). To change the URL or token later, tap **Connection settings** at the bottom of the form.

If you added the `widget-share-test` script and widget while trying things out, you can delete them now.

## Sending a mission

1. Choose a picture: tap **+** to pick a new one from Photos, or tap one of the last 5 pictures either of you sent (shared between you, with yours first). Pictures with a transparent background, such as a cut-out from Photos, get the theme colour behind them.
2. Fill in the title (up to 20 characters) and description (up to 80), and choose pink or blue.
3. Tap **Send**. Both widgets show it at their next refresh.

## UI preview (no phone needed)

```sh
npm run preview   # open http://localhost:4321
```

This page runs the real `scriptable/mission-card.js` and `scriptable/send-mission.js` in the browser, using a stand-in for Scriptable. It shows the medium widget at actual iPhone size next to the compose form. Saving either script updates the page straight away.

The sidebar has controls for the sender, title, description, colour scheme and picture, and for states such as "no missions yet" or "offline". Sending from the form updates the widgets. The preview doesn't need the API or a database.

The layout is close to iOS but not identical, so check final tweaks on a real phone.

## Testing on a phone without a server

`scriptable/widget-share-test.js` runs the real widget and send form on your iPhone with a pretend server that keeps the latest mission on the phone. Paste it into Scriptable as `widget-share-test`, add a Medium widget that uses it, and tap the widget to send. Each run downloads the current `mission-card` and `send-mission` from this repo on GitHub, so push changes before testing them. Running the script in Scriptable shows a menu with **Send form**, **Preview widget** and **Reset test mission**.

## Local development

```sh
npm run dev   # API at http://localhost:3000 using DATABASE_URL from .env
npm test      # unit tests; API tests also run if TEST_DATABASE_URL is set
```

For a throwaway database with Docker:

```sh
docker run -d --rm --name widget-share-pg -e POSTGRES_PASSWORD=dev -p 54329:5432 postgres:17-alpine
TEST_DATABASE_URL=postgres://postgres:dev@localhost:54329/postgres npm test
```

The API tests drop and recreate the tables, so never point `TEST_DATABASE_URL` at a real database.

## API

All requests need the header `Authorization: Bearer <token>`.

| Route | Body | Returns |
|---|---|---|
| `GET /api/latest` | – | `{ me, mission }`. `mission` is `null` until one is sent. |
| `GET /api/pictures` | – | `{ pictures }`: the last 5 pictures anyone in the group sent, as base64, newest first. |
| `POST /api/send` | `{ title, description, scheme: "pink" \| "blue", avatar?: base64 JPEG/PNG }` | `201 { mission }`, or `400` with `details` per field |

Widgets ask `/api/latest` dozens of times a day, but missions change only a few times a day. So `lib/cache.js` keeps each token's user and each group's latest mission in Vercel's Runtime Cache, and sending a mission updates it. The database (whose free plan has a monthly compute allowance and sleeps when idle) is only used to save missions and when an entry is missing. Off Vercel the cache lives in memory. After editing the database by hand, run `vercel cache purge --type data`, or changes can take up to a day to show.

## Limits

- iOS decides when widgets refresh. Apple gives a widget that's viewed often about 40–70 refreshes a day, roughly every 15–60 minutes, so a new mission isn't instant: tap the widget's ↻ to check sooner. Nothing can push it to the other phone sooner: that needs an Apple developer account.
- Tapping the widget opens the Scriptable app (widgets can't have text fields).
