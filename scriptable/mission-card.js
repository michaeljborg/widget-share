// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: pink; icon-glyph: heart;

// widget-share: "mission card" home-screen widget (Scriptable)
//
// Shows the latest mission sent by you or your friend. Tap the widget to
// open send-mission and send a new one.
//
// Setup: run send-mission once and enter the server URL and your token.
// Until then this widget shows a demo mission.

// ---------- Settings (shared with send-mission) ----------
const KEY_API = "widget-share.apiBase";
const KEY_TOKEN = "widget-share.token";
const COMPOSE_SCRIPT = "send-mission";
const CACHE_FILE = "widget-share-latest.json";

// ---------- Style ----------
const TAGLINE = "will appreciate this";
const ACCENTS = { pink: new Color("#E8457A"), blue: new Color("#4CB4FF") };
const NAVY = new Color("#141833");
const NAVY_TOP = new Color("#1b2147");
const WHITE = Color.white();
const MUTED = new Color("#ffffff", 0.55);
const TITLE_FONT = "HelveticaNeue-CondensedBlack";
const HEART = "♥︎"; // ♥ forced to text style so it can be tinted

const DEMO = {
  title: "Go to Sound Go Round",
  description: "Remember that cute, weird little thing Lucia mentioned and buy it for her",
  scheme: "pink",
  sender: { name: "Lucia", avatar: null },
};

// ---------- Main ----------
const state = await loadState();
const widget = await buildCard(state, config.widgetFamily || "medium");
widget.url = `scriptable:///run/${encodeURIComponent(COMPOSE_SCRIPT)}`;
widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000); // a hint only; iOS decides

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();

// ======================================================================

// Returns { mission, notice?, empty? } for the card to draw.
async function loadState() {
  const api = Keychain.contains(KEY_API) ? Keychain.get(KEY_API) : null;
  const token = Keychain.contains(KEY_TOKEN) ? Keychain.get(KEY_TOKEN) : null;
  if (!api || !token) return { mission: DEMO, notice: "Demo · tap to set up" };

  try {
    const req = new Request(`${api.replace(/\/+$/, "")}/api/latest`);
    req.headers = { Authorization: `Bearer ${token}` };
    req.timeoutInterval = 10;
    const data = await req.loadJSON();
    const status = req.response.statusCode;
    if (status === 401) return { mission: DEMO, notice: "Token rejected · tap to fix" };
    if (status !== 200) throw new Error(`HTTP ${status}`);
    writeCache(data);
    return fromResponse(data);
  } catch (e) {
    const cached = readCache();
    if (cached) return { ...fromResponse(cached), notice: "Offline · showing last mission" };
    return { mission: DEMO, notice: "Can't reach server" };
  }
}

function fromResponse(data) {
  if (data.mission) return { mission: data.mission };
  return {
    empty: true,
    mission: {
      title: "No missions yet",
      description: "Tap here to send the first one.",
      scheme: "pink",
      sender: data.me || { name: "?", avatar: null },
    },
  };
}

function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.cacheDirectory(), CACHE_FILE);
}

function writeCache(data) {
  try {
    FileManager.local().writeString(cachePath(), JSON.stringify(data));
  } catch (e) {}
}

function readCache() {
  try {
    const fm = FileManager.local();
    return fm.fileExists(cachePath()) ? JSON.parse(fm.readString(cachePath())) : null;
  } catch (e) {
    return null;
  }
}

// Home screen card (small / medium / large)
async function buildCard({ mission: m, notice, empty }, fam) {
  const small = fam === "small";
  const large = fam === "large" || fam === "extraLarge";
  const accent = ACCENTS[m.scheme] || ACCENTS.pink;

  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const bg = new LinearGradient();
  bg.colors = [NAVY_TOP, NAVY];
  bg.locations = [0, 1];
  w.backgroundGradient = bg;

  // Thin accent bar along the top
  const bar = w.addStack();
  bar.size = new Size(0, 3);
  bar.backgroundColor = accent;
  bar.addSpacer();

  const content = w.addStack();
  content.layoutVertically();
  content.setPadding(small ? 10 : 12, 14, small ? 10 : 12, 14);

  // Header: avatar + title
  const head = content.addStack();
  head.centerAlignContent();
  if (!small) {
    const avatarSize = large ? 48 : 36;
    const img = head.addImage(avatarImage(m.sender, accent));
    img.imageSize = new Size(avatarSize, avatarSize);
    img.cornerRadius = 4;
    img.borderColor = accent;
    img.borderWidth = 2;
    head.addSpacer(10);
  }
  const title = head.addText(m.title.toUpperCase());
  title.font = new Font(TITLE_FONT, small ? 17 : large ? 28 : 22);
  title.textColor = WHITE;
  title.lineLimit = small ? 2 : 1;
  title.minimumScaleFactor = 0.6;
  head.addSpacer();

  content.addSpacer(small ? 6 : 8);

  // "+♥ Name will appreciate this"
  if (!empty) {
    const row = content.addStack();
    row.centerAlignContent();
    const plus = row.addText("+" + HEART + " ");
    plus.font = Font.boldSystemFont(small ? 12 : 15);
    plus.textColor = accent;
    const tag = row.addText(`${m.sender.name} ${TAGLINE}`);
    tag.font = Font.systemFont(small ? 12 : 15);
    tag.textColor = WHITE;
    tag.lineLimit = 1;
    tag.minimumScaleFactor = 0.7;
    content.addSpacer(4);
  }

  // Description
  const body = content.addText(m.description);
  body.font = Font.systemFont(small ? 12 : large ? 16 : 14);
  body.textColor = WHITE;
  body.lineLimit = small ? 3 : large ? 6 : 2;
  body.minimumScaleFactor = 0.8;

  if (notice) {
    content.addSpacer(4);
    const n = content.addText(notice);
    n.font = Font.systemFont(10);
    n.textColor = MUTED;
    n.lineLimit = 1;
  }

  w.addSpacer(); // keep content pinned to the top
  return w;
}

// ---------- Avatar ----------
function avatarImage(sender, accent) {
  if (sender && sender.avatar) {
    try {
      const img = Image.fromData(Data.fromBase64String(sender.avatar));
      if (img) return img;
    } catch (e) {}
  }
  return initialAvatar(sender && sender.name, accent);
}

function initialAvatar(name, accent) {
  const size = 96;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  ctx.setFillColor(accent);
  ctx.fillRect(new Rect(0, 0, size, size));
  ctx.setFont(new Font(TITLE_FONT, 56));
  ctx.setTextColor(WHITE);
  ctx.setTextAlignedCenter();
  ctx.drawTextInRect((name || "?").charAt(0).toUpperCase(), new Rect(0, 14, size, 70));
  return ctx.getImage();
}
