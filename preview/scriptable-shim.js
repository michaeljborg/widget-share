// A small browser stand-in for the parts of Scriptable's API that our
// scripts use, so they can be previewed on a computer. Widget layout is an
// approximation of iOS (flexbox instead of SwiftUI), close enough for
// design work. Always check the final result on a real phone.

const DEFAULT_FONT_SIZE = 17;
const DEFAULT_WIDGET_PADDING = 16;

// ---------- Basic types ----------
export class Size {
  constructor(width, height) {
    this.width = width;
    this.height = height;
  }
}

export class Point {
  constructor(x, y) {
    this.x = x;
    this.y = y;
  }
}

export class Rect {
  constructor(x, y, width, height) {
    Object.assign(this, { x, y, width, height });
  }
  get minX() { return this.x; }
  get minY() { return this.y; }
  get maxX() { return this.x + this.width; }
  get maxY() { return this.y + this.height; }
  get size() { return new Size(this.width, this.height); }
}

export class Color {
  constructor(hex, alpha = 1) {
    this.hex = hex;
    this.alpha = alpha;
  }
  get css() {
    let h = String(this.hex).replace("#", "");
    if (h.length === 3) h = [...h].map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = (h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1) * this.alpha;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  static white() { return new Color("#ffffff"); }
  static black() { return new Color("#000000"); }
  static clear() { return new Color("#000000", 0); }
  static gray() { return new Color("#808080"); }
  static red() { return new Color("#ff3b30"); }
  static blue() { return new Color("#007aff"); }
  static green() { return new Color("#34c759"); }
  static dynamic(light, dark) { return dark; } // preview is always dark mode
}

const loadedFaces = new Set();
function localFace(postscriptName) {
  const family = `sc-${postscriptName}`;
  if (!loadedFaces.has(postscriptName)) {
    loadedFaces.add(postscriptName);
    const style = document.createElement("style");
    // Weight/stretch ranges stop the browser from faking bold on top.
    style.textContent = `@font-face { font-family: "${family}"; src: local("${postscriptName}"); font-weight: 1 1000; font-stretch: 50% 200%; }`;
    document.head.appendChild(style);
  }
  return family;
}

export class Font {
  constructor(name, size) {
    this.name = name;
    this.size = size;
  }
  static systemFont(size) { return Object.assign(new Font(null, size), { weight: 400 }); }
  static lightSystemFont(size) { return Object.assign(new Font(null, size), { weight: 300 }); }
  static mediumSystemFont(size) { return Object.assign(new Font(null, size), { weight: 500 }); }
  static semiboldSystemFont(size) { return Object.assign(new Font(null, size), { weight: 600 }); }
  static boldSystemFont(size) { return Object.assign(new Font(null, size), { weight: 700 }); }
  static heavySystemFont(size) { return Object.assign(new Font(null, size), { weight: 800 }); }
  static blackSystemFont(size) { return Object.assign(new Font(null, size), { weight: 900 }); }
  static body() { return Font.systemFont(17); }
  static headline() { return Font.semiboldSystemFont(17); }
  static caption1() { return Font.systemFont(12); }
  static footnote() { return Font.systemFont(13); }

  // CSS pieces for this font.
  get cssParts() {
    if (!this.name) {
      return { family: "-apple-system, system-ui, sans-serif", weight: this.weight || 400, stretch: "normal" };
    }
    const n = this.name;
    const weight = /Black/i.test(n) ? 900 : /Heavy/i.test(n) ? 800 : /Bold/i.test(n) ? 700
      : /Semibold/i.test(n) ? 600 : /Medium/i.test(n) ? 500 : /Light/i.test(n) ? 300 : 400;
    const condensed = /Condensed|Narrow|Compressed/i.test(n);
    const base = n.split("-")[0].replace(/([a-z])([A-Z])/g, "$1 $2");
    return {
      family: `"${localFace(n)}", "${base}", ${condensed ? '"Arial Narrow", Impact, ' : ""}sans-serif`,
      weight,
      stretch: condensed ? "condensed" : "normal",
    };
  }
}

export class LinearGradient {
  constructor() {
    this.colors = [];
    this.locations = [];
    this.startPoint = new Point(0, 0);
    this.endPoint = new Point(0, 1);
  }
  get css() {
    const dx = this.endPoint.x - this.startPoint.x;
    const dy = this.endPoint.y - this.startPoint.y;
    const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const stops = this.colors.map((c, i) => {
      const loc = this.locations[i] ?? i / Math.max(1, this.colors.length - 1);
      return `${c.css} ${loc * 100}%`;
    });
    return `linear-gradient(${angle}deg, ${stops.join(", ")})`;
  }
}

// ---------- Images and data ----------
function sniffMime(b64) {
  if (b64.startsWith("iVBOR")) return "image/png";
  if (b64.startsWith("R0lGOD")) return "image/gif";
  return "image/jpeg";
}

export class ScriptableImage {
  constructor(src, width = 0, height = 0) {
    this._src = src;
    this.size = new Size(width, height);
    this._el = new window.Image();
    this._el.onload = () => {
      this.size = new Size(this._el.naturalWidth, this._el.naturalHeight);
    };
    this._el.src = src;
  }
  static fromData(data) {
    return new ScriptableImage(`data:${sniffMime(data._b64)};base64,${data._b64}`);
  }
  // Resolves once the browser has decoded it (used by the preview page).
  static async load(src) {
    const img = new ScriptableImage(src);
    await img._el.decode().catch(() => {});
    img.size = new Size(img._el.naturalWidth, img._el.naturalHeight);
    return img;
  }
}

export class Data {
  constructor(b64) {
    this._b64 = b64;
  }
  static fromBase64String(s) { return new Data(String(s).replace(/\s/g, "")); }
  static fromString(s) { return new Data(btoa(unescape(encodeURIComponent(s)))); }
  static fromJPEG(image) { return new Data(toDataURL(image, "image/jpeg").split(",")[1]); }
  static fromPNG(image) { return new Data(toDataURL(image, "image/png").split(",")[1]); }
  toBase64String() { return this._b64; }
  toRawString() { return decodeURIComponent(escape(atob(this._b64))); }
  getBytes() { return [...atob(this._b64)].map((c) => c.charCodeAt(0)); }
}

function toDataURL(image, type) {
  const canvas = document.createElement("canvas");
  canvas.width = image.size.width || image._el.naturalWidth;
  canvas.height = image.size.height || image._el.naturalHeight;
  canvas.getContext("2d").drawImage(image._el, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, 0.9);
}

// Records path commands and replays them on a canvas.
export class Path {
  constructor() { this._ops = []; }
  move(p) { this._ops.push((x) => x.moveTo(p.x, p.y)); }
  addLine(p) { this._ops.push((x) => x.lineTo(p.x, p.y)); }
  addRect(r) { this._ops.push((x) => x.rect(r.x, r.y, r.width, r.height)); }
  addRoundedRect(r, cw, ch) { this._ops.push((x) => x.roundRect(r.x, r.y, r.width, r.height, Math.min(cw, ch))); }
  addEllipse(r) { this._ops.push((x) => { x.moveTo(r.x + r.width, r.y + r.height / 2); x.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2); }); }
  closeSubpath() { this._ops.push((x) => x.closePath()); }
}

export class DrawContext {
  constructor() {
    this.size = new Size(200, 200);
    this.respectScreenScale = false;
    this.opaque = true;
    this._ops = [];
    this._align = "left";
  }
  _push(fn) { this._ops.push(fn); }
  setFillColor(c) { this._push((x) => (x.fillStyle = c.css)); }
  setStrokeColor(c) { this._push((x) => (x.strokeStyle = c.css)); }
  setLineWidth(w) { this._push((x) => (x.lineWidth = w)); }
  setTextColor(c) { this._push((x) => (x._textColor = c.css)); }
  setFont(f) {
    const p = f.cssParts;
    this._push((x) => (x.font = `${p.stretch === "condensed" ? "condensed " : ""}${p.weight} ${f.size || DEFAULT_FONT_SIZE}px ${p.family}`));
  }
  setTextAlignedLeft() { this._push((x) => (x._align = "left")); }
  setTextAlignedCenter() { this._push((x) => (x._align = "center")); }
  setTextAlignedRight() { this._push((x) => (x._align = "right")); }
  fillRect(r) { this._push((x) => x.fillRect(r.x, r.y, r.width, r.height)); }
  strokeRect(r) { this._push((x) => x.strokeRect(r.x, r.y, r.width, r.height)); }
  fillEllipse(r) { this._push((x) => { x.beginPath(); x.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2); x.fill(); }); }
  strokeEllipse(r) { this._push((x) => { x.beginPath(); x.ellipse(r.x + r.width / 2, r.y + r.height / 2, r.width / 2, r.height / 2, 0, 0, Math.PI * 2); x.stroke(); }); }
  drawText(text, p) { this._push((x) => { x.fillStyle = x._textColor || "#000"; x.textAlign = "left"; x.textBaseline = "top"; x.fillText(text, p.x, p.y); }); }
  drawTextInRect(text, r) {
    this._push((x) => {
      x.save();
      x.fillStyle = x._textColor || "#000";
      x.textBaseline = "top";
      const a = x._align || "left";
      x.textAlign = a;
      const tx = a === "center" ? r.x + r.width / 2 : a === "right" ? r.x + r.width : r.x;
      x.beginPath();
      x.rect(r.x, r.y, r.width, r.height);
      x.clip();
      x.fillText(text, tx, r.y);
      x.restore();
    });
  }
  addPath(path) { this._push((x) => { x.beginPath(); for (const op of path._ops) op(x); }); }
  fillPath() { this._push((x) => x.fill()); }
  strokePath() { this._push((x) => x.stroke()); }
  drawImageInRect(img, r) { this._push((x) => x.drawImage(img._el, r.x, r.y, r.width, r.height)); }
  drawImageAtPoint(img, p) { this._push((x) => x.drawImage(img._el, p.x, p.y)); }
  getImage() {
    const scale = this.respectScreenScale ? 2 : 1;
    const canvas = document.createElement("canvas");
    canvas.width = this.size.width * scale;
    canvas.height = this.size.height * scale;
    const x = canvas.getContext("2d");
    x.scale(scale, scale);
    if (this.opaque) {
      x.fillStyle = "#fff";
      x.fillRect(0, 0, this.size.width, this.size.height);
    }
    for (const op of this._ops) op(x);
    const img = new ScriptableImage(canvas.toDataURL("image/png"), this.size.width, this.size.height);
    // Draw from the canvas itself: the <img> above isn't decoded yet, so
    // using it straight away (e.g. Data.fromPNG) would give a blank picture.
    img._el = canvas;
    return img;
  }
}

// ---------- Widget elements ----------
class WidgetSpacer {
  constructor(length) {
    this.length = length ?? null;
  }
}

class WidgetText {
  constructor(text) {
    this.text = String(text);
    this.font = null;
    this.textColor = null;
    this.textOpacity = 1;
    this.lineLimit = 0;
    this.minimumScaleFactor = 1;
    this.shadowColor = null;
    this.shadowRadius = 0;
    this.shadowOffset = new Point(0, 0);
    this.url = null;
    this._align = "left";
  }
  leftAlignText() { this._align = "left"; }
  centerAlignText() { this._align = "center"; }
  rightAlignText() { this._align = "right"; }
}

class WidgetDate extends WidgetText {
  constructor(date) {
    super(date.toLocaleString());
  }
  applyTimeStyle() {} applyDateStyle() {} applyRelativeStyle() {} applyOffsetStyle() {} applyTimerStyle() {}
}

class WidgetImage {
  constructor(image) {
    this.image = image;
    this.imageSize = null;
    this.cornerRadius = 0;
    this.borderWidth = 0;
    this.borderColor = null;
    this.imageOpacity = 1;
    this.tintColor = null;
    this.resizable = true;
    this.containerRelativeShape = false;
    this.url = null;
    this._mode = "contain";
  }
  applyFittingContentMode() { this._mode = "contain"; }
  applyFillingContentMode() { this._mode = "cover"; }
  leftAlignImage() {} centerAlignImage() {} rightAlignImage() {}
}

export class WidgetStack {
  constructor(horizontal = true) {
    this._children = [];
    this._horizontal = horizontal;
    this._align = "start";
    this._padding = [0, 0, 0, 0];
    this.size = new Size(0, 0);
    this.spacing = 0;
    this.backgroundColor = null;
    this.backgroundGradient = null;
    this.backgroundImage = null;
    this.cornerRadius = 0;
    this.borderWidth = 0;
    this.borderColor = null;
    this.url = null;
  }
  addText(text) { const t = new WidgetText(text); this._children.push(t); return t; }
  addDate(date) { const t = new WidgetDate(date); this._children.push(t); return t; }
  addImage(image) { const i = new WidgetImage(image); this._children.push(i); return i; }
  addStack() { const s = new WidgetStack(true); this._children.push(s); return s; }
  addSpacer(length) { const s = new WidgetSpacer(length); this._children.push(s); return s; }
  // Scriptable 1.8.1+: tapping the stack runs a widget action (a reload).
  setAction(title, options) { this._action = { title, id: options?.id }; }
  setPadding(top, leading, bottom, trailing) { this._padding = [top, leading, bottom, trailing]; }
  useDefaultPadding() { this._padding = null; }
  layoutHorizontally() { this._horizontal = true; }
  layoutVertically() { this._horizontal = false; }
  topAlignContent() { this._align = "start"; }
  centerAlignContent() { this._align = "center"; }
  bottomAlignContent() { this._align = "end"; }
}

export class ListWidget extends WidgetStack {
  constructor(hooks) {
    super(false);
    this._padding = null;
    this._isRoot = true;
    this.refreshAfterDate = null;
    this._hooks = hooks;
  }
  presentSmall() { return this._hooks?.present?.(this, "small"); }
  presentMedium() { return this._hooks?.present?.(this, "medium"); }
  presentLarge() { return this._hooks?.present?.(this, "large"); }
  presentExtraLarge() { return this._hooks?.present?.(this, "extraLarge"); }
  presentAccessoryRectangular() { return this._hooks?.present?.(this, "accessoryRectangular"); }
}

// Whether an element wants to fill the available space on an axis, like a
// SwiftUI Spacer does.
function grows(el, axis) {
  if (el instanceof WidgetSpacer) return el.length == null;
  if (!(el instanceof WidgetStack)) return false;
  if (axis === "h" && el.size.width > 0) return false;
  if (axis === "v" && el.size.height > 0) return false;
  const main = el._horizontal ? "h" : "v";
  return el._children.some((c) => (c instanceof WidgetSpacer ? axis === main && c.length == null : grows(c, axis)));
}

// Renders a ListWidget into a DOM element of the given point size.
export function renderWidget(widget, { width, height }) {
  const root = document.createElement("div");
  root.className = "sc-widget";
  Object.assign(root.style, {
    width: `${width}px`,
    height: `${height}px`,
    position: "relative",
    overflow: "hidden",
    color: "#fff",
    fontFamily: "-apple-system, system-ui, sans-serif",
    fontSize: `${DEFAULT_FONT_SIZE}px`,
  });
  const fitList = [];
  const body = renderStack(widget, null, fitList);
  Object.assign(body.style, { width: "100%", height: "100%", justifyContent: "center" });
  root.appendChild(body);
  root._fit = () => fitText(fitList);
  return root;
}

function applyBox(node, el) {
  if (el.backgroundColor) node.style.backgroundColor = el.backgroundColor.css;
  if (el.backgroundGradient) node.style.backgroundImage = el.backgroundGradient.css;
  if (el.backgroundImage) {
    node.style.backgroundImage = `url(${el.backgroundImage._src})`;
    node.style.backgroundSize = "cover";
    node.style.backgroundPosition = "center";
  }
  if (el.cornerRadius) node.style.borderRadius = `${el.cornerRadius}px`;
  if (el.borderWidth && el.borderColor) node.style.boxShadow = `inset 0 0 0 ${el.borderWidth}px ${el.borderColor.css}`;
}

function renderStack(stack, parentHorizontal, fitList) {
  const node = document.createElement("div");
  const pad = stack._padding ?? Array(4).fill(DEFAULT_WIDGET_PADDING);
  Object.assign(node.style, {
    display: "flex",
    flexDirection: stack._horizontal ? "row" : "column",
    alignItems: stack._isRoot ? "flex-start" : { start: "flex-start", center: "center", end: "flex-end" }[stack._align],
    gap: `${stack.spacing}px`,
    padding: `${pad[0]}px ${pad[3]}px ${pad[2]}px ${pad[1]}px`,
    boxSizing: "border-box",
    minWidth: "0",
    minHeight: "0",
    flexShrink: "1",
    overflow: "hidden",
  });
  if (stack.size.width > 0) Object.assign(node.style, { width: `${stack.size.width}px`, flexShrink: "0" });
  if (stack.size.height > 0) Object.assign(node.style, { height: `${stack.size.height}px`, flexShrink: "0" });
  applyBox(node, stack);
  if (stack._action) {
    // The preview page reloads the widget when this is clicked.
    node.dataset.widgetAction = stack._action.id || "";
    node.title = stack._action.title || "";
    node.style.cursor = "pointer";
  }
  if (parentHorizontal !== null) sizeInParent(node, stack, parentHorizontal);
  // Like iOS, a stack is never wider than the column it sits in.
  if (parentHorizontal === false) node.style.maxWidth = "100%";
  if (stack._isRoot) node.style.overflow = "hidden";

  for (const child of stack._children) {
    node.appendChild(renderChild(child, stack._horizontal, fitList));
  }
  return node;
}

function sizeInParent(node, el, parentHorizontal) {
  const growH = grows(el, "h");
  const growV = grows(el, "v");
  if (parentHorizontal) {
    if (growH) node.style.flexGrow = "1";
    if (growV) node.style.alignSelf = "stretch";
  } else {
    if (growV) node.style.flexGrow = "1";
    if (growH) node.style.alignSelf = "stretch";
  }
}

function renderChild(child, parentHorizontal, fitList) {
  if (child instanceof WidgetSpacer) {
    const s = document.createElement("div");
    if (child.length == null) s.style.flex = "1 1 0";
    else s.style.flex = `0 0 ${child.length}px`;
    return s;
  }
  if (child instanceof WidgetStack) return renderStack(child, parentHorizontal, fitList);
  if (child instanceof WidgetImage) return renderImage(child);
  return renderText(child, fitList);
}

function renderText(t, fitList) {
  const node = document.createElement("div");
  const font = t.font || Font.body();
  const p = font.cssParts;
  const size = font.size || DEFAULT_FONT_SIZE;
  Object.assign(node.style, {
    fontFamily: p.family,
    fontWeight: String(p.weight),
    fontStretch: p.stretch,
    fontSize: `${size}px`,
    fontSynthesis: "none",
    lineHeight: "1.2",
    color: t.textColor ? t.textColor.css : "inherit",
    opacity: String(t.textOpacity),
    textAlign: t._align,
    flexShrink: "1",
    maxWidth: "100%",
    whiteSpace: "pre-wrap", // keep spaces like iOS does
    overflowWrap: "break-word",
  });
  if (t.shadowColor) {
    node.style.textShadow = `${t.shadowOffset.x}px ${t.shadowOffset.y}px ${t.shadowRadius}px ${t.shadowColor.css}`;
  }
  if (t.lineLimit === 1) {
    Object.assign(node.style, { whiteSpace: "pre", overflow: "hidden", textOverflow: "ellipsis", minWidth: "0" });
  } else if (t.lineLimit > 1) {
    Object.assign(node.style, {
      display: "-webkit-box",
      WebkitLineClamp: String(t.lineLimit),
      WebkitBoxOrient: "vertical",
      overflow: "hidden",
      minWidth: "0",
    });
  }
  node.textContent = t.text;
  if (t.minimumScaleFactor < 1) fitList.push({ node, size, min: size * t.minimumScaleFactor, oneLine: t.lineLimit === 1 });
  return node;
}

function renderImage(w) {
  const node = document.createElement("img");
  node.src = w.image?._src || "";
  Object.assign(node.style, {
    display: "block",
    objectFit: w._mode,
    opacity: String(w.imageOpacity),
    flexShrink: "0",
    maxWidth: "100%",
  });
  if (w.imageSize) Object.assign(node.style, { width: `${w.imageSize.width}px`, height: `${w.imageSize.height}px` });
  if (w.cornerRadius) node.style.borderRadius = `${w.cornerRadius}px`;
  if (w.borderWidth && w.borderColor) {
    // Drawn inside the image edge, like iOS.
    node.style.outline = `${w.borderWidth}px solid ${w.borderColor.css}`;
    node.style.outlineOffset = `-${w.borderWidth}px`;
  }
  return node;
}

// minimumScaleFactor: shrink text until it fits, down to the minimum.
function fitText(list) {
  for (const { node, size, min, oneLine } of list) {
    let s = size;
    // Glyphs in some fonts (Avenir Next) poke a pixel past their line box, so
    // a hidden extra line only counts if it is at least half a line tall.
    // One-line text can only overflow sideways.
    const overflows = () => {
      if (oneLine) {
        // Measure the text itself: scrollWidth rounds away sub-pixel overflow.
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().width > node.getBoundingClientRect().width + 0.01;
      }
      if (node.scrollWidth > node.clientWidth) return true;
      return node.scrollHeight > node.clientHeight + s * 0.6;
    };
    while (overflows() && s > min) {
      s = Math.max(min, s - size * 0.02);
      node.style.fontSize = `${s}px`;
    }
  }
}

// ---------- Runtime: the globals a script sees ----------
export function createRuntime(opts) {
  const keychain = opts.keychain;
  const files = opts.files;
  const log = opts.log || (() => {});

  class Request {
    constructor(url) {
      this.url = url;
      this.method = "GET";
      this.headers = {};
      this.body = undefined;
      this.timeoutInterval = 60;
      this.response = null;
    }
    async loadJSON() {
      const r = await this._send();
      return r.json;
    }
    async loadString() {
      const r = await this._send();
      return r.text ?? JSON.stringify(r.json);
    }
    async load() {
      const r = await this._send();
      return Data.fromString(JSON.stringify(r.json));
    }
    async loadImage() {
      const r = await this._send();
      if (!r.image) throw new Error("Not an image");
      return r.image;
    }
    async _send() {
      const path = new URL(this.url).pathname;
      const body = this.body ? JSON.parse(this.body) : undefined;
      log(`→ ${this.method} ${path}`);
      const r = await opts.api(this.method, path, body, this.headers);
      this.response = { statusCode: r.status, headers: {} };
      log(`← ${r.status}`);
      return r;
    }
  }

  class Alert {
    constructor() {
      this.title = "";
      this.message = "";
      this._actions = [];
      this._fields = [];
    }
    addAction(t) { this._actions.push(t); }
    addDestructiveAction(t) { this._actions.push(t); }
    addCancelAction(t) { this._cancel = t; }
    addTextField(placeholder, value) { this._fields.push(value || ""); }
    addSecureTextField(placeholder, value) { this._fields.push(value || ""); }
    textFieldValue(i) { return this._fields[i]; }
    async presentAlert() { return this._present(); }
    async presentSheet() { return this._present(); }
    async present() { return this._present(); }
    async _present() {
      const index = await (opts.onAlert ? opts.onAlert(this) : -1);
      log(`Alert "${this.title}" → ${index === -1 ? this._cancel || "cancel" : this._actions[index]}`);
      return index;
    }
  }

  class WebView {
    constructor() {
      this.shouldAllowRequest = null;
    }
    async loadHTML(html) {
      this._frame = await opts.webView.load(html);
      // A browser can't hand a link to a made-up scheme (like widgetshare://)
      // to a callback, so pages call this instead, as iOS would do for them.
      this._frame.contentWindow.scriptableNavigate = (url) => {
        if (this.shouldAllowRequest && this.shouldAllowRequest({ url, method: "GET" }) === false) return;
        this._frame.contentWindow.location.href = url;
      };
    }
    present() {
      return opts.webView.present();
    }
    async evaluateJavaScript(js, useCallback = false) {
      const win = this._frame.contentWindow;
      // Like iOS: the code's last value must be something it can return.
      const checked = (value) => {
        if (typeof value === "function" || typeof value === "symbol" || value instanceof win.Promise) {
          throw new Error("Failed evaluating JavaScript with error: JavaScript execution returned a result of an unsupported type");
        }
        return value;
      };
      if (!useCallback) return checked(win.eval(js));
      return new Promise((resolve, reject) => {
        win.completion = resolve;
        try {
          checked(win.eval(js));
        } catch (err) {
          reject(err);
        }
      });
    }
  }

  const dates = new Map(); // when each file was last written
  const fm = {
    cacheDirectory: () => "/cache",
    documentsDirectory: () => "/documents",
    temporaryDirectory: () => "/tmp",
    joinPath: (a, b) => `${a}/${b}`,
    fileExists: (p) => files.has(p),
    readString: (p) => files.get(p) ?? null,
    writeString: (p, s) => { dates.set(p, new Date()); files.set(p, s); },
    writeImage: (p, img) => { dates.set(p, new Date()); files.set(p, img); },
    modificationDate: (p) => dates.get(p) || new Date(0),
    remove: (p) => files.delete(p),
    readImage: (p) => (files.get(p) instanceof ScriptableImage ? files.get(p) : null),
    isFileStoredIniCloud: () => false,
    isFileDownloaded: () => true,
    downloadFileFromiCloud: async () => {},
  };

  return {
    Size, Point, Rect, Color, Font, LinearGradient, DrawContext, Path, Data,
    Image: ScriptableImage,
    ListWidget: class extends ListWidget {
      constructor() { super(opts.widgetHooks); }
    },
    Request, Alert, WebView,
    Keychain: {
      contains: (k) => keychain.has(k),
      get: (k) => {
        if (!keychain.has(k)) throw new Error(`Keychain has no ${k}`);
        return keychain.get(k);
      },
      set: (k, v) => keychain.set(k, v),
      remove: (k) => keychain.delete(k),
    },
    FileManager: { local: () => fm, iCloud: () => fm },
    Photos: { fromLibrary: async () => opts.pickPhoto?.(), latestPhoto: async () => opts.pickPhoto?.() },
    Device: { screenSize: () => new Size(393, 852), isUsingDarkAppearance: () => true, locale: () => "en_US" },
    config: opts.config,
    args: opts.args || { widgetParameter: null, queryParameters: {}, plainTexts: [], images: [], urls: [] },
    Script: {
      setWidget: (w) => opts.onSetWidget?.(w),
      complete: () => {},
      name: () => opts.name || "script",
    },
    console: {
      log: (...a) => log(a.join(" ")),
      warn: (...a) => log("⚠ " + a.join(" ")),
      error: (...a) => log("✖ " + a.join(" ")),
    },
  };
}

// Runs a Scriptable script's source with the given globals.
export async function runScript(source, globals) {
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const names = Object.keys(globals);
  const fn = new AsyncFunction(...names, source);
  return fn(...names.map((n) => globals[n]));
}
