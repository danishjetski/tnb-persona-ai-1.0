import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const uploadUrl = req.headers.get("x-upload-url");
    const offset = req.headers.get("x-upload-offset");
    const command = req.headers.get("x-upload-command");
    const contentType = req.headers.get("content-type") || "application/octet-stream";

    if (!uploadUrl || offset === null || !command) {
      return NextResponse.json(
        { error: "Missing required upload headers (x-upload-url, x-upload-offset, x-upload-command)." },
        { status: 400 }
      );
    }

    const chunkBuffer = await req.arrayBuffer();

    const googleRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": String(chunkBuffer.byteLength),
        "X-Goog-Upload-Offset": offset,
        "X-Goog-Upload-Command": command,
        "Content-Type": contentType,
      },
      body: chunkBuffer,
    });

    const responseText = await googleRes.text();
    if (!googleRes.ok) {
      return NextResponse.json(
        { error: `Gemini chunk upload failed (${googleRes.status}): ${responseText}` },
        { status: googleRes.status }
      );
    }

    const uploadStatus = googleRes.headers.get("x-goog-upload-status");
    let parsedBody: unknown = null;
    if (responseText) {
      try {
        parsedBody = JSON.parse(responseText);
      } catch {
        parsedBody = { raw: responseText };
      }
    }

    return NextResponse.json({
      status: uploadStatus || "active",
      data: parsedBody,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected chunk proxy error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}