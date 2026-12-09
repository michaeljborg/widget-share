import { createHash } from "node:crypto";
import { cacheLatest, cacheUser, getCachedLatest } from "./cache.js";
import { HttpError } from "./http.js";

export const LIMITS = { title: 20, description: 80, avatarBytes: 300 * 1024, sharedPictures: 5 };
export const SCHEMES = ["pink", "blue"];

const length = (s) => [...s].length;

// Checks and normalizes a send request body. Throws HttpError(400) on problems.
export function validateMission(body) {
  if (!body || typeof body !== "object") throw new HttpError(400, "Body must be a JSON object");
  const errors = {};

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) errors.title = "Title is required";
  else if (length(title) > LIMITS.title) errors.title = `Title must be at most ${LIMITS.title} characters`;

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!description) errors.description = "Description is required";
  else if (length(description) > LIMITS.description)
    errors.description = `Description must be at most ${LIMITS.description} characters`;

  const scheme = body.scheme ?? "pink";
  if (!SCHEMES.includes(scheme)) errors.scheme = `Scheme must be one of: ${SCHEMES.join(", ")}`;

  let avatar = null;
  if (body.avatar != null && body.avatar !== "") {
    avatar = decodeImage(body.avatar);
    if (!avatar) errors.avatar = "Picture must be a base64 JPEG or PNG";
    else if (avatar.length > LIMITS.avatarBytes)
      errors.avatar = `Picture must be at most ${LIMITS.avatarBytes / 1024} KB`;
  }

  if (Object.keys(errors).length) throw new HttpError(400, "Invalid mission", errors);
  return { title, description, scheme, avatar };
}

function decodeImage(value) {
  if (typeof value !== "string") return null;
  const b64 = value.replace(/^data:image\/[a-z]+;base64,/i, "");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(b64)) return null;
  const bytes = Buffer.from(b64, "base64");
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return isJpeg || isPng ? bytes : null;
}

const toBase64 = (bytes) => (bytes ? Buffer.from(bytes).toString("base64") : null);

function formatMission(row, senderAvatar) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    scheme: row.scheme,
    createdAt: row.created_at,
    sender: { id: row.sender_id, name: row.sender_name, avatar: senderAvatar },
  };
}

// The latest mission in the user's group, from either member, shown with
// the sender's *current* picture. Comes from the cache when it can; a
// sender's picture only changes when they send, which also replaces the
// cached mission, so the cached picture is always current.
export async function getLatest(sql, cache, user) {
  let latest = await getCachedLatest(cache, user.group_id);
  if (!latest) {
    const [row] = await sql`
      select m.id, m.title, m.description, m.scheme, m.created_at, m.sender_id,
             u.name as sender_name, u.avatar as sender_avatar
      from missions m
      join users u on u.id = m.sender_id
      where m.group_id = ${user.group_id}
      order by m.created_at desc, m.id desc
      limit 1`;
    latest = { mission: row ? formatMission(row, toBase64(row.sender_avatar)) : null };
    await cacheLatest(cache, user.group_id, latest.mission);
  }
  return {
    me: { id: user.id, name: user.name, avatar: user.avatar },
    mission: latest.mission,
  };
}

// Saves a mission. A new picture replaces the sender's saved picture;
// without one, their previous picture is kept. Then updates the cache so
// both widgets get the new mission without asking the database.
export async function sendMission(sql, cache, user, input) {
  const avatar = input.avatar ? input.avatar.toString("base64") : user.avatar;
  const row = await sql.begin(async (tx) => {
    if (input.avatar) {
      await tx`update users set avatar = ${input.avatar}, avatar_updated_at = now() where id = ${user.id}`;
      await sharePicture(tx, user.group_id, input.avatar);
    }
    const [inserted] = await tx`
      insert into missions (group_id, sender_id, title, description, scheme)
      values (${user.group_id}, ${user.id}, ${input.title}, ${input.description}, ${input.scheme})
      returning id, title, description, scheme, created_at, sender_id`;
    return inserted;
  });
  const mission = formatMission({ ...row, sender_name: user.name }, avatar);
  await cacheLatest(cache, user.group_id, mission);
  if (input.avatar) await cacheUser(cache, { ...user, avatar });
  return mission;
}

// Adds a picture to the group's shared pictures (or moves it to the front if
// it's already there) and keeps only the newest LIMITS.sharedPictures.
async function sharePicture(tx, groupId, image) {
  const sha256 = createHash("sha256").update(image).digest("hex");
  await tx`
    insert into pictures (group_id, image, sha256)
    values (${groupId}, ${image}, ${sha256})
    on conflict (group_id, sha256) do update set used_at = now()`;
  await tx`
    delete from pictures
    where group_id = ${groupId}
      and id not in (
        select id from pictures where group_id = ${groupId}
        order by used_at desc, id desc limit ${LIMITS.sharedPictures})`;
}

// The group's shared pictures as base64, newest first. Only the send form
// asks for these, so they aren't cached: sending wakes the database anyway.
export async function getPictures(sql, user) {
  const rows = await sql`
    select image from pictures
    where group_id = ${user.group_id}
    order by used_at desc, id desc
    limit ${LIMITS.sharedPictures}`;
  return { pictures: rows.map((r) => toBase64(r.image)) };
}
