// Two-phone demo: Jordan's and Riley's iPhones side by side, each running
// the real mission-card and send-mission scripts against one shared pretend
// server, so a mission sent from one phone shows up on the other.
// Open http://localhost:4321/demo (npm run preview). Add ?autoplay to play a
// scripted walkthrough, which `npm run demo:record` turns into docs/demo.gif.
import { createRuntime, Font, renderWidget, runScript, ScriptableImage } from "./scriptable-shim.js";

const WIDGET_SIZE = { width: 338, height: 158 };
const LIMITS = { title: 20, description: 80 };
const API_BASE = "https://demo.local";
const params = new URLSearchParams(location.search);
const AUTOPLAY = params.has("autoplay");
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const len = (s) => [...s].length;

// ---------- Mock pictures ----------
// Drawn here, so the demo needs no real photos. Ones without a background
// stand in for cut-outs from Photos: the card fills the theme colour behind them.
function picture(emoji, background) {
  const size = 180;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const x = canvas.getContext("2d");
  if (background) {
    const g = x.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, background[0]);
    g.addColorStop(1, background[1]);
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
  }
  x.font = `${size * 0.72}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(emoji, size / 2, size * 0.56);
  return canvas.toDataURL("image/png").split(",")[1];
}

const PICS = {
  fox: picture("🦊"),
  bear: picture("🐻"),
  dog: picture("🐶", ["#ffe29a", "#ffa99f"]),
  panda: picture("🐼"),
  cat: picture("🐱", ["#a1c4fd", "#c2e9fb"]),
  frog: picture("🐸"),
  tacos: picture("🌮", ["#fbd786", "#f7797d"]),
  plant: picture("🪴", ["#d4fc79", "#96e6a1"]),
};
// The "camera roll" the + button picks from.
const CAMERA_ROLL = ["dog", "cat", "tacos", "plant", "panda", "frog", "fox", "bear"];

// ---------- Pretend server (shared by both phones) ----------
const USERS = { jordan: { id: 1, name: "Jordan" }, riley: { id: 2, name: "Riley" } };
let server;

function seed() {
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  server = {
    avatars: { jordan: PICS.bear, riley: PICS.fox },
    pictures: [PICS.fox, PICS.bear, PICS.plant, PICS.tacos], // the group's last 5, newest first
    missions: [
      {
        id: 1,
        title: "Pick up dinner",
        description: "Tacos on the way home. Extra salsa, and grab some limes too.",
        scheme: "pink",
        createdAt: ago(40),
        sender: { ...USERS.riley, avatar: PICS.fox },
      },
    ],
  };
}

function apiFor(who) {
  const me = () => ({ ...USERS[who], avatar: server.avatars[who] });
  return async (method, path, body) => {
    await sleep(140);
    if (method === "GET" && path === "/background.jpg") {
      return backgroundPicture ? { status: 200, image: backgroundPicture } : { status: 404, json: { error: "Not found" } };
    }
    if (method === "GET" && path === "/api/latest") {
      return { status: 200, json: { me: me(), mission: server.missions[0] || null } };
    }
    if (method === "GET" && path === "/api/pictures") {
      return { status: 200, json: { pictures: server.pictures } };
    }
    if (method === "POST" && path === "/api/send") {
      const title = (body.title || "").trim();
      const description = (body.description || "").trim();
      const details = {};
      if (!title || len(title) > LIMITS.title) details.title = `Title must be 1-${LIMITS.title} characters`;
      if (!description || len(description) > LIMITS.description)
        details.description = `Description must be 1-${LIMITS.description} characters`;
      if (!["pink", "blue"].includes(body.scheme)) details.scheme = "Scheme must be one of: pink, blue";
      if (Object.keys(details).length) return { status: 400, json: { error: "Invalid mission", details } };
      if (body.avatar) {
        server.avatars[who] = body.avatar;
        server.pictures = [body.avatar, ...server.pictures.filter((p) => p !== body.avatar)].slice(0, 5);
      }
      const mission = {
        id: server.missions.length + 1,
        title,
        description,
        scheme: body.scheme,
        createdAt: new Date().toISOString(),
        sender: me(),
      };
      server.missions.unshift(mission);
      return { status: 201, json: { mission } };
    }
    return { status: 404, json: { error: "Not found" } };
  };
}

let backgroundPicture = null;
async function loadBackgroundPicture() {
  backgroundPicture = await ScriptableImage.load("/public/background.jpg").catch(() => null);
  if (backgroundPicture && !backgroundPicture.size.width) backgroundPicture = null;
}

// ---------- Home screen decoration ----------
const APPS = [
  ["Notes", "✎", "#ffd86b", "#f6b500"],
  ["Music", "♫", "#ff6b8b", "#fa2d55"],
  ["Weather", "☀", "#58b7ff", "#1d74f5"],
  ["Maps", "➤", "#7be07b", "#28b463"],
  ["Clock", "◷", "#3a3a3c", "#111"],
  ["Camera", "◉", "#9a9aa0", "#5b5b60"],
  ["Games", "♠", "#b18cff", "#7547ff"],
  ["Scriptable", "{ }", "#2b2b2e", "#0c0c0d"],
];
const DOCK = [
  ["✆", "#6ee27d", "#2fc24a"],
  ["✉", "#5ac8ff", "#1a8cff"],
  ["◎", "#7fd0ff", "#2a7fff"],
  ["♪", "#ff7a8a", "#ff375f"],
];
const icon = (glyph, a, b) => `<i style="background:linear-gradient(${a},${b})">${glyph}</i>`;

// ---------- A phone ----------
class Phone {
  constructor(who, mount) {
    this.who = who;
    this.api = apiFor(who);
    this.keychain = new Map([
      ["widget-share.apiBase", API_BASE],
      ["widget-share.token", `demo-token-${who}`],
    ]);
    this.files = new Map(); // what the scripts save on this phone (the background picture)
    this.renderRun = 0;
    this.close = null; // closes the send form, while it's open

    const el = $("phoneTemplate").content.firstElementChild.cloneNode(true);
    el.querySelector(".phone").classList.add(who);
    el.querySelector(".owner").textContent = `${USERS[who].name}'s iPhone`;
    el.querySelector(".apps").innerHTML = APPS.map(([n, g, a, b]) => `<div class="app">${icon(g, a, b)}${n}</div>`).join("");
    el.querySelector(".dock").innerHTML = DOCK.map(([g, a, b]) => `<div class="app">${icon(g, a, b)}</div>`).join("");
    mount.append(el);
    this.el = el.querySelector(".phone");
    this.slot = el.querySelector(".slot");
    this.frame = el.querySelector("iframe");
    this.roll = el.querySelector(".roll");
    el.querySelector(".grabber").onclick = () => this.close?.();
    el.querySelector(".dim").onclick = () => this.close?.();
    el.querySelector(".roll .cancel").onclick = () => this.pick?.(null);
    this.roll.querySelector(".grid").innerHTML = CAMERA_ROLL.map(
      (k) => `<img data-pic="${k}" src="data:image/png;base64,${PICS[k]}" alt="">`,
    ).join("");
    this.roll.querySelector(".grid").onclick = (e) => {
      const k = e.target.dataset?.pic;
      if (k) this.pick?.(k);
    };
  }

  runtime(extra) {
    return createRuntime({
      keychain: this.keychain,
      files: this.files,
      api: this.api,
      log: (l) => console.debug(`[${this.who}] ${l}`),
      onAlert: async () => -1,
      ...extra,
    });
  }

  // Runs mission-card and puts the result on the home screen.
  async renderWidget({ flash = false } = {}) {
    const run = ++this.renderRun;
    let widget = null;
    const runtime = this.runtime({
      config: { runsInWidget: true, runsInApp: false, widgetFamily: "medium" },
      onSetWidget: (w) => (widget = w),
      widgetHooks: { present: (w) => (widget = w) },
      name: "mission-card",
    });
    try {
      await runScript(sources["mission-card.js"], runtime);
      if (!widget) throw new Error("The script didn't call Script.setWidget()");
      if (run !== this.renderRun) return;
      const node = renderWidget(widget, WIDGET_SIZE);
      node.onclick = (e) => {
        // Like iOS: the ↻ reloads the widget in place; the rest opens the form.
        if (e.target.closest("[data-widget-action]")) this.refresh();
        else if (!this.close) this.formRun = this.openForm();
      };
      this.slot.replaceChildren(node);
      node._fit();
      if (flash) node.classList.add("flash");
    } catch (err) {
      const box = document.createElement("div");
      box.className = "error";
      box.textContent = `${err.message}\n\n${err.stack || ""}`;
      this.slot.replaceChildren(box);
    }
  }

  get refreshButton() {
    return this.slot.querySelector("[data-widget-action]");
  }

  async refresh() {
    const button = this.refreshButton;
    button?.classList.add("spin");
    await sleep(450);
    const before = server.missions[0]?.id;
    await this.renderWidget({ flash: before !== this.shownMission });
    this.shownMission = before;
  }

  // A refresh iOS starts by itself, on its own schedule: no tap needed.
  async autoRefresh() {
    const latest = server.missions[0]?.id;
    await this.renderWidget({ flash: latest !== this.shownMission });
    this.shownMission = latest;
    const screen = this.el.querySelector(".screen");
    const pill = this.el.querySelector(".pill");
    screen.classList.add("refreshed");
    pill.classList.add("show");
    clearTimeout(this.pillTimer);
    this.pillTimer = setTimeout(() => {
      screen.classList.remove("refreshed");
      pill.classList.remove("show");
    }, 3200);
  }

  // Runs send-mission in a sheet over the home screen. Resolves when the
  // script has finished (after the sheet is closed).
  async openForm() {
    let loaded;
    this.formLoaded = new Promise((r) => (loaded = r));
    this.frame.srcdoc = "";
    const runtime = this.runtime({
      config: { runsInWidget: false, runsInApp: true, widgetFamily: null },
      pickPhoto: () => this.pickPhoto(),
      webView: {
        load: (html) =>
          new Promise((resolve) => {
            this.frame.onload = () => {
              resolve(this.frame);
              loaded(this.frame);
            };
            this.frame.srcdoc = html;
          }),
        present: () =>
          new Promise((resolve) => {
            this.el.classList.add("open");
            this.close = () => {
              this.close = null;
              this.el.classList.remove("open");
              resolve();
            };
          }),
      },
      name: "send-mission",
    });
    try {
      await runScript(sources["send-mission.js"], runtime);
    } catch (err) {
      console.error(err);
    }
    if (!AUTOPLAY && this.shownMission !== server.missions[0]?.id) {
      // Back on the home screen: show what was sent here, nudge the other
      // phone's ↻, and have the pretend iOS refresh it soon if nobody taps.
      await this.refresh();
      for (const p of phones) if (p.shownMission !== server.missions[0]?.id) p.nudge();
      clearTimeout(iosTimer);
      iosTimer = setTimeout(iosRefresh, 6000);
    }
  }

  nudge() {
    const button = this.refreshButton;
    if (!button) return;
    button.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.5)", color: "#fff" }, { transform: "scale(1)" }],
      { duration: 700, iterations: 3 },
    );
  }

  // Stands in for Photos.fromLibrary(): a sheet of mock pictures.
  pickPhoto() {
    this.roll.classList.add("open");
    return new Promise((resolve) => {
      this.pick = async (key) => {
        this.pick = null;
        this.roll.classList.remove("open");
        resolve(key ? await ScriptableImage.load(`data:image/png;base64,${PICS[key]}`) : null);
      };
    });
  }

  // The form's document, once it has loaded.
  get doc() {
    return this.frame.contentDocument;
  }
}

// ---------- Clock and iOS's own refreshes ----------
const START_TIME = 9 * 60 + 41; // minutes after midnight
let now = START_TIME;
let iosTimer;

function setClock(minutes) {
  now = minutes;
  const text = `${Math.floor(now / 60) % 12 || 12}:${String(now % 60).padStart(2, "0")}`;
  for (const el of document.querySelectorAll(".status .time")) el.textContent = text;
}

// Fast-forwards the status bar clocks, a minute at a time.
async function passTime(minutes) {
  for (let i = 0; i < minutes; i++) {
    setClock(now + 1);
    await sleep(60);
  }
}

// Time passes and iOS refreshes every widget that's out of date, like it
// does every 15-60 minutes on a real phone.
async function iosRefresh() {
  await passTime(15);
  for (const p of phones) if (p.shownMission !== server.missions[0]?.id && !p.close) p.autoRefresh();
}

// ---------- Autoplay ----------
const finger = $("finger");

function centerOf(el, frame) {
  const r = el.getBoundingClientRect();
  if (!frame) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const f = frame.getBoundingClientRect();
  const scale = f.width / frame.offsetWidth;
  return { x: f.left + (r.left + r.width / 2) * scale, y: f.top + (r.top + r.height / 2) * scale };
}

async function moveTo(el, frame) {
  const { x, y } = centerOf(el, frame);
  if (!finger.classList.contains("on")) {
    finger.style.transition = "none";
    finger.style.left = `${x}px`;
    finger.style.top = `${y + 60}px`;
    finger.offsetWidth; // apply before animating
    finger.style.transition = "";
    finger.classList.add("on");
  }
  finger.style.transition = "opacity .2s, transform .12s, left .5s ease, top .5s ease";
  finger.style.left = `${x}px`;
  finger.style.top = `${y}px`;
  await sleep(560);
}

async function tap(el, frame) {
  await moveTo(el, frame);
  finger.classList.add("press");
  await sleep(130);
  el.click();
  finger.classList.remove("press");
  await sleep(220);
}

function lift() {
  finger.classList.remove("on");
}

async function type(phone, id, text) {
  const el = phone.doc.getElementById(id);
  await tap(el, phone.frame);
  lift();
  el.focus({ preventScroll: true });
  for (const ch of text) {
    el.value += ch;
    el.dispatchEvent(new phone.frame.contentWindow.Event("input"));
    await sleep(ch === " " ? 70 : 42);
  }
  el.blur();
  await sleep(250);
}

async function say(text) {
  const step = $("step");
  step.classList.add("fade");
  await sleep(220);
  step.textContent = text;
  step.classList.remove("fade");
}

const formButton = (phone, selector) => phone.doc.querySelector(selector);

async function sendMission(phone, { pick, picture, title, description, scheme }) {
  // Tap the card (not the ↻) to open the form.
  await tap(phone.slot.querySelector(".sc-widget").firstElementChild);
  lift();
  const opened = phone.formRun;
  await phone.formLoaded;
  await sleep(700);

  if (pick) {
    await tap(formButton(phone, "#pictures .new"), phone.frame);
    lift();
    await sleep(500);
    await tap(phone.roll.querySelector(`[data-pic="${pick}"]`));
    lift();
    await sleep(700);
  } else if (picture != null) {
    await tap(formButton(phone, `#pictures button[aria-label="Picture ${picture + 1}"]`), phone.frame);
    await sleep(300);
  }
  await type(phone, "title", title);
  await type(phone, "desc", description);
  await tap(formButton(phone, `.schemes [data-scheme="${scheme}"]`), phone.frame);
  await sleep(400);
  await tap(formButton(phone, "#send"), phone.frame);
  lift();
  while (!/Sent/.test(phone.doc.getElementById("status").textContent)) await sleep(50);
  await sleep(1300);
  await tap(phone.el.querySelector(".grabber"));
  lift();
  phone.close?.();
  await opened;
  await sleep(600);
}

async function tapRefresh(phone) {
  await tap(phone.refreshButton);
  lift();
  await sleep(1100);
}

async function autoplay() {
  const [jordan, riley] = phones;
  for (let loop = 1; ; loop++) {
    await say("Both home screens show the same mission card");
    await sleep(2600);

    await say("Jordan taps the card to send a new mission");
    await sendMission(jordan, {
      pick: "dog",
      title: "Movie night",
      description: "Pick a film, make popcorn, and save me the good side of the couch.",
      scheme: "blue",
    });

    await say("No tapping needed: iOS refreshes widgets by itself");
    await sleep(1600);
    await say("15 minutes pass…");
    await passTime(15);
    await Promise.all(phones.map((p) => p.autoRefresh()));
    await say("…and both cards have updated on their own");
    await sleep(3000);

    await say("Riley replies, reusing a shared picture");
    await sendMission(riley, {
      picture: 3, // the plant: after Riley's fox, Jordan's new dog and bear
      title: "Water the plants",
      description: "The basil is being dramatic again. Give it a drink before it faints.",
      scheme: "pink",
    });
    await say("Or tap ↻ to check straight away");
    await tapRefresh(riley);
    await say("…and it lands on Jordan's card");
    await tapRefresh(jordan);
    await sleep(2600);

    document.body.dataset.loops = String(loop); // the recorder waits for this
    await say("Both home screens show the same mission card");
    await reset();
    await sleep(400);
  }
}

// ---------- Start ----------
let sources = {};
let phones = [];

async function loadSources() {
  for (const file of ["mission-card.js", "send-mission.js"]) {
    sources[file] = await (await fetch(`/scriptable/${file}`, { cache: "no-store" })).text();
  }
}

async function reset() {
  seed();
  clearTimeout(iosTimer);
  setClock(START_TIME);
  for (const p of phones) {
    p.close?.();
    p.keychain.delete("widget-share.lastScheme");
    p.shownMission = server.missions[0]?.id;
  }
  await Promise.all(phones.map((p) => p.renderWidget()));
}

function fit() {
  const stage = $("stage");
  const scale = Math.min(innerWidth / stage.offsetWidth, innerHeight / stage.offsetHeight);
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

seed();
void new Font("DINCondensed-Bold", 20).cssParts; // registers the local fonts
void new Font("AvenirNext-Medium", 20).cssParts;
void new Font("AvenirNext-Regular", 20).cssParts;
await Promise.all([
  document.fonts.load('700 20px "sc-DINCondensed-Bold"'),
  document.fonts.load('500 20px "sc-AvenirNext-Medium"'),
  document.fonts.load('400 20px "sc-AvenirNext-Regular"'),
]).catch(() => {});
await Promise.all([loadBackgroundPicture(), loadSources()]);
phones = [new Phone("jordan", $("phones")), new Phone("riley", $("phones"))];
fit();
addEventListener("resize", fit);
await reset();
$("reset").onclick = (e) => {
  e.preventDefault();
  reset();
};
if (AUTOPLAY) document.body.classList.add("autoplay");
fit();
document.body.dataset.ready = "1";
if (AUTOPLAY) autoplay();
