import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use("/webhooks", express.raw({ type: "*/*" }));
app.use(express.json());

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
const dbFile = path.join(DATA_DIR, "db.json");
function load() {
  if (!fs.existsSync(dbFile)) return { organizations: [], repositories: [], events: [], members: [] };
  return JSON.parse(fs.readFileSync(dbFile, "utf8"));
}
function save(db: any) { fs.writeFileSync(dbFile, JSON.stringify(db, null, 2)); }

app.get("/health", (_req, res) => res.json({ status: "ok", storage: "file" }));

app.get("/api/organizations", (_req, res) => res.json(load().organizations));
app.get("/api/members", (_req, res) => res.json(load().members || []));
app.get("/api/repositories", (_req, res) => res.json(load().repositories));

app.post("/api/sync", async (_req, res) => {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return res.status(400).json({ error: "GITHUB_TOKEN not set" });
  const headers = { Authorization: `Bearer ${token}`, "User-Agent": "eih" };
  const db = load();
  try {
    const orgsRes = await fetch("https://api.github.com/user/orgs", { headers });
    const orgs = await orgsRes.json();
    for (const o of (Array.isArray(orgs) ? orgs : [])) {
      if (!db.organizations.some((x: any) => x.login === o.login)) {
        db.organizations.push({ id: crypto.randomUUID(), name: o.login, slug: o.login, login: o.login, createdAt: new Date().toISOString() });
      }
      try {
        const mRes = await fetch(`https://api.github.com/orgs/${o.login}/members?per_page=100`, { headers });
        const ms = await mRes.json();
        if (Array.isArray(ms)) {
          for (const m of ms) {
            if (!db.members.some((x: any) => x.login === m.login)) {
              db.members.push({ id: crypto.randomUUID(), login: m.login, org: o.login, avatar: m.avatar_url });
            }
          }
        }
      } catch {}
    }
    const reposRes = await fetch("https://api.github.com/user/repos?per_page=100", { headers });
    const repos = await reposRes.json();
    for (const r of (Array.isArray(repos) ? repos : [])) {
      if (!db.repositories.some((x: any) => x.githubId === r.id)) {
        db.repositories.push({ id: crypto.randomUUID(), githubId: r.id, fullName: r.full_name, defaultBranch: r.default_branch || "main", commits: [], pullRequests: [], owner: r.owner?.login });
      }
    }
    save(db);
    res.json({ organizations: db.organizations.length, repositories: db.repositories.length, members: db.members.length });
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

app.post("/webhooks/github", (req, res) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || "";
  const sig = req.header("x-hub-signature-256") || undefined;
  const deliveryId = req.header("x-github-delivery") || "";
  const eventType = req.header("x-github-event") || "unknown";
  const body = req.body as Buffer;
  if (secret && sig) {
    const hmac = crypto.createHmac("sha256", secret).update(body).digest("hex");
    const expected = `sha256=${hmac}`;
    try { if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return res.status(401).json({ error: "invalid signature" }); } catch { return res.status(401).json({ error: "invalid signature" }); }
  }
  let payload: any = {};
  try { payload = JSON.parse(body.toString("utf8")); } catch { payload = {}; }
  const db = load();
  if (deliveryId && db.events.some((e: any) => e.deliveryId === deliveryId)) return res.status(200).json({ deduped: true });
  db.events.push({ deliveryId: deliveryId || crypto.randomUUID(), eventType, action: payload?.action, payload, createdAt: new Date().toISOString() });
  const repo = payload?.repository;
  if (repo && !db.repositories.some((r: any) => r.githubId === repo.id)) {
    db.repositories.push({ id: crypto.randomUUID(), githubId: repo.id, fullName: repo.full_name, defaultBranch: repo.default_branch || "main", commits: [], pullRequests: [] });
  }
  save(db);
  res.status(202).json({ accepted: true });
});

app.get("/api/events", (_req, res) => res.json(load().events || []));
const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`API listening on ${port}`));

