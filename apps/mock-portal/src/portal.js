// Kavach Health Insurance: fictional sandbox insurer portal used for the Raahat demo.
// Exported as an Express app so it runs both locally (dev-server.js) and on Vercel (api/index.js).
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieSession from "cookie-session";
import express from "express";
import multer from "multer";
import PDFDocument from "pdfkit";
import { findQuery, load, readUpload, reset, save, saveUpload } from "./store.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORTAL_PASSWORD = process.env.PORTAL_PASSWORD || "sandbox-demo";
const BACKOFFICE_KEY = process.env.BACKOFFICE_KEY || "demo";

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(root, "views"));
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false }));
app.use("/static", express.static(path.join(root, "public")));
app.use(
  cookieSession({
    name: "kavach_session",
    keys: [process.env.SESSION_SECRET || "kavach-sandbox"],
    // Long enough for a saved TinyFish browser profile to stay logged in through a demo day.
    maxAge: (Number(process.env.SESSION_MAX_AGE_HOURS) || 12) * 60 * 60 * 1000,
    sameSite: "lax",
  })
);

// Vercel caps request bodies at 4.5 MB, so files are held in memory and limited to 4 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 5 } });

// Wraps async handlers so rejected promises reach Express's error handler.
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const requireLogin = (req, res, next) => (req.session?.policyNo ? next() : res.redirect("/login"));

// Realistic site noise for agents to cope with; each piece can be switched off for a demo.
const FRICTION = {
  cookieBanner: process.env.PORTAL_COOKIE_BANNER !== "0",
  welcomeModal: process.env.PORTAL_WELCOME_MODAL !== "0",
};

app.use((req, res, next) => {
  const consented = /(?:^|;\s*)kavach_consent=/.test(req.headers.cookie || "");
  res.locals.showCookieBanner = FRICTION.cookieBanner && !consented && !req.path.startsWith("/backoffice");
  res.locals.currentPath = req.originalUrl;
  next();
});

app.get("/", (_req, res) => res.render("home"));

app.get("/login", (_req, res) => res.render("login", { error: null }));

app.post("/login", h(async (req, res) => {
  const { policyNo, password } = req.body;
  if (policyNo?.trim() === (await load()).policy.policyNo && password === PORTAL_PASSWORD) {
    req.session.policyNo = policyNo.trim();
    return res.redirect("/dashboard");
  }
  res.status(401).render("login", { error: "Invalid policy number or password." });
}));

// Sandbox-only sign-in for automated agents: a link signed by the Raahat server with a shared
// secret, valid for a few minutes. It lets a TinyFish agent start logged in without the
// password ever appearing in its instructions.
const AGENT_LOGIN_SECRET = process.env.AGENT_LOGIN_SECRET;
const AGENT_LINK_MAX_AGE_MS = 5 * 60 * 1000;

app.get("/auth/agent", h(async (req, res) => {
  const exp = Number(req.query.exp);
  const sig = String(req.query.sig || "");
  const next = String(req.query.next || "/dashboard");
  if (!AGENT_LOGIN_SECRET || !exp || exp < Date.now() || exp > Date.now() + AGENT_LINK_MAX_AGE_MS) {
    return res.status(403).send("This sign-in link is invalid or has expired.");
  }
  const expected = crypto.createHmac("sha256", AGENT_LOGIN_SECRET).update(`agent-login:${exp}`).digest("hex");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return res.status(403).send("This sign-in link is invalid or has expired.");
  }
  req.session.policyNo = (await load()).policy.policyNo;
  res.redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}));

app.post("/logout", (req, res) => {
  req.session = null;
  res.redirect("/");
});

const CLAIMS_PER_PAGE = 2;

app.get("/dashboard", requireLogin, h(async (req, res) => {
  const state = await load();
  const total = state.claims.length;
  const pages = Math.max(1, Math.ceil(total / CLAIMS_PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number(req.query.page) || 1));
  res.render("dashboard", {
    policy: state.policy,
    claims: state.claims.slice((page - 1) * CLAIMS_PER_PAGE, page * CLAIMS_PER_PAGE),
    page,
    pages,
    total,
    showWelcome: FRICTION.welcomeModal && !req.session.seenWelcome,
  });
}));

app.post("/welcome/dismiss", requireLogin, (req, res) => {
  req.session.seenWelcome = true;
  res.redirect("/dashboard");
});

// Cookie consent: only a necessary cookie is ever set; the choice is just remembered.
app.post("/consent", (req, res) => {
  res.cookie("kavach_consent", req.body.choice === "all" ? "all" : "necessary", { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: "lax" });
  const back = String(req.body.back || "/");
  res.redirect(back.startsWith("/") && !back.startsWith("//") ? back : "/");
});

const TABS = ["overview", "queries", "documents", "history"];
const DOC_TYPES = {
  itemised_bill: "Itemised final bill",
  discharge_summary: "Discharge summary",
  investigation_report: "Investigation report",
  payment_receipt: "Payment receipt",
  other: "Other",
};
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD

app.get("/claims/:id", requireLogin, h(async (req, res) => {
  const claim = (await load()).claims.find((c) => c.id === req.params.id);
  if (!claim) return res.status(404).send("Claim not found");
  const tab = TABS.includes(req.query.tab) ? req.query.tab : "overview";
  res.render("claim", { claim, tab });
}));

// The query letter as the insurer would send it, generated on request.
app.get("/claims/:id/queries/:qid/letter.pdf", requireLogin, h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  const doc = new PDFDocument({ size: "A4", margin: 56 });
  res.type("application/pdf").setHeader("Content-Disposition", `inline; filename="${claim.id}-${query.id}-query-letter.pdf"`);
  doc.pipe(res);
  doc.font("Helvetica-Bold").fontSize(16).fillColor("#0d2f52").text("Kavach Health Insurance");
  doc.font("Helvetica").fontSize(8).fillColor("#a4161a").text("SANDBOX: fictional insurer for the Raahat demo. Not a real company or letter.");
  doc.moveDown(1.5).fillColor("black").fontSize(10);
  doc.text(`Date: ${query.raisedOn}`).text(`To: ${state.policy.holder} (policy ${state.policy.policyNo})`);
  doc.text(`Claim: ${claim.id}  |  Patient: ${claim.patient}  |  Hospital: ${claim.hospital}`);
  doc.moveDown().font("Helvetica-Bold").text(`Subject: Additional information required (${query.id})`);
  doc.moveDown().font("Helvetica").text("Dear Policyholder,");
  doc.moveDown(0.5).text(`We are processing your ${claim.type.toLowerCase()} claim and need the following to proceed:`);
  doc.moveDown(0.5).font("Helvetica-Bold").text(query.text, { indent: 12 });
  doc.moveDown(0.5).font("Helvetica").text(`Please respond on the customer portal by ${query.dueBy}. If we do not receive it, the claim may be closed.`);
  doc.moveDown().text("Regards,\nClaims Team, Kavach Health Insurance (sandbox)");
  doc.end();
}));

app.get("/claims/:id/queries/:qid/respond", requireLogin, h(async (req, res) => {
  const { claim, query } = findQuery(await load(), req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  res.render("respond", { claim, query, error: null });
}));

app.post("/claims/:id/queries/:qid/respond", requireLogin, upload.array("documents"), h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  const fail = (error) => res.status(400).render("respond", { claim, query, error });
  if (query.status !== "Open" && query.status !== "Reopened") return fail("This query is not open for responses.");
  if (!DOC_TYPES[req.body.docType]) return fail("Please select the document type.");
  if (!req.files?.length) return fail("Please attach at least one document.");
  if (req.files.some((f) => !ALLOWED_TYPES.includes(f.mimetype))) return fail("Only PDF, JPG or PNG files are accepted.");
  if (req.body.declaration !== "yes") return fail("Please confirm the declaration.");
  const files = [];
  for (const f of req.files) {
    files.push({ name: f.originalname, size: f.size, type: f.mimetype, storedAs: await saveUpload(f.buffer, f.mimetype) });
  }
  const response = {
    ackNo: `ACK-KHI-2026-${crypto.randomInt(100000, 999999)}`,
    submittedAt: new Date().toISOString(),
    docType: req.body.docType,
    docTypeLabel: DOC_TYPES[req.body.docType],
    remarks: (req.body.remarks || "").slice(0, 500),
    files,
  };
  query.responses.push(response);
  query.status = "Responded - Under review";
  claim.documents.push(...files.map((f) => ({ name: f.name, uploadedOn: today() })));
  claim.history.push({ on: today(), text: `Response to ${query.id} received (${response.ackNo}). Under review.` });
  await save(state);
  res.redirect(`/claims/${claim.id}/queries/${query.id}/ack/${response.ackNo}`);
}));

app.get("/claims/:id/queries/:qid/ack/:ackNo", requireLogin, h(async (req, res) => {
  const { claim, query } = findQuery(await load(), req.params.id, req.params.qid);
  const response = query?.responses.find((r) => r.ackNo === req.params.ackNo);
  if (!response) return res.status(404).send("Acknowledgement not found");
  res.render("ack", { claim, query, response });
}));

// Insurer back office (demo only): the "reviewer" clears a query live during the demo.
const requireKey = (req, res, next) => (req.query.key === BACKOFFICE_KEY ? next() : res.status(403).send("Forbidden"));
const backToOffice = (req, res) => res.redirect(`/backoffice?key=${encodeURIComponent(req.query.key)}`);

app.get("/backoffice", requireKey, h(async (req, res) => {
  const items = (await load()).claims.flatMap((claim) => claim.queries.map((query) => ({ claim, query })));
  res.render("backoffice", { items, key: req.query.key });
}));

app.post("/backoffice/claims/:id/queries/:qid/resolve", requireKey, h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  query.status = "Resolved";
  query.resolvedAt = new Date().toISOString();
  claim.status = "Under review";
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/reset", requireKey, h(async (req, res) => {
  await reset();
  backToOffice(req, res);
}));

app.get("/backoffice/uploads/:file", requireKey, h(async (req, res) => {
  const file = await readUpload(req.params.file);
  if (!file) return res.status(404).send("File not found");
  const allowed = ["application/pdf", "image/jpeg", "image/png"];
  res.type(allowed.includes(req.query.type) ? req.query.type : "application/octet-stream").send(file);
}));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 500).send(err.code === "LIMIT_FILE_SIZE" ? "File too large (max 4 MB)." : "Something went wrong.");
});

export default app;
