// Kavach Health Insurance: fictional sandbox insurer portal used for the Raahat demo.
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import session from "express-session";
import multer from "multer";
import { load, save, findQuery, uploadsDir } from "./store.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PORT || 4000;
const PORTAL_PASSWORD = process.env.PORTAL_PASSWORD || "sandbox-demo";
const BACKOFFICE_KEY = process.env.BACKOFFICE_KEY || "demo";

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(root, "views"));
app.use(express.urlencoded({ extended: false }));
app.use("/static", express.static(path.join(root, "public")));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "kavach-sandbox",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 30 * 60 * 1000 },
  })
);

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^\w.-]/g, "_")}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
});

const requireLogin = (req, res, next) => (req.session.policyNo ? next() : res.redirect("/login"));

app.get("/", (_req, res) => res.render("home"));

app.get("/login", (_req, res) => res.render("login", { error: null }));

app.post("/login", (req, res) => {
  const { policyNo, password } = req.body;
  if (policyNo?.trim() === load().policy.policyNo && password === PORTAL_PASSWORD) {
    req.session.policyNo = policyNo.trim();
    return res.redirect("/dashboard");
  }
  res.status(401).render("login", { error: "Invalid policy number or password." });
});

app.post("/logout", (req, res) => req.session.destroy(() => res.redirect("/")));

app.get("/dashboard", requireLogin, (_req, res) => {
  const state = load();
  res.render("dashboard", { policy: state.policy, claims: state.claims });
});

app.get("/claims/:id", requireLogin, (req, res) => {
  const claim = load().claims.find((c) => c.id === req.params.id);
  if (!claim) return res.status(404).send("Claim not found");
  res.render("claim", { claim });
});

app.get("/claims/:id/queries/:qid/respond", requireLogin, (req, res) => {
  const { claim, query } = findQuery(load(), req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  res.render("respond", { claim, query, error: null });
});

app.post("/claims/:id/queries/:qid/respond", requireLogin, upload.array("documents"), (req, res) => {
  const state = load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  if (!req.files?.length) {
    return res.status(400).render("respond", { claim, query, error: "Please attach at least one document." });
  }
  const response = {
    ackNo: `ACK-KHI-2026-${crypto.randomInt(100000, 999999)}`,
    submittedAt: new Date().toISOString(),
    remarks: (req.body.remarks || "").slice(0, 500),
    files: req.files.map((f) => ({ name: f.originalname, size: f.size, storedAs: f.filename })),
  };
  query.responses.push(response);
  query.status = "Responded - Under review";
  save(state);
  res.redirect(`/claims/${claim.id}/queries/${query.id}/ack/${response.ackNo}`);
});

app.get("/claims/:id/queries/:qid/ack/:ackNo", requireLogin, (req, res) => {
  const { claim, query } = findQuery(load(), req.params.id, req.params.qid);
  const response = query?.responses.find((r) => r.ackNo === req.params.ackNo);
  if (!response) return res.status(404).send("Acknowledgement not found");
  res.render("ack", { claim, query, response });
});

// Insurer back office (demo only): the "reviewer" clears a query live during the demo.
const requireKey = (req, res, next) => (req.query.key === BACKOFFICE_KEY ? next() : res.status(403).send("Forbidden"));

app.get("/backoffice", requireKey, (req, res) => {
  const items = load().claims.flatMap((claim) => claim.queries.map((query) => ({ claim, query })));
  res.render("backoffice", { items, key: req.query.key });
});

app.post("/backoffice/claims/:id/queries/:qid/resolve", requireKey, (req, res) => {
  const state = load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  query.status = "Resolved";
  query.resolvedAt = new Date().toISOString();
  claim.status = "Under review";
  save(state);
  res.redirect(`/backoffice?key=${encodeURIComponent(req.query.key)}`);
});

app.get("/backoffice/uploads/:file", requireKey, (req, res) => {
  res.sendFile(path.join(uploadsDir, path.basename(req.params.file)));
});

app.listen(PORT, () => console.log(`Kavach sandbox portal on http://localhost:${PORT}`));
