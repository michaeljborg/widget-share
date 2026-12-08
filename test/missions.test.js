import assert from "node:assert/strict";
import { test } from "node:test";
import { validateMission } from "../lib/missions.js";

const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString("base64");

test("accepts a valid mission and trims text", () => {
  const m = validateMission({ title: "  Buy flowers ", description: " Today ", scheme: "blue" });
  assert.deepEqual(m, { title: "Buy flowers", description: "Today", scheme: "blue", avatar: null });
});

test("defaults scheme to pink", () => {
  assert.equal(validateMission({ title: "a", description: "b" }).scheme, "pink");
});

test("rejects missing and too-long fields", () => {
  assert.throws(
    () => validateMission({ title: "x".repeat(21), description: "", scheme: "green" }),
    (err) => err.status === 400 && Boolean(err.details.title && err.details.description && err.details.scheme),
  );
});

test("counts emoji as one character", () => {
  assert.doesNotThrow(() => validateMission({ title: "💖".repeat(20), description: "ok" }));
});

test("accepts JPEG pictures and rejects other data", () => {
  assert.equal(validateMission({ title: "a", description: "b", avatar: JPEG_B64 }).avatar.length, 7);
  assert.throws(() => validateMission({ title: "a", description: "b", avatar: "aGVsbG8=" }), /Invalid mission/);
});

test("description allows up to 80 characters", () => {
  assert.doesNotThrow(() => validateMission({ title: "a", description: "x".repeat(80) }));
  assert.throws(() => validateMission({ title: "a", description: "x".repeat(81) }), /Invalid mission/);
});

test("title allows up to 20 characters", () => {
  assert.doesNotThrow(() => validateMission({ title: "x".repeat(20), description: "ok" }));
  assert.throws(() => validateMission({ title: "x".repeat(21), description: "ok" }), /Invalid mission/);
});
