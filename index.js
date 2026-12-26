import "dotenv/config";
import { connectDB, ensureIndexes } from "./src/config/db.js";
import app from "./src/app.js";

const PORT = process.env.PORT || process.env.SERVER_PORT || 5000;

let readyPromise = null;

/**
 * Connects MongoDB and ensures indexes once per process. A failed attempt
 * clears the cached promise so the next request can retry.
 */
export function prepare() {
  if (!readyPromise) {
    readyPromise = connectDB()
      .then(async () => {
        await ensureIndexes();
        console.log("Connected to MongoDB");
        return app;
      })
      .catch((error) => {
        readyPromise = null;
        console.error("MongoDB init failed:", error.message);
        throw error;
      });
  }
  return readyPromise;
}

/**
 * Vercel serverless handler: ensures the DB is ready before handing the
 * request to the shared Express app.
 */
export default async function handler(req, res) {
  try {
    const readyApp = await prepare();
    return readyApp(req, res);
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        success: false,
        message: "Server is starting up. Please retry in a moment.",
      }),
    );
  }
}

export { app };

if (process.env.VERCEL !== "1") {
  prepare()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Bechedaw API running on http://localhost:${PORT}`);
      });
    })
    .catch(() => process.exit(1));
}
