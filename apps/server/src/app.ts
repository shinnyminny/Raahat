// The Raahat API as an Express app: served by index.ts locally, and by api/index.js on Vercel.
import cors from "cors";
import express from "express";
import { api } from "./routes.js";

export const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN || "http://localhost:5173" }));
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api", api);
