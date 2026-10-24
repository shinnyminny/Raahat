import { ndjsonStream } from "@/lib/raahat/stream";
import { runUpload, type UploadItem } from "@/lib/raahat/uploader";

export const maxDuration = 300;

// Body (multipart):
//   upload_link: string
//   plan: JSON [{ code, label, files: [index into "files"] }]
//   remarks: string
//   approved: "yes"  (the caregiver approved this exact response)
//   files: File[]
export async function POST(req: Request) {
  const form = await req.formData();
  const link = String(form.get("upload_link") || "");
  const remarks = String(form.get("remarks") || "").slice(0, 900);
  const approved = form.get("approved") === "yes";
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
  let plan: { code: string; label: string; files: number[] }[] = [];
  try {
    plan = JSON.parse(String(form.get("plan") || "[]"));
  } catch {
    /* handled below */
  }

  return ndjsonStream(async (emit) => {
    if (!approved) throw new Error("Nothing is submitted without your approval.");
    // LOCAL_CDP_URL lets you test against a local portal with your own Chrome
    // (chrome --remote-debugging-port=9222). Production always uses TinyFish.
    const localCdp = process.env.LOCAL_CDP_URL;
    if (!/^https:\/\//.test(link) && !(localCdp && /^http:\/\/localhost/.test(link)))
      throw new Error("The insurer's upload link is missing or not https.");
    const items: UploadItem[] = [];
    for (const p of plan) {
      const fs = await Promise.all(
        p.files
          .map((i) => files[i])
          .filter(Boolean)
          .map(async (f) => ({ name: f.name, mime: f.type || "application/octet-stream", buffer: Buffer.from(await f.arrayBuffer()) })),
      );
      if (fs.length) items.push({ code: p.code, label: p.label, files: fs });
    }
    if (!items.length) throw new Error("No documents were selected for upload.");
    const result = await runUpload(link, items, remarks, emit, { cdpUrl: localCdp || undefined });
    emit({ type: "result", data: result });
  });
}
