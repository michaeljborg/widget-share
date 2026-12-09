// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: flask;

// widget-share TEST: try the real widget and send form on your phone with
// no server. A pretend server keeps the latest mission on this phone.
//
// - Home screen: add a Medium Scriptable widget, Script: widget-share-test.
// - Run this script (or tap the widget) to open the send form.
//
// It downloads the current mission-card and send-mission from GitHub each
// time (keeping a copy for offline use), so it always tests the latest code.
// It doesn't touch the real scripts' connection settings.

const REPO_RAW = "https://raw.githubusercontent.com/michaeljborg/widget-share/main";
// The pretend server's address. Real requests to it (the background
// picture) go to the repo's public/ folder, as Vercel would serve them.
const API_BASE = `${REPO_RAW}/public`;
const STATE_FILE = "widget-share-test-state.json";
const START = {
  me: { id: 1, name: "Jordan", avatar: null },
  mission: {
    id: 1,
    title: "Pick up dinner",
    description: "Pick up Jordan's steak dinner from The Keg. He is very hungry.",
    scheme: "blue",
    sender: { id: 1, name: "Jordan", avatar: null },
  },
};

const fm = FileManager.local();
const statePath = fm.joinPath(fm.documentsDirectory(), STATE_FILE);

// ---------- Pretend server ----------
function readState() {
  try {
    if (fm.fileExists(statePath)) return JSON.parse(fm.readString(statePath));
  } catch (e) {}
  return JSON.parse(JSON.stringify(START));
}

function writeState(state) {
  fm.writeString(statePath, JSON.stringify(state));
}

const RealRequest = Request;

// Answers /api/latest and /api/send itself; anything else (the background
// picture) is a real download.
class TestRequest {
  constructor(url) {
    this.url = url;
    this.method = "GET";
    this.headers = {};
    this.body = null;
    this.timeoutInterval = 60;
    this.response = null;
  }

  async loadJSON() {
    const path = this.url.startsWith(API_BASE) ? this.url.slice(API_BASE.length) : this.url;
    const state = readState();
    if (this.method === "GET" && path === "/api/latest") {
      if (state.mission) state.mission.sender.avatar = state.me.avatar; // like the real server
      this.response = { statusCode: 200 };
      return { me: state.me, mission: state.mission };
    }
    if (this.method === "GET" && path === "/api/pictures") {
      this.response = { statusCode: 200 };
      return { pictures: state.pictures || [] };
    }
    if (this.method === "POST" && path === "/api/send") {
      const body = JSON.parse(this.body || "{}");
      if (body.avatar) {
        state.me.avatar = body.avatar;
        state.pictures = [body.avatar, ...(state.pictures || []).filter((p) => p !== body.avatar)].slice(0, 5);
      }
      state.mission = {
        id: Date.now(),
        title: body.title,
        description: body.description,
        scheme: body.scheme,
        sender: { ...state.me },
      };
      writeState(state);
      this.response = { statusCode: 201 };
      return { mission: state.mission };
    }
    this.response = { statusCode: 404 };
    return { error: "Not found" };
  }

  async loadImage() {
    const req = new RealRequest(this.url);
    req.timeoutInterval = this.timeoutInterval;
    const img = await req.loadImage();
    this.response = req.response;
    return img;
  }
}

// The real scripts see these settings; the real ones stay untouched.
const TEST_KEYS = { "widget-share.apiBase": API_BASE, "widget-share.token": "test" };
const TestKeychain = {
  contains: (k) => k in TEST_KEYS || Keychain.contains(`test.${k}`),
  get: (k) => (k in TEST_KEYS ? TEST_KEYS[k] : Keychain.get(`test.${k}`)),
  set: (k, v) => {
    if (!(k in TEST_KEYS)) Keychain.set(`test.${k}`, v);
  },
  remove: (k) => {
    if (!(k in TEST_KEYS)) Keychain.remove(`test.${k}`);
  },
};

// ---------- Running the real scripts ----------
const BUILT_INS = [
  "Alert", "Color", "Data", "Device", "DrawContext", "FileManager", "Font", "Image", "LinearGradient",
  "ListWidget", "Path", "Photos", "Point", "Rect", "Script", "Size", "WebView", "args", "config", "console",
];

async function loadSource(name) {
  const copy = fm.joinPath(fm.documentsDirectory(), `widget-share-test-${name}`);
  try {
    const req = new RealRequest(`${REPO_RAW}/scriptable/${name}`);
    req.timeoutInterval = 15;
    const source = await req.loadString();
    if (req.response.statusCode === 200) {
      fm.writeString(copy, source);
      return source;
    }
  } catch (e) {}
  if (fm.fileExists(copy)) return fm.readString(copy);
  throw new Error(`Couldn't download ${name}. Check your internet connection.`);
}

async function run(name) {
  let source = await loadSource(name);
  // Tapping the test widget opens this script's send form, not send-mission.
  source = source
    .replace('const COMPOSE_SCRIPT = "send-mission";', `const COMPOSE_SCRIPT = ${JSON.stringify(Script.name())};`)
    .replace("encodeURIComponent(COMPOSE_SCRIPT)}`", "encodeURIComponent(COMPOSE_SCRIPT)}?open=form`");
  // Hand the script Scriptable's built-ins, with the pretend server and
  // test settings in place of Request and Keychain.
  const names = BUILT_INS.filter((n) => {
    try {
      return eval(n) !== undefined;
    } catch (e) {
      return false;
    }
  });
  const values = names.map((n) => eval(n));
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  await new AsyncFunction("Request", "Keychain", ...names, source)(TestRequest, TestKeychain, ...values);
}

if (config.runsInWidget) {
  await run("mission-card.js");
} else if (args.queryParameters && args.queryParameters.open === "form") {
  await run("send-mission.js"); // tapped the widget
} else {
  const menu = new Alert();
  menu.title = "widget-share test";
  menu.message = "No server: missions are kept on this phone.";
  menu.addAction("Send form");
  menu.addAction("Preview widget");
  menu.addDestructiveAction("Reset test mission");
  menu.addCancelAction("Cancel");
  const choice = await menu.presentSheet();
  if (choice === 0) await run("send-mission.js");
  if (choice === 1) await run("mission-card.js");
  if (choice === 2) {
    if (fm.fileExists(statePath)) fm.remove(statePath);
    const done = new Alert();
    done.title = "Reset";
    done.message = "Back to the blue “Pick up dinner” mission.";
    done.addAction("OK");
    await done.presentAlert();
  }
}
Script.complete();
