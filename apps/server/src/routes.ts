// REST API for the caregiver UI. AI and TinyFish steps are stubbed or manual for now.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { uploadsDir } from "./db.js";
import {
  addDocument, createCase, getCase, getDocument, listCases, listDocuments, listEvents,
  logEvent, transition, updateFields, type CaseRow, type DocumentRow,
} from "./cases.js";
import { CaseState, stateFromInsurerQueryStatus } from "./state.js";
import { classifyDocument } from "./ai/classifyDocument.js";
import { draftHospitalRequest, draftResponse } from "./ai/drafts.js";
import { interpretQuery } from "./ai/interpretQuery.js";
import { matchDocuments } from "./match.js";
import type { Understanding } from "./stub/understand.js";

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, _file, cb) => cb(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
});

const sha256File = (storedAs: string) =>
  crypto.createHash("sha256").update(fs.readFileSync(path.join(uploadsDir, storedAs))).digest("hex");

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function loadCase(id: string): CaseRow {
  const c = getCase(id);
  if (!c) throw new HttpError(404, "Case not found");
  return c;
}

const parse = (s: string | null) => (s ? JSON.parse(s) : null);

function present(c: CaseRow) {
  return {
    ...c,
    understanding: parse(c.understanding),
    match_result: parse(c.match_result),
    approved_documents: parse(c.approved_documents),
    hospital_request: parse(c.hospital_request),
  };
}

const presentDoc = (d: DocumentRow) => ({ ...d, classification: parse(d.classification) });

// Wraps sync/async handlers so thrown errors reach the error middleware.
const h = (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
  try {
    Promise.resolve(fn(req, res)).catch(next);
  } catch (e) {
    next(e);
  }
};

export const api = Router();

api.get("/cases", h((_req, res) => res.json(listCases().map(present))));

api.post("/cases", h((req, res) => {
  const { claimId, queryText } = req.body ?? {};
  if (!claimId?.trim() || !queryText?.trim()) throw new HttpError(400, "claimId and queryText are required");
  res.status(201).json(present(createCase(claimId.trim(), queryText.trim())));
}));

api.get("/cases/:id", h((req, res) => {
  const c = loadCase(req.params.id);
  res.json({ case: present(c), documents: listDocuments(c.id).map(presentDoc), events: listEvents(c.id) });
}));

api.post("/cases/:id/documents", upload.array("documents"), h(async (req, res) => {
  const c = loadCase(req.params.id);
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!files.length) throw new HttpError(400, "Attach at least one file in the 'documents' field");
  // Classify in parallel; each falls back to the file name if Gemini is unavailable.
  const classifications = await Promise.all(
    files.map((f) => classifyDocument(path.join(uploadsDir, f.filename), f.mimetype, f.originalname))
  );
  const docs = files.map((f, i) =>
    addDocument({
      case_id: c.id,
      original_name: f.originalname,
      stored_as: f.filename,
      mime_type: f.mimetype,
      size: f.size,
      sha256: sha256File(f.filename),
      doc_type: classifications[i].docType,
      classification: JSON.stringify(classifications[i]),
    })
  );
  res.status(201).json(docs.map(presentDoc));
}));

api.get("/cases/:id/documents/:docId/file", h((req, res) => {
  const doc = getDocument(req.params.docId);
  if (!doc || doc.case_id !== req.params.id) throw new HttpError(404, "Document not found");
  res.type(doc.mime_type).sendFile(path.join(uploadsDir, doc.stored_as));
}));

api.post("/cases/:id/understand", h(async (req, res) => {
  const c = loadCase(req.params.id);
  const understanding = await interpretQuery(c.query_text);
  res.json(present(transition(c.id, CaseState.QUERY_UNDERSTOOD, { understanding: JSON.stringify(understanding) }, understanding)));
}));

api.post("/cases/:id/match", h((req, res) => {
  const c = loadCase(req.params.id);
  const understanding = parse(c.understanding) as Understanding | null;
  if (!understanding) throw new HttpError(409, "Understand the query before matching documents");
  const result = matchDocuments(understanding, listDocuments(c.id).map(presentDoc));
  const to = result.satisfied ? CaseState.DOCS_MATCHED : CaseState.HOSPITAL_REQUEST_NEEDED;
  res.json(present(transition(c.id, to, { match_result: JSON.stringify(result) }, result)));
}));

// Drafts a request to the hospital for the missing document. The caregiver sends it.
api.post("/cases/:id/hospital-request", h(async (req, res) => {
  const c = loadCase(req.params.id);
  const understanding = parse(c.understanding) as Understanding | null;
  if (!understanding) throw new HttpError(409, "Understand the query before drafting a request");
  const docs = listDocuments(c.id).map(presentDoc);
  const request = await draftHospitalRequest(c.claim_id, understanding, docs.map((d) => d.classification));
  updateFields(c.id, { hospital_request: JSON.stringify(request) });
  logEvent(c.id, "hospital_request_drafted", { subject: request.subject, source: request.source });
  res.json(present(getCase(c.id)!));
}));

// Suggests reply text for the insurer; nothing is stored until the caregiver prepares it.
api.post("/cases/:id/draft-response", h(async (req, res) => {
  const c = loadCase(req.params.id);
  const understanding = parse(c.understanding) as Understanding | null;
  if (!understanding) throw new HttpError(409, "Understand the query first");
  const ids: string[] = parse(c.match_result)?.matchingDocumentIds ?? [];
  const names = ids.map((id) => getDocument(id)?.original_name).filter(Boolean) as string[];
  res.json(await draftResponse(understanding, names));
}));

// Proposes the response text and exact files for the caregiver to review.
api.post("/cases/:id/prepare", h((req, res) => {
  const c = loadCase(req.params.id);
  const { responseText, documentIds } = req.body ?? {};
  const ids: string[] = documentIds ?? parse(c.match_result)?.matchingDocumentIds ?? [];
  if (!responseText?.trim() || !ids.length) throw new HttpError(400, "responseText and at least one document are required");
  const docs = ids.map((id) => {
    const d = getDocument(id);
    if (!d || d.case_id !== c.id) throw new HttpError(400, `Unknown document ${id}`);
    return { id: d.id, name: d.original_name, sha256: d.sha256 };
  });
  res.json(present(transition(c.id, CaseState.AWAITING_APPROVAL, {
    response_text: responseText.trim(),
    approved_documents: JSON.stringify(docs),
    approved_at: null,
  }, { documents: docs })));
}));

api.post("/cases/:id/approve", h((req, res) => {
  const c = loadCase(req.params.id);
  if (req.body?.confirm !== true) throw new HttpError(400, "Approval needs explicit confirm: true");
  res.json(present(transition(c.id, CaseState.APPROVED, { approved_at: new Date().toISOString() }, {
    responseText: c.response_text,
    documents: parse(c.approved_documents),
  })));
}));

// Manual stand-in for the TinyFish submission (step 10): records the insurer's acknowledgement.
api.post("/cases/:id/submit", h((req, res) => {
  const c = loadCase(req.params.id);
  if (c.state !== CaseState.APPROVED || !c.approved_at) throw new HttpError(409, "Only an approved response can be submitted");
  const approved = parse(c.approved_documents) as { id: string; sha256: string }[];
  for (const a of approved) {
    const d = getDocument(a.id);
    if (!d || sha256File(d.stored_as) !== a.sha256) {
      throw new HttpError(409, `Document ${a.id} changed since approval. Review and approve again.`);
    }
  }
  const { ackNo } = req.body ?? {};
  if (!ackNo?.trim()) throw new HttpError(400, "ackNo is required");
  transition(c.id, CaseState.SUBMITTING, {}, { method: "manual" });
  res.json(present(transition(c.id, CaseState.RESPONSE_UPLOADED, { ack_no: ackNo.trim() }, { ackNo: ackNo.trim(), method: "manual" })));
}));

// Records what the insurer's site shows, verbatim. Only explicit query wording moves the case.
api.post("/cases/:id/insurer-status", h((req, res) => {
  const c = loadCase(req.params.id);
  const { queryStatus, claimDecision, paymentStatus } = req.body ?? {};
  if (!queryStatus?.trim()) throw new HttpError(400, "queryStatus is required");
  const observed = {
    insurer_query_status: queryStatus.trim(),
    claim_decision: claimDecision?.trim() || c.claim_decision,
    payment_status: paymentStatus?.trim() || c.payment_status,
    insurer_checked_at: new Date().toISOString(),
  };
  logEvent(c.id, "insurer_status_observed", observed);
  const next = stateFromInsurerQueryStatus(queryStatus);
  if (next && c.state === CaseState.RESPONSE_UPLOADED) {
    return res.json(present(transition(c.id, next, observed, { queryStatus })));
  }
  updateFields(c.id, observed);
  res.json(present(getCase(c.id)!));
}));

api.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : err.name === "TransitionError" || err.message.startsWith("Cannot move") ? 409 : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message });
});
