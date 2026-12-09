// The Runtime Cache layer: widget refreshes are answered without the
// database, and sends keep the cache current. Uses a stand-in database that
// counts queries, so no Postgres is needed.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { cacheLatest, getCachedLatest } from "../lib/cache.js";
import { authenticate } from "../lib/http.js";
import { getLatest, sendMission, validateMission } from "../lib/missions.js";
import { generateToken, hashToken } from "../lib/users.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

// Stores JSON like the real cache, so Dates come back as strings.
function memoryCache({ broken = false } = {}) {
  const map = new Map();
  const check = () => {
    if (broken) throw new Error("cache is down");
  };
  return {
    map,
    get: async (k) => (check(), map.has(k) ? JSON.parse(map.get(k)) : null),
    set: async (k, v) => (check(), void map.set(k, JSON.stringify(v))),
    delete: async (k) => (check(), void map.delete(k)),
    expireTag: async () => check(),
  };
}

// A tagged-template stand-in for postgres(). Answers from `db` and counts queries.
function fakeSql(db) {
  const sql = async (strings, ...values) => {
    sql.queries++;
    const text = strings.join("?");
    if (text.includes("from users u")) {
      const user = db.users.find((u) => u.token_hash === values[0]);
      return user ? [{ ...user, group_id: 1 }] : [];
    }
    if (text.includes("from missions m")) {
      const m = db.missions.at(-1);
      if (!m) return [];
      const sender = db.users.find((u) => u.id === m.sender_id);
      return [{ ...m, sender_name: sender.name, sender_avatar: sender.avatar }];
    }
    if (text.includes("update users set avatar")) {
      db.users.find((u) => u.id === values[1]).avatar = values[0];
      return [];
    }
    if (text.includes("insert into pictures") || text.includes("delete from pictures")) {
      return []; // shared pictures: covered by the API tests against real Postgres
    }
    if (text.includes("insert into missions")) {
      const [group_id, sender_id, title, description, scheme] = values;
      const row = { id: db.missions.length + 1, group_id, sender_id, title, description, scheme, created_at: new Date() };
      db.missions.push(row);
      return [row];
    }
    throw new Error(`unexpected query: ${text}`);
  };
  sql.queries = 0;
  sql.begin = (fn) => fn(sql);
  return sql;
}

let db, sql, cache, jordanToken, rileyToken;

beforeEach(() => {
  jordanToken = generateToken();
  rileyToken = generateToken();
  db = {
    users: [
      { id: 1, name: "Jordan", avatar: null, token_hash: hashToken(jordanToken) },
      { id: 2, name: "Riley", avatar: PNG, token_hash: hashToken(rileyToken) },
    ],
    missions: [],
  };
  sql = fakeSql(db);
  cache = memoryCache();
});

const bearer = (token) => `Bearer ${token}`;

test("rejects badly formed tokens without asking the database", async () => {
  for (const header of [undefined, "", "Bearer", "Bearer nope", `Basic ${jordanToken}`, bearer(jordanToken + "x")]) {
    assert.equal(await authenticate(sql, cache, header), null);
  }
  assert.equal(sql.queries, 0);
});

test("looks a token up once, then answers from the cache", async () => {
  const first = await authenticate(sql, cache, bearer(rileyToken));
  const second = await authenticate(sql, cache, bearer(rileyToken));
  assert.equal(sql.queries, 1);
  assert.deepEqual(second, first);
  assert.equal(second.name, "Riley");
  assert.equal(second.avatar, PNG.toString("base64"));
});

test("an unknown token is rejected and not cached", async () => {
  const stranger = bearer(generateToken());
  assert.equal(await authenticate(sql, cache, stranger), null);
  assert.equal(await authenticate(sql, cache, stranger), null);
  assert.equal(sql.queries, 2);
});

test("widget refreshes are answered from the cache, including 'no missions yet'", async () => {
  const user = await authenticate(sql, cache, bearer(jordanToken));
  const before = sql.queries;
  const first = await getLatest(sql, cache, user);
  const second = await getLatest(sql, cache, user);
  assert.equal(first.mission, null);
  assert.deepEqual(second, first);
  assert.equal(sql.queries - before, 1);
});

test("a sent mission reaches the other widget without a database read", async () => {
  const riley = await authenticate(sql, cache, bearer(rileyToken));
  const jordan = await authenticate(sql, cache, bearer(jordanToken));
  await getLatest(sql, cache, jordan); // cache "no missions yet"

  const input = validateMission({ title: "Movie night", description: "Couch by 8", scheme: "blue", avatar: PNG.toString("base64") });
  await sendMission(sql, cache, riley, input);

  const before = sql.queries;
  const { me, mission } = await getLatest(sql, cache, jordan);
  assert.equal(sql.queries, before);
  assert.equal(me.name, "Jordan");
  assert.equal(mission.title, "Movie night");
  assert.equal(mission.sender.name, "Riley");
  assert.equal(mission.sender.avatar, PNG.toString("base64"));
});

test("a new picture updates the sender's cached picture", async () => {
  const jordan = await authenticate(sql, cache, bearer(jordanToken));
  assert.equal(jordan.avatar, null);
  const input = validateMission({ title: "Tacos", description: "Extra salsa", avatar: PNG.toString("base64") });
  await sendMission(sql, cache, jordan, input);

  const before = sql.queries;
  const again = await authenticate(sql, cache, bearer(jordanToken));
  assert.equal(sql.queries, before);
  assert.equal(again.avatar, PNG.toString("base64"));
  assert.equal((await getLatest(sql, cache, again)).me.avatar, PNG.toString("base64"));
});

test("without a new picture the sender keeps their previous one", async () => {
  const riley = await authenticate(sql, cache, bearer(rileyToken));
  const sent = await sendMission(sql, cache, riley, validateMission({ title: "Hi", description: "There" }));
  assert.equal(sent.sender.avatar, PNG.toString("base64"));
});

test("an older mission never replaces a newer cached one", async () => {
  const newer = { id: 2, title: "Newer" };
  await cacheLatest(cache, 1, newer);
  await cacheLatest(cache, 1, { id: 1, title: "Older" });
  await cacheLatest(cache, 1, null);
  assert.deepEqual(await getCachedLatest(cache, 1), { mission: newer });
});

test("if the cache is down, everything still works from the database", async () => {
  cache = memoryCache({ broken: true });
  const originalError = console.error;
  console.error = () => {}; // the expected "cache is down" logs
  try {
    const jordan = await authenticate(sql, cache, bearer(jordanToken));
    assert.equal(jordan.name, "Jordan");
    await sendMission(sql, cache, jordan, validateMission({ title: "Still", description: "Works" }));
    assert.equal((await getLatest(sql, cache, jordan)).mission.title, "Still");
  } finally {
    console.error = originalError;
  }
});
