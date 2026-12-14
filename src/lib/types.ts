export type Mode = "draft" | "brief";
export type ScoringPrecision = "exact" | "half";
export type PersonaId = string;
export type ReadinessStatus =
  | "Ready to Publish"
  | "Minor Revisions Needed"
  | "Revise Before Circulation";

export interface PersonaEvaluation {
  personaId: PersonaId;
  hitScore: number;
  immediateReaction: string;
  whatWorks: string[];
  whatFails: string[];
  timestampedObservations: string[];
  idealHook: string;
  mustHaves: string[];
  avoid: string[];
}

export interface ExecutiveSummary {
  overallHitScore: number;
  readinessStatus: ReadinessStatus;
  strengths: string[];
  criticalBlockers: string[];
  recommendedAction: string;
}

export interface EvaluationResult {
  evaluations: PersonaEvaluation[];
  executiveSummary: ExecutiveSummary;
}

export interface PersonaBriefGuidance {
  personaId: PersonaId;
  advice: string;
  idealHook: string;
  keyConsiderations: string[];
}

export interface PreDesignResult {
  personaGuidance: PersonaBriefGuidance[];
  preDesignBlueprint: PreDesignBlueprint;
}

export interface PreDesignBlueprint {
  personaMustHaves: string[];
  visualWireframeZones: {
    label: string;
    content: string;
  }[];
  readyToUseDraftCopy: string;
  visualDesignerDirection: string;
}

export interface PersonaProfile {
  id: PersonaId;
  code?: string;
  category?: string;
  name: string;
  role: string;
  context: string;
  voice: string;
  needs: string[];
  watchFors: string[];
  core_priorities: string[];
  anti_patterns_avoid_generic_feedback: string[];
  calibration_examples: {
    good_critique_examples: string[];
    bad_critique_examples: string[];
  };
  reference_knowledge_base: string[];
  referenceDocuments: PersonaReferenceDocument[];
  changelog_notes: string[] | string;
}

export interface PersonaKnowledgeSuggestions {
  extracted_summary: string;
  suggested_priorities: string[];
  suggested_good_examples: string[];
  suggested_bad_examples: string[];
}

export interface PersonaReferenceDocument {
  id: string;
  fileName: string;
  uploadedAt: string;
  extractedRules: string[];
}
