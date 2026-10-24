import { isAdmin } from "@/lib/portal/session";
import { getFile } from "@/lib/portal/store";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return new Response("Reviewer login required", { status: 401 });
  const { id } = await ctx.params;
  const f = await getFile(id);
  if (!f) return new Response("File not kept in sandbox store", { status: 404 });
  return new Response(Buffer.from(f.b64, "base64"), {
    headers: { "content-type": f.mime || "application/octet-stream", "cache-control": "private, no-store" },
  });
}
