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

// One response carries the full set of documents, one file per row of the form.
const MAX_FILES = 8;

// Vercel caps request bodies at 4.5 MB, so files are held in memory and limited to 4 MB.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: MAX_FILES } });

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

const OTP_TTL_MS = 5 * 60 * 1000;

app.post("/login", h(async (req, res) => {
  const { policyNo, password } = req.body;
  const state = await load();
  if (policyNo?.trim() !== state.policy.policyNo || password !== PORTAL_PASSWORD) {
    return res.status(401).render("login", { error: "Invalid policy number or password." });
  }
  if (state.settings?.otpLogin) {
    // Second factor: an OTP "sent" to the registered mobile (shown in the sandbox back office).
    state.pendingOtp = { code: String(crypto.randomInt(100000, 999999)), expiresAt: Date.now() + OTP_TTL_MS };
    await save(state);
    req.session.otpFor = state.policy.policyNo;
    return res.redirect("/login/otp");
  }
  req.session.policyNo = policyNo.trim();
  res.redirect("/dashboard");
}));

app.get("/login/otp", h(async (req, res) => {
  if (!req.session.otpFor) return res.redirect("/login");
  res.render("otp", { mobile: (await load()).policy.mobileMasked, error: null });
}));

app.post("/login/otp", h(async (req, res) => {
  const state = await load();
  const pending = state.pendingOtp;
  if (!req.session.otpFor) return res.redirect("/login");
  if (!pending || pending.expiresAt < Date.now() || String(req.body.otp || "").trim() !== pending.code) {
    return res.status(401).render("otp", { mobile: state.policy.mobileMasked, error: "Incorrect or expired OTP." });
  }
  delete state.pendingOtp;
  await save(state);
  req.session.policyNo = req.session.otpFor;
  req.session.otpFor = null;
  res.redirect("/dashboard");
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
  const state = await load();
  // With OTP login on, nothing skips the second factor: the agent lands on the login page.
  if (state.settings?.otpLogin) return res.redirect("/login");
  req.session.policyNo = state.policy.policyNo;
  res.redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
}));

// Logging out asks for confirmation, so a stray click doesn't end the session.
app.get("/logout", (req, res) => {
  const back = String(req.get("referer") || "");
  res.render("logout", { back: back.startsWith(`${req.protocol}://${req.get("host")}/`) ? back : "/dashboard" });
});

app.post("/logout", (req, res) => {
  req.session = null;
  res.redirect("/");
});

const CLAIMS_PER_PAGE = 4;

app.get("/dashboard", requireLogin, h(async (req, res) => {
  const state = await autoReview(await load());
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

const TABS = ["overview", "requirements", "queries", "documents", "history"];
const DOC_TYPES = {
  itemised_bill: "Itemised final bill",
  discharge_summary: "Discharge summary",
  investigation_report: "Investigation report (lab / imaging)",
  pharmacy_bill: "Pharmacy bill with prescription",
  clinical_notes: "Operation / clinical notes",
  cancelled_cheque: "Cancelled cheque / passbook",
  payment_receipt: "Payment receipt",
  bill_summary: "Bill summary",
  other: "Other",
};
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD

// Where each required document stands: the latest file of that type decides it.
function requirementStatus(claim) {
  const files = claim.queries.flatMap((q) => q.responses.flatMap((r) => r.files));
  return (claim.requirements ?? []).map((r) => {
    const last = files.filter((f) => f.docType === r.type).at(-1);
    if (!last) return { ...r, status: "Pending", remark: null, fileName: null };
    const status = last.decision === "accepted" ? "Accepted" : last.decision === "rejected" ? "Rejected" : "Under review";
    return { ...r, status, remark: last.remark ?? null, fileName: last.name };
  });
}

app.get("/claims/:id", requireLogin, h(async (req, res) => {
  const state = await autoReview(await load());
  const claim = state.claims.find((c) => c.id === req.params.id);
  if (!claim) return res.status(404).send("Claim not found");
  const tab = TABS.includes(req.query.tab) ? req.query.tab : "overview";
  res.render("claim", { claim, tab, guidelines: state.guidelines ?? [], requirementStatus: requirementStatus(claim), DOC_TYPES });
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
  res.render("respond", { claim, query, error: null, rows: MAX_FILES, DOC_TYPES });
}));

app.post("/claims/:id/queries/:qid/respond", requireLogin, upload.any(), h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  const fail = (error) => res.status(400).render("respond", { claim, query, error, rows: MAX_FILES, DOC_TYPES });
  if (query.status !== "Open" && query.status !== "Reopened") return fail("This query is not open for responses.");
  // Each row of the form is a file (file_<n>) with its document type (docType_<n>).
  const rows = (req.files ?? [])
    .map((f) => ({ f, n: Number(/^file_(\d+)$/.exec(f.fieldname)?.[1]) }))
    .filter(({ n }) => Number.isInteger(n))
    .sort((a, b) => a.n - b.n);
  if (!rows.length) return fail("Please attach at least one document.");
  if (rows.some(({ n }) => !DOC_TYPES[req.body[`docType_${n}`]])) return fail("Please select the document type for every file you attach.");
  if (rows.some(({ f }) => !ALLOWED_TYPES.includes(f.mimetype))) return fail("Only PDF, JPG or PNG files are accepted.");
  if (req.body.declaration !== "yes") return fail("Please confirm the declaration.");
  const files = [];
  for (const { f, n } of rows) {
    const docType = req.body[`docType_${n}`];
    files.push({
      name: f.originalname, size: f.size, type: f.mimetype, docType, docTypeLabel: DOC_TYPES[docType],
      storedAs: await saveUpload(f.buffer, f.mimetype), decision: null, remark: null,
    });
  }
  const response = {
    ackNo: `ACK-KHI-2026-${crypto.randomInt(100000, 999999)}`,
    submittedAt: new Date().toISOString(),
    docTypeLabel: [...new Set(files.map((f) => f.docTypeLabel))].join(", "),
    remarks: (req.body.remarks || "").slice(0, 500),
    files,
  };
  query.responses.push(response);
  query.status = "Responded - Under review";
  claim.documents.push(...files.map((f) => ({ name: f.name, type: f.docTypeLabel, uploadedOn: today() })));
  claim.history.push({ on: today(), text: `Response to ${query.id} received (${response.ackNo}, ${files.length} file(s)). Under review.` });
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

const inr = (n) => `Rs. ${Number(n).toLocaleString("en-IN")}`;
const addDays = (days) => {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
};

function resolveQuery(claim, query) {
  query.status = "Resolved";
  query.remark = null;
  query.resolvedAt = new Date().toISOString();
  claim.status = "Under review";
  claim.history.push({ on: today(), text: `Query ${query.id} resolved.` });
}

// Applies a decision to each file of the latest response. Any rejected file reopens the query
// with the remarks quoted; otherwise the query is resolved.
function reviewResponse(claim, query, decisions) {
  const last = query.responses.at(-1);
  last.files.forEach((f, i) => {
    const d = decisions[i] ?? { decision: "accepted" };
    f.decision = d.decision === "rejected" ? "rejected" : "accepted";
    f.remark = f.decision === "rejected" ? d.remark || "This document does not meet the requirement." : null;
  });
  const rejected = last.files.filter((f) => f.decision === "rejected");
  if (rejected.length) reopenQuery(claim, query, rejected.map((f) => `${f.name}: ${f.remark}`).join(" "));
  else resolveQuery(claim, query);
}

function reopenQuery(claim, query, remark) {
  query.status = "Reopened";
  query.resolvedAt = null;
  query.remark = remark;
  query.dueBy = addDays(7);
  claim.status = "Query raised";
  claim.history.push({ on: today(), text: `Query ${query.id} reopened: ${remark}` });
}

// Sandbox auto-reviewer: 60 seconds after a response, check each file against the claim's
// required documents. A provisional or unsigned print of a document that must be signed is
// rejected, and a required document still missing reopens the query. Runs whenever pages load.
const AUTO_REVIEW_AFTER_MS = 60 * 1000;
const UNSIGNED = /provisional|unsigned|draft/i;
async function autoReview(state) {
  if (!state.settings?.autoReview) return state;
  let changed = false;
  for (const claim of state.claims) {
    for (const query of claim.queries) {
      const last = query.responses.at(-1);
      if (query.status !== "Responded - Under review" || !last) continue;
      if (Date.now() - new Date(last.submittedAt).getTime() < AUTO_REVIEW_AFTER_MS) continue;
      const reqs = claim.requirements?.length ? claim.requirements : [{ type: query.expects }];
      reviewResponse(claim, query, last.files.map((f) => {
        const r = reqs.find((x) => x.type === f.docType);
        if (r?.signed && UNSIGNED.test(f.name)) {
          return { decision: "rejected", remark: `This is a provisional print. Please submit the ${DOC_TYPES[r.type].toLowerCase()} signed and stamped by the hospital.` };
        }
        return { decision: "accepted" };
      }));
      const missing = claim.requirements?.length ? requirementStatus(claim).filter((r) => r.status === "Pending") : [];
      if (query.status === "Resolved" && missing.length) {
        claim.history.pop(); // replace the "resolved" entry
        reopenQuery(claim, query, `Still required: ${missing.map((r) => DOC_TYPES[r.type]).join(", ")}.`);
      }
      changed = true;
    }
  }
  if (changed) await save(state);
  return state;
}

app.get("/backoffice", requireKey, h(async (req, res) => {
  const state = await autoReview(await load());
  const pendingOtp = state.pendingOtp?.expiresAt > Date.now() ? state.pendingOtp.code : null;
  res.render("backoffice", { state, key: req.query.key, pendingOtp });
}));

app.post("/backoffice/claims/:id/queries/:qid/resolve", requireKey, h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  // Resolving accepts every file of the latest response.
  if (query.responses.length) reviewResponse(claim, query, []);
  else resolveQuery(claim, query);
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/claims/:id/queries/:qid/review", requireKey, h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query?.responses.length) return res.status(404).send("Query not found");
  reviewResponse(claim, query, query.responses.at(-1).files.map((_f, i) => ({
    decision: req.body[`decision_${i}`],
    remark: String(req.body[`remark_${i}`] || "").trim().slice(0, 300),
  })));
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/claims/:id/queries/:qid/reopen", requireKey, h(async (req, res) => {
  const state = await load();
  const { claim, query } = findQuery(state, req.params.id, req.params.qid);
  if (!query) return res.status(404).send("Query not found");
  reopenQuery(claim, query, String(req.body.remark || "").trim().slice(0, 300) || "The document submitted does not meet the requirement.");
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/claims/:id/approve", requireKey, h(async (req, res) => {
  const state = await load();
  const claim = state.claims.find((c) => c.id === req.params.id);
  if (!claim) return res.status(404).send("Claim not found");
  const deduction = Math.max(0, Number(req.body.deduction) || 0);
  const amount = Math.max(0, claim.amountClaimed - deduction);
  const reason = String(req.body.reason || "non-payable items").trim().slice(0, 100);
  claim.status = "Approved";
  claim.approvedAmount = amount;
  claim.decision = `Approved - ${inr(amount)}${deduction ? ` (${inr(deduction)} ${reason} deducted)` : ""}`;
  claim.history.push({ on: today(), text: `Claim approved for ${inr(amount)}.` });
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/claims/:id/settle", requireKey, h(async (req, res) => {
  const state = await load();
  const claim = state.claims.find((c) => c.id === req.params.id);
  if (!claim || claim.status !== "Approved") return res.status(409).send("Only an approved claim can be settled");
  const utr = String(req.body.utr || "").trim().toUpperCase().slice(0, 22) || `KKBKH26${crypto.randomInt(10000000, 99999999)}`;
  claim.status = "Settled";
  claim.payment = `Settled - ${inr(claim.approvedAmount)} paid by NEFT, UTR ${utr}, on ${today()}`;
  claim.history.push({ on: today(), text: `Payment of ${inr(claim.approvedAmount)} settled by NEFT (UTR ${utr}).` });
  await save(state);
  backToOffice(req, res);
}));

app.post("/backoffice/settings", requireKey, h(async (req, res) => {
  const state = await load();
  state.settings = { ...state.settings, autoReview: req.body.autoReview === "on", otpLogin: req.body.otpLogin === "on" };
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
