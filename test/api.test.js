// Runs the API handlers against a real Postgres.
// Set TEST_DATABASE_URL to a throwaway database to run; skipped otherwise.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

describe("API", { skip: !url && "TEST_DATABASE_URL not set" }, () => {
  let sql, closeSql, latest, send, jordan, riley;
  const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9]).toString("base64");

  const call = (handler, token, body) =>
    handler(
      new Request("http://test/api", {
        method: body ? "POST" : "GET",
        headers: { ...(token && { authorization: `Bearer ${token}` }), "content-type": "application/json" },
        body: body && JSON.stringify(body),
      }),
    );

  before(async () => {
    process.env.DATABASE_URL = url;
    const db = await import("../lib/db.js");
    const { createUser } = await import("../lib/users.js");
    ({ GET: latest } = await import("../api/latest.js"));
    ({ POST: send } = await import("../api/send.js"));
    sql = db.getSql();
    closeSql = db.closeSql;
    await sql.unsafe("drop table if exists missions, group_members, friend_groups, users cascade");
    await sql.unsafe(await readFile(new URL("../db/schema.sql", import.meta.url), "utf8"));
    jordan = await createUser(sql, { name: "Jordan" });
    riley = await createUser(sql, { name: "Riley" });
    await createUser(sql, { name: "Stranger", groupName: "other" });
  });

  after(() => closeSql?.());

  test("rejects requests without a valid token", async () => {
    assert.equal((await call(latest)).status, 401);
    assert.equal((await call(latest, "nope")).status, 401);
  });

  test("returns no mission before anything is sent", async () => {
    const res = await call(latest, jordan.token);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.me.name, "Jordan");
    assert.equal(body.mission, null);
  });

  test("a sent mission shows on both widgets with the sender's name", async () => {
    const res = await call(send, riley.token, {
      title: "Movie night",
      description: "Be on the couch by 8",
      scheme: "pink",
      avatar: JPEG_B64,
    });
    assert.equal(res.status, 201);
    for (const token of [jordan.token, riley.token]) {
      const { mission } = await (await call(latest, token)).json();
      assert.equal(mission.title, "Movie night");
      assert.equal(mission.sender.name, "Riley");
      assert.equal(mission.sender.avatar, JPEG_B64);
    }
  });

  test("keeps the sender's previous picture when none is sent", async () => {
    await call(send, riley.token, { title: "Tacos", description: "Extra salsa", scheme: "blue" });
    const { mission } = await (await call(latest, jordan.token)).json();
    assert.equal(mission.title, "Tacos");
    assert.equal(mission.scheme, "blue");
    assert.equal(mission.sender.avatar, JPEG_B64);
  });

  test("missions stay inside their group", async () => {
    const { mission } = await (await call(latest, jordan.token)).json();
    assert.notEqual(mission.sender.name, "Stranger");
    const stranger = await sql`select count(*)::int as n from missions m join users u on u.id = m.sender_id where u.name = 'Stranger'`;
    assert.equal(stranger[0].n, 0);
  });

  test("returns field errors for invalid input", async () => {
    const res = await call(send, jordan.token, { title: "", description: "x", scheme: "green" });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.ok(body.details.title && body.details.scheme);
  });

  test("rejects a body that is not JSON", async () => {
    const res = await send(
      new Request("http://test/api", {
        method: "POST",
        headers: { authorization: `Bearer ${jordan.token}` },
        body: "not json",
      }),
    );
    assert.equal(res.status, 400);
  });
});
