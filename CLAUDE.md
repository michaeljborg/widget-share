# widget-share: notes for Claude

Read README.md first: it covers what this is, the setup steps and the commands. This file adds the decisions, conventions and status that aren't obvious from the code.

## What it is

Two friends send each other "mission card" messages that show on both iPhones' home-screen widgets. There's no Apple developer account and no App Store app: the widget and the send form run in the free Scriptable app, and the backend is Vercel functions with Neon Postgres.

## Status

- Done: API, database schema, setup scripts, widget, send form, browser preview and the no-server phone test script. The UI has been approved and checked on a real iPhone.
- Deployed: the Vercel project `widget-share` deploys from `main`, the Neon database is migrated, and both users exist. The local `.env` holds `DATABASE_URL`.
- In use: the owner's iPhone is set up and working (sending, shared pictures, the ↻ refresh), and the first real mission has been sent.
- Next: set up the second user's iPhone (README "Setting up an iPhone"). Security follow-ups discussed but not done: a Vercel firewall rate-limit rule on `/api/*`, removing `DATABASE_URL` from the Preview environment, resetting the Neon password, and a script to reset a user's token.

## Decisions (don't undo without asking)

- **Medium widget only.** The lock-screen layouts and the small and large sizes were removed on purpose. Other sizes show a "use a medium widget" hint.
- **Card design.** The card is solid (no fake transparency) and dark navy `#01142D`, with the map picture under an 80% navy shade. The accent bar sits 3pt from the edge, is 4pt thick, and its ends taper along the 22pt corners. The picture is square with a 2pt frame in the theme colour, and a darker shade fills behind transparent pictures. The title is DIN Condensed Bold, the tagline Avenir Next Medium and the description Avenir Next Regular. The theme is pink `#F947AE` or blue `#4CB4FF`.
- **Text.** The tagline is always "+♥ <sender's name> will appreciate this". Names are set with `npm run user:create`. The title is up to 20 characters and the description up to 80, enforced in the form, the API and the schema.
- **Background picture.** `public/background.jpg` is the only background. The owner generated it, so it can live in the repo. Each phone downloads it once from the server (`/background.jpg`). To replace it, change the picture and bump the `v1` in `BACKGROUND_SAVED` in both scripts.
- **Pictures.** Pictures are picked inside the send form. The last 5 pictures either person sent are shared: the server keeps them per group (`pictures` table, one copy each, reusing one moves it to the front) and the form shows them with your current picture first. A newly picked picture is shared once it's sent. Only a changed picture is uploaded. They're saved as 180px PNGs so transparency is kept. Tall pictures are cropped from the top and wide ones from the centre, so a cut-out's head isn't cut off. (Framing around the subject's pixels was tried and dropped as too complicated.)
- **Form.** The send form's preview card must match the widget exactly, including the bar shape.
- **Refresh tap.** A muted ↻ at the right of the card's header reloads the widget in place (`setAction`, Scriptable 1.8.1+ on iOS 17+; hidden on older versions). The rest of the card opens the send form. The widget still asks iOS to refresh every 15 minutes.
- **Caching.** Widget refreshes are answered from Vercel's Runtime Cache (`lib/cache.js`) so the Neon database only wakes when a mission is sent or an entry is missing: Neon's free plan has a monthly compute allowance. A send must update the cached latest mission, and the sender's cached user if their picture changed. Don't add a database query to the `/api/latest` path.
- **Hosting.** Neon is in the owner's own Neon account (AWS US East 2, Ohio), not added through Vercel's Marketplace. `vercel.json` pins the API to Cleveland (`cle1`) next to it.

## Working on the UI

- Use the browser preview: `npm run preview`, then open http://localhost:4321. It reloads as you save.
- The two-phone demo (`/demo`, `preview/demo.js`) uses mock data only. After a visible UI change, re-record the README GIF with `npm run demo:record`.
- To test on a phone without a server, use `scriptable/widget-share-test.js`. It runs the scripts from GitHub `main`, so push first.
- Pitfalls:
  - Scriptable runs the script top to bottom, so constants must be defined above the main code that uses them. Otherwise you get "Cannot access X before initialization".
  - In the send form, the page reports taps by opening `widgetshare://action?<json>` links that `shouldAllowRequest` catches. Don't wait on a presented WebView with `evaluateJavaScript(code, true)`: on iOS that blanks the page if it starts before the sheet finishes opening. Code passed to `evaluateJavaScript` must not end on a function value either, or iOS rejects it.
  - DIN Condensed capitals sit in the top 71% of their line box. Pad the top by 0.29 × the font size to centre them.

## Conventions

- **Commits:**
  - Use moderate, logical commits: not one huge commit, and not one per tweak. Messages follow the `type(scope): summary` style.
  - While iterating on the design, don't commit each tweak. Make one commit when the owner approves, and only commit or push when asked.
  - Never add Claude attribution, such as Co-Authored-By lines or "Generated with Claude", to commits or pull requests.
- **The repo is public.**
  - Never commit `.env`, connection strings, tokens, real messages or personal photos. `DATABASE_URL` belongs only in Vercel's environment variables or a local `.env`.
  - The API tests drop tables, so never point `TEST_DATABASE_URL` at a real database.
- **Tests:** run `npm test`, which only runs the `test/` folder. The API tests run against a throwaway Docker Postgres; see the README.
