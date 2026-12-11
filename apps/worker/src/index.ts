import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
const connection = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", { maxRetriesPerRequest: null });
const q = new Queue("github-events", { connection });
console.log("Worker started");
new Worker("github-events", async (job) => { console.log("processing", job.name); }, { connection });
process.on("SIGTERM", async () => { await connection.quit(); process.exit(0); });
