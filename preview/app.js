import { createRuntime, Font, renderWidget, runScript, ScriptableImage } from "./scriptable-shim.js";

// iPhone 15/16 Pro medium widget size, in points.
const SIZES = {
  medium: { width: 338, height: 158 },
};
const LIMITS = { title: 20, description: 80 };
const API_BASE = "https://preview.local";
const STORE = "widget-share-preview";

// Files the scripts save on the "phone", kept between runs and reloads.
const FILES_KEY = "widget-share-preview-files";
const phoneFiles = new Map(JSON.parse(localStorage.getItem(FILES_KEY) || "[]"));
const setFile = phoneFiles.set.bind(phoneFiles);
phoneFiles.set = (k, v) => {
  setFile(k, v);
  try {
    // Only text files are kept; pictures (e.g. the background cache) aren't.
    localStorage.setItem(FILES_KEY, JSON.stringify([...phoneFiles].filter(([, v]) => typeof v === "string")));
  } catch (e) {
    log(`⚠ couldn't save preview files: ${e.message}`);
  }
  return phoneFiles;
};

const SAMPLE = {
  mode: "mission",
  name: "Jordan",
  title: "Go to Sound Go Round",
  description: "Remember that cute, weird little thing Riley mentioned and get it for them",
  scheme: "pink",
  avatar: null, // base64 JPEG/PNG
  pictures: [], // the group's shared recent pictures, newest first
  zoom: 1.5,
};

const $ = (id) => document.getElementById(id);
let state = { ...SAMPLE, ...JSON.parse(localStorage.getItem(STORE) || "{}") };
let sources = {};

// ---------- Log ----------
function log(line) {
  const el = $("log");
  const time = new Date().toLocaleTimeString([], { hour12: false });
  el.textContent = `${time} ${line}\n` + el.textContent.slice(0, 4000);
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $("toast").classList.remove("show"), 1800);
}

// ---------- Fake API (mirrors the real server's responses) ----------
const len = (s) => [...s].length;

function me() {
  return { id: 1, name: state.name, avatar: state.avatar };
}

function mission() {
  return {
    id: 1,
    title: state.title,
    description: state.description,
    scheme: state.scheme,
    createdAt: new Date().toISOString(),
    sender: { id: 1, name: state.name, avatar: state.avatar },
  };
}

// The compose form passes online=true: it is always shown as if the server
// were reachable, whatever the widgets are showing.
async function fakeApi(method, path, body, { online = false } = {}) {
  await new Promise((r) => setTimeout(r, 120));
  const mode = online && !["mission", "empty"].includes(state.mode) ? "mission" : state.mode;
  if (mode === "down" || mode === "offline") throw new Error("The network connection was lost.");
  if (mode === "rejected") return { status: 401, json: { error: "Invalid or missing token" } };

  if (method === "GET" && path === "/background.jpg") {
    return backgroundPicture ? { status: 200, image: backgroundPicture } : { status: 404, json: { error: "Not found" } };
  }
  if (method === "GET" && path === "/api/pictures") {
    return { status: 200, json: { pictures: state.pictures || [] } };
  }
  if (method === "GET" && path === "/api/latest") {
    return { status: 200, json: { me: me(), mission: mode === "empty" ? null : mission() } };
  }
  if (method === "POST" && path === "/api/send") {
    const details = {};
    const title = (body.title || "").trim();
    const description = (body.description || "").trim();
    if (!title) details.title = "Title is required";
    else if (len(title) > LIMITS.title) details.title = `Title must be at most ${LIMITS.title} characters`;
    if (!description) details.description = "Description is required";
    else if (len(description) > LIMITS.description)
      details.description = `Description must be at most ${LIMITS.description} characters`;
    if (!["pink", "blue"].includes(body.scheme)) details.scheme = "Scheme must be one of: pink, blue";
    if (Object.keys(details).length) return { status: 400, json: { error: "Invalid mission", details } };

    Object.assign(state, { title, description, scheme: body.scheme, mode: "mission" });
    if (body.avatar) share(body.avatar);
    save();
    syncControls();
    renderWidgets();
    toast("Mission sent: widgets updated");
    return { status: 201, json: { mission: mission() } };
  }
  return { status: 404, json: { error: "Not found" } };
}

// Like the server: the picture becomes yours and joins the shared ones.
function share(avatar) {
  state.avatar = avatar;
  state.pictures = [avatar, ...(state.pictures || []).filter((p) => p !== avatar)].slice(0, 5);
}

function keychainFor(mode) {
  const k = new Map();
  if (mode !== "demo") {
    k.set("widget-share.apiBase", API_BASE);
    k.set("widget-share.token", "preview-token");
  }
  return k;
}

// The default background picture, served by the fake API at /background.jpg
// like Vercel serves public/background.jpg.
let backgroundPicture = null;
async function loadBackgroundPicture() {
  try {
    backgroundPicture = await ScriptableImage.load(`/public/background.jpg?${Date.now()}`);
    if (!backgroundPicture.size.width) backgroundPicture = null;
  } catch (e) {
    backgroundPicture = null;
  }
}

function filesFor(mode) {
  const files = new Map();
  if (mode === "offline") {
    files.set("/cache/widget-share-latest.json", JSON.stringify({ me: me(), mission: mission() }));
  }
  return files;
}

// ---------- Widgets ----------
let renderRun = 0;

async function renderWidgets() {
  const source = sources["mission-card.js"];
  if (!source) return;
  const run = ++renderRun;
  const slots = [...document.querySelectorAll(".slot")];
  await Promise.all(slots.map((slot) => renderSlot(slot, source, () => run === renderRun)));
}

async function renderSlot(slot, source, isCurrent) {
  {
    const family = slot.dataset.family;
    const size = SIZES[family];
    let widget = null;
    const runtime = createRuntime({
      keychain: keychainFor(state.mode),
      files: filesFor(state.mode),
      api: fakeApi,
      log: family === "medium" ? (l) => log(`[widget] ${l}`) : () => {},
      config: { runsInWidget: true, runsInApp: false, widgetFamily: family },
      onSetWidget: (w) => (widget = w),
      widgetHooks: { present: (w) => (widget = w) },
      name: "mission-card",
    });
    try {
      await runScript(source, runtime);
      if (!widget) throw new Error("The script didn't call Script.setWidget()");
      if (!isCurrent()) return;
      const node = renderWidget(widget, size);
      node.title = widget.url ? `Tap opens: ${widget.url}` : "";
      node.onclick = (e) => {
        // Like iOS: a widget action (the ↻) reloads the widget in place and
        // takes precedence over the widget's URL.
        const action = e.target.closest("[data-widget-action]");
        if (action) {
          toast(`Widget action "${action.dataset.widgetAction}": reloading`);
          renderWidgets();
          return;
        }
        if (widget.url) {
          toast(`Tap → ${decodeURIComponent(widget.url)}`);
          runCompose();
        }
      };
      slot.replaceChildren(node, label(family));
      node._fit();
    } catch (err) {
      if (!isCurrent()) return;
      const box = document.createElement("div");
      box.className = "error";
      Object.assign(box.style, { width: `${size.width}px`, height: `${size.height}px` });
      box.textContent = `${family}: ${err.message}\n\n${err.stack || ""}`;
      slot.replaceChildren(box, label(family));
      log(`✖ ${family}: ${err.message}`);
    }
  }
}

function label(family) {
  const el = document.createElement("div");
  el.className = "name";
  el.textContent = `Scriptable · ${family}`;
  return el;
}

// ---------- Compose form ----------
let composeRun = 0;
let closeSheet = () => {};

async function runCompose() {
  const source = sources["send-mission.js"];
  if (!source) return;
  const run = ++composeRun;
  closeSheet();
  const frame = $("composeFrame");
  frame.srcdoc = "";

  const runtime = createRuntime({
    keychain: keychainFor("mission"),
    files: phoneFiles,
    api: (m, p, b) => fakeApi(m, p, b, { online: true }),
    log: (l) => log(`[form] ${l}`),
    config: { runsInWidget: false, runsInApp: true, widgetFamily: null },
    onAlert: async () => -1, // e.g. Connection settings: cancelled
    pickPhoto: pickPhotoFile, // "+" in the form opens a file chooser

    webView: {
      load: (html) =>
        new Promise((resolve) => {
          if (run !== composeRun) return;
          frame.onload = () => resolve(frame);
          frame.srcdoc = html;
        }),
      present: () =>
        new Promise((resolve) => {
          closeSheet = () => {
            closeSheet = () => {};
            resolve();
          };
        }),
    },
    name: "send-mission",
  });

  try {
    await runScript(source, runtime);
    if (run === composeRun) {
      log("[form] script finished");
      setTimeout(() => run === composeRun && runCompose(), 600);
    }
  } catch (err) {
    log(`✖ form: ${err.message}`);
  }
}

// ---------- Controls ----------
function save() {
  localStorage.setItem(STORE, JSON.stringify(state));
}

function syncControls() {
  $("mode").value = state.mode;
  $("name").value = state.name;
  $("title").value = state.title;
  $("description").value = state.description;
  for (const r of document.querySelectorAll("input[name=scheme]")) r.checked = r.value === state.scheme;
  $("avatarPreview").src = state.avatar
    ? dataUrl(state.avatar)
    : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
  $("zoom").value = state.zoom;
  $("zoomWidgets").style.zoom = state.zoom;
  $("zoomPhone").style.zoom = Math.min(1, state.zoom);
  $("cTitle").textContent = `${len(state.title)}/${LIMITS.title}`;
  $("cDesc").textContent = `${len(state.description)}/${LIMITS.description}`;
}

function bind(id, key, { compose = false } = {}) {
  $(id).addEventListener("input", (e) => {
    state[key] = e.target.value;
    save();
    syncControls();
    renderWidgets();
    if (compose) runCompose();
  });
}
bind("mode", "mode");
bind("name", "name", { compose: true });
bind("title", "title");
bind("description", "description");
for (const r of document.querySelectorAll("input[name=scheme]")) {
  r.addEventListener("change", () => {
    state.scheme = r.value;
    save();
    renderWidgets();
  });
}
$("zoom").addEventListener("input", (e) => {
  state.zoom = Number(e.target.value);
  save();
  syncControls();
});
$("avatarPick").onclick = () => $("avatarFile").click();
$("avatarFile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  share(await squarePngBase64(file, 180));
  save();
  syncControls();
  renderWidgets();
  runCompose();
};
$("avatarClear").onclick = () => {
  state.avatar = null;
  save();
  syncControls();
  renderWidgets();
  runCompose();
};
$("reset").onclick = () => {
  state = { ...SAMPLE, zoom: state.zoom };
  phoneFiles.clear(); // forget files saved on the "phone" too
  localStorage.removeItem(FILES_KEY);
  save();
  syncControls();
  renderWidgets();
  runCompose();
};
$("restartCompose").onclick = () => runCompose();
$("closeSheet").onclick = () => closeSheet();

// Same crop/shrink as send-mission does on the phone. PNG keeps transparency.
async function squarePngBase64(file, size) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas
    .getContext("2d")
    .drawImage(bitmap, (bitmap.width - side) / 2, 0, side, side, 0, 0, size, size); // tall pictures from the top
  return canvas.toDataURL("image/png").split(",")[1];
}

// Stands in for the photo library: resolves with the chosen file as an
// image, or null if the chooser is cancelled.
function pickPhotoFile() {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return resolve(null);
      const url = await new Promise((r) => {
        const reader = new FileReader();
        reader.onload = () => r(reader.result);
        reader.readAsDataURL(file);
      });
      resolve(await ScriptableImage.load(url));
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

function dataUrl(b64) {
  return `data:image/${b64.startsWith("iVBOR") ? "png" : "jpeg"};base64,${b64}`;
}

// ---------- Live reload ----------
async function loadSources() {
  for (const file of ["mission-card.js", "send-mission.js"]) {
    sources[file] = await (await fetch(`/scriptable/${file}`, { cache: "no-store" })).text();
  }
}

function connectLive() {
  const events = new EventSource("/events");
  events.onopen = () => ($("live").innerHTML = "<b>●</b> Live: reloads when files change");
  events.onerror = () => ($("live").textContent = "○ Disconnected: is `npm run preview` running?");
  events.onmessage = async (e) => {
    const { dir, file } = JSON.parse(e.data);
    if (dir === "preview") return location.reload();
    if (!file.endsWith(".js")) return;
    await loadSources();
    log(`↻ ${file} changed`);
    if (file === "mission-card.js") renderWidgets();
    if (file === "send-mission.js") runCompose();
  };
}

// ---------- Start ----------
syncControls();
void new Font("HelveticaNeue-CondensedBlack", 20).cssParts; // registers the local font
await document.fonts.load('900 20px "sc-HelveticaNeue-CondensedBlack"').catch(() => {});
await loadBackgroundPicture();
await loadSources();
renderWidgets();
runCompose();
connectLive();
