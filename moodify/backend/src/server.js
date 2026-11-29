
import { httpServerHandler } from "cloudflare:node";
import express from "express";
import cors from "cors";
import helmet from "helmet";

import musicRoutes from "./routes/musicRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";

const app = express();

// Security
app.use(helmet());

// CORS
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
  }),
);

// JSON parser
app.use(express.json({ limit: "10kb" }));

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Moodify backend is running on Cloudflare Workers!",
  });
});

// Root route
app.get("/", (req, res) => {
  res.send("Welcome to Moodify API!");
});

// API routes
app.use("/api/music", musicRoutes);
app.use("/api/ai", aiRoutes);

// Cloudflare Workers entry point
app.listen(3000);

export default httpServerHandler({ port: 3000 });
