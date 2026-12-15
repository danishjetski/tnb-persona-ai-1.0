import { NextResponse } from "next/server";
import { parseOfficeDocument } from "@/lib/documentParser";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose a document file." }, { status: 400 });
    }

    const parsed = await parseOfficeDocument(file.name, Buffer.from(await file.arrayBuffer()));
    if (parsed.fileType === "pptx") {
      return NextResponse.json({
        fileType: "PPTX Deck",
        slideCount: parsed.slideCount,
      });
    }
    return NextResponse.json({
      fileType: "DOCX Document",
      sectionCount: parsed.sectionCount,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not parse this document.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
