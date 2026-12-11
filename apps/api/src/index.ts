import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { prisma } from "@eih/database";

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
// raw body for webhook signature verification
app.use("/webhooks", express.raw({ type: "*/*" }));
app.use(express.json());

function verifySignature(secret: string, payload: Buffer, signature: string | undefined) {
  if (!secret || !signature) return false;
  const hmac = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const expected = `sha256=${hmac}`;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "ok" });
  } catch (e) {
    res.status(500).json({ status: "error", error: String(e) });
  }
});

app.get("/api/organizations", async (_req, res) => {
  const orgs = await prisma.organization.findMany();
  res.json(orgs);
});

app.get("/api/repositories", async (_req, res) => {
  const repos = await prisma.repository.findMany({ include: { commits: true, pullRequests: true } });
  res.json(repos);
});

app.post("/webhooks/github", async (req, res) => {
  const secret = process.env.GITHUB_WEBHOOK_SECRET || "";
  const sig = req.header("x-hub-signature-256") || undefined;
  const deliveryId = req.header("x-github-delivery") || "";
  const eventType = req.header("x-github-event") || "unknown";
  const body = req.body as Buffer;
  if (secret && !verifySignature(secret, body, sig)) {
    return res.status(401).json({ error: "invalid signature" });
  }
  let payload: any = {};
  try { payload = JSON.parse(body.toString("utf8")); } catch { payload = {}; }
  // dedup by delivery id
  if (deliveryId) {
    const existing = await prisma.gitHubEvent.findUnique({ where: { deliveryId } });
    if (existing) return res.status(200).json({ deduped: true });
  }
  const repoFullName = payload?.repository?.full_name;
  let repositoryId: string | undefined;
  if (repoFullName) {
    const repo = await prisma.repository.findUnique({ where: { githubId: payload.repository.id } });
    repositoryId = repo?.id;
  }
  await prisma.gitHubEvent.create({
    data: {
      deliveryId: deliveryId || crypto.randomUUID(),
      eventType,
      action: payload?.action,
      payload,
      repositoryId,
    },
  });
  // enqueue handling is stubbed; process inline minimal for push/pr
  res.status(202).json({ accepted: true });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`API listening on ${port}`));
