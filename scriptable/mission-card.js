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
// About 22% darker: fills behind pictures with a transparent background
const ACCENTS_DARK = { pink: new Color("#C23788"), blue: new Color("#3B8CC7") };
const NAVY = new Color("#01142D");
const WHITE = new Color("#F8F6FA");
const MUTED = new Color("#F8F6FA", 0.5);
// Built into iOS. Condensed caps for the title, rounded geometric sans for text.
const TITLE_FONT = "DINCondensed-Bold";
const TAG_FONT = "AvenirNext-Medium";
const BODY_FONT = "AvenirNext-Regular";
// Card sizes in points (medium widget)
const SZ = { pad: 16, avatar: 38, title: 30, tag: 15, plus: 12, heart: 17, body: 16, gapHead: 12, gapTag: 8, refresh: 17, refreshBox: 28 };
const REFRESH = "↻"; // top-right tap target: reloads the widget in place
// Top bar: widget corner radius, navy gap from the edge, bar thickness (pt)
const FRAME = { radius: 22, gap: 3, thickness: 4 };
// Background picture, shown faintly under the navy: public/background.jpg in
// the repo, served by your server. Each phone downloads it once. If you
// replace it, bump the version here and in send-mission so phones fetch it.
const BACKGROUND_PATH = "/background.jpg";
const BACKGROUND_SAVED = "widget-share-background-v1.jpg";
const BACKGROUND_SHADE = 0.8; // how strongly the navy covers the picture (0-1)
const HEART = "♥︎"; // ♥ forced to text style so it can be tinted

const DEMO = {
  title: "Go to Sound Go Round",
  description: "Remember that cute, weird little thing Lucia mentioned and buy it for her",
  scheme: "pink",
  sender: { name: "Lucia", avatar: null },
};

// ---------- Main ----------
const state = await loadState();
const backgroundPicture = await loadBackgroundPicture(Keychain.contains(KEY_API) ? Keychain.get(KEY_API) : null);
const family = config.widgetFamily || "medium";
const widget = family === "medium" ? buildCard(state) : buildSizeHint();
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

// Home screen card (medium widget only)
function buildCard({ mission: m, notice, empty }) {
  const accent = ACCENTS[m.scheme] || ACCENTS.pink;

  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  w.backgroundColor = NAVY;
  w.backgroundImage = drawFrame(accent);

  const content = w.addStack();
  content.layoutVertically();
  content.setPadding(16, SZ.pad, 12, SZ.pad);

  // Header: square picture + condensed title
  const head = content.addStack();
  head.centerAlignContent();
  addAvatar(head, m.sender, m.scheme, SZ.avatar);
  head.addSpacer(10);
  // DIN capitals sit in the top 71% of their line, so pad the top by the
  // empty 29% to centre the letters on the picture.
  const titleBox = head.addStack();
  titleBox.setPadding(SZ.title * 0.29, 0, 0, 0);
  const title = titleBox.addText(m.title.toUpperCase());
  title.font = new Font(TITLE_FONT, SZ.title);
  title.textColor = WHITE;
  title.lineLimit = 1;
  title.minimumScaleFactor = 0.6;
  head.addSpacer();
  addRefresh(head);

  content.addSpacer(SZ.gapHead);

  // "+♥ Name will appreciate this": small plus, bigger heart
  if (!empty) {
    const row = content.addStack();
    row.centerAlignContent();
    const plus = row.addText("+");
    plus.font = Font.semiboldSystemFont(SZ.plus);
    plus.textColor = accent;
    row.addSpacer(1);
    const heart = row.addText(HEART);
    heart.font = Font.systemFont(SZ.heart);
    heart.textColor = accent;
    row.addSpacer(7);
    const tag = row.addText(`${m.sender.name} ${TAGLINE}`);
    tag.font = new Font(TAG_FONT, SZ.tag);
    tag.textColor = WHITE;
    tag.lineLimit = 1;
    tag.minimumScaleFactor = 0.7;
    content.addSpacer(SZ.gapTag);
  }

  // Description
  const body = content.addText(m.description);
  body.font = new Font(BODY_FONT, SZ.body);
  body.textColor = WHITE;
  body.lineLimit = 2;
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

// A muted ↻ at the end of the header. Tapping it reloads the widget in place
// with the latest mission, without opening Scriptable (Scriptable 1.8.1+ on
// iOS 17+; iOS doesn't count these reloads against the widget's budget). The
// rest of the card still opens send-mission. Older versions get no ↻ rather
// than one that does nothing.
function addRefresh(parent) {
  if (typeof parent.setAction !== "function") return;
  const box = parent.addStack();
  box.size = new Size(SZ.refreshBox, SZ.refreshBox);
  box.centerAlignContent();
  box.addSpacer();
  const icon = box.addText(REFRESH);
  icon.font = Font.mediumSystemFont(SZ.refresh);
  icon.textColor = MUTED;
  box.addSpacer();
  // The reload runs this script again, which fetches the latest mission.
  box.setAction("Refresh", { id: "refresh" });
}

// Shown if the script is put in any widget size other than medium.
function buildSizeHint() {
  const w = new ListWidget();
  w.backgroundColor = NAVY;
  const t = w.addText("Use a medium widget for missions");
  t.font = new Font(TAG_FONT, 13);
  t.textColor = WHITE;
  t.centerAlignText();
  return w;
}

// ---------- Frame ----------
// Drawn as the widget's background image: your background picture under a
// navy shade, and the accent bar along the top.
// In the reference, a thin navy rim surrounds the accent bar on every side.
// The widget's corners are round, so the bar follows the widget's edge into
// each corner but stops before the curve turns downwards, so its ends taper
// to a point along the curve.
// Drawn at iPhone 13/14 point sizes; iOS scales the image, and other iPhones
// have the same proportions.

function drawFrame(accent) {
  const W = 338;
  const H = 158;
  const ctx = new DrawContext();
  ctx.size = new Size(W, H);
  ctx.respectScreenScale = true;

  ctx.setFillColor(NAVY);
  ctx.fillRect(new Rect(0, 0, W, H));
  drawPicture(ctx, W, H);

  ctx.setFillColor(accent);
  ctx.addPath(barPath(W));
  ctx.fillPath();
  return ctx.getImage();
}

// Your background picture, cropped to fill the card, under a navy shade so
// the text stays easy to read. Plain navy if there is no picture.
function drawPicture(ctx, W, H) {
  const img = backgroundPicture;
  if (!img) return;
  const scale = Math.max(W / img.size.width, H / img.size.height);
  const w = img.size.width * scale;
  const h = img.size.height * scale;
  ctx.drawImageInRect(img, new Rect((W - w) / 2, (H - h) / 2, w, h));
  ctx.setFillColor(new Color(NAVY.hex, BACKGROUND_SHADE));
  ctx.fillRect(new Rect(0, 0, W, H));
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

// The accent bar: the part of the widget's outline (inset FRAME.gap) that
// lies within FRAME.thickness of its top edge.
function barPath(W) {
  const { radius: R, gap: g, thickness: t } = FRAME;
  const r = R - g; // corner radius of the inset outline
  const bottom = g + t;
  const dx = Math.sqrt(r * r - (r - t) * (r - t)); // where the corner meets the bar's bottom edge
  const p = new Path();
  const corner = (cx, from, to) => {
    const n = 12;
    for (let i = 1; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      p.addLine(new Point(cx + r * Math.cos(a), g + r - r * Math.sin(a)));
    }
  };
  const tipAngle = Math.asin((r - t) / r); // angle of the tip, measured up from horizontal
  p.move(new Point(g + r - dx, bottom));
  corner(g + r, Math.PI - tipAngle, Math.PI / 2); // left corner, up to the top edge
  p.addLine(new Point(W - g - r, g));
  corner(W - g - r, Math.PI / 2, tipAngle); // right corner, down to the tip
  p.closeSubpath();
  return p;
}

// ---------- Avatar ----------
// The sender's square picture in an accent frame, or their initial on the
// accent colour. Pictures with a transparent background (e.g. a cut-out
// from Photos) show a slightly darker accent behind the person.
function addAvatar(parent, sender, scheme, size) {
  const accent = ACCENTS[scheme] || ACCENTS.pink;
  const photo = sender && sender.avatar ? imageFromBase64(sender.avatar) : null;
  if (photo) {
    const box = parent.addStack();
    box.size = new Size(size, size);
    box.backgroundColor = ACCENTS_DARK[scheme] || ACCENTS_DARK.pink;
    const img = box.addImage(photo);
    img.imageSize = new Size(size, size);
    img.applyFillingContentMode();
    img.borderWidth = 2; // a frame in the theme colour, drawn inside the edge
    img.borderColor = accent;
    return;
  }
  // DIN Condensed capitals fill the top 71% of the line and the bottom 29%
  // is empty descender space, so a centred line leaves the letter high.
  // Padding the top by that empty space centres the capital itself.
  const fontSize = size * 0.72;
  const box = parent.addStack();
  box.size = new Size(size, size);
  box.backgroundColor = accent;
  box.centerAlignContent();
  box.setPadding(fontSize * 0.29, 0, 0, 0);
  box.addSpacer();
  const letter = box.addText(((sender && sender.name) || "?").charAt(0).toUpperCase());
  letter.font = new Font(TITLE_FONT, fontSize);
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
