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
const ACCENTS = { pink: new Color("#F947AE"), blue: new Color("#4CB4FF") };
const NAVY = new Color("#01142D");
const WHITE = new Color("#F8F6FA");
const MUTED = new Color("#F8F6FA", 0.5);
// Built into iOS. Condensed caps for the title, rounded geometric sans for text.
const TITLE_FONT = "DINCondensed-Bold";
const TAG_FONT = "AvenirNext-Medium";
const BODY_FONT = "AvenirNext-DemiBold";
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

// Home screen card (small / medium)
async function buildCard({ mission: m, notice, empty }, fam) {
  const small = fam === "small";
  const accent = ACCENTS[m.scheme] || ACCENTS.pink;
  const sz = small
    ? { pad: 12, avatar: 0, title: 22, tag: 11, plus: 10, heart: 13, body: 12.5, gapHead: 6, gapTag: 4 }
    : { pad: 16, avatar: 38, title: 30, tag: 15, plus: 12, heart: 17, body: 16, gapHead: 12, gapTag: 8 };

  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  w.backgroundColor = NAVY;

  // Accent bar along the top
  const bar = w.addStack();
  bar.size = new Size(0, 4);
  bar.backgroundColor = accent;
  bar.addSpacer();

  const content = w.addStack();
  content.layoutVertically();
  content.setPadding(small ? 10 : 14, sz.pad, small ? 10 : 12, sz.pad);

  // Header: square picture + condensed title
  const head = content.addStack();
  head.centerAlignContent();
  if (sz.avatar) {
    addAvatar(head, m.sender, accent, sz.avatar);
    head.addSpacer(10);
  }
  const title = head.addText(m.title.toUpperCase());
  title.font = new Font(TITLE_FONT, sz.title);
  title.textColor = WHITE;
  title.lineLimit = small ? 2 : 1;
  title.minimumScaleFactor = 0.6;
  head.addSpacer();

  content.addSpacer(sz.gapHead);

  // "+♥ Name will appreciate this": small plus, bigger heart
  if (!empty) {
    const row = content.addStack();
    row.centerAlignContent();
    const plus = row.addText("+");
    plus.font = Font.semiboldSystemFont(sz.plus);
    plus.textColor = accent;
    row.addSpacer(1);
    const heart = row.addText(HEART);
    heart.font = Font.systemFont(sz.heart);
    heart.textColor = accent;
    row.addSpacer(small ? 5 : 7);
    const tag = row.addText(`${m.sender.name} ${TAGLINE}`);
    tag.font = new Font(TAG_FONT, sz.tag);
    tag.textColor = WHITE;
    tag.lineLimit = 1;
    tag.minimumScaleFactor = 0.7;
    content.addSpacer(sz.gapTag);
  }

  // Description
  const body = content.addText(m.description);
  body.font = new Font(BODY_FONT, sz.body);
  body.textColor = WHITE;
  body.lineLimit = small ? 3 : 2;
  body.minimumScaleFactor = 0.8;

  if (notice) {
    content.addSpacer(4);
    const n = content.addText(notice);
    n.font = new Font(TAG_FONT, 10);
    n.textColor = MUTED;
    n.lineLimit = 1;
  }

  w.addSpacer(); // keep content pinned to the top
  return w;
}

// ---------- Avatar ----------
// The sender's square picture, or their initial on the accent colour.
function addAvatar(parent, sender, accent, size) {
  const photo = sender && sender.avatar ? imageFromBase64(sender.avatar) : null;
  if (photo) {
    const img = parent.addImage(photo);
    img.imageSize = new Size(size, size);
    img.applyFillingContentMode();
    return;
  }
  // A stack keeps the letter centred, whatever the font's metrics.
  const box = parent.addStack();
  box.size = new Size(size, size);
  box.backgroundColor = accent;
  box.centerAlignContent();
  box.addSpacer();
  const letter = box.addText(((sender && sender.name) || "?").charAt(0).toUpperCase());
  letter.font = new Font(TITLE_FONT, size * 0.72);
  letter.textColor = WHITE;
  box.addSpacer();
}

function imageFromBase64(b64) {
  try {
    return Image.fromData(Data.fromBase64String(b64));
  } catch (e) {
    return null;
  }
}
