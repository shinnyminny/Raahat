import type { RunEvent } from "@/lib/raahat/types";

// Reads a newline-delimited JSON stream from one of Raahat's run routes.
export async function readRun(res: Response, onEvent: (e: RunEvent) => void) {
  if (!res.body) throw new Error(`Request failed (${res.status})`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        onEvent(JSON.parse(line) as RunEvent);
      } catch {
        /* skip malformed line */
      }
    }
  }
}
