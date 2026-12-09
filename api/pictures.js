// GET /api/pictures  →  { pictures: [base64, ...] }   (the group's last 5, newest first)
import { json, withUser } from "../lib/http.js";
import { getPictures } from "../lib/missions.js";

export const GET = withUser(async ({ sql, user }) => json(200, await getPictures(sql, user)));
