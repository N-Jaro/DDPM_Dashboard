import express from "express";
import cors from "cors";
import { waitForDb, pool } from "./db/pool.js";
import { runMigrationsAndSeed } from "./db/seed.js";
import { authRouter } from "./routes/auth.js";
import { areasRouter } from "./routes/areas.js";
import { resourcesRouter } from "./routes/resources.js";
import { issuesRouter } from "./routes/issues.js";
import { lineWebhookRouter } from "./routes/lineWebhook.js";
import { publicLineRouter } from "./routes/publicLine.js";
import { usersRouter } from "./routes/users.js";
import { apiKeysRouter } from "./routes/apiKeys.js";
import { externalV1Router } from "./routes/externalV1.js";

const app = express();
const PORT = Number(process.env.PORT || 4001);

app.use(cors());
app.use(
  express.json({
    limit: "6mb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, service: "ddpm-khonkaen-drought-v2-api" });
  } catch {
    res.status(503).json({ ok: false, error: "database_unavailable" });
  }
});

app.use("/api/auth", authRouter);
app.use("/api/areas", areasRouter);
app.use("/api/resources", resourcesRouter);
app.use("/api/issues", issuesRouter);
app.use("/api/webhooks/line", lineWebhookRouter);
app.use("/api/public", publicLineRouter);
app.use("/api/users", usersRouter);
app.use("/api/admin/api-keys", apiKeysRouter);
app.use("/api/v1", externalV1Router);

async function start() {
  await waitForDb();
  await runMigrationsAndSeed();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[api] DDPM Khon Kaen Drought v2 API listening on :${PORT}`);
  });
}

start().catch((err) => {
  console.error("[api] Fatal startup error:", err);
  process.exit(1);
});
