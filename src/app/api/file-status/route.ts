import { NextResponse } from "next/server";

export const runtime = "nodejs";

async function upstreamError(response: Response) {
  const body = await response.text();
  if (!body) return `Gemini returned HTTP ${response.status}.`;
  try {
    const data: unknown = JSON.parse(body);
    if (typeof data === "object" && data !== null && "error" in data) {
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
    const fileName = body?.fileName;
    if (typeof fileName !== "string" || !/^files\/[A-Za-z0-9_-]+$/.test(fileName)) {
      return NextResponse.json({ error: "A valid Gemini file name is required." }, { status: 400 });
    }

    const apiKey = request.headers.get("x-custom-api-key")?.trim() || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Add an API key in Settings or configure GEMINI_API_KEY on the server." }, { status: 503 });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
      { cache: "no-store" },
    );
    if (!response.ok) {
      const detail = await upstreamError(response);
      console.error("Gemini file status check failed:", response.status, detail);
      return NextResponse.json({ error: `Could not check the uploaded file status: ${detail}` }, { status: 502 });
    }

    const file = (await response.json()) as { state?: string; uri?: string; mimeType?: string; error?: { message?: string } };
    return NextResponse.json({
      state: file.state,
      fileUri: file.uri,
      mimeType: file.mimeType,
      error: file.error?.message,
    });
  } catch (error) {
    console.error("File-status request failed:", error);
    const detail = error instanceof Error ? error.message : "Unknown file-status error.";
    return NextResponse.json({ error: `Unable to check the uploaded file status: ${detail}` }, { status: 500 });
  }
}
