// GET /api/latest  →  { me, mission }   (mission is null until one is sent)
import { json, withUser } from "../lib/http.js";
import { getLatest } from "../lib/missions.js";

export const GET = withUser(async ({ sql, cache, user }) => json(200, await getLatest(sql, cache, user)));
