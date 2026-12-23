import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { getDb } from "./db.js";
import { apiRouter } from "./routes/api.js";
import { authRouter } from "./routes/auth.js";

getDb();

const app = express();
app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: "2mb" }));

app.use("/api/auth", authRouter);
app.use("/api", apiRouter);

// Serve the built React frontend from the same unified server
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDist = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get(/^\/(?!api).*/, (_req, res) => {
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const message =
      err instanceof Error ? err.message : "An unexpected internal error occurred.";
    res.status(500).json({ error: message });
  }
);

app.listen(config.port, () => {
  console.log(`ResearchLens AI running at http://localhost:${config.port}`);
});
