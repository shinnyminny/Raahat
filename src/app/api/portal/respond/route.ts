import { NextResponse } from "next/server";
import { ackNumber, asSkin } from "@/lib/portal/skin";
import { MAX_STORED_FILE_BYTES, putFile, updateState } from "@/lib/portal/store";
import type { UploadedFile } from "@/lib/portal/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  const form = await req.formData();
  const token = String(form.get("token") || "");
  const skin = asSkin(String(form.get("skin") || "")) ?? "medilink";
  const remarks = String(form.get("remarks") || "").slice(0, 1000);
  const back = (error: string) =>
    NextResponse.redirect(new URL(`/p/${skin}/respond/${token}?error=${encodeURIComponent(error)}`, req.url), 303);

  if (form.get("declaration") !== "yes") return back("Please accept the declaration before submitting.");

  const incoming: { code: string; file: File }[] = [];
  for (const [key, val] of form.entries()) {
    if (!key.startsWith("file_") || typeof val === "string") continue;
    if (!val.size) continue;
    incoming.push({ code: key.slice(5), file: val });
  }
  if (!incoming.length) return back("Please attach at least one document.");
  for (const { file } of incoming) {
    if (file.size > 5 * 1024 * 1024) return back(`${file.name} is larger than 5 MB.`);
  }

  const files: UploadedFile[] = [];
  for (const { code, file } of incoming) {
    const id = crypto.randomUUID();
    const stored = file.size <= MAX_STORED_FILE_BYTES;
    if (stored) {
      const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      await putFile(id, file.type || "application/octet-stream", b64);
    }
    files.push({ id, itemCode: code, name: file.name, mime: file.type, size: file.size, stored });
  }

  let ack = "";
  let ok = false;
  await updateState((s) => {
    for (const c of s.claims) {
      const q = c.queries.find((x) => x.uploadToken === token);
      if (!q) continue;
      if (q.status !== "OPEN") return;
      ack = ackNumber();
      const at = new Date().toISOString();
      q.responses.push({ ackNo: ack, at, files, remarks });
      q.status = "RESPONDED";
      c.status = "RESPONSE_RECEIVED";
      c.history.push({ at, text: `Response to ${q.id} received (${files.length} document${files.length > 1 ? "s" : ""}). Ref ${ack}` });
      ok = true;
    }
  });
  if (!ok) return back("This upload link is no longer active.");
  return NextResponse.redirect(new URL(`/p/${skin}/ack/${ack}`, req.url), 303);
}
