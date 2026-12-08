# widget-share

Friends share custom "mission card" messages that show up on each other's iPhone home-screen and lock-screen widgets.

Widgets are drawn with the free [Scriptable](https://scriptable.app) app, so no Apple developer account is needed.

## Status

The prototype is a single widget script with hard-coded messages: `scriptable/mission-card.js`.

The backend (users, groups, messages) and a web form for sending missions come next.

## Try the prototype

1. Install **Scriptable** from the App Store.
2. In Scriptable, tap **+**, paste in the contents of `scriptable/mission-card.js`, and name the script `mission-card`. Tap ▶︎ to preview the card.
3. **Home screen:** long-press → **+** → Scriptable → **Medium** → add it. Long-press the widget → **Edit Widget** → Script: `mission-card`. Optionally set **Parameter** to `1` or `2` to show other sample messages.
4. **Lock screen:** long-press the lock screen → **Customize** → tap the widget area → Scriptable → **rectangular** → tap it and choose `mission-card`.
5. **Optional avatar:** put an image named `avatar-lucia.jpg` in iCloud Drive → Scriptable. Without one, the card shows a pink square with the person's initial.

## Limits

- iOS decides when widgets refresh, usually every 5–15+ minutes.
- Lock-screen widgets are monochrome.
