import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const maxFileSize = 50 * 1024 * 1024;
const allowedMimeTypes = new Set([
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
const mimeByExtension: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  pdf: "application/pdf",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

function getMimeType(file: File) {
  if (allowedMimeTypes.has(file.type)) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  return mimeByExtension[extension] || "";
}

function errorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "Unknown Gemini upload error.";
}

function wait(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function POST(request: Request) {
  const apiKey = request.headers.get("x-custom-api-key")?.trim() || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Add an API key in Settings or configure GEMINI_API_KEY on the server." }, { status: 503 });
  }

  let ai: GoogleGenAI | undefined;
  let uploadedName: string | undefined;
  let uploadActive = false;
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "The selected file is empty." }, { status: 400 });
    }
    if (file.size > maxFileSize) {
      return NextResponse.json({ error: "Server-side uploads are limited to 50 MB. Compress the file or use the resumable fallback." }, { status: 413 });
    }

    const mimeType = getMimeType(file);
    if (!mimeType) {
      return NextResponse.json({ error: `Unsupported file type "${file.type || file.name}". Use PNG, JPG, WEBP, TXT, PDF, MP4, MOV or WEBM.` }, { status: 415 });
    }

    ai = new GoogleGenAI({ apiKey });
    const uploadedFile = await ai.files.upload({
      file,
      config: {
        mimeType,
        displayName: file.name.replace(/[\u0000-\u001f\u007f]/g, "_").slice(0, 200),
      },
    });
    if (!uploadedFile.name) {
      throw new Error("Gemini accepted the upload but returned no file name.");
    }
    uploadedName = uploadedFile.name;

    const deadline = Date.now() + 50_000;
    let activeFile = uploadedFile;
    while (activeFile.state !== "ACTIVE" && Date.now() < deadline) {
      if (activeFile.state === "FAILED") {
        throw new Error(activeFile.error?.message || "Gemini could not process this file. Check the video codec or file format.");
      }
      await wait(Math.min(1500, Math.max(0, deadline - Date.now())));
      activeFile = await ai.files.get({ name: uploadedName });
    }

    if (activeFile.state !== "ACTIVE") {
      throw new Error("Gemini file processing is taking longer than expected. Try a smaller or compressed file.");
    }
    if (!activeFile.uri) {
      throw new Error("Gemini marked the file active but did not return a file URI.");
    }

    uploadActive = true;
    return NextResponse.json({
      fileUri: activeFile.uri,
      mimeType: activeFile.mimeType || mimeType,
      name: activeFile.name || uploadedName,
    });
  } catch (error) {
    const detail = errorMessage(error);
    console.error("Server-side Gemini file upload failed:", detail);
    return NextResponse.json({ error: `Gemini upload failed: ${detail}` }, { status: 502 });
  } finally {
    if (uploadedName && ai && !uploadActive) {
      try {
        await ai.files.delete({ name: uploadedName });
      } catch (error) {
        console.error(`Could not delete failed Gemini upload ${uploadedName}:`, error);
      }
    }
  }
}
