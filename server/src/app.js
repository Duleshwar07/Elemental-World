const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { elements, discoveries, missions } = require("./gameData");

const app = express();
const allowedOrigins = (process.env.FRONTEND_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by CORS"));
  },
  methods: ["GET"],
  allowedHeaders: ["Content-Type"],
  maxAge: 600,
}));
app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
}));

app.get("/health", (_request, response) => {
  response.set("Cache-Control", "no-store");
  response.json({ status: "ok" });
});

app.get("/api/game-data", (_request, response) => {
  response.set("Cache-Control", "public, max-age=3600, stale-while-revalidate=86400");
  response.json({ elements, discoveries, missions });
});

app.use((error, _request, response, _next) => {
  if (error.message === "Origin is not allowed by CORS") {
    return response.status(403).json({ error: "Origin is not allowed." });
  }
  console.error("API request failed:", error);
  return response.status(500).json({ error: "An unexpected server error occurred." });
});

module.exports = app;
