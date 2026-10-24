// Local test: drives the upload step against a local portal using a local
// Chromium over CDP (instead of a TinyFish remote browser).
// Usage: npx tsx scripts/test-upload.ts <cdp-ws-url> <upload-link>
import { runUpload } from "../src/lib/raahat/uploader";

const [cdp, link] = process.argv.slice(2);
const pdf = Buffer.from("%PDF-1.4\n% test\n");
runUpload(
  link,
  [
    { code: "FCP", label: "First consultation paper / OPD note for the present ailment", files: [{ name: "opd.pdf", mime: "application/pdf", buffer: pdf }] },
    { code: "CHQ", label: "Cancelled cheque with proposer's name pre-printed (for NEFT)", files: [{ name: "cheque.pdf", mime: "application/pdf", buffer: pdf }] },
  ],
  "Test remark",
  (e) => console.log(e.type, e.type === "shot" ? e.label : JSON.stringify(e)),
  { cdpUrl: cdp },
).then((r) => console.log("RESULT", r.ack, r.page_text.slice(300, 900)), (e) => console.error("FAILED", e.message));
