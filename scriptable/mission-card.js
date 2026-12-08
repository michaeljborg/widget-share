// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: pink; icon-glyph: heart;

// widget-share — "mission card" widget prototype (Scriptable)
//
// Shows a game-style "mission" card on the home screen and lock screen.
// Messages are hard-coded for now; later this will fetch the latest
// message for your group from the backend instead.
//
// Widget parameter (long-press widget → Edit Widget → Parameter):
//   a number picks which sample message to show (0, 1, 2 …). Default 0.
//
// Avatar: put an image named like the message's `avatar` field
// (e.g. "avatar-lucia.jpg") in the Scriptable folder in iCloud Drive,
// or set `avatar` to an https:// URL. If neither works, a pink square
// with the person's initial is drawn instead.

// ---------- Data (same shape the backend will return later) ----------
const MESSAGES = [
  {
    title: "Go to Sound Go Round",
    name: "Lucia",
    tagline: "will appreciate this",
    body: "Remember that cute, weird little thing Lucia mentioned and buy it for her",
    avatar: "avatar-lucia.jpg",
  },
  {
    title: "Pick up dinner",
    name: "Sam",
    tagline: "is starving",
    body: "Grab tacos on the way home. Extra salsa, no excuses.",
    avatar: "avatar-sam.jpg",
  },
  {
    title: "Movie night",
    name: "Alex",
    tagline: "has the popcorn ready",
    body: "Be on the couch by 8pm. You're choosing the movie this time.",
    avatar: "",
  },
];

// ---------- Style ----------
const PINK = new Color("#e8457a");
const NAVY = new Color("#141833");
const NAVY_TOP = new Color("#1b2147");
const WHITE = Color.white();
const TITLE_FONT = "HelveticaNeue-CondensedBlack";
const HEART = "♥︎"; // ♥ forced to text style so it can be tinted

// ---------- Pick message ----------
const param = parseInt((args.widgetParameter || "0").trim(), 10);
const msg = MESSAGES[Number.isInteger(param) && MESSAGES[param] ? param : 0];
const family = config.widgetFamily || "medium"; // undefined when run in the app

// ---------- Build ----------
let widget;
if (family === "accessoryRectangular") {
  widget = buildRectangular(msg);
} else if (family === "accessoryInline") {
  widget = buildInline(msg);
} else if (family === "accessoryCircular") {
  widget = buildCircular(msg);
} else {
  widget = await buildCard(msg, family);
}

widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000); // a hint only; iOS decides

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();

// ======================================================================

// Home screen card (small / medium / large)
async function buildCard(m, fam) {
  const small = fam === "small";
  const large = fam === "large" || fam === "extraLarge";

  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);
  const bg = new LinearGradient();
  bg.colors = [NAVY_TOP, NAVY];
  bg.locations = [0, 1];
  w.backgroundGradient = bg;

  // Thin pink bar along the top
  const bar = w.addStack();
  bar.size = new Size(0, 3);
  bar.backgroundColor = PINK;
  bar.addSpacer();

  const content = w.addStack();
  content.layoutVertically();
  content.setPadding(small ? 10 : 12, 14, small ? 10 : 12, 14);

  // Header: avatar + title
  const head = content.addStack();
  head.centerAlignContent();
  if (!small) {
    const avatarSize = large ? 48 : 36;
    const img = head.addImage(await loadAvatar(m));
    img.imageSize = new Size(avatarSize, avatarSize);
    img.cornerRadius = 4;
    img.borderColor = PINK;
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

  // "+♥ Name tagline"
  const row = content.addStack();
  row.centerAlignContent();
  const plus = row.addText("+" + HEART + " ");
  plus.font = Font.boldSystemFont(small ? 12 : 15);
  plus.textColor = PINK;
  const tag = row.addText(`${m.name} ${m.tagline}`);
  tag.font = Font.systemFont(small ? 12 : 15);
  tag.textColor = WHITE;
  tag.lineLimit = 1;
  tag.minimumScaleFactor = 0.7;

  content.addSpacer(4);

  // Description
  const body = content.addText(m.body);
  body.font = Font.systemFont(small ? 12 : large ? 16 : 14);
  body.textColor = WHITE;
  body.lineLimit = small ? 3 : large ? 6 : 2;
  body.minimumScaleFactor = 0.8;

  w.addSpacer(); // keep content pinned to the top
  return w;
}

// Lock screen: rectangular (monochrome, ~3 lines)
function buildRectangular(m) {
  const w = new ListWidget();
  w.setPadding(0, 0, 0, 0);

  const t = w.addText(m.title.toUpperCase());
  t.font = new Font(TITLE_FONT, 15);
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;

  const s = w.addText(`${HEART} ${m.name} ${m.tagline}`);
  s.font = Font.semiboldSystemFont(12);
  s.lineLimit = 1;
  s.minimumScaleFactor = 0.8;

  const b = w.addText(m.body);
  b.font = Font.systemFont(12);
  b.lineLimit = 1;
  b.textOpacity = 0.85;

  return w;
}

// Lock screen: inline (single line above the clock)
function buildInline(m) {
  const w = new ListWidget();
  w.addText(`${HEART} ${m.title}`);
  return w;
}

// Lock screen: circular
function buildCircular(m) {
  const w = new ListWidget();
  w.addAccessoryWidgetBackground = true;
  const t = w.addText(HEART);
  t.font = Font.boldSystemFont(24);
  t.centerAlignText();
  return w;
}

// ---------- Avatar loading ----------
async function loadAvatar(m) {
  const src = (m.avatar || "").trim();
  if (src.startsWith("http")) {
    try {
      return await new Request(src).loadImage();
    } catch (e) {}
  } else if (src) {
    const img = await readLocalImage(src);
    if (img) return img;
  }
  return initialAvatar(m.name);
}

async function readLocalImage(fileName) {
  const managers = [];
  try { managers.push(FileManager.iCloud()); } catch (e) {}
  managers.push(FileManager.local());
  for (const fm of managers) {
    try {
      const path = fm.joinPath(fm.documentsDirectory(), fileName);
      if (!fm.fileExists(path)) continue;
      if (fm.isFileStoredIniCloud(path) && !fm.isFileDownloaded(path)) {
        await fm.downloadFileFromiCloud(path);
      }
      const img = fm.readImage(path);
      if (img) return img;
    } catch (e) {}
  }
  return null;
}

function initialAvatar(name) {
  const size = 96;
  const ctx = new DrawContext();
  ctx.size = new Size(size, size);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  ctx.setFillColor(PINK);
  ctx.fillRect(new Rect(0, 0, size, size));
  ctx.setFont(new Font(TITLE_FONT, 56));
  ctx.setTextColor(WHITE);
  ctx.setTextAlignedCenter();
  ctx.drawTextInRect((name || "?").charAt(0).toUpperCase(), new Rect(0, 14, size, 70));
  return ctx.getImage();
}
