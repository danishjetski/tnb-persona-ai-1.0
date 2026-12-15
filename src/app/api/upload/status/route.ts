import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 300;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function upstreamError(response: Response) {
  const body = await response.text();
  if (!body) return `Gemini returned HTTP ${response.status}.`;
  try {
    const data: unknown = JSON.parse(body);
    if (isRecord(data) && isRecord(data.error) && typeof data.error.message === "string") {
      return data.error.message;
    }
  } catch {
    // The response is not JSON.
  }
  return `Gemini returned HTTP ${response.status}.`;
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    if (!isRecord(body) || typeof body.fileNameResource !== "string") {
      return NextResponse.json({ error: "A valid Gemini file resource name is required." }, { status: 400 });
    }

    const fileNameResource = body.fileNameResource.trim();
    if (!/^files\/[A-Za-z0-9_-]+$/.test(fileNameResource)) {
      return NextResponse.json({ error: "A valid Gemini file resource name is required." }, { status: 400 });
    }

    const apiKey = (typeof body.apiKey === "string" && body.apiKey.trim())
      ? body.apiKey.trim()
      : request.headers.get("x-custom-api-key")?.trim() || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Add an API key in Settings or configure GEMINI_API_KEY on the server." }, { status: 503 });
    }

    const deadline = Date.now() + 250_000;
    while (Date.now() < deadline) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileNameResource}?key=${encodeURIComponent(apiKey)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        const detail = await upstreamError(response);
        return NextResponse.json({ error: `Could not check the uploaded file status: ${detail}` }, { status: 502 });
      }

      const file: unknown = await response.json();
      if (!isRecord(file)) {
        return NextResponse.json({ error: "Gemini returned an invalid file status." }, { status: 502 });
      }

      const state = file.state;
      if (state === "FAILED") {
        const message = isRecord(file.error) && typeof file.error.message === "string"
          ? file.error.message
          : "Gemini could not process this file.";
        return NextResponse.json({ fileUri: file.uri, mimeType: file.mimeType, name: file.name, state, error: message }, { status: 422 });
      }
      if (state === "ACTIVE") {
        return NextResponse.json({
          fileUri: typeof file.uri === "string" ? file.uri : undefined,
          mimeType: typeof file.mimeType === "string" ? file.mimeType : undefined,
          name: typeof file.name === "string" ? file.name : fileNameResource,
          state,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }

    return NextResponse.json({ error: "File processing took too long. Try again with a smaller file.", state: "PROCESSING" }, { status: 504 });
  } catch (error) {
    console.error("Uploaded-file status poll failed:", error);
    const detail = error instanceof Error ? error.message : "Unknown file-status error.";
    return NextResponse.json({ error: `Unable to check the uploaded file status: ${detail}` }, { status: 500 });
  }
}
