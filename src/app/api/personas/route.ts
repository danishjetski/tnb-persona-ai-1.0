import { writeFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { isValidPersonaId, personaFilePath, readPersonaProfiles } from "@/lib/persona-files";
import type { PersonaProfile } from "@/lib/types";

export const runtime = "nodejs";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown, maximum: number, minimum = 0, maxLength = 800): value is string[] {
  return (
    Array.isArray(value) &&
    value.length >= minimum &&
    value.length <= maximum &&
    value.every((item) => typeof item === "string" && item.trim().length > 0 && item.length <= maxLength)
  );
}

function isLocalRequest(request: Request) {
  if (process.env.NODE_ENV !== "development") return false;
  const host = request.headers.get("host");
  if (!host) return false;

  try {
    const hostname = new URL(`http://${host}`).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname === "::1";
  } catch {
    return false;
  }
}

function validateProfile(value: unknown): value is PersonaProfile {
  if (!isRecord(value) || typeof value.id !== "string" || !isValidPersonaId(value.id)) return false;
  return (
    typeof value.name === "string" && value.name.trim().length > 0 && value.name.length <= 120 &&
    (value.code === undefined || (typeof value.code === "string" && value.code.length <= 24)) &&
    typeof value.role === "string" && value.role.trim().length > 0 && value.role.length <= 500 &&
    typeof value.context === "string" && value.context.trim().length > 0 && value.context.length <= 3000 &&
    typeof value.voice === "string" && value.voice.trim().length > 0 && value.voice.length <= 1500 &&
    isStringList(value.needs, 30) &&
    isStringList(value.watchFors, 30) &&
    isStringList(value.core_priorities, 30, 1) &&
    isStringList(value.anti_patterns_avoid_generic_feedback, 30, 1) &&
    isRecord(value.calibration_examples) &&
    isStringList(value.calibration_examples.good_critique_examples, 20, 2) &&
    isStringList(value.calibration_examples.bad_critique_examples, 20, 1) &&
    isStringList(value.reference_knowledge_base, 100, 0, 5000)
  );
}

export async function GET(request: Request) {
  try {
    const profiles = await readPersonaProfiles();
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) {
      return NextResponse.json(profiles, { headers: { "Cache-Control": "no-store" } });
    }

    const profile = profiles.find((item) => item.id === id);
    if (!profile) return NextResponse.json({ error: "Choose a valid persona ID." }, { status: 404 });
    return NextResponse.json(profile, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not read persona profiles:", error);
    return NextResponse.json({ error: "Could not load persona profiles. Check the persona JSON files." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!isLocalRequest(request)) {
    return NextResponse.json(
      { error: "Persona files can only be saved from localhost while running the development server. Export the JSON on hosted deployments." },
      { status: 403 },
    );
  }

  try {
    const body: unknown = await request.json();
    if (!isRecord(body) || !validateProfile(body.profile)) {
      return NextResponse.json({ error: "A complete, valid persona profile is required." }, { status: 400 });
    }

    const profile = body.profile;
    const isNew = body.create === true;
    const note = typeof body.updateNote === "string" ? body.updateNote.trim() : "";
    if (!note || note.length > 500) {
      return NextResponse.json({ error: "Add an update note of 500 characters or fewer." }, { status: 400 });
    }

    const profiles = await readPersonaProfiles();
    const existing = profiles.find((item) => item.id === profile.id);
    if (isNew && existing) {
      return NextResponse.json({ error: "A persona with this ID already exists. Choose a different name or code." }, { status: 409 });
    }
    if (!isNew && !existing) {
      return NextResponse.json({ error: "This persona no longer exists. Reload Persona Studio and try again." }, { status: 404 });
    }

    const previousNotes = isNew
      ? []
      : Array.isArray(existing?.changelog_notes)
        ? existing.changelog_notes
        : typeof existing?.changelog_notes === "string"
          ? [existing.changelog_notes]
          : [];
    const today = new Date().toISOString().slice(0, 10);
    const updated: PersonaProfile = {
      ...profile,
      core_priorities: profile.core_priorities.map((item) => item.trim()),
      anti_patterns_avoid_generic_feedback: profile.anti_patterns_avoid_generic_feedback.map((item) => item.trim()),
      calibration_examples: {
        good_critique_examples: profile.calibration_examples.good_critique_examples.map((item) => item.trim()),
        bad_critique_examples: profile.calibration_examples.bad_critique_examples.map((item) => item.trim()),
      },
      reference_knowledge_base: profile.reference_knowledge_base.map((item) => item.trim()),
      changelog_notes: [...previousNotes, `${today} - ${note}`].slice(-30),
    };

    await writeFile(personaFilePath(profile.id), `${JSON.stringify(updated, null, 2)}\n`, "utf8");
    return NextResponse.json({
      persona: updated,
      message: isNew
        ? "Persona created. It is now available in the evaluator and Persona Studio."
        : "Persona saved. The next evaluation will use these updates.",
    });
  } catch (error) {
    console.error("Could not save persona profile:", error);
    return NextResponse.json({ error: "Could not save the persona profile. Check the server output and file permissions." }, { status: 500 });
  }
}
