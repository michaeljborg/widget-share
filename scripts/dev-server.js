// Runs the API locally the way Vercel would. Usage: npm run dev
import { createServer } from "node:http";
import * as latest from "../api/latest.js";
import * as pictures from "../api/pictures.js";
import * as send from "../api/send.js";

const routes = { "/api/latest": latest, "/api/pictures": pictures, "/api/send": send };
const port = Number(process.env.PORT) || 3000;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const route = routes[url.pathname];
  const handler = route?.[req.method];
  if (!handler) {
    res.writeHead(route ? 405 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: route ? "Method not allowed" : "Not found" }));
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request(url, {
    method: req.method,
    headers: Object.entries(req.headers).flatMap(([k, v]) => [v].flat().map((x) => [k, x])),
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
  const response = await handler(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => console.log(`API running at http://localhost:${port}`));
