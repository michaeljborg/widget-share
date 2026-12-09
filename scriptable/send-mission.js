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
// The form reports taps by opening links like this, which the script catches.
const ACTION_URL = "widgetshare://action?";

const LIMITS = { title: 20, description: 80 };
const ACCENTS = { pink: "#F947AE", blue: "#4CB4FF" };
// Behind pictures with a transparent background (same as mission-card)
const ACCENTS_DARK = { pink: "#C23788", blue: "#3B8CC7" };
const TAGLINE = "will appreciate this";
const AVATAR_SIZE = 180; // px, square: 3x the widget's 38pt picture, with room to spare
const RECENT_MAX = 5; // pictures shown: your group's last 5, shared on the server
// Same background picture and shade as mission-card
const BACKGROUND_PATH = "/background.jpg";
const BACKGROUND_SAVED = "widget-share-background-v1.jpg";
const BACKGROUND_SHADE = 0.8;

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

if (me) await compose(me);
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

// Crops to a square and shrinks to AVATAR_SIZE, as base64 PNG. Wide pictures
// are cropped from the centre, tall ones from the top: a cut-out of a person is
// trimmed close to them, so its top is the top of the head.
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
  ctx.drawImageInRect(img, new Rect((AVATAR_SIZE - w) / 2, 0, w, h));
  return Data.fromPNG(ctx.getImage()).toBase64String();
}

// ---------- Recent pictures ----------
// The last RECENT_MAX pictures either of you sent (base64), newest first,
// kept on the server so you both can reuse them. Your current picture
// comes first. A newly picked one is shared once you send it.
async function loadPictures(me) {
  const res = await api(settings, "GET", "/api/pictures");
  const shared = res.ok && Array.isArray(res.data.pictures) ? res.data.pictures : [];
  return me.avatar ? withFirst(shared, me.avatar) : shared.slice(0, RECENT_MAX);
}

function withFirst(list, picture) {
  return [picture, ...list.filter((p) => p !== picture)].slice(0, RECENT_MAX);
}

// ---------- Background picture ----------
// The widget's background picture (same as mission-card), shrunk and
// returned as base64 JPEG for the form's preview card. Null if none.
async function loadBackground() {
  const img = await loadBackgroundPicture(settings.apiBase);
  return img ? shrinkJpeg(img, 800) : null;
}

// The background picture, downloaded from the server once and kept on the
// phone (also for offline use). Null until it has been downloaded.
async function loadBackgroundPicture(apiBase) {
  const fm = FileManager.local();
  const saved = fm.joinPath(fm.documentsDirectory(), BACKGROUND_SAVED);
  try {
    if (fm.fileExists(saved)) return fm.readImage(saved);
  } catch (e) {}
  if (!apiBase) return null;
  try {
    const req = new Request(apiBase.replace(/\/+$/, "") + BACKGROUND_PATH);
    req.timeoutInterval = 10;
    const img = await req.loadImage();
    if (req.response.statusCode === 200 && img) {
      fm.writeImage(saved, img);
      return img;
    }
  } catch (e) {} // offline: try again next time
  return null;
}

function shrinkJpeg(img, maxWidth) {
  const scale = Math.min(1, maxWidth / img.size.width);
  const ctx = new DrawContext();
  ctx.size = new Size(img.size.width * scale, img.size.height * scale);
  ctx.respectScreenScale = false;
  ctx.drawImageInRect(img, new Rect(0, 0, ctx.size.width, ctx.size.height));
  return Data.fromJPEG(ctx.getImage()).toBase64String();
}

// ---------- Compose ----------
// Shows the form. A tap on "send", "+" (newPicture) or "Connection settings"
// opens an ACTION_URL link carrying what was tapped; shouldAllowRequest
// catches it, so the page never navigates. Picture choices happen inside the
// form.
// Don't wait for the page with evaluateJavaScript(..., true) instead: on iOS
// that blanks the page if it starts before the sheet has finished opening.
async function compose(me) {
  const scheme = Keychain.contains(KEY_SCHEME) ? Keychain.get(KEY_SCHEME) : "pink";
  let pictures = await loadPictures(me);
  const wv = new WebView();
  const background = await loadBackground();
  // Starts on your current picture, or on your initial if you have none yet.
  const picture = me.avatar ? 0 : null;

  let busy = false; // one action at a time; taps meanwhile are ignored
  let pending = Promise.resolve();
  wv.shouldAllowRequest = (request) => {
    const url = String(request.url || "");
    if (!url.toLowerCase().startsWith(ACTION_URL.split(":")[0] + ":")) return true; // loading the form itself
    if (!busy) {
      busy = true;
      pending = Promise.resolve()
        .then(() => handle(readAction(url)))
        .catch((e) => wv.evaluateJavaScript(`showResult(false, ${JSON.stringify(`Something went wrong: ${e.message || e}`)})`))
        .finally(() => (busy = false));
    }
    return false;
  };

  await wv.loadHTML(formHtml({ name: me.name, scheme, pictures, picture, background }));
  await wv.present(false); // until the sheet is closed
  await pending; // let a send that's under way finish

  // The JSON after the "?". iOS may hand the link over already decoded.
  function readAction(url) {
    const raw = url.slice(url.indexOf("?") + 1);
    try {
      return JSON.parse(decodeURIComponent(raw));
    } catch (e) {
      return JSON.parse(raw);
    }
  }

  async function handle(action) {
    if (action.action === "newPicture") {
      let img = null;
      try {
        img = await Photos.fromLibrary();
      } catch (e) {} // picker dismissed
      if (img) pictures = withFirst(pictures, squarePng(img));
      await wv.evaluateJavaScript(`setPictures(${JSON.stringify(pictures)}, ${img ? 0 : "null"})`);
      return;
    }

    if (action.action === "settings") {
      const s = await askSettings();
      if (s) settings = s;
      await wv.evaluateJavaScript("setStatus('', false)");
      return;
    }

    // Send. Only upload the picture if it isn't already the one the server has.
    const chosen = pictures[action.picture] || null;
    const res = await api(settings, "POST", "/api/send", {
      title: action.title,
      description: action.description,
      scheme: action.scheme,
      avatar: chosen && chosen !== me.avatar ? chosen : undefined,
    });
    if (res.ok) {
      Keychain.set(KEY_SCHEME, action.scheme);
      if (chosen) me.avatar = chosen;
      await wv.evaluateJavaScript(`showResult(true, ${JSON.stringify("Sent! Swipe down to close.")})`);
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
  const data = JSON.stringify({ ...initial, shade: BACKGROUND_SHADE, accents: ACCENTS, accentsDark: ACCENTS_DARK, limits: LIMITS, tagline: TAGLINE, actionUrl: ACTION_URL }).replace(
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
  .card { position: relative; background: var(--navy); padding: 18px 16px 16px;
          border-radius: 22px; margin-bottom: 22px; }
  /* Same bar as the widget, drawn by drawBar() below. */
  .bar { position: absolute; top: 0; left: 0; width: 100%; height: 8px; overflow: visible; }
  .bar path { fill: var(--accent); }
  .head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
  .avatar { width: 38px; height: 38px; background: var(--accent) center/cover no-repeat; background-origin: border-box; display: grid; border: 2px solid var(--accent);
            place-items: center; font-size: 27px; line-height: 1; padding-top: 8px; flex: none; }
  .avatar.photo { background-color: var(--accent-dark); } /* shows through transparent pictures */
  .title { font-size: 30px; line-height: 1; padding-top: 9px; text-transform: uppercase; min-width: 0;
           white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* The widget's ↻ (see addRefresh in mission-card); only for show here. */
  .refresh { margin-left: auto; width: 28px; flex: none; text-align: center;
             color: rgba(248, 246, 250, .5); font: 500 17px -apple-system, system-ui, sans-serif; }
  .tag { display: flex; align-items: center; font-size: 15px; margin-bottom: 8px; }
  .tag .plus { color: var(--accent); font: 600 12px -apple-system, system-ui, sans-serif; margin-right: 1px; }
  .tag .heart { color: var(--accent); font-size: 17px; margin-right: 7px; }
  .desc { font-weight: 400; font-size: 16px; display: -webkit-box; -webkit-line-clamp: 2;
          -webkit-box-orient: vertical; overflow: hidden; }
  .placeholder { opacity: .45; }
  .pictures { display: flex; gap: 8px; }
  .pictures button { width: 50px; height: 50px; padding: 0; border-radius: 8px; flex: none;
                     border: 2px solid transparent; background: var(--accent-dark) center/cover no-repeat;
                     background-origin: border-box; } /* fill under the border; no repeated edge */
  .pictures button.on { border-color: var(--accent); box-shadow: 0 0 0 2px #000B1C inset; }
  .pictures .new { background: #0A1B36; border: 1px dashed #3A5280; color: #F8F6FA; font-size: 26px;
                   line-height: 1; }
  .pictures .none { background: var(--accent); color: #fff; font-size: 26px; padding-top: 6px; }
  .link { display: block; margin: 18px auto 0; background: none; border: 0; color: #F8F6FA;
          opacity: .55; font: inherit; font-size: 14px; text-decoration: underline; }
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
  <div class="card">
    <svg class="bar" aria-hidden="true"><path id="barPath"/></svg>
    <div class="head"><div class="avatar din" id="pAvatar"></div><div class="title din" id="pTitle"></div><span class="refresh" aria-hidden="true">&#8635;</span></div>
    <div class="tag"><span class="plus">+</span><span class="heart">&#9829;&#xFE0E;</span><span id="pName"></span></div>
    <div class="desc" id="pDesc"></div>
  </div>

  <label>Picture</label>
  <div class="pictures" id="pictures"></div>

  <label>Title <span class="count" id="cTitle"></span></label>
  <input id="title" autocomplete="off" placeholder="Go to Sound Go Round">

  <label>Description <span class="count" id="cDesc"></span></label>
  <textarea id="desc" placeholder="What should they do?"></textarea>

  <label>Colour scheme</label>
  <div class="schemes">
    <button data-scheme="pink"><span class="dot"></span>Pink</button>
    <button data-scheme="blue"><span class="dot"></span>Blue</button>
  </div>

  <button class="send din" id="send">SEND</button>
  <div class="status" id="status"></div>
  <button class="link" id="settings">Connection settings</button>

<script>
  const D = ${data};
  const $ = (id) => document.getElementById(id);
  const len = (s) => [...s].length;
  let scheme = D.accents[D.scheme] ? D.scheme : "pink";

  $("title").maxLength = D.limits.title * 2;
  $("desc").maxLength = D.limits.description * 2;
  $("pName").textContent = D.name + " " + D.tagline;
  const initial = (D.name || "?").charAt(0).toUpperCase();
  if (D.background) {
    // Same as the widget: the picture under a navy shade
    const shade = "rgba(1, 20, 45, " + D.shade + ")";
    document.querySelector(".card").style.background =
      "linear-gradient(" + shade + ", " + shade + "), url(data:image/jpeg;base64," + D.background + ") center/cover";
  }
  const imageUrl = (b64) => "url(data:image/" + (b64.startsWith("iVBOR") ? "png" : "jpeg") + ";base64," + b64 + ")";

  // Pictures: a "+" tile to add a new one, your initial if you have no picture
  // yet, then the group's recent ones (yours first).
  let pictures = D.pictures || [];
  let picture = D.picture; // index of the chosen picture, or null for your initial
  const offerInitial = D.picture === null;

  function renderPictures() {
    const row = $("pictures");
    row.replaceChildren();
    const add = document.createElement("button");
    add.className = "new";
    add.textContent = "+";
    add.setAttribute("aria-label", "New picture");
    add.addEventListener("click", () => act({ action: "newPicture" }));
    row.append(add);
    if (offerInitial) {
      const none = document.createElement("button");
      none.className = "none din";
      none.classList.toggle("on", picture === null);
      none.textContent = initial;
      none.setAttribute("aria-label", "No picture");
      none.addEventListener("click", () => { picture = null; renderPictures(); render(); });
      row.append(none);
    }
    pictures.forEach((b64, i) => {
      const b = document.createElement("button");
      b.style.backgroundImage = imageUrl(b64);
      b.classList.toggle("on", i === picture);
      b.setAttribute("aria-label", "Picture " + (i + 1));
      b.addEventListener("click", () => { picture = i; renderPictures(); render(); });
      row.append(b);
    });
    const av = $("pAvatar");
    if (picture !== null && pictures[picture]) {
      av.style.backgroundImage = imageUrl(pictures[picture]);
      av.classList.add("photo");
      av.textContent = "";
    } else {
      av.style.backgroundImage = "";
      av.classList.remove("photo");
      av.textContent = initial;
    }
  }

  window.setPictures = (list, chosen) => {
    pictures = list;
    if (chosen !== null) picture = chosen;
    renderPictures();
    setStatus("", false);
  };

  // Hands a request to the script by opening an action link, which the script
  // catches (the page doesn't navigate). The browser preview catches it with
  // window.scriptableNavigate instead.
  function act(data) {
    if (sending) return;
    const url = D.actionUrl + encodeURIComponent(JSON.stringify(data));
    if (window.scriptableNavigate) window.scriptableNavigate(url);
    else location.href = url;
  }
  document.querySelectorAll(".schemes .dot").forEach((dot) => {
    dot.style.background = D.accents[dot.parentElement.dataset.scheme];
  });

  function render() {
    const t = $("title").value.trim(), d = $("desc").value.trim();
    $("pTitle").textContent = t || "Title";
    $("pTitle").classList.toggle("placeholder", !t);
    $("pDesc").textContent = d || "Description";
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
    if (sending) return;
    const data = { action: "send", title: $("title").value.trim(), description: $("desc").value.trim(), scheme, picture };
    act(data);
    sending = true;
    setStatus("Sending…", false);
    render();
  });
  $("settings").addEventListener("click", () => act({ action: "settings" }));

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

  // The accent bar, the same shape as the widget's (see barPath in
  // mission-card): 3px in from the edge, 4px thick, its ends tapering to a
  // point along the 22px corners.
  function drawBar() {
    const W = document.querySelector(".card").clientWidth;
    const R = 22, g = 3, t = 4;
    const r = R - g;
    const dx = Math.sqrt(r * r - (r - t) * (r - t));
    $("barPath").setAttribute("d",
      "M" + (g + r - dx) + " " + (g + t) +
      " A" + r + " " + r + " 0 0 1 " + (g + r) + " " + g +
      " L" + (W - g - r) + " " + g +
      " A" + r + " " + r + " 0 0 1 " + (W - g - r + dx) + " " + (g + t) + " Z");
  }
  window.addEventListener("resize", drawBar);

  drawBar();
  renderPictures();
  render();
</script>
</body></html>`;
}
