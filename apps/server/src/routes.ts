// REST API for the caregiver UI.
import crypto from "node:crypto";
import path from "node:path";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import {
  addDocument, createCase, getCase, getDocument, listCases, listDocuments, listEvents,
  logEvent, transition, updateFields, type CaseRow, type DocumentRow,
} from "./cases.js";
import { canTransition, CaseState, insurerValue, reviewerRemark, stateFromInsurerQueryStatus } from "./state.js";
import { classifyDocument } from "./ai/classifyDocument.js";
import { draftHospitalRequest, draftResponse } from "./ai/drafts.js";
import { interpretQuery } from "./ai/interpretQuery.js";
import { findHospital, findInsurer, hospitals, insurers } from "./catalog.js";
import { ensureLocal, keepFile, readFile, saveFile, uploadsDir } from "./files.js";
import { DOC_NAMES, matchRequirements, type Requirement, type RequirementsMatch } from "./match.js";
import { store } from "./store.js";
import { tinyfishEnabled } from "./tinyfish/client.js";
import { fetchHospitalDocuments, type FetchItem } from "./tinyfish/hospital.js";
import { getRun, latestRun, presentRun, runAgent, startJob } from "./tinyfish/runs.js";
import { submitResponse } from "./tinyfish/submit.js";
import {
  checkStatusTask, docTypeForRequirement, guidanceTask, readPatientTask, readQueryTask, readRequirementsTask,
  type HospitalPatient, type InsurerGuidance, type PortalQuery, type PortalRequirements, type PortalStatus,
} from "./tinyfish/tasks.js";
import type { Understanding } from "./stub/understand.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, _file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
});

const sha256File = async (storedAs: string) => crypto.createHash("sha256").update(await readFile(storedAs)).digest("hex");

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function loadCase(id: string): Promise<CaseRow> {
  const c = await getCase(id);
  if (!c) throw new HttpError(404, "Case not found");
  return c;
}

const parse = (s: string | null | undefined) => (s ? JSON.parse(s) : null);

function present(c: CaseRow) {
  return {
    ...c,
    understanding: parse(c.understanding),
    match_result: parse(c.match_result),
    approved_documents: parse(c.approved_documents),
    hospital_request: parse(c.hospital_request),
    ack_evidence: parse(c.ack_evidence),
    requirements: parse(c.requirements),
    guidelines: parse(c.guidelines),
    patient: parse(c.patient),
    not_held: parse(c.not_held) ?? [],
    rejections: parse(c.rejections) ?? {},
    accepted_document_ids: parse(c.accepted_document_ids) ?? [],
    insurer: findInsurer(c.insurer_id),
    hospital: findHospital(c.hospital_id),
  };
}

const presentDoc = (d: DocumentRow) => ({ ...d, classification: parse(d.classification), source: parse(d.source ?? null) });

// What the case is matched against: the insurer's list when Raahat read it, otherwise the one
// document the query asks for.
function caseRequirements(c: CaseRow): Requirement[] {
  const listed = parse(c.requirements) as Requirement[] | null;
  if (listed?.length) return listed;
  const u = parse(c.understanding) as Understanding | null;
  if (!u) return [];
  return [{ id: "r1", type: u.requiredDocType, document: DOC_NAMES[u.requiredDocType], text: c.query_text, hospitalIssued: u.mustBeHospitalIssued }];
}

async function runMatch(c: CaseRow): Promise<RequirementsMatch> {
  const rejected = new Map<string, string | null>(Object.entries((parse(c.rejections) ?? {}) as Record<string, string | null>));
  // Files rejected before per-file decisions existed carry the query's remark.
  for (const id of (parse(c.rejected_document_ids) ?? []) as string[]) if (!rejected.has(id)) rejected.set(id, c.insurer_remark);
  return matchRequirements(caseRequirements(c), (await listDocuments(c.id)).map(presentDoc), {
    rejected,
    accepted: new Set(parse(c.accepted_document_ids) ?? []),
    notHeld: new Set(parse(c.not_held) ?? []),
  });
}

// Re-runs matching after Raahat changed the case itself (fetched files, an insurer decision).
// A reopened query stays reopened until there is something new to send, so the caregiver sees
// the insurer's remark against each rejected file.
async function rematch(caseId: string, by: string) {
  const c = await getCase(caseId);
  if (!c?.understanding) return;
  const result = await runMatch(c);
  if (c.state === CaseState.QUERY_REOPENED && !result.satisfied) return updateFields(c.id, { match_result: JSON.stringify(result) });
  const to = result.satisfied ? CaseState.DOCS_MATCHED : CaseState.HOSPITAL_REQUEST_NEEDED;
  if (canTransition(c.state, to)) await transition(c.id, to, { match_result: JSON.stringify(result) }, { reason: result.reason, by });
}

// Wraps sync/async handlers so thrown errors reach the error middleware.
const h = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
  try {
    Promise.resolve(fn(req, res)).catch(next);
  } catch (e) {
    next(e);
  }
};

export const api = Router();

api.get("/cases", h(async (_req, res) => res.json((await listCases()).map(present))));

api.get("/catalog", h((_req, res) => res.json({ insurers: insurers(), hospitals: hospitals() })));

// Creates a case. With `fetchRunId` from a completed requirements read, the query, the required
// documents and the guidelines come from what TinyFish read on the insurer's site, never from
// the request body; otherwise the caregiver pastes the query.
api.post("/cases", h(async (req, res) => {
  const { claimId, queryText, portalQueryId, fetchRunId, insurerId, hospitalId } = req.body ?? {};
  if (!claimId?.trim()) throw new HttpError(400, "claimId is required");
  const insurer = findInsurer(insurerId), hospital = findHospital(hospitalId);
  if (insurerId && !insurer) throw new HttpError(400, "Unknown insurer");
  if (hospitalId && !hospital) throw new HttpError(400, "Unknown hospital");

  const run = fetchRunId ? await getRun(String(fetchRunId)) : undefined;
  if (fetchRunId && (!run || run.status !== "COMPLETED")) throw new HttpError(409, "That TinyFish read hasn't finished");
  if (run?.kind === "read_requirements") {
    const r = JSON.parse(run.result!) as PortalRequirements;
    if (r.claimNumber.trim().toUpperCase() !== claimId.trim().toUpperCase()) throw new HttpError(409, "That read was for a different claim");
    const requirements: Requirement[] = r.requirements.map((q, i) => ({
      id: `r${i + 1}`,
      type: docTypeForRequirement(q.document, q.details),
      document: q.document.trim(),
      text: q.details.trim(),
      signed: /sign|stamp|seal|certif|attest/i.test(q.details),
    }));
    const c = await createCase({
      claimId: r.claimNumber.trim(), queryText: r.queryText.trim(), portalQueryId: r.queryId.trim() || null,
      source: { kind: "tinyfish", runId: run.id }, insurerId: insurer?.id ?? null, hospitalId: hospital?.id ?? null,
      requirements,
      guidelines: { items: r.guidelines.map((g) => g.trim()).filter(Boolean), readAt: run.updated_at, runId: run.id },
      patient: { fromInsurer: { name: r.patientName, hospital: r.hospitalName, admittedOn: r.admittedOn, dischargedOn: r.dischargedOn }, hospital: null },
    });
    if (hospital?.live && tinyfishEnabled()) await startPatientRead(c);
    return res.status(201).json(present((await getCase(c.id))!));
  }
  if (!queryText?.trim()) throw new HttpError(400, "queryText is required");
  const source = run ? { kind: "tinyfish" as const, runId: run.id } : { kind: "pasted" as const };
  res.status(201).json(present(await createCase({
    claimId: claimId.trim(), queryText: queryText.trim(), portalQueryId: portalQueryId?.trim() || null, source,
    insurerId: insurer?.id ?? null, hospitalId: hospital?.id ?? null,
  })));
}));

// Reads the patient's profile and the claim's admission from the hospital's records website.
function startPatientRead(c: CaseRow) {
  const facts = (parse(c.patient) as { fromInsurer?: { name: string; admittedOn: string | null; dischargedOn: string | null } } | null)?.fromInsurer;
  if (!facts?.name) throw new HttpError(409, "Raahat doesn't know the patient's name for this claim yet");
  const task = readPatientTask(facts.name, facts.admittedOn, facts.dischargedOn);
  return startJob("read_patient", c.id, (id, progress) => runAgent<HospitalPatient>(id, task, progress), {
    onDone: async (p) => {
      const cur = (await getCase(c.id))!;
      const patient = { ...(parse(cur.patient) ?? {}), hospital: p.found ? p : null, notFound: !p.found, readAt: new Date().toISOString() };
      await updateFields(c.id, { patient: JSON.stringify(patient) });
      await logEvent(c.id, "patient_read", { found: p.found, uhid: p.uhid, ipNumber: p.admission?.ipNumber ?? null, documents: p.documents?.length ?? 0 });
    },
  });
}

api.post("/cases/:id/read-patient", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (!findHospital(c.hospital_id)?.live) throw new HttpError(409, "This hospital has no records website Raahat can read");
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const running = await latestRun(c.id, "read_patient");
  if (running?.status === "RUNNING") return res.status(202).json({ runId: running.id });
  res.status(202).json({ runId: await startPatientRead(c) });
}));

// The caregiver says they don't have a required document (or takes that back).
api.post("/cases/:id/requirements/:reqId/not-held", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (!caseRequirements(c).some((r) => r.id === req.params.reqId)) throw new HttpError(404, "Requirement not found");
  const set = new Set<string>(parse(c.not_held) ?? []);
  if (req.body?.notHeld === false) set.delete(req.params.reqId);
  else set.add(req.params.reqId);
  await updateFields(c.id, { not_held: JSON.stringify([...set]) });
  await logEvent(c.id, "not_held_changed", { requirementId: req.params.reqId, notHeld: set.has(req.params.reqId) });
  res.json(present((await getCase(c.id))!));
}));

// Gets the missing or rejected documents from the hospital's records website: downloads what it
// holds and, for what it doesn't or what the insurer rejected, asks the records desk, quoting
// the insurer. Each file is fingerprinted and classified like an upload, then matching re-runs.
api.post("/cases/:id/fetch-hospital", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const hospital = findHospital(c.hospital_id);
  if (!hospital?.live) throw new HttpError(409, "This hospital has no records website Raahat can use. Send the hospital the drafted request instead.");
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const running = await latestRun(c.id, "fetch_hospital");
  if (running?.status === "RUNNING") return res.status(202).json({ runId: running.id });
  const p = (parse(c.patient) as { hospital?: HospitalPatient | null } | null)?.hospital;
  if (!p?.uhid || !p.admission?.ipNumber) throw new HttpError(409, "Read the patient's hospital record first");

  const match = await runMatch(c);
  const notHeld = new Set<string>(parse(c.not_held) ?? []);
  const wanted = req.body?.requirementIds as string[] | undefined;
  const items: FetchItem[] = match.requirements
    .filter((r) => r.status === "missing" || r.status === "rejected")
    .filter((r) => (wanted ? wanted.includes(r.id) : r.status === "rejected" || notHeld.has(r.id)))
    .map((r) => ({ type: r.type, label: r.document, requirement: r.text, rejectedRemark: r.status === "rejected" ? r.insurerRemark ?? "Rejected by the insurer." : null }));
  if (!items.length) throw new HttpError(400, "Nothing to fetch. Mark the documents you don't have first.");

  const { uhid } = p, ip = p.admission.ipNumber;
  await logEvent(c.id, "hospital_fetch_started", { hospital: hospital.name, uhid, ip, items: items.map((i) => ({ type: i.type, rejectedRemark: i.rejectedRemark })) });
  const runId = await startJob(
    "fetch_hospital",
    c.id,
    (_id, progress) =>
      fetchHospitalDocuments({ claimId: c.claim_id, uhid, ip, items }, progress, async (f) => {
        // A byte-identical copy of a file the insurer rejected would only be rejected again.
        const rejectedIds = Object.keys(parse((await getCase(c.id))!.rejections) ?? {});
        const rejectedHashes = new Set(await Promise.all(rejectedIds.map(async (id) => (await getDocument(id))?.sha256)));
        const sha = crypto.createHash("sha256").update(f.bytes).digest("hex");
        if (rejectedHashes.has(sha)) return null;
        const storedAs = crypto.randomUUID();
        await saveFile(storedAs, f.bytes, "application/pdf");
        const classification = await classifyDocument(await ensureLocal(storedAs), "application/pdf", f.fileName);
        return (await addDocument({
          case_id: c.id, original_name: f.fileName, stored_as: storedAs, mime_type: "application/pdf", size: f.bytes.length,
          sha256: sha, doc_type: classification.docType, classification: JSON.stringify(classification),
          source: JSON.stringify({
            kind: "hospital", hospital: hospital.name, portal: hospital.portalName, hospitalDocId: f.hospitalDocId,
            title: f.title, certified: f.certified, requestNo: f.requestNo, fetchedAt: new Date().toISOString(),
          }),
        })).id;
      }),
    {
      onDone: async (outcomes) => {
        await logEvent(c.id, "hospital_fetch_done", { outcomes });
        await rematch(c.id, "hospital_fetch");
      },
    }
  );
  res.status(202).json({ runId });
}));

api.get("/cases/:id", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const runs = Object.fromEntries(
    await Promise.all(
      (["submit", "check_status", "read_patient", "fetch_hospital"] as const).map(async (k) => {
        const r = await latestRun(c.id, k);
        return [k, r ? presentRun(r) : null] as const;
      })
    )
  );
  const [documents, events] = await Promise.all([listDocuments(c.id), listEvents(c.id)]);
  res.json({ case: present(c), documents: documents.map(presentDoc), events, runs });
}));

api.post("/cases/:id/documents", upload.array("documents"), h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!files.length) throw new HttpError(400, "Attach at least one file in the 'documents' field");
  await Promise.all(files.map((f) => keepFile(f.filename, f.mimetype)));
  // Classify in parallel; each falls back to the file name if Gemini is unavailable.
  const classifications = await Promise.all(
    files.map((f) => classifyDocument(path.join(uploadsDir, f.filename), f.mimetype, f.originalname))
  );
  const docs: DocumentRow[] = [];
  for (const [i, f] of files.entries()) {
    docs.push(await addDocument({
      case_id: c.id,
      original_name: f.originalname,
      stored_as: f.filename,
      mime_type: f.mimetype,
      size: f.size,
      sha256: await sha256File(f.filename),
      doc_type: classifications[i].docType,
      classification: JSON.stringify(classifications[i]),
    }));
  }
  res.status(201).json(docs.map(presentDoc));
}));

api.get("/cases/:id/documents/:docId/file", h(async (req, res) => {
  const doc = await getDocument(req.params.docId);
  if (!doc || doc.case_id !== req.params.id) throw new HttpError(404, "Document not found");
  res.type(doc.mime_type).sendFile(await ensureLocal(doc.stored_as));
}));

api.post("/cases/:id/understand", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const understanding = await interpretQuery(c.query_text);
  res.json(present(await transition(c.id, CaseState.QUERY_UNDERSTOOD, { understanding: JSON.stringify(understanding) }, understanding)));
}));

api.post("/cases/:id/match", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (!c.understanding) throw new HttpError(409, "Understand the query before matching documents");
  const result = await runMatch(c);
  const to = result.satisfied ? CaseState.DOCS_MATCHED : CaseState.HOSPITAL_REQUEST_NEEDED;
  res.json(present(await transition(c.id, to, { match_result: JSON.stringify(result) }, result)));
}));

// Drafts a request to the hospital for the missing document. The caregiver sends it.
api.post("/cases/:id/hospital-request", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const understanding = parse(c.understanding) as Understanding | null;
  if (!understanding) throw new HttpError(409, "Understand the query before drafting a request");
  const docs = (await listDocuments(c.id)).map(presentDoc);
  const request = await draftHospitalRequest(c.claim_id, understanding, docs.map((d) => d.classification));
  await updateFields(c.id, { hospital_request: JSON.stringify(request) });
  await logEvent(c.id, "hospital_request_drafted", { subject: request.subject, source: request.source });
  res.json(present((await getCase(c.id))!));
}));

// Suggests reply text for the insurer; nothing is stored until the caregiver prepares it.
api.post("/cases/:id/draft-response", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const understanding = parse(c.understanding) as Understanding | null;
  if (!understanding) throw new HttpError(409, "Understand the query first");
  const ids: string[] = parse(c.match_result)?.matchingDocumentIds ?? [];
  const names = (await Promise.all(ids.map(async (id) => (await getDocument(id))?.original_name))).filter(Boolean) as string[];
  res.json(await draftResponse(understanding, names));
}));

// Proposes the response text and exact files for the caregiver to review.
api.post("/cases/:id/prepare", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  const { responseText, documentIds } = req.body ?? {};
  const ids: string[] = documentIds ?? parse(c.match_result)?.matchingDocumentIds ?? [];
  if (!responseText?.trim() || !ids.length) throw new HttpError(400, "responseText and at least one document are required");
  const docs = [];
  for (const id of ids) {
    const d = await getDocument(id);
    if (!d || d.case_id !== c.id) throw new HttpError(400, `Unknown document ${id}`);
    docs.push({ id: d.id, name: d.original_name, sha256: d.sha256 });
  }
  res.json(present(await transition(c.id, CaseState.AWAITING_APPROVAL, {
    response_text: responseText.trim(),
    approved_documents: JSON.stringify(docs),
    approved_at: null,
  }, { documents: docs })));
}));

api.post("/cases/:id/approve", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (req.body?.confirm !== true) throw new HttpError(400, "Approval needs explicit confirm: true");
  res.json(present(await transition(c.id, CaseState.APPROVED, { approved_at: new Date().toISOString() }, {
    responseText: c.response_text,
    documents: parse(c.approved_documents),
  })));
}));

// Submits the approved response. With `ackNo` it records a submission the caregiver made by
// hand; otherwise TinyFish submits it on the insurer portal in the background.
api.post("/cases/:id/submit", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (c.state !== CaseState.APPROVED || !c.approved_at) throw new HttpError(409, "Only an approved response can be submitted");
  const approved = parse(c.approved_documents) as { id: string; sha256: string }[];
  const docs: DocumentRow[] = [];
  for (const a of approved) {
    const d = await getDocument(a.id);
    if (!d || (await sha256File(d.stored_as)) !== a.sha256) {
      throw new HttpError(409, `Document ${a.id} changed since approval. Review and approve again.`);
    }
    docs.push(d);
  }

  const { ackNo } = req.body ?? {};
  if (ackNo?.trim()) {
    await transition(c.id, CaseState.SUBMITTING, {}, { method: "manual" });
    return res.json(present(await transition(c.id, CaseState.RESPONSE_UPLOADED, { ack_no: ackNo.trim() }, { ackNo: ackNo.trim(), method: "manual" })));
  }

  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured; record the acknowledgement manually");
  await transition(c.id, CaseState.SUBMITTING, {}, { method: "tinyfish" });
  const runId = await startJob(
    "submit",
    c.id,
    (_runId, progress) =>
      submitResponse(
        {
          claimId: c.claim_id,
          queryId: c.portal_query_id || "Q-1",
          responseText: c.response_text ?? "",
          files: docs.map((d) => ({
            name: d.original_name, mimeType: d.mime_type, storedAs: d.stored_as,
            docType: d.doc_type ?? (parse(c.understanding) as Understanding | null)?.requiredDocType ?? "other",
          })),
        },
        progress
      ),
    {
      onDone: async (r) => {
        await updateFields(c.id, { ack_evidence: JSON.stringify(r) });
        await transition(c.id, CaseState.RESPONSE_UPLOADED, { ack_no: r.ackNo }, { method: "tinyfish", ...r });
      },
      onFail: async (err) => {
        // Nothing was acknowledged, so the approved response is still ready to submit.
        await transition(c.id, CaseState.APPROVED, {}, { method: "tinyfish", error: err.message });
      },
    }
  );
  res.status(202).json({ case: present((await getCase(c.id))!), runId });
}));

// The files a remark names, each with the words that follow its name up to the next named file.
export function remarkNamesFiles(remark: string, names: string[]): { fileName: string; remark: string }[] {
  const hits = names
    .map((name) => ({ name, at: remark.indexOf(name) }))
    .filter((h) => h.at >= 0)
    .sort((a, b) => a.at - b.at);
  return hits.map((h, i) => {
    const end = i + 1 < hits.length ? hits[i + 1].at : remark.length;
    const words = remark.slice(h.at + h.name.length, end).replace(/^\s*[:\-–]\s*/, "").trim();
    return { fileName: h.name, remark: words || remark };
  });
}

// Records what the insurer's site shows, verbatim. Only explicit query wording moves the case.
async function applyInsurerStatus(
  caseId: string,
  s: {
    queryStatus: string; reviewerRemark?: string | null; claimDecision?: string | null; paymentStatus?: string | null;
    rejectedDocuments?: { fileName: string; remark: string }[];
  },
  source: string
): Promise<CaseRow> {
  const c = await loadCase(caseId);
  const observed: Partial<CaseRow> = {
    insurer_query_status: s.queryStatus.trim(),
    insurer_remark: reviewerRemark(s.reviewerRemark, s.queryStatus, c.query_text) ?? c.insurer_remark,
    claim_decision: insurerValue(s.claimDecision) ?? c.claim_decision,
    payment_status: insurerValue(s.paymentStatus) ?? c.payment_status,
    insurer_checked_at: new Date().toISOString(),
  };
  await logEvent(c.id, "insurer_status_observed", { ...observed, source });
  const next = stateFromInsurerQueryStatus(s.queryStatus);
  if (next === CaseState.QUERY_REOPENED && c.state === CaseState.RESPONSE_UPLOADED) {
    // What the insurer rejected must not count as the answer again. With per-file decisions only
    // the named files are rejected (with the insurer's remark) and the rest count as accepted;
    // without them, everything sent is treated as rejected.
    const sent = (parse(c.approved_documents) ?? []) as { id: string; name: string }[];
    // Only names of files in this submission count; if the agent listed none of them, nothing
    // is assumed accepted.
    const sameFile = (r: { fileName: string }, d: { name: string }) => r.fileName.trim() === d.name || d.name.includes(r.fileName.trim());
    let named = (s.rejectedDocuments ?? []).filter((r) => r.fileName?.trim() && sent.some((d) => sameFile(r, d)));
    // If the agent missed the per-file table, the insurer's remark may still name the files
    // ("<file>: <reason>"); quote each file's part of it.
    if (!named.length && observed.insurer_remark) named = remarkNamesFiles(observed.insurer_remark, sent.map((d) => d.name));
    const rejections = { ...(parse(c.rejections) ?? {}) } as Record<string, string | null>;
    const accepted = new Set<string>(parse(c.accepted_document_ids) ?? []);
    const rejectedIds = new Set<string>(parse(c.rejected_document_ids) ?? []);
    for (const d of sent) {
      const hit = named.find((r) => sameFile(r, d));
      if (hit || !named.length) {
        rejections[d.id] = insurerValue(hit?.remark) ?? observed.insurer_remark ?? null;
        rejectedIds.add(d.id);
      } else accepted.add(d.id);
    }
    observed.rejections = JSON.stringify(rejections);
    observed.rejected_document_ids = JSON.stringify([...rejectedIds]);
    observed.accepted_document_ids = JSON.stringify([...accepted]);
  }
  if (next === CaseState.QUERY_CLEARED && c.state === CaseState.RESPONSE_UPLOADED) {
    const sent = ((parse(c.approved_documents) ?? []) as { id: string }[]).map((d) => d.id);
    observed.accepted_document_ids = JSON.stringify([...new Set([...(parse(c.accepted_document_ids) ?? []), ...sent])]);
  }
  if (next && c.state === CaseState.RESPONSE_UPLOADED) {
    await transition(c.id, next, observed, { queryStatus: s.queryStatus, source, rejectedDocuments: s.rejectedDocuments ?? [] });
    if (next === CaseState.QUERY_REOPENED) await rematch(c.id, "insurer_reopened");
    return (await getCase(c.id))!;
  }
  await updateFields(c.id, observed);
  return (await getCase(c.id))!;
}

api.post("/cases/:id/insurer-status", h(async (req, res) => {
  const { queryStatus, reviewerRemark, claimDecision, paymentStatus, rejectedDocuments } = req.body ?? {};
  if (!queryStatus?.trim()) throw new HttpError(400, "queryStatus is required");
  const rejected = Array.isArray(rejectedDocuments)
    ? rejectedDocuments.map((r) => ({ fileName: String(r?.fileName ?? ""), remark: String(r?.remark ?? "") }))
    : [];
  const c = await loadCase(req.params.id);
  res.json(present(await applyInsurerStatus(c.id, { queryStatus, reviewerRemark, claimDecision, paymentStatus, rejectedDocuments: rejected }, "manual")));
}));

// Asks TinyFish to read the claim's current status on the insurer portal.
api.post("/cases/:id/check-status", h(async (req, res) => {
  const c = await loadCase(req.params.id);
  if (!c.ack_no) throw new HttpError(409, "Submit the response before checking its status");
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const running = await latestRun(c.id, "check_status");
  if (running?.status === "RUNNING") return res.status(202).json({ runId: running.id });
  const task = checkStatusTask(c.claim_id, c.portal_query_id || "Q-1");
  const runId = await startJob(
    "check_status",
    c.id,
    (id, progress) => runAgent<PortalStatus>(id, task, progress, true),
    { onDone: async (s) => void (await applyInsurerStatus(c.id, s, "tinyfish")) }
  );
  res.status(202).json({ runId });
}));

// Reads the open query for a claim straight from the insurer portal (before a case exists).
api.post("/portal/fetch-query", h(async (req, res) => {
  const claimId = String(req.body?.claimId ?? "").trim();
  if (!claimId) throw new HttpError(400, "claimId is required");
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const task = readQueryTask(claimId);
  const runId = await startJob("read_query", null, (id, progress) => runAgent<PortalQuery>(id, task, progress, true));
  res.status(202).json({ runId });
}));

// Reads everything the insurer requires for a claim (query, required documents, guidelines)
// from the insurer portal, before a case exists.
api.post("/portal/read-requirements", h(async (req, res) => {
  const claimId = String(req.body?.claimId ?? "").trim();
  if (!claimId) throw new HttpError(400, "claimId is required");
  if (!findInsurer(req.body?.insurerId ?? "kavach")?.live) throw new HttpError(409, "Raahat can't read this insurer's website. Paste the query instead.");
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const task = readRequirementsTask(claimId);
  const runId = await startJob("read_requirements", null, (id, progress) => runAgent<PortalRequirements>(id, task, progress, true));
  res.status(202).json({ runId });
}));

// Where the caregiver goes to do a step themselves (handoff).
api.get("/config", h((_req, res) => {
  res.json({
    portalUrl: process.env.PORTAL_URL?.replace(/\/$/, "") ?? null,
    hospitalUrl: process.env.HOSPITAL_URL?.replace(/\/$/, "") ?? null,
  });
}));

api.get("/runs/:id", h(async (req, res) => {
  const run = await getRun(req.params.id);
  if (!run) throw new HttpError(404, "Run not found");
  res.json(presentRun(run));
}));

// The insurer's public document guidance (read once by TinyFish, then cached).
api.get("/guidance", h(async (_req, res) => {
  const kv = await store();
  const cached = await kv.kvGet("guidance:nivabupa");
  const runId = await kv.kvGet("guidance:run");
  const run = runId ? await getRun(runId) : undefined;
  res.json({ guidance: cached ? { ...JSON.parse(cached), insurer: "Niva Bupa" } : null, run: run ? presentRun(run) : null });
}));

api.post("/guidance/refresh", h(async (_req, res) => {
  if (!tinyfishEnabled()) throw new HttpError(503, "TinyFish is not configured");
  const kv = await store();
  const current = await kv.kvGet("guidance:run");
  if (current && (await getRun(current))?.status === "RUNNING") return res.status(202).json({ runId: current });
  const runId = await startJob("guidance", null, (id, progress) => runAgent<InsurerGuidance>(id, guidanceTask(), progress), {
    onDone: async (g) => {
      // The insurer is fixed by where the agent was sent; only page facts come from the agent.
      const { sourceUrl, pageTitle, documents } = g;
      await kv.kvSet("guidance:nivabupa", JSON.stringify({ insurer: "Niva Bupa", sourceUrl, pageTitle, documents, fetchedAt: new Date().toISOString() }));
    },
  });
  await kv.kvSet("guidance:run", runId);
  res.status(202).json({ runId });
}));

api.get("/evidence/:file", h(async (req, res) => {
  const file = path.basename(req.params.file);
  if (!/^evidence-[\w-]+\.png$/.test(file)) throw new HttpError(404, "Not found");
  res.type("image/png").sendFile(await ensureLocal(file));
}));

api.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : err.name === "TransitionError" || err.message.startsWith("Cannot move") ? 409 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message });
});
