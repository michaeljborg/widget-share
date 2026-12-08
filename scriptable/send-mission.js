// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: pink; icon-glyph: paper-plane;

// widget-share: compose and send a mission (Scriptable)
//
// Opened by tapping the mission-card widget, or run it directly.
// The first run asks for the server URL and your personal token.

// ---------- Settings (shared with mission-card) ----------
const KEY_API = "widget-share.apiBase";
const KEY_TOKEN = "widget-share.token";
const KEY_SCHEME = "widget-share.lastScheme";

const LIMITS = { title: 30, description: 80 };
const ACCENTS = { pink: "#F947AE", blue: "#4CB4FF" };
// Behind pictures with a transparent background (same as mission-card)
const ACCENTS_DARK = { pink: "#C23788", blue: "#3B8CC7" };
const TAGLINE = "will appreciate this";
const AVATAR_SIZE = 180; // px, square: 3x the widget's 38pt picture, with room to spare

// ---------- Main ----------
let settings = readSettings();
if (!settings) settings = await askSettings();

let me = null;
while (settings) {
  const res = await api(settings, "GET", "/api/latest");
  if (res.ok) {
    me = res.data.me;
    break;
  }
  await showError(res.status === 401 ? "That token was rejected." : `Couldn't reach the server.\n${res.error}`);
  settings = await askSettings();
}

if (me) {
  const picture = await choosePicture(me);
  if (picture !== null) await compose(settings, me, picture);
}
Script.complete();

// ======================================================================

function readSettings() {
  if (!Keychain.contains(KEY_API) || !Keychain.contains(KEY_TOKEN)) return null;
  return { apiBase: Keychain.get(KEY_API), token: Keychain.get(KEY_TOKEN) };
}

// Asks for the server URL and token. Returns null if cancelled.
async function askSettings() {
  const current = readSettings();
  const a = new Alert();
  a.title = "Connect widget-share";
  a.message = "Enter the server URL and the personal token you were given.";
  a.addTextField("https://your-app.vercel.app", current ? current.apiBase : "");
  a.addSecureTextField("Token", current ? current.token : "");
  a.addAction("Save");
  a.addCancelAction("Cancel");
  if ((await a.presentAlert()) === -1) return null;

  const apiBase = a.textFieldValue(0).trim().replace(/\/+$/, "");
  const token = a.textFieldValue(1).trim();
  if (!/^https?:\/\//.test(apiBase) || !token) {
    await showError("Please enter both a URL starting with https:// and a token.");
    return askSettings();
  }
  Keychain.set(KEY_API, apiBase);
  Keychain.set(KEY_TOKEN, token);
  return { apiBase, token };
}

// Returns { base64 } for a new picture, { base64: null } to keep the
// current one, or null if cancelled. May also reopen the settings.
async function choosePicture(me) {
  const a = new Alert();
  a.title = "Mission picture";
  a.message = me.avatar ? "Keep your current picture or choose a new one." : "You don't have a picture yet.";
  a.addAction(me.avatar ? "Keep current picture" : "Continue without one");
  a.addAction("Choose new picture");
  a.addAction("Connection settings");
  a.addCancelAction("Cancel");
  const choice = await a.presentSheet();

  if (choice === 0) return { base64: null };
  if (choice === 1) {
    try {
      const img = await Photos.fromLibrary();
      return { base64: squarePng(img) };
    } catch (e) {
      return choosePicture(me); // picker dismissed
    }
  }
  if (choice === 2) {
    const s = await askSettings();
    if (s) settings = s;
    return choosePicture(me);
  }
  return null;
}

// Center-crops to a square and shrinks to AVATAR_SIZE, as base64 PNG.
// PNG keeps a transparent background (e.g. a cut-out from Photos), which the
// widget fills with the theme colour.
function squarePng(img) {
  const side = Math.min(img.size.width, img.size.height);
  const scale = AVATAR_SIZE / side;
  const w = img.size.width * scale;
  const h = img.size.height * scale;
  const ctx = new DrawContext();
  ctx.size = new Size(AVATAR_SIZE, AVATAR_SIZE);
  ctx.respectScreenScale = false;
  ctx.opaque = false;
  ctx.drawImageInRect(img, new Rect((AVATAR_SIZE - w) / 2, (AVATAR_SIZE - h) / 2, w, h));
  return Data.fromPNG(ctx.getImage()).toBase64String();
}

// Shows the HTML form and sends the mission when the user taps Send.
async function compose(settings, me, picture) {
  const scheme = Keychain.contains(KEY_SCHEME) ? Keychain.get(KEY_SCHEME) : "pink";
  const avatar = picture.base64 || me.avatar;
  const wv = new WebView();
  await wv.loadHTML(formHtml({ name: me.name, avatar, scheme }));

  const closed = wv.present(false).then(() => ({ action: "closed" }));
  while (true) {
    // Waits until the page calls completion() (Send tapped) or the sheet closes.
    const result = await Promise.race([
      closed,
      wv.evaluateJavaScript("window.onSubmit = (data) => completion(data);", true),
    ]);
    if (!result || result.action === "closed") return;

    const res = await api(settings, "POST", "/api/send", {
      title: result.title,
      description: result.description,
      scheme: result.scheme,
      avatar: picture.base64,
    });
    if (res.ok) {
      Keychain.set(KEY_SCHEME, result.scheme);
      await wv.evaluateJavaScript(`showResult(true, ${JSON.stringify("Sent! Swipe down to close.")})`);
      await closed;
      return;
    }
    const details = res.data && res.data.details ? Object.values(res.data.details).join("\n") : "";
    const message = res.status === 400 && details ? details : `Couldn't send: ${res.error}`;
    await wv.evaluateJavaScript(`showResult(false, ${JSON.stringify(message)})`);
  }
}

async function api(settings, method, path, body) {
  const req = new Request(settings.apiBase + path);
  req.method = method;
  req.timeoutInterval = 20;
  req.headers = { Authorization: `Bearer ${settings.token}`, "Content-Type": "application/json" };
  if (body) req.body = JSON.stringify(body);
  try {
    const data = await req.loadJSON();
    const status = req.response.statusCode;
    const ok = status >= 200 && status < 300;
    return { ok, status, data, error: ok ? null : (data && data.error) || `HTTP ${status}` };
  } catch (e) {
    const status = req.response ? req.response.statusCode : 0;
    return { ok: false, status, data: null, error: String(e.message || e) };
  }
}

async function showError(message) {
  const a = new Alert();
  a.title = "widget-share";
  a.message = message;
  a.addAction("OK");
  await a.presentAlert();
}

// ---------- Form page ----------
function formHtml(initial) {
  const data = JSON.stringify({ ...initial, accents: ACCENTS, accentsDark: ACCENTS_DARK, limits: LIMITS, tagline: TAGLINE }).replace(
    /</g,
    "\\u003c",
  );
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<style>
  :root { --accent: #F947AE; --accent-dark: #C23788; --navy: #01142D; }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body { margin: 0; padding: 20px 16px 40px; background: #000B1C; color: #F8F6FA;
         font: 500 16px "Avenir Next", -apple-system, system-ui, sans-serif; }
  .din { font-family: "DIN Condensed", "DINCondensed-Bold", "Arial Narrow", sans-serif; font-weight: 700; }
  h1 { font-size: 30px; letter-spacing: .5px; margin: 0 0 14px; line-height: 1; }
  .card { position: relative; background: var(--navy); padding: 18px 16px 16px;
          border-radius: 22px; margin-bottom: 22px; }
  /* Same bar as the widget: 3px in from the edge, following the rounded
     corners only for its own thickness so the ends taper. */
  .card::before { content: ""; position: absolute; top: 3px; left: 3px; right: 3px; height: 19px;
          border: 4px solid var(--accent); border-bottom: 0; border-radius: 19px 19px 0 0;
          clip-path: inset(0 0 15px 0); }
  .head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  .avatar { width: 38px; height: 38px; background: var(--accent) center/cover; display: grid; border: 2px solid var(--accent);
            place-items: center; font-size: 27px; line-height: 1; padding-top: 8px; flex: none; }
  .avatar.photo { background-color: var(--accent-dark); } /* shows through transparent pictures */
  .title { font-size: 30px; line-height: 1; padding-top: 9px; text-transform: uppercase;
           white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tag { display: flex; align-items: center; font-size: 15px; margin-bottom: 8px; }
  .tag .plus { color: var(--accent); font: 600 12px -apple-system, system-ui, sans-serif; margin-right: 1px; }
  .tag .heart { color: var(--accent); font-size: 17px; margin-right: 7px; }
  .desc { font-weight: 400; font-size: 16px; display: -webkit-box; -webkit-line-clamp: 2;
          -webkit-box-orient: vertical; overflow: hidden; }
  .placeholder { opacity: .45; }
  label { display: block; font-size: 13px; text-transform: uppercase; letter-spacing: .5px;
          opacity: .7; margin: 16px 0 6px; }
  .count { float: right; }
  input, textarea { width: 100%; padding: 12px; border-radius: 10px; border: 1px solid #1E3156;
                    background: #0A1B36; color: #F8F6FA; font: inherit; }
  textarea { height: 90px; resize: none; }
  input:focus, textarea:focus { outline: none; border-color: var(--accent); }
  .schemes { display: flex; gap: 10px; }
  .schemes button { flex: 1; padding: 12px; border-radius: 10px; border: 2px solid transparent;
                    background: #0A1B36; color: #F8F6FA; font: inherit; }
  .schemes button .dot { display: inline-block; width: 12px; height: 12px; border-radius: 50%;
                         margin-right: 8px; vertical-align: -1px; }
  .schemes button.on { border-color: var(--accent); }
  .send { width: 100%; margin-top: 26px; padding: 16px 15px 12px; border: 0; border-radius: 12px;
          background: var(--accent); color: #fff; font-size: 24px; letter-spacing: .5px; line-height: 1; }
  .send:disabled { opacity: .5; }
  .status { margin-top: 14px; text-align: center; min-height: 20px; white-space: pre-line; }
  .status.error { color: #ff8a8a; }
</style></head>
<body>
  <h1 class="din">NEW MISSION</h1>
  <div class="card">
    <div class="head"><div class="avatar din" id="pAvatar"></div><div class="title din" id="pTitle"></div></div>
    <div class="tag"><span class="plus">+</span><span class="heart">&#9829;&#xFE0E;</span><span id="pName"></span></div>
    <div class="desc" id="pDesc"></div>
  </div>

  <label>Title <span class="count" id="cTitle"></span></label>
  <input id="title" autocomplete="off" placeholder="Go to Sound Go Round">

  <label>Description <span class="count" id="cDesc"></span></label>
  <textarea id="desc" placeholder="What should they do?"></textarea>

  <label>Colour scheme</label>
  <div class="schemes">
    <button data-scheme="pink"><span class="dot"></span>Pink</button>
    <button data-scheme="blue"><span class="dot"></span>Blue</button>
  </div>

  <button class="send din" id="send">SEND MISSION</button>
  <div class="status" id="status"></div>

<script>
  const D = ${data};
  const $ = (id) => document.getElementById(id);
  const len = (s) => [...s].length;
  let scheme = D.accents[D.scheme] ? D.scheme : "pink";

  $("title").maxLength = D.limits.title * 2;
  $("desc").maxLength = D.limits.description * 2;
  $("pName").textContent = D.name + " " + D.tagline;
  if (D.avatar) {
    const type = D.avatar.startsWith("iVBOR") ? "png" : "jpeg";
    $("pAvatar").style.backgroundImage = "url(data:image/" + type + ";base64," + D.avatar + ")";
    $("pAvatar").classList.add("photo");
  }
  else $("pAvatar").textContent = (D.name || "?").charAt(0).toUpperCase();
  document.querySelectorAll(".schemes .dot").forEach((dot) => {
    dot.style.background = D.accents[dot.parentElement.dataset.scheme];
  });

  function render() {
    const t = $("title").value.trim(), d = $("desc").value.trim();
    $("pTitle").textContent = t || "Mission title";
    $("pTitle").classList.toggle("placeholder", !t);
    $("pDesc").textContent = d || "Mission description";
    $("pDesc").classList.toggle("placeholder", !d);
    $("cTitle").textContent = len(t) + "/" + D.limits.title;
    $("cDesc").textContent = len(d) + "/" + D.limits.description;
    document.documentElement.style.setProperty("--accent", D.accents[scheme]);
    document.documentElement.style.setProperty("--accent-dark", D.accentsDark[scheme]);
    document.querySelectorAll(".schemes button").forEach((b) => b.classList.toggle("on", b.dataset.scheme === scheme));
    const ok = t && d && len(t) <= D.limits.title && len(d) <= D.limits.description;
    $("send").disabled = !ok || sending;
  }

  let sending = false;
  $("title").addEventListener("input", render);
  $("desc").addEventListener("input", render);
  document.querySelectorAll(".schemes button").forEach((b) =>
    b.addEventListener("click", () => { scheme = b.dataset.scheme; render(); }));

  $("send").addEventListener("click", () => {
    if (!window.onSubmit) return;
    sending = true;
    setStatus("Sending…", false);
    render();
    window.onSubmit({ title: $("title").value.trim(), description: $("desc").value.trim(), scheme });
  });

  function setStatus(text, isError) {
    $("status").textContent = text;
    $("status").classList.toggle("error", !!isError);
  }

  window.showResult = (ok, message) => {
    setStatus(message, !ok);
    if (ok) { $("send").textContent = "SENT ✓"; $("send").disabled = true; return; }
    sending = false;
    render();
  };

  render();
</script>
</body></html>`;
}
