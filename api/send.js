// POST /api/send  { title, description, scheme: "pink"|"blue", avatar?: base64 }
//   →  201 { mission }
import { HttpError, json, withUser } from "../lib/http.js";
import { sendMission, validateMission } from "../lib/missions.js";

export const POST = withUser(async ({ request, sql, cache, user }) => {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "Body must be valid JSON");
  }
  const input = validateMission(body);
  return json(201, { mission: await sendMission(sql, cache, user, input) });
});
