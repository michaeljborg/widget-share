# widget-share

Friends send each other GTA VI stylenmessages, and each mission appears on both people's iPhone home-screen widgets.

<p align="center">
  <img src="docs/demo.gif" width="600" alt="Two iPhones side by side: Jordan sends a mission from the form, both home-screen widgets update on their own, then Riley replies">
  <br>
  <sub>Recorded from the <a href="#two-phone-demo">two-phone demo</a>, which runs the real widget and form scripts in a browser with mock data.</sub>
</p>

- **Widget** (`scriptable/mission-card.js`): runs in the free [Scriptable](https://scriptable.app) app and shows the latest mission. Tap it to send one, or tap its ↻ to check for a new one straight away.
- **Compose** (`scriptable/send-mission.js`): a form inside Scriptable with a picture, title, description and a pink/blue colour scheme, plus a live preview.
- **API** (`api/`): Vercel serverless functions backed by Neon Postgres.

No Apple developer account is needed.

## Project layout

```
api/          Vercel functions: GET /api/latest, GET /api/pictures, POST /api/send
lib/          Shared server code (database, auth, validation)
public/       Static files served by Vercel (the card's background picture)
preview/      Browser preview and two-phone demo (no phone or server needed)
docs/         The README's demo GIF
db/schema.sql Tables: users, friend_groups, group_members, missions, pictures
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

Names are set here and show in "+♥ <name> will appreciate this". Both people go into the same group (`main`), so they see each other's missions. Send each person their token privately, and have them keep it somewhere safe, such as a password manager: the server only stores a hash of it, so it can't be shown again, and they'll need it to set up a new phone.

### 3. API (Vercel)

1. Import this GitHub repo as a new Vercel project. No build settings are needed. If Vercel can't see the repo, give its GitHub app access under GitHub → Settings → Applications → Vercel → Configure.
2. Add the environment variable `DATABASE_URL` with the same pooled Neon connection string, for Production, Preview and Development.
3. Deploy (every push to `main` deploys), and note the project's production URL (e.g. `https://widget-share.vercel.app`). Use that URL on the phones, not a single deployment's URL: those sit behind Vercel's login by default.
4. Check it: opening `https://<your-app>/background.jpg` in a browser should show the map picture, and `https://<your-app>/api/latest` should answer `{"error":"Invalid or missing token"}`.

### 4. Each iPhone

Follow [Setting up an iPhone](#setting-up-an-iphone) on each person's phone.

## Setting up an iPhone

Use this for a new person, or when someone gets a new phone. It takes about five minutes.

### What you need

- An iPhone with **iOS 17 or later** (older versions work, but without the ↻ refresh button).
- The **server URL**: the Vercel project's production URL, such as `https://widget-share.vercel.app`. Find it in Vercel → the project → **Domains**.
- **Your personal token**, from `npm run user:create` (see [step 2 of Setup](#2-people)). Someone with a new phone uses the same token as before; see [Lost token](#lost-token) if it's gone.

### Steps

1. **Install Scriptable** from the App Store, or update it: the ↻ needs version 1.8.1 or later.
2. **Add the widget script.**
   1. On the iPhone, open [`mission-card.js` on GitHub (raw)](https://raw.githubusercontent.com/michaeljborg/widget-share/main/scriptable/mission-card.js) in Safari. Long-press the text, tap **Select All**, then **Copy**.
   2. In Scriptable, tap **+** at the top right, paste, and tap the title at the top to rename the script to exactly `mission-card`. Tap **Done**.
3. **Add the send form script** the same way, from [`send-mission.js` (raw)](https://raw.githubusercontent.com/michaeljborg/widget-share/main/scriptable/send-mission.js), named exactly `send-mission`. The widget opens it by that name.
4. **Connect.** Tap `send-mission` to run it. Enter the server URL and your token, and tap **Save**. The form opens, which means it worked; swipe it down to close it.
5. **Add the widget.** On the home screen, long-press an empty spot, tap **Edit** → **Add Widget**, search for **Scriptable**, choose the **Medium** size (the only size the card is built for) and tap **Add Widget**.
6. **Point it at the script.** Long-press the new widget → **Edit Widget** → **Script** → `mission-card`. Leave **When Interacting** as it is: the card handles taps itself.

### Check it works

- The widget shows the latest mission, or "No missions yet" for a new group. The first time, it downloads the card's background picture from the server and keeps it on the phone.
- Tapping the ↻ at the top right reloads the card in place. Tapping anywhere else opens the send form.

If the card shows a notice instead:

| Notice | What to do |
|---|---|
| Demo · tap to set up | `send-mission` hasn't been connected yet: tap the widget and enter the URL and token. |
| Token rejected · tap to fix | The token is wrong or was mistyped. Tap the widget: the form says so and asks for the URL and token again. |
| Can't reach server / Offline · showing last mission | No internet, or the URL is wrong. Tap the widget: if the server can't be reached, the form asks for the URL and token again. |
| Use a medium widget for missions | The widget is the wrong size. Remove it and add a **Medium** one. |

If tapping the widget opens Scriptable but not the form, check the send form script is named exactly `send-mission`. If there's no ↻, update Scriptable and iOS.

### Updating the scripts

When the scripts change on GitHub, repeat steps 2 and 3, pasting over the whole existing script instead of making a new one. Then long-press the widget → **Edit Widget** and choose `mission-card` again, so it redraws straight away.

### Lost token

There's no way to show a token again, and no reset command yet. To get going again, create a new account with the same name: `npm run user:create -- --name "Riley"`. It joins the same group, so missions carry on; the old account just goes unused. If a phone was lost or stolen, though, its old token still works until that user is removed from the database.

### Cleaning up

If you added the `widget-share-test` script and widget while trying things out, delete them.

## Sending a mission

1. Choose a picture: tap **+** to pick a new one from Photos, or tap one of the last 5 pictures either of you sent (shared between you, with yours first). Pictures are cropped to a square: wide ones from the centre, tall ones from the top, so a person's head stays in. Pictures with a transparent background, such as a cut-out from Photos, get the theme colour behind them.
2. Fill in the title (up to 20 characters) and description (up to 80), and choose pink or blue.
3. Tap **Send**. Both widgets show it at their next refresh, or straight away if you tap the widget's ↻.

To change the URL or token later, tap **Connection settings** at the bottom of the form.

## UI preview (no phone needed)

```sh
npm run preview   # open http://localhost:4321
```

This page runs the real `scriptable/mission-card.js` and `scriptable/send-mission.js` in the browser, using a stand-in for Scriptable. It shows the medium widget at actual iPhone size next to the compose form. Saving either script updates the page straight away.

The sidebar has controls for the sender, title, description, colour scheme and picture, and for states such as "no missions yet" or "offline". Sending from the form updates the widgets. The preview doesn't need the API or a database.

The layout is close to iOS but not identical, so check final tweaks on a real phone.

### Two-phone demo

```sh
npm run preview   # open http://localhost:4321/demo
```

Two iPhones side by side, Jordan's and Riley's, each running the real scripts against one shared pretend server with mock missions and pictures. Tap a card to open the send form, tap **+** to pick from a mock camera roll, and send. The sender's card updates, and the other phone's ↻ pulses: tap it to check straight away, or wait a few seconds and the pretend iOS refreshes it on its own, with the clocks jumping 15 minutes to show the wait a real phone has. **Reset** goes back to the starting mission.

Open http://localhost:4321/demo?autoplay for a scripted walkthrough, the one in the GIF above. To record it again (needs Google Chrome):

```sh
npm run demo:record   # writes docs/demo.gif; options: -- --width 800 --fps 12
```

The pictures are emoji drawn in the browser, so the demo has no real photos.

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

- iOS decides when widgets refresh. Apple gives a widget that's viewed often about 40–70 refreshes a day, roughly every 15–60 minutes, so a new mission isn't instant: tap the widget's ↻ to check sooner. A script can't make a widget refresh on its own, and the server can't push an update to the other phone: that needs a native app and an Apple developer account, and iOS rations even those pushes.
- Tapping the widget opens the Scriptable app (widgets can't have text fields).
