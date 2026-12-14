import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getUpload } from "@/lib/queries";
import { contentDisposition, resolveStored } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/** Download the original file of an upload, exactly as it was uploaded. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const up = await getUpload(id);
  const file = resolveStored(up?.stored_path ?? null);
  if (!up || !file) return NextResponse.json({ error: "File not found" }, { status: 404 });
  // open first, so a missing or unreadable file gives a clear answer instead of a broken download
  const handle = await open(file, "r").catch((e: NodeJS.ErrnoException) => e);
  if (handle instanceof Error) {
    return handle.code === "ENOENT"
      ? NextResponse.json({ error: "File is no longer on disk" }, { status: 404 })
      : NextResponse.json({ error: "The file could not be read" }, { status: 500 });
  }
  const info = await handle.stat();
  if (!info.isFile()) {
    await handle.close();
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  const stream = Readable.toWeb(handle.createReadStream()) as ReadableStream;
  return new NextResponse(stream, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(info.size),
      "content-disposition": contentDisposition(up.file_name),
      "cache-control": "no-store",
    },
  });
}
