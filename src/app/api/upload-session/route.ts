import { NextResponse } from "next/server";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 2 * 1024 * 1024 * 1024;
const allowedTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "application/pdf",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

async function upstreamError(response: Response) {
  const body = await response.text();
  if (!body) return `Gemini returned HTTP ${response.status}.`;
  try {
    const data: unknown = JSON.parse(body);
    if (
      typeof data === "object" &&
      data !== null &&
      "error" in data
    ) {
      const error = data.error;
      if (typeof error === "string") return error;
      if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
        return error.message;
      }
    }
  } catch {
    return `Gemini returned HTTP ${response.status}: ${body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400)}`;
  }
  return `Gemini returned HTTP ${response.status}.`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { fileName, mimeType, fileSize } = body as {
      fileName?: unknown;
      mimeType?: unknown;
      fileSize?: unknown;
    };

    if (
      typeof fileName !== "string" ||
      fileName.trim().length === 0 ||
      typeof mimeType !== "string" ||
      !allowedTypes.has(mimeType) ||
      typeof fileSize !== "number" ||
      !Number.isSafeInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_FILE_SIZE
    ) {
      return NextResponse.json({ error: "File details are invalid or the file exceeds 2 GB." }, { status: 400 });
    }

    const apiKey = request.headers.get("x-custom-api-key")?.trim() || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Add an API key in Settings or configure GEMINI_API_KEY on the server." }, { status: 503 });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Upload-Protocol": "resumable",
          "X-Goog-Upload-Command": "start",
          "X-Goog-Upload-Header-Content-Length": String(fileSize),
          "X-Goog-Upload-Header-Content-Type": mimeType,
        },
        body: JSON.stringify({ file: { displayName: fileName.trim().slice(0, 200) } }),
      },
    );

    if (!response.ok) {
      const detail = await upstreamError(response);
      console.error("Gemini upload-session initialization failed:", response.status, detail);
      return NextResponse.json({ error: `Could not start the Gemini file upload: ${detail}` }, { status: 502 });
    }

    const uploadUrl = response.headers.get("X-Goog-Upload-URL");
    if (!uploadUrl) {
      console.error("Gemini upload-session response did not include an upload URL.");
      return NextResponse.json({ error: "Gemini did not return an upload URL." }, { status: 502 });
    }

    return NextResponse.json({ uploadUrl });
  } catch (error) {
    console.error("Upload-session request failed:", error);
    const detail = error instanceof Error ? error.message : "Unknown upload-session error.";
    return NextResponse.json({ error: `Unable to initialize the upload session: ${detail}` }, { status: 500 });
  }
}
