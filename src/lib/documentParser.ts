import JSZip from "jszip";
import mammoth from "mammoth";

export type ParsedDocument =
  | {
      fileType: "pptx";
      slideCount: number;
      slides: {
        slideNumber: number;
        title: string;
        bullets: string[];
        speakerNotes: string[];
        wordCount: number;
        wordDensity: "Light" | "Moderate" | "Dense";
      }[];
      structuredText: string;
    }
  | {
      fileType: "docx";
      sectionCount: number;
      sections: {
        heading: string;
        paragraphs: string[];
        tables: string[][];
      }[];
      structuredText: string;
    };

function decodeXmlText(value: string) {
  return value
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function countWords(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function densityFor(wordCount: number): "Light" | "Moderate" | "Dense" {
  if (wordCount <= 40) return "Light";
  if (wordCount <= 100) return "Moderate";
  return "Dense";
}

function naturalSlideNames(files: Record<string, unknown>, prefix: string, suffix: string) {
  return Object.keys(files)
    .filter((name) => name.startsWith(prefix) && name.endsWith(suffix))
    .sort((a, b) => {
      const aNumber = Number(a.match(/(\d+)(?=\.xml$)/)?.[1] || 0);
      const bNumber = Number(b.match(/(\d+)(?=\.xml$)/)?.[1] || 0);
      return aNumber - bNumber;
    });
}

function extractXmlParagraphTexts(xml: string) {
  return Array.from(xml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g))
    .map((match) => decodeXmlText(match[1].replace(/<a:t(?:\s[^>]*)?>/g, "").replace(/<\/a:t>/g, "")))
    .filter(Boolean);
}

function extractPptxTitle(xml: string, fallbackText: string[]) {
  const shapeMatches = Array.from(xml.matchAll(/<p:sp\b[\s\S]*?<\/p:sp>/g));
  for (const shapeMatch of shapeMatches) {
    const shape = shapeMatch[0];
    if (/<(?:p:cNvPr|p:nvPr)[^>]*(?:name="(?:Title|title)[^"]*"|placeholder[^>]*)/i.test(shape)) {
      const title = extractXmlParagraphTexts(shape).join(" ");
      if (title) return title;
    }
  }
  return fallbackText[0] || "Untitled slide";
}

export async function parsePptx(buffer: Buffer): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const slideNames = naturalSlideNames(zip.files, "ppt/slides/slide", ".xml");
  const noteNames = naturalSlideNames(zip.files, "ppt/notesSlides/notesSlide", ".xml");

  const slides = await Promise.all(slideNames.map(async (slideName, index) => {
    const slideXml = await zip.file(slideName)?.async("string") || "";
    const paragraphTexts = extractXmlParagraphTexts(slideXml);
    const title = extractPptxTitle(slideXml, paragraphTexts);
    const bullets = paragraphTexts.filter((text) => text !== title);

    const noteName = noteNames[index];
    const noteXml = noteName ? await zip.file(noteName)?.async("string") || "" : "";
    const speakerNotes = extractXmlParagraphTexts(noteXml).filter((text) =>
      !/^(\d+|slide (image|number)|header|footer|date)$/i.test(text.trim())
    );

    const wordCount = countWords([title, ...bullets, ...speakerNotes].join(" "));
    return {
      slideNumber: index + 1,
      title,
      bullets,
      speakerNotes,
      wordCount,
      wordDensity: densityFor(wordCount),
    };
  }));

  const structuredText = [
    `PPTX DECK — ${slides.length} slides`,
    ...slides.map((slide) =>
      [
        `Slide ${slide.slideNumber}: ${slide.title}`,
        `Word density: ${slide.wordDensity} (${slide.wordCount} words including speaker notes)`,
        slide.bullets.length ? `Bullet text:\n- ${slide.bullets.join("\n- ")}` : "Bullet text: (none)",
        slide.speakerNotes.length ? `Speaker notes:\n- ${slide.speakerNotes.join("\n- ")}` : "Speaker notes: (none)",
      ].join("\n")
    ),
  ].join("\n\n");

  return { fileType: "pptx", slideCount: slides.length, slides, structuredText };
}

export async function parseDocx(buffer: Buffer): Promise<ParsedDocument> {
  const [htmlResult, textResult] = await Promise.all([
    mammoth.convertToHtml({ buffer }),
    mammoth.extractRawText({ buffer }),
  ]);

  const html = htmlResult.value;
  const sections: { heading: string; paragraphs: string[]; tables: string[][] }[] = [];
  let current = { heading: "Document", paragraphs: [] as string[], tables: [] as string[][] };

  const blocks = html.split(/(?=<h[1-6]\b|<table\b)/i);
  for (const block of blocks) {
    const headingMatch = block.match(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/i);
    if (headingMatch) {
      if (current.heading !== "Document" || current.paragraphs.length || current.tables.length) sections.push(current);
      current = {
        heading: decodeXmlText(headingMatch[2]),
        paragraphs: [],
        tables: [],
      };
      const remaining = block.slice(headingMatch.index ? headingMatch.index + headingMatch[0].length : headingMatch[0].length);
      if (remaining) parseDocxBlocks(remaining, current);
    } else {
      parseDocxBlocks(block, current);
    }
  }
  if (current.paragraphs.length || current.tables.length || current.heading !== "Document") sections.push(current);

  if (sections.length === 0) {
    const fallbackParagraphs = textResult.value
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);
    sections.push({ heading: "Document", paragraphs: fallbackParagraphs, tables: [] });
  }

  const structuredText = [
    `DOCX DOCUMENT — ${sections.length} sections`,
    ...sections.map((section) =>
      [
        `Section: ${section.heading}`,
        section.paragraphs.length ? `Paragraphs:\n- ${section.paragraphs.join("\n- ")}` : "Paragraphs: (none)",
        section.tables.length ? `Tables:\n${section.tables.map((table) => `- ${table.join(" | ")}`).join("\n")}` : "Tables: (none)",
      ].join("\n")
    ),
  ].join("\n\n");

  return { fileType: "docx", sectionCount: sections.length, sections, structuredText };
}

function parseDocxBlocks(
  html: string,
  section: { heading: string; paragraphs: string[]; tables: string[][] },
) {
  const paragraphMatches = Array.from(html.matchAll(/<(?:p|li)\b[^>]*>([\s\S]*?)<\/(?:p|li)>/gi));
  for (const match of paragraphMatches) {
    const text = decodeXmlText(match[1]);
    if (text) section.paragraphs.push(text);
  }

  const tableMatches = Array.from(html.matchAll(/<table\b[\s\S]*?<\/table>/gi));
  for (const tableMatch of tableMatches) {
    const rowMatches = Array.from(tableMatch[0].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi));
    for (const rowMatch of rowMatches) {
      const cellMatches = Array.from(rowMatch[1].matchAll(/<(?:th|td)\b[^>]*>([\s\S]*?)<\/(?:th|td)>/gi));
      const cells = cellMatches.map((cell) => decodeXmlText(cell[1])).filter(Boolean);
      if (cells.length) section.tables.push(cells);
    }
  }
}

export async function parseOfficeDocument(fileName: string, buffer: Buffer): Promise<ParsedDocument> {
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "pptx") return parsePptx(buffer);
  if (extension === "docx") return parseDocx(buffer);
  throw new Error("Only .pptx and .docx Office documents are supported.");
}
