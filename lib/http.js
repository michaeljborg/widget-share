import { cacheUser, defaultCache, getCachedUser } from "./cache.js";
import { getSql } from "./db.js";
import { hashToken, isTokenShaped } from "./users.js";

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Wraps a handler: authenticates the bearer token and turns errors into JSON.
// getSql() doesn't connect until a query runs, so cached answers never wake
// the database.
export function withUser(handler) {
  return async (request) => {
    try {
      const sql = getSql();
      const cache = defaultCache();
      const user = await authenticate(sql, cache, request.headers.get("authorization"));
      if (!user) return json(401, { error: "Invalid or missing token" });
      return await handler({ request, sql, cache, user });
    } catch (err) {
      if (err instanceof HttpError) {
        return json(err.status, { error: err.message, ...(err.details && { details: err.details }) });
      }
      console.error(err);
      return json(500, { error: "Something went wrong" });
    }
  };
}

// The user for an "Authorization: Bearer <token>" header, or null.
// Returns { id, name, avatar (base64 or null), group_id, tokenHash }.
export async function authenticate(sql, cache, header) {
  const match = (header || "").match(/^Bearer\s+(\S+)$/i);
  if (!match || !isTokenShaped(match[1])) return null;
  const tokenHash = hashToken(match[1]);

  const cached = await getCachedUser(cache, tokenHash);
  if (cached) return cached;

  const [row] = await sql`
    select u.id, u.name, u.avatar, gm.group_id
    from users u
    join group_members gm on gm.user_id = u.id
    where u.token_hash = ${tokenHash}
    order by gm.group_id
    limit 1`;
  if (!row) return null;
  const user = {
    id: row.id,
    name: row.name,
    avatar: row.avatar ? Buffer.from(row.avatar).toString("base64") : null,
    group_id: row.group_id,
    tokenHash,
  };
  await cacheUser(cache, user);
  return user;
}
