// Sunrise MyRecords: the fictional Sunrise Multispeciality Hospital's patient-records portal, a
// sandbox for the Raahat demo. A family account (registered mobile) sees each member's
// admissions and documents, can download them, and can request a document from the records
// desk. Requests are fulfilled at once; a request that asks for a signed/stamped/certified copy
// gets a certified reissue stamped onto the record.
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieSession from "cookie-session";
import express from "express";
import { certify } from "./certify.js";
import { findAdmission, load, readDocument, reset, save, saveFile } from "./store.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOGIN_MOBILE = (process.env.HOSPITAL_LOGIN || "9810004821").replace(/\D/g, "");
const PASSWORD = process.env.HOSPITAL_PASSWORD || "sandbox-demo";
const DESK_KEY = process.env.DESK_KEY || "demo";
const AGENT_LOGIN_SECRET = process.env.AGENT_LOGIN_SECRET;

export const DOC_TYPES = {
  discharge_summary: "Discharge summary",
  itemised_bill: "Itemised final bill",
  bill_summary: "Bill summary",
  payment_receipt: "Payment receipt",
  investigation_report: "Lab / imaging report",
  pharmacy_bill: "Prescription",
  clinical_notes: "Operation / clinical notes",
  other: "Other record",
};

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(root, "views"));
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false }));
app.use("/static", express.static(path.join(root, "public")));
app.use(cookieSession({ name: "myrecords_session", keys: [process.env.SESSION_SECRET || "sunrise-sandbox"], maxAge: 12 * 60 * 60 * 1000, sameSite: "lax" }));
app.use((req, res, next) => {
  res.locals.loggedIn = Boolean(req.session?.family);
  res.locals.DOC_TYPES = DOC_TYPES;
  next();
});

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const requireLogin = (req, res, next) => (req.session?.family ? next() : res.redirect("/login"));
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const slug = (ip) => ip.replace(/\//g, "-");

app.get("/", (_req, res) => res.render("home"));
app.get("/login", (_req, res) => res.render("login", { error: null }));
app.post("/login", (req, res) => {
  const mobile = String(req.body.mobile || "").replace(/\D/g, "").slice(-10);
  if (mobile === LOGIN_MOBILE && req.body.password === PASSWORD) {
    req.session.family = LOGIN_MOBILE;
    return res.redirect("/family");
  }
  res.status(401).render("login", { error: "That mobile number and password don't match our records." });
});
app.get("/logout", (_req, res) => res.render("logout"));
app.post("/logout", (req, res) => {
  req.session = null;
  res.redirect("/");
});

// Sandbox-only sign-in for automated agents: a link signed by the Raahat server, valid for minutes.
app.get("/auth/agent", (req, res) => {
  const exp = Number(req.query.exp), sig = String(req.query.sig || ""), next = String(req.query.next || "/family");
  if (!AGENT_LOGIN_SECRET || !exp || exp < Date.now() || exp > Date.now() + 5 * 60 * 1000) return res.status(403).send("This sign-in link is invalid or has expired.");
  const expected = crypto.createHmac("sha256", AGENT_LOGIN_SECRET).update(`agent-login:${exp}`).digest("hex");
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.status(403).send("This sign-in link is invalid or has expired.");
  req.session.family = LOGIN_MOBILE;
  res.redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/family");
});

app.get("/family", requireLogin, h(async (_req, res) => {
  const state = await load();
  res.render("family", { patients: state.patients });
}));

app.get("/patients/:uhid", requireLogin, h(async (req, res) => {
  const patient = (await load()).patients.find((p) => p.uhid === req.params.uhid);
  if (!patient) return res.status(404).send("Patient not found");
  res.render("patient", { patient, slug });
}));

app.get("/patients/:uhid/admissions/:ip", requireLogin, h(async (req, res) => {
  const state = await load();
  const { patient, admission } = findAdmission(state, req.params.uhid, req.params.ip);
  if (!admission) return res.status(404).send("Admission not found");
  const result = req.query.request ? state.requests.find((r) => r.no === req.query.request) : null;
  res.render("admission", { patient, admission, result, slug, requests: state.requests.filter((r) => r.ip === admission.ip).slice(-5).reverse() });
}));

app.get("/documents/:id", requireLogin, h(async (req, res) => {
  const state = await load();
  const doc = state.patients.flatMap((p) => p.admissions).flatMap((a) => a.documents).find((d) => d.id === req.params.id);
  const bytes = doc && (await readDocument(doc));
  if (!bytes) return res.status(404).send("Document not found");
  res.type("application/pdf").setHeader("Content-Disposition", `inline; filename="${doc.fileName || path.basename(doc.file || doc.id + ".pdf")}"`).send(bytes);
}));

// Records-desk request. Fulfilled at once in the sandbox.
const CERTIFY = /sign|stamp|seal|certif|attest|original|authori[sz]ed/i;

app.post("/patients/:uhid/admissions/:ip/request", requireLogin, h(async (req, res) => {
  const state = await load();
  const { patient, admission } = findAdmission(state, req.params.uhid, req.params.ip);
  if (!admission) return res.status(404).send("Admission not found");
  const type = String(req.body.type || "");
  const reason = String(req.body.reason || "").trim().slice(0, 300);
  if (!DOC_TYPES[type]) return res.status(400).send("Choose a document type");
  const no = `RR-2026-${crypto.randomInt(10000, 99999)}`;
  const request = { no, on: new Date().toISOString(), uhid: patient.uhid, ip: admission.ip, type, reason, outcome: "", documentIds: [] };

  const ofType = admission.documents.filter((d) => d.type === type && !d.supersededBy);
  if (!ofType.length) {
    request.outcome = `No ${DOC_TYPES[type].toLowerCase()} is on record for this admission.`;
  } else if (CERTIFY.test(reason)) {
    for (const doc of ofType) {
      // A provisional print is replaced by the signed final version the billing system holds.
      const bytes = await readDocument(doc.signedFile ? { file: doc.signedFile } : doc);
      const certified = await certify(bytes, { reason, date: today(), requestNo: no });
      const storedAs = await saveFile(certified);
      const copy = {
        id: `${doc.id}-certified-${no.slice(-5)}`, type: doc.type, title: `${doc.title.replace(/ \(provisional print\)$/i, "")} (certified copy)`,
        storedAs, issuedOn: today(), signed: true, certified: true, reissueOf: doc.id,
        fileName: `${path.basename(doc.signedFile || doc.file || doc.id, ".pdf").replace(/_(provisional|signed)$/, "")}_certified_copy.pdf`,
      };
      doc.supersededBy = copy.id;
      admission.documents.push(copy);
      request.documentIds.push(copy.id);
    }
    request.outcome = `Certified copy issued: ${ofType.map((d) => d.title.replace(/ \(provisional print\)$/i, "")).join(", ")}.`;
  } else {
    request.documentIds = ofType.map((d) => d.id);
    request.outcome = `Available to download: ${ofType.map((d) => d.title).join(", ")}.`;
  }
  state.requests.push(request);
  await save(state);
  res.redirect(`/patients/${patient.uhid}/admissions/${slug(admission.ip)}?request=${no}#request-result`);
}));

// Records desk (demo): the request log and a reset.
const requireKey = (req, res, next) => (req.query.key === DESK_KEY ? next() : res.status(403).send("Forbidden"));
app.get("/desk", requireKey, h(async (req, res) => res.render("desk", { requests: (await load()).requests.slice().reverse(), key: req.query.key })));
app.post("/desk/reset", requireKey, h(async (req, res) => {
  await reset();
  res.redirect(`/desk?key=${encodeURIComponent(req.query.key)}`);
}));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).send("Something went wrong.");
});

export default app;
