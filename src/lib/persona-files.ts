import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { PersonaProfile } from "@/lib/types";
import { defaultPersonaCategory, sortPersonaProfiles } from "@/lib/persona-utils";

const personaDirectory = path.join(process.cwd(), "src", "personas");
const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const defaultPersonaIds = new Set(["field-ops", "operations-control", "engineer", "customer-facing", "corporate"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parseProfile(value: unknown, fileId: string): PersonaProfile {
  if (
    !isRecord(value) ||
    value.id !== fileId ||
    typeof value.name !== "string" ||
    typeof value.role !== "string" ||
    typeof value.context !== "string" ||
    typeof value.voice !== "string" ||
    !isStringList(value.needs) ||
    !isStringList(value.watchFors) ||
    !isStringList(value.core_priorities) ||
    !isStringList(value.anti_patterns_avoid_generic_feedback) ||
    !isRecord(value.calibration_examples) ||
    !isStringList(value.calibration_examples.good_critique_examples) ||
    !isStringList(value.calibration_examples.bad_critique_examples) ||
    !(value.reference_knowledge_base === undefined || isStringList(value.reference_knowledge_base)) ||
    !(value.referenceDocuments === undefined || (
      Array.isArray(value.referenceDocuments) &&
      value.referenceDocuments.every((document) =>
        isRecord(document) &&
        typeof document.id === "string" &&
        typeof document.fileName === "string" &&
        typeof document.uploadedAt === "string" &&
        isStringList(document.extractedRules)
      )
    )) ||
    !(value.changelog_notes === undefined || isStringList(value.changelog_notes) || typeof value.changelog_notes === "string") ||
    !(value.code === undefined || typeof value.code === "string") ||
    !(value.category === undefined || typeof value.category === "string")
  ) {
    throw new Error(`Persona file "${fileId}.json" has an invalid or mismatched profile schema.`);
  }

  return {
    ...value,
    category: typeof value.category === "string"
      ? value.category
      : defaultPersonaCategory(typeof value.code === "string" ? value.code : undefined),
    reference_knowledge_base: value.reference_knowledge_base || [],
    referenceDocuments: value.referenceDocuments || [],
    changelog_notes: value.changelog_notes || [],
  } as PersonaProfile;
}

export function isValidPersonaId(id: string) {
  return validId.test(id) && id.length <= 80;
}

export function isDefaultPersonaId(id: string) {
  return defaultPersonaIds.has(id);
}

export function personaFilePath(id: string) {
  if (!isValidPersonaId(id)) throw new Error("Persona ID must be a lowercase slug.");
  return path.join(personaDirectory, `${id}.json`);
}

export async function readPersonaProfiles(): Promise<PersonaProfile[]> {
  const files = (await readdir(personaDirectory))
    .filter((name) => name.endsWith(".json"))
    .sort((left, right) => left.localeCompare(right));

  const profiles = await Promise.all(files.map(async (fileName) => {
    const fileId = fileName.slice(0, -".json".length);
    if (!isValidPersonaId(fileId)) throw new Error(`Persona filename "${fileName}" is not a valid slug.`);
    const contents = await readFile(path.join(personaDirectory, fileName), "utf8");
    return parseProfile(JSON.parse(contents) as unknown, fileId);
  }));
  return sortPersonaProfiles(profiles);
}
