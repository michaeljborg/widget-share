import { getSql } from "./db.js";
import { hashToken } from "./users.js";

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
export function withUser(handler) {
  return async (request) => {
    try {
      const sql = getSql();
      const user = await authenticate(sql, request);
      if (!user) return json(401, { error: "Invalid or missing token" });
      return await handler({ request, sql, user });
    } catch (err) {
      if (err instanceof HttpError) {
        return json(err.status, { error: err.message, ...(err.details && { details: err.details }) });
      }
      console.error(err);
      return json(500, { error: "Something went wrong" });
    }
  };
}

async function authenticate(sql, request) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const [user] = await sql`
    select u.id, u.name, u.avatar, gm.group_id
    from users u
    join group_members gm on gm.user_id = u.id
    where u.token_hash = ${hashToken(match[1])}
    order by gm.group_id
    limit 1`;
  return user ?? null;
}
