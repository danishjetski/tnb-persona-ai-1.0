import type { PersonaProfile } from "@/lib/types";

export const PERSONA_CATEGORIES = [
  "Frontline (Field & Customer)",
  "Office & Technical (Corporate & Engineering)",
  "Leadership & Management",
] as const;

const categoryOrder = new Map(PERSONA_CATEGORIES.map((category, index) => [category, index]));
const codeCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function defaultPersonaCategory(code?: string): string | undefined {
  const normalizedCode = code?.trim().toUpperCase();
  if (normalizedCode && ["A1", "A2", "A3", "A6"].includes(normalizedCode)) {
    return PERSONA_CATEGORIES[0];
  }
  if (normalizedCode && ["A4", "A5", "A7", "A8"].includes(normalizedCode)) {
    return PERSONA_CATEGORIES[1];
  }
  if (normalizedCode && ["A9", "A10"].includes(normalizedCode)) {
    return PERSONA_CATEGORIES[2];
  }
  return undefined;
}

export function getPersonaCategory(profile: Pick<PersonaProfile, "category" | "code">): string | undefined {
  return profile.category?.trim() || defaultPersonaCategory(profile.code);
}

export function comparePersonaProfiles(left: PersonaProfile, right: PersonaProfile): number {
  const leftCode = left.code?.trim();
  const rightCode = right.code?.trim();
  if (leftCode && rightCode) {
    const codeOrder = codeCollator.compare(leftCode, rightCode);
    if (codeOrder !== 0) return codeOrder;
  } else if (leftCode || rightCode) {
    return leftCode ? -1 : 1;
  }
  return left.name.localeCompare(right.name);
}

export function sortPersonaProfiles(profiles: PersonaProfile[]): PersonaProfile[] {
  return [...profiles].sort(comparePersonaProfiles);
}

export function sortPersonaCategories(categories: string[]): string[] {
  return [...new Set(categories)].sort((left, right) => {
    const leftOrder = categoryOrder.get(left as typeof PERSONA_CATEGORIES[number]);
    const rightOrder = categoryOrder.get(right as typeof PERSONA_CATEGORIES[number]);
    if (leftOrder !== undefined || rightOrder !== undefined) {
      if (leftOrder === undefined) return 1;
      if (rightOrder === undefined) return -1;
      return leftOrder - rightOrder;
    }
    return left.localeCompare(right, undefined, { sensitivity: "base" });
  });
}
