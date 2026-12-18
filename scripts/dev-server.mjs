import { createServer } from "node:http";
import { resolve } from "node:path";
import worker from "../dist/server/index.js";
import { createLocalD1 } from "./local-d1.mjs";

const root = resolve(import.meta.dirname, "..");
const DB = await createLocalD1(root);
const env = { DB, STATS_OWNER:'test@example.org', HOUSEHOLD:'["test@example.org"]' };
const port = 4173;
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(`http://127.0.0.1:${port}${req.url}`, { method: req.method, headers: req.headers, body });
  request.headers.set("oai-authenticated-user-id","preview");
  request.headers.set("oai-authenticated-user-email","test@example.org");
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
});

server.listen(port, "127.0.0.1", () => console.log(`Local: http://127.0.0.1:${port}`));
process.on("SIGINT", () => server.close(() => { DB.close(); process.exit(0); }));
