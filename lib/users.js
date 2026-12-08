import { createHash, randomBytes } from "node:crypto";

export function generateToken() {
  return randomBytes(24).toString("base64url");
}

export function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// Creates a user, adds them to the named group (created if needed) and
// returns the plain token. Only the hash is stored, so the token can't be
// recovered later.
export async function createUser(sql, { name, groupName = "main" }) {
  const cleanName = String(name ?? "").trim();
  const length = [...cleanName].length;
  if (length < 1 || length > 40) throw new Error("Name must be 1-40 characters");

  const token = generateToken();
  const user = await sql.begin(async (tx) => {
    const [group] = await tx`
      insert into friend_groups (name) values (${groupName})
      on conflict (name) do update set name = excluded.name
      returning id`;
    const [created] = await tx`
      insert into users (name, token_hash)
      values (${cleanName}, ${hashToken(token)})
      returning id, name`;
    await tx`
      insert into group_members (group_id, user_id) values (${group.id}, ${created.id})`;
    return { ...created, groupId: group.id };
  });
  return { user, token };
}
