import "dotenv/config";
import cors from "cors";
import express from "express";
import { api } from "./routes.js";

const PORT = Number(process.env.PORT) || 5000;

const app = express();
app.use(cors({ origin: process.env.WEB_ORIGIN || "http://localhost:5173" }));
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api", api);

app.listen(PORT, () => console.log(`Raahat server on http://localhost:${PORT}`));
