"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Download,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  Film,
  Gauge,
  History,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  Mic2,
  PanelLeftClose,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import PersonaStudio from "@/components/PersonaStudio";
import {
  listEvaluationSessions,
  type EvaluationSession,
  type EvaluationVersion,
  type MaterialType,
} from "@/lib/history-db";
import { createClient } from "@/lib/supabase/client";
import {
  clearSupabaseSessions,
  deleteSupabaseSession,
  getProfile,
  listSupabaseSessions,
  renameSupabaseSession,
  saveSupabaseSession,
  type CreatorIdentity,
  type Profile,
} from "@/lib/supabase-history";
import type {
  EvaluationResult,
  Mode,
  PersonaId,
  PersonaEvaluation,
  PersonaBriefGuidance,
  ReadinessStatus,
  ScoringPrecision,
  PersonaProfile,
  PreDesignBlueprint,
  PreDesignResult,
} from "@/lib/types";
import { getPersonaCategory, sortPersonaCategories, sortPersonaProfiles } from "@/lib/persona-utils";

type PersonaOption = { id: PersonaId; title: string; detail: string; accent: string; category?: string };
const personaAccents = ["border-t-slate-900", "border-t-blue-700", "border-t-indigo-600", "border-t-crimson"];
const knownPersonaDetails: Record<string, string> = {
  corporate: "Governance, brand & clarity",
  engineer: "Technical accuracy & evidence",
  "operations-control": "Shift-ready clarity & escalation",
  "customer-facing": "Counter-ready usefulness",
  "field-ops": "Fast, mobile field support",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isPreDesignResult(value: unknown): value is PreDesignResult {
  if (!isRecord(value) || !isRecord(value.preDesignBlueprint) || !Array.isArray(value.personaGuidance)) return false;
  const blueprint = value.preDesignBlueprint;
  return (
    isStringArray(blueprint.personaMustHaves) &&
    Array.isArray(blueprint.visualWireframeZones) &&
    blueprint.visualWireframeZones.length >= 3 &&
    blueprint.visualWireframeZones.length <= 8 &&
    blueprint.visualWireframeZones.every((zone) =>
      isRecord(zone) && typeof zone.label === "string" && typeof zone.content === "string",
    ) &&
    typeof blueprint.readyToUseDraftCopy === "string" &&
    typeof blueprint.visualDesignerDirection === "string" &&
    value.personaGuidance.every((guidance) =>
      isRecord(guidance) &&
      typeof guidance.personaId === "string" &&
      typeof guidance.advice === "string" &&
      typeof guidance.idealHook === "string" &&
      isStringArray(guidance.keyConsiderations),
    )
  );
}

function isEvaluationResult(value: unknown): value is EvaluationResult {
  if (!isRecord(value) || !Array.isArray(value.evaluations) || !isRecord(value.executiveSummary)) return false;
  return (
    value.evaluations.every((evaluation) =>
      isRecord(evaluation) &&
      typeof evaluation.personaId === "string" &&
      typeof evaluation.hitScore === "number" &&
      typeof evaluation.immediateReaction === "string" &&
      isStringArray(evaluation.whatWorks) &&
      isStringArray(evaluation.whatFails) &&
      isStringArray(evaluation.timestampedObservations) &&
      typeof evaluation.idealHook === "string" &&
      isStringArray(evaluation.mustHaves) &&
      isStringArray(evaluation.avoid),
    ) &&
    typeof value.executiveSummary.overallHitScore === "number" &&
    isStringArray(value.executiveSummary.strengths) &&
    isStringArray(value.executiveSummary.criticalBlockers) &&
    typeof value.executiveSummary.recommendedAction === "string"
  );
}

function personaOptions(profiles: PersonaProfile[]): PersonaOption[] {
  return sortPersonaProfiles(profiles).map((profile, index) => {
    const roleDetail = profile.role.length > 78 ? `${profile.role.slice(0, 75)}…` : profile.role;
    return {
      id: profile.id,
      title: profile.code && !profile.name.toLowerCase().includes(profile.code.toLowerCase())
        ? `${profile.name} (${profile.code})`
        : profile.name,
      detail: knownPersonaDetails[profile.id] || roleDetail,
      accent: personaAccents[index % personaAccents.length],
      category: getPersonaCategory(profile),
    };
  });
}

function parsePersonaProfiles(value: unknown): PersonaProfile[] {
  if (!Array.isArray(value)) throw new Error("The persona API returned an invalid profile list.");
  return sortPersonaProfiles(value.map((item) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !("name" in item) ||
      typeof item.name !== "string" ||
      !("role" in item) ||
      typeof item.role !== "string" ||
      !("context" in item) ||
      typeof item.context !== "string" ||
      !("voice" in item) ||
      typeof item.voice !== "string" ||
      !("needs" in item) ||
      !Array.isArray(item.needs) ||
      !("watchFors" in item) ||
      !Array.isArray(item.watchFors) ||
      !("core_priorities" in item) ||
      !Array.isArray(item.core_priorities) ||
      !("anti_patterns_avoid_generic_feedback" in item) ||
      !Array.isArray(item.anti_patterns_avoid_generic_feedback) ||
      !("calibration_examples" in item) ||
      typeof item.calibration_examples !== "object" ||
      item.calibration_examples === null ||
      !("good_critique_examples" in item.calibration_examples) ||
      !Array.isArray(item.calibration_examples.good_critique_examples) ||
      !("bad_critique_examples" in item.calibration_examples) ||
      !Array.isArray(item.calibration_examples.bad_critique_examples) ||
      ("category" in item && item.category !== undefined && typeof item.category !== "string")
    ) {
      throw new Error("A persona profile has an unexpected format.");
    }
    return {
      ...item,
      reference_knowledge_base: "reference_knowledge_base" in item && Array.isArray(item.reference_knowledge_base)
        ? item.reference_knowledge_base.filter((entry: unknown): entry is string => typeof entry === "string")
        : [],
      changelog_notes: "changelog_notes" in item && (typeof item.changelog_notes === "string" || Array.isArray(item.changelog_notes))
        ? item.changelog_notes as string[] | string
        : [],
    } as PersonaProfile;
  }));
}

const acceptedExtensions = new Set(["png", "jpg", "jpeg", "webp", "txt", "pdf", "mp4", "mov", "webm", "pptx", "docx"]);
const maxFileSize = 2 * 1024 * 1024 * 1024;

type Material = {
  name?: string;
  mimeType?: string;
  text?: string;
  brief?: string;
  format?: string;
  targetVideoDurationSeconds?: number;
  detectedDurationSeconds?: number;
  startTimeSeconds?: number;
  endTimeSeconds?: number;
  file?: File;
  fileBlob?: Blob;
};

function getFileKind(file?: File) {
  if (!file) return "text";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(extension || "")) return "image";
  if (file.type.startsWith("video/") || ["mp4", "mov", "webm"].includes(extension || "")) return "video";
  if (file.type === "application/pdf" || extension === "pdf") return "pdf";
  if (file.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation" || extension === "pptx") return "pptx";
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || extension === "docx") return "docx";
  return "text";
}

function getFileMimeType(file: File) {
  const mimeTypes: Record<string, string> = {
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
  if (Object.values(mimeTypes).includes(file.type)) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  return extension ? mimeTypes[extension] || "application/octet-stream" : "application/octet-stream";
}

function scoreClasses(score: number) {
  if (score >= 7.5) return "border-emerald-200 bg-emerald-50 text-emerald-800";
  if (score >= 5.5) return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-rose-200 bg-rose-50 text-rose-800";
}

function readinessClasses(status: ReadinessStatus) {
  if (status === "Ready to Publish") return "bg-emerald-100 text-emerald-800";
  if (status === "Minor Revisions Needed") return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-800";
}

function scoreForPrecision(score: number, precision: ScoringPrecision) {
  return precision === "half" ? Math.round(score * 2) / 2 : Number(score.toFixed(1));
}

function averageForPrecision(evaluations: PersonaEvaluation[], precision: ScoringPrecision) {
  if (evaluations.length === 0) return 0;
  const total = evaluations.reduce((sum, evaluation) => sum + scoreForPrecision(evaluation.hitScore, precision), 0);
  return Number((total / evaluations.length).toFixed(1));
}

function deterministicRoundOverallScore(version: EvaluationVersion): number | undefined {
  if (version.mode !== "evaluate") return undefined;
  const selectedResults = version.fullResults.evaluations.filter((evaluation) =>
    version.selectedPersonas.includes(evaluation.personaId),
  );
  return averageForPrecision(selectedResults, "exact");
}

function personaScoreForRound(version: EvaluationVersion, personaId: PersonaId) {
  if (version.mode !== "evaluate") return undefined;
  const evaluation = version.fullResults.evaluations.find((item) => item.personaId === personaId);
  return evaluation ? scoreForPrecision(evaluation.hitScore, version.scoreDisplayMode) : undefined;
}

function readinessForScore(score: number): ReadinessStatus {
  return score >= 7.5 ? "Ready to Publish" : score >= 5.5 ? "Minor Revisions Needed" : "Revise Before Circulation";
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string,
) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === "AbortError") {
      throw new Error(timeoutMessage);
    }
    throw reason;
  } finally {
    window.clearTimeout(timeout);
  }
}

function parseTimestamp(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parts = trimmed.split(":").map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part) || part < 0)) return undefined;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

function formatHistoryTimestamp(timestamp: string) {
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "Saved evaluation" : date.toLocaleString();
}

function materialTopic(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[\s_-]+(?:v|version|rev|revision|draft|final)[\s_-]*\d*$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function shareMaterialTopic(firstName: string, secondName: string) {
  const first = materialTopic(firstName);
  const second = materialTopic(secondName);
  if (!first || !second) return false;
  if (first === second) return true;
  const shorter = first.length <= second.length ? first : second;
  const longer = first.length > second.length ? first : second;
  return shorter.length >= 10 && longer.startsWith(`${shorter} `);
}

function sanitizeUserMessage(message: string) {
  return message
    .replace(/Google AI Studio/gi, "your AI provider")
    .replace(/gemini-\d+(?:\.\d+)?-[a-z0-9-]+/gi, "the configured AI model")
    .replace(/Gemini/gi, "AI Evaluation Service")
    .replace(/generativelanguage\.googleapis\.com/gi, "the AI service endpoint");
}

function isApiKeyError(message: string) {
  return /(?:add|enter|provide|missing|required).*api key|api[_\s-]*key.*(?:invalid|missing|required|not valid)|invalid api key|unauthorized|authentication failed|\b(?:401|403)\b/i.test(message);
}

async function responseErrorMessage(response: Response, fallback: string) {
  const body = await response.text();
  if (body) {
    try {
      const data: unknown = JSON.parse(body);
      if (isRecord(data) && typeof data.error === "string") return sanitizeUserMessage(data.error);
      if (isRecord(data) && isRecord(data.error) && typeof data.error.message === "string") return sanitizeUserMessage(data.error.message);
      if (isRecord(data) && typeof data.message === "string") return sanitizeUserMessage(data.message);
    } catch {
      return sanitizeUserMessage(`HTTP ${response.status}: ${body.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 400)}`);
    }
  }
  if (response.status === 413) return "The server rejected this upload because its request body is too large (HTTP 413).";
  return `${fallback} (HTTP ${response.status}).`;
}

function PersonaCard({
  persona,
  evaluation,
  mode,
}: {
  persona: PersonaOption;
  evaluation: PersonaEvaluation;
  mode: Mode;
}) {
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border border-t-4 border-slate-200 bg-white p-5 shadow-sm ${persona.accent}`}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">{persona.title}</h3>
          <p className="mt-1 text-xs text-slate-500">{persona.detail}</p>
        </div>
        {mode === "draft" ? (
          <span className={`shrink-0 rounded-lg border px-2.5 py-1 text-sm font-bold ${scoreClasses(evaluation.hitScore)}`}>
            {evaluation.hitScore.toFixed(1)} / 10
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-blue-50 p-2 text-blue-800">
            <MessageSquareText size={16} aria-hidden="true" />
          </span>
        )}
      </div>
      {mode === "draft" ? (
        <>
          <section className="mb-4 rounded-xl bg-blue-50 p-4">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-900">Immediate Reaction</h4>
            <p className="text-sm leading-6 text-slate-700">“{evaluation.immediateReaction}”</p>
          </section>
          <BulletGroup title="What Works" items={evaluation.whatWorks} tone="green" />
          <BulletGroup title="What Fails / Needs Fixing" items={evaluation.whatFails} tone="red" />
          {evaluation.timestampedObservations.length > 0 && (
            <BulletGroup title="Timestamped Observations" items={evaluation.timestampedObservations} tone="blue" />
          )}
        </>
      ) : (
        <>
          <section className="mb-4 rounded-xl bg-blue-50 p-4">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-900">Ideal Hook / Headline Suggestion</h4>
            <p className="text-sm font-semibold leading-6 text-slate-800">“{evaluation.idealHook}”</p>
          </section>
          <BulletGroup title="What Will Hook Me (Must-Haves)" items={evaluation.mustHaves} tone="green" />
          <BulletGroup title="What Will Make Me Ignore It (Avoid)" items={evaluation.avoid} tone="red" />
        </>
      )}
    </article>
  );
}

function BriefPersonaCard({
  persona,
  guidance,
}: {
  persona: PersonaOption;
  guidance: PersonaBriefGuidance;
}) {
  return (
    <article className={`flex min-w-0 flex-col rounded-2xl border border-t-4 border-slate-200 bg-white p-5 shadow-sm ${persona.accent}`}>
      <div className="mb-4">
        <h3 className="font-bold text-slate-900">{persona.title}</h3>
        <p className="mt-1 text-xs text-slate-500">{persona.detail}</p>
      </div>
      <section className="mb-4 rounded-xl bg-blue-50 p-4">
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-blue-900">Pre-Design Advice</h4>
        <p className="text-sm leading-6 text-slate-700">{guidance.advice}</p>
      </section>
      <section className="mb-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Ideal Hook / Angle</h4>
        <p className="text-sm font-semibold leading-6 text-slate-800">“{guidance.idealHook}”</p>
      </section>
      <section>
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">Key Considerations Before Designing</h4>
        <ul className="space-y-2">
          {guidance.keyConsiderations.map((item, index) => (
            <li key={`${item}-${index}`} className="flex gap-2 text-sm leading-5 text-slate-600">
              <span className="mt-0.5 text-blue-700">•</span><span>{item}</span>
            </li>
          ))}
          {guidance.keyConsiderations.length === 0 && <li className="text-sm text-slate-400">No additional considerations.</li>}
        </ul>
      </section>
    </article>
  );
}

function BulletGroup({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "green" | "red" | "blue";
}) {
  return (
    <section className="mb-4 last:mb-0">
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">{title}</h4>
      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li className="flex gap-2 text-sm leading-5 text-slate-600" key={`${item}-${index}`}>
              <span className={`mt-0.5 shrink-0 ${tone === "green" ? "text-emerald-600" : tone === "red" ? "text-rose-600" : "text-blue-600"}`}>
                {tone === "green" ? <Check size={15} /> : <X size={15} />}
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-400">None identified.</p>
      )}
    </section>
  );
}

function makeSummaryText(result: EvaluationResult, average: number, readinessStatus: ReadinessStatus) {
  const summary = result.executiveSummary;
  return [
    `TNB GenAI Persona Evaluator — Executive Summary`,
    `Overall average hit score: ${average.toFixed(1)} / 10`,
    `Readiness: ${readinessStatus}`,
    "",
    "Strengths:",
    ...summary.strengths.map((item) => `• ${item}`),
    "",
    "Critical blockers:",
    ...summary.criticalBlockers.map((item) => `• ${item}`),
    "",
    `Recommended action: ${summary.recommendedAction}`,
  ].join("\n");
}

function makePreDesignText(result: PreDesignResult) {
  const blueprint = result.preDesignBlueprint;
  return [
    "TNB GenAI Persona Evaluator — Pre-Design Blueprint",
    "",
    "Persona must-haves:",
    ...blueprint.personaMustHaves.map((item) => `• ${item}`),
    "",
    "Visual / designer direction:",
    blueprint.visualDesignerDirection,
    "",
    ...blueprint.visualWireframeZones.map((zone) => `${zone.label}: ${zone.content}`),
    "",
    "Ready-to-use draft copy:",
    blueprint.readyToUseDraftCopy,
  ].join("\n");
}

function downloadMaterial(material: Material) {
  const blob = material.file || material.fileBlob || new Blob(
    [material.brief || material.text || ""],
    { type: "text/plain;charset=utf-8" },
  );
  const fileName = material.file?.name ||
    (material.fileBlob
      ? material.name || "reviewed-material"
      : `${material.name || (material.format ? "pre-design-brief" : "reviewed-material")}.txt`);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function EvaluationRound({
  version,
  previousScore,
  personas,
  onScoreModeChange,
  onTestDraft,
}: {
  version: EvaluationVersion;
  previousScore?: number;
  personas: PersonaOption[];
  onScoreModeChange: (versionNumber: number, precision: ScoringPrecision) => void;
  onTestDraft: (copy: string, selectedPersonas: PersonaId[], precision: ScoringPrecision) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const mode: Mode = version.mode === "brief" ? "brief" : "draft";
  const evaluationResult = version.mode === "evaluate" ? version.fullResults : undefined;
  const briefResult = version.mode === "brief" ? version.fullResults : undefined;
  const selectedEvaluationResults = evaluationResult?.evaluations.filter((evaluation) =>
    version.selectedPersonas.includes(evaluation.personaId),
  ) || [];
  const exactAverage = averageForPrecision(selectedEvaluationResults, "exact");
  const halfStepAverage = averageForPrecision(selectedEvaluationResults, "half");
  const displayedAverage = version.scoreDisplayMode === "exact" ? exactAverage : halfStepAverage;
  const readiness = readinessForScore(displayedAverage);
  const averageDelta = Number((halfStepAverage - exactAverage).toFixed(1));
  const filteredEvaluations = evaluationResult?.evaluations
    .slice()
    .filter((evaluation) => version.selectedPersonas.includes(evaluation.personaId))
    .map((evaluation) => ({ ...evaluation, hitScore: scoreForPrecision(evaluation.hitScore, version.scoreDisplayMode) }))
    .sort((left, right) => personas.findIndex((persona) => persona.id === left.personaId) - personas.findIndex((persona) => persona.id === right.personaId));
  const orderedBriefGuidance = briefResult?.personaGuidance
    .slice()
    .sort((left, right) => personas.findIndex((persona) => persona.id === left.personaId) - personas.findIndex((persona) => persona.id === right.personaId));

  useEffect(() => {
    if (!version.fileBlob || !version.fileName) {
      setFile(null);
      return;
    }
    setFile(new File([version.fileBlob], version.fileName, { type: version.fileMimeType || "application/octet-stream" }));
  }, [version.fileBlob, version.fileMimeType, version.fileName]);

  useEffect(() => {
    const kind = getFileKind(file || undefined);
    if (!file || (kind !== "image" && kind !== "video")) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const material: Material = {
    name: version.fileName || version.materialTitle || (mode === "brief" ? `Pre-design brief · ${version.format || ""}` : "Pasted communication text"),
    mimeType: version.fileMimeType,
    file: file || undefined,
    fileBlob: version.fileBlob,
    text: mode === "draft" ? version.textContent : "",
    brief: mode === "brief" ? version.textContent : "",
    format: version.format,
  };
  const scoreChange = version.mode === "evaluate" && previousScore !== undefined
    ? Number(((deterministicRoundOverallScore(version) ?? 0) - previousScore).toFixed(1))
    : undefined;

  async function copyRoundSummary() {
    try {
      if (evaluationResult) {
        await navigator.clipboard.writeText(makeSummaryText(evaluationResult, displayedAverage, readiness));
      } else if (briefResult) {
        await navigator.clipboard.writeText(makePreDesignText(briefResult));
      }
      setCopied(true);
      setCopyError("");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyError("Clipboard access is unavailable in this browser.");
    }
  }

  return (
    <article className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#1E3A8A] px-3 py-1 text-xs font-bold text-white">v{version.versionNumber}</span>
            <span className="text-sm font-bold text-slate-800">{mode === "brief" ? "Pre-design brief" : "Draft evaluation"}</span>
            {scoreChange !== undefined && (
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${scoreChange > 0 ? "bg-emerald-100 text-emerald-800" : scoreChange < 0 ? "bg-rose-100 text-rose-800" : "bg-slate-200 text-slate-700"}`}>
                {scoreChange > 0 ? "+" : ""}{scoreChange.toFixed(1)} pts
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">{formatHistoryTimestamp(version.timestamp)}</p>
        </div>
        {mode !== "brief" && (
          <div className="inline-flex rounded-lg bg-white p-1 ring-1 ring-slate-200" role="group" aria-label={`Score precision for version ${version.versionNumber}`}>
            <button type="button" onClick={() => onScoreModeChange(version.versionNumber, "exact")} aria-pressed={version.scoreDisplayMode === "exact"} className={`rounded-md px-3 py-2 text-xs transition ${version.scoreDisplayMode === "exact" ? "bg-[#1E3A8A] font-semibold text-white" : "text-slate-600 hover:text-slate-900"}`}>Exact (0.1)</button>
            <button type="button" onClick={() => onScoreModeChange(version.versionNumber, "half")} aria-pressed={version.scoreDisplayMode === "half"} className={`rounded-md px-3 py-2 text-xs transition ${version.scoreDisplayMode === "half" ? "bg-[#1E3A8A] font-semibold text-white" : "text-slate-600 hover:text-slate-900"}`}>Half-Step (0.5)</button>
          </div>
        )}
      </header>

      {evaluationResult && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
          <MaterialPreview material={material} previewUrl={previewUrl} />
          <section className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Leadership Overview</p>
              <h3 className="mt-1 text-lg font-bold text-navy">Executive Summary</h3>
            </div>
            <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${readinessClasses(readiness)}`}>{readiness}</span>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-x-3">
            <span className="text-3xl font-extrabold tracking-tight text-navy">{displayedAverage.toFixed(1)}</span>
            <span className="pb-1 text-sm font-semibold text-slate-500">/ 10 average hit score</span>
            {version.scoreDisplayMode === "half" && averageDelta !== 0 && (
              <span className="mb-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">Δ {averageDelta > 0 ? "+" : ""}{averageDelta.toFixed(1)} vs. exact</span>
            )}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <SummaryList title="Strengths" items={evaluationResult.executiveSummary.strengths} tone="green" />
            <SummaryList title="Critical Blockers" items={evaluationResult.executiveSummary.criticalBlockers} tone="red" />
          </div>
          <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50 p-3">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-900">Recommended Action</p>
            <p className="text-sm leading-6 text-slate-700">{evaluationResult.executiveSummary.recommendedAction}</p>
          </div>
          <button type="button" onClick={copyRoundSummary} className="mt-4 inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            {copied ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Clipboard size={16} />}
            {copied ? "Copied!" : "Copy Executive Summary"}
          </button>
          {copyError && <p role="status" className="mt-2 text-xs text-rose-700">{copyError}</p>}
          </section>
        </div>
      )}

      {briefResult && (
        <PreDesignBlueprintCard
          blueprint={briefResult.preDesignBlueprint}
          format={version.format || "Poster / Banner"}
          targetVideoDurationSeconds={version.targetVideoDurationSeconds}
          onTestDraft={(copy) => onTestDraft(
            copy,
            version.selectedPersonas,
            version.scoreDisplayMode,
          )}
          onCopy={copyRoundSummary}
          copied={copied}
        />
      )}
      {briefResult && <MaterialPreview material={material} previewUrl={previewUrl} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-navy">Audience perspectives</h3>
          <p className="mt-1 text-sm text-slate-500">{filteredEvaluations?.length || 0} selected persona cards</p>
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {evaluationResult && filteredEvaluations?.map((evaluation) => {
          const persona = personas.find((item) => item.id === evaluation.personaId);
          return persona ? <PersonaCard key={evaluation.personaId} persona={persona} evaluation={evaluation} mode="draft" /> : null;
        })}
        {orderedBriefGuidance?.map((guidance) => {
          const persona = personas.find((item) => item.id === guidance.personaId);
          return persona ? <BriefPersonaCard key={guidance.personaId} persona={persona} guidance={guidance} /> : null;
        })}
      </div>
    </article>
  );
}

function PreDesignBlueprintCard({
  blueprint,
  format,
  targetVideoDurationSeconds,
  onTestDraft,
  onCopy,
  copied,
}: {
  blueprint: PreDesignBlueprint;
  format: string;
  targetVideoDurationSeconds?: number;
  onTestDraft: (copy: string) => void;
  onCopy: () => void;
  copied: boolean;
}) {
  const [draftCopy, setDraftCopy] = useState(blueprint.readyToUseDraftCopy);
  const isVideo = /video|promo/i.test(format);
  const isMessage = /text|whatsapp|email/i.test(format);

  useEffect(() => {
    setDraftCopy(blueprint.readyToUseDraftCopy);
  }, [blueprint.readyToUseDraftCopy]);

  return (
    <section className="overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
      <header className="border-b border-blue-100 bg-blue-50/70 px-5 py-4">
        <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Ask Before Designing</p>
        <h3 className="mt-1 text-lg font-bold text-navy">Visual blueprint &amp; ready-to-use copy</h3>
        <p className="mt-1 text-sm text-slate-600">A structured layout for a human designer—not a generated poster image.</p>
      </header>
      <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-700">Persona must-haves</h4>
            <ul className="space-y-2">
              {blueprint.personaMustHaves.map((item, index) => (
                <li key={`${item}-${index}`} className="flex gap-2 text-sm leading-5 text-slate-700">
                  <Check size={15} className="mt-0.5 shrink-0 text-emerald-700" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-indigo-900">Visual / designer direction</h4>
            <p className="text-sm leading-6 text-slate-700">{blueprint.visualDesignerDirection}</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 sm:p-4">
          {isVideo && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-4 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wide text-blue-900">Target-length storyboard</h4>
                <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-800">
                  {blueprint.visualWireframeZones.length} beats{targetVideoDurationSeconds ? ` · ${formatDuration(targetVideoDurationSeconds)}` : ""}
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {blueprint.visualWireframeZones.map((zone, index) => (
                  <article key={`${zone.label}-${index}`} className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    <div className="flex aspect-video items-center justify-center bg-gradient-to-br from-blue-100 via-white to-slate-200">
                      <div className="w-3/4 space-y-2 rounded-md border border-blue-200 bg-white/90 p-3 shadow-sm">
                        <div className="h-2 w-1/3 rounded bg-crimson/80" />
                        <div className="h-2 w-full rounded bg-blue-900/70" />
                        <div className="h-2 w-4/5 rounded bg-slate-300" />
                      </div>
                    </div>
                    <div className="p-3">
                      <p className="text-xs font-bold leading-4 text-slate-800">{zone.label}</p>
                      <p className="mt-1 text-[11px] leading-4 text-slate-600">{zone.content}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
          {isMessage && (
            <div className="mx-auto max-w-lg rounded-2xl border border-slate-300 bg-white p-4 shadow-sm">
              <div className="mb-4 flex items-center gap-2 border-b border-slate-100 pb-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-900 text-xs font-bold text-white">T</div>
                <div>
                  <p className="text-xs font-bold text-slate-800">{/email/i.test(format) ? "Email preview" : /text/i.test(format) ? "Text preview" : "WhatsApp preview"}</p>
                  <p className="text-[10px] text-slate-500">Mobile-friendly message layout</p>
                </div>
              </div>
              <div className="space-y-3">
                {blueprint.visualWireframeZones.map((zone, index) => (
                  <div key={`${zone.label}-${index}`} className={`rounded-xl border p-3 ${index === 2 ? "border-blue-200 bg-blue-50" : index === 3 ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-blue-900">{zone.label}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-700">{zone.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!isVideo && !isMessage && (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-2">
            <svg
              viewBox="0 0 540 620"
              role="img"
              aria-labelledby="wireframe-title wireframe-description"
              className="mx-auto block h-auto min-w-[380px] max-w-full"
            >
              <title id="wireframe-title">Proportional communication layout wireframe</title>
              <desc id="wireframe-description">A poster layout with a top branding zone, spacious central visual, three-step information grid, and a governance footer, alongside a mobile preview.</desc>
              <rect x="12" y="12" width="342" height="596" rx="12" fill="#ffffff" stroke="#94a3b8" strokeWidth="2" />
              <rect x="24" y="24" width="318" height="90" rx="6" fill="#f1f5f9" stroke="#cbd5e1" />
              <circle cx="47" cy="50" r="13" fill="#1e3a8a" />
              <path d="M40 50h14M47 43v14" stroke="#fff" strokeWidth="2" />
              <rect x="69" y="42" width="170" height="8" rx="4" fill="#1e3a8a" />
              <rect x="69" y="58" width="222" height="6" rx="3" fill="#94a3b8" />
              <text x="34" y="98" fill="#475569" fontSize="10" fontWeight="700">TOP 15% · HEADER &amp; LOGO</text>

              <rect x="24" y="120" width="318" height="268" rx="6" fill="#eff6ff" stroke="#93c5fd" strokeDasharray="5 4" />
              <circle cx="142" cy="239" r="66" fill="#dbeafe" />
              <circle cx="142" cy="239" r="43" fill="#bfdbfe" />
              <path d="M91 292l32-39 25 25 22-29 34 43" fill="none" stroke="#1e3a8a" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="237" cy="180" r="17" fill="#fff" stroke="#60a5fa" strokeWidth="2" />
              <path d="M229 180h16M237 172v16" stroke="#2563eb" strokeWidth="2" />
              <text x="40" y="145" fill="#1e3a8a" fontSize="10" fontWeight="700">MIDDLE 45% · VISUAL FOCAL ZONE</text>
              <text x="100" y="326" fill="#475569" fontSize="10">Clean illustration · no heavy text</text>
              <path d="M262 177v55" stroke="#64748b" strokeWidth="1.5" strokeDasharray="3 3" />
              <text x="222" y="250" fill="#64748b" fontSize="9">negative</text>
              <text x="228" y="262" fill="#64748b" fontSize="9">space</text>

              <rect x="24" y="394" width="318" height="148" rx="6" fill="#ffffff" stroke="#cbd5e1" />
              <text x="37" y="415" fill="#1e3a8a" fontSize="10" fontWeight="700">BOTTOM 25% · 3-STEP INFO GRID</text>
              <rect x="35" y="428" width="94" height="94" rx="5" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="136" y="428" width="94" height="94" rx="5" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="237" y="428" width="94" height="94" rx="5" fill="#f8fafc" stroke="#cbd5e1" />
              <circle cx="53" cy="447" r="10" fill="#dbeafe" />
              <circle cx="154" cy="447" r="10" fill="#dbeafe" />
              <circle cx="255" cy="447" r="10" fill="#dbeafe" />
              <text x="50" y="451" fill="#1e3a8a" fontSize="10" fontWeight="700">1</text>
              <text x="151" y="451" fill="#1e3a8a" fontSize="10" fontWeight="700">2</text>
              <text x="252" y="451" fill="#1e3a8a" fontSize="10" fontWeight="700">3</text>
              <path d="M47 469h70M47 480h60M148 469h70M148 480h59M249 469h70M249 480h58" stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" />
              <rect x="24" y="548" width="318" height="48" rx="6" fill="#fff7ed" stroke="#fdba74" />
              <rect x="37" y="559" width="27" height="27" fill="#fff" stroke="#475569" />
              <path d="M41 563h7v7h-7zM53 563h7v7h-7zM41 575h7v7h-7zM52 575h2M57 579h3" fill="#334155" />
              <rect x="74" y="560" width="179" height="5" rx="2.5" fill="#64748b" />
              <rect x="74" y="571" width="244" height="5" rx="2.5" fill="#94a3b8" />
              <text x="75" y="589" fill="#92400e" fontSize="8" fontWeight="700">FOOTER 15% · QR / UAT / GOVERNANCE</text>

              <rect x="377" y="159" width="146" height="300" rx="22" fill="#0f172a" />
              <rect x="385" y="177" width="130" height="263" rx="14" fill="#ffffff" />
              <rect x="395" y="187" width="110" height="38" rx="5" fill="#f1f5f9" />
              <circle cx="406" cy="199" r="5" fill="#1e3a8a" />
              <rect x="416" y="196" width="73" height="4" rx="2" fill="#1e3a8a" />
              <rect x="416" y="204" width="60" height="3" rx="1.5" fill="#94a3b8" />
              <rect x="395" y="231" width="110" height="108" rx="5" fill="#eff6ff" />
              <circle cx="450" cy="275" r="27" fill="#bfdbfe" />
              <path d="M428 300l14-17 11 11 9-13 17 20" fill="none" stroke="#1e3a8a" strokeWidth="3" />
              <rect x="395" y="345" width="32" height="44" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="434" y="345" width="32" height="44" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="473" y="345" width="32" height="44" rx="4" fill="#f8fafc" stroke="#cbd5e1" />
              <rect x="395" y="397" width="110" height="33" rx="4" fill="#fff7ed" />
              <text x="392" y="479" fill="#475569" fontSize="10" fontWeight="700">MOBILE PREVIEW</text>
              <text x="392" y="496" fill="#64748b" fontSize="9">Clear focal point</text>
              <text x="392" y="509" fill="#64748b" fontSize="9">and readable steps</text>
            </svg>
          </div>
          )}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(isVideo
              ? blueprint.visualWireframeZones.map((zone) => [zone.label, zone.content])
              : isMessage
                ? [["Part 1", "Hook / Subject Line"], ["Part 2", "3-Bullet Key Info"], ["Part 3", "Mobile-Friendly CTA Link"], ["Part 4", "Governance/UAT Footer"]]
                : [
                  ["Top 15%", "Header & Logo"],
                  ["Middle 45%", "Clean Visual Focal Zone — No Heavy Text"],
                  ["Bottom 25%", "3-Step Info Grid"],
                  ["Footer 15%", "QR Code & UAT/Governance Strip"],
                ]).map(([position, note]) => (
              <p key={position} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-600">
                <span className="font-bold text-blue-900">{position}:</span> {note}
              </p>
            ))}
          </div>
          <details className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
            <summary className="cursor-pointer text-xs font-bold text-slate-700">Generated zone placement notes</summary>
            <div className="mt-3 space-y-2">
              {blueprint.visualWireframeZones.map((zone, index) => (
                <p key={`${zone.label}-${index}`} className="text-xs leading-5 text-slate-600">
                  <span className="font-semibold text-blue-900">{zone.label}:</span> {zone.content}
                </p>
              ))}
            </div>
          </details>
        </div>
      </div>

      <div className="border-t border-slate-100 px-5 py-4">
        <label htmlFor="ready-to-use-draft-copy" className="mb-2 block text-xs font-bold uppercase tracking-wide text-slate-700">Ready-to-use draft copy · editable</label>
        <textarea
          id="ready-to-use-draft-copy"
          value={draftCopy}
          onChange={(event) => setDraftCopy(event.target.value)}
          rows={8}
          className="w-full rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm leading-6 text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onTestDraft(draftCopy)}
            disabled={!draftCopy.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#B91C1C]"
          >
            <Gauge size={16} /> Test This Draft in Evaluate <ArrowRight size={15} />
          </button>
          <button
            type="button"
            onClick={onCopy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Clipboard size={16} />}
            {copied ? "Copied!" : "Copy Pre-Design Brief"}
          </button>
        </div>
      </div>
    </section>
  );
}

function ComparisonRoundPanel({
  version,
  onTestDraft,
  personas,
}: {
  version: EvaluationVersion;
  onTestDraft: (copy: string, selectedPersonas: PersonaId[], precision: ScoringPrecision) => void;
  personas: PersonaOption[];
}) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const mode: Mode = version.mode === "brief" ? "brief" : "draft";
  const orderedBriefGuidance = version.mode === "brief"
    ? version.fullResults.personaGuidance.slice().sort((left, right) =>
        personas.findIndex((persona) => persona.id === left.personaId) - personas.findIndex((persona) => persona.id === right.personaId),
      )
    : [];
  const material: Material = {
    name: version.fileName || version.materialTitle || (mode === "brief" ? `Pre-design brief · ${version.format || ""}` : "Pasted communication text"),
    mimeType: version.fileMimeType,
    file: file || undefined,
    fileBlob: version.fileBlob,
    text: mode === "draft" ? version.textContent : "",
    brief: mode === "brief" ? version.textContent : "",
    format: version.format,
  };

  useEffect(() => {
    if (!version.fileBlob || !version.fileName) {
      setFile(null);
      return;
    }
    setFile(new File([version.fileBlob], version.fileName, { type: version.fileMimeType || "application/octet-stream" }));
  }, [version.fileBlob, version.fileMimeType, version.fileName]);

  useEffect(() => {
    const kind = getFileKind(file || undefined);
    if (!file || (kind !== "image" && kind !== "video")) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-slate-900">v{version.versionNumber}</h3>
          <p className="text-xs text-slate-500">{formatHistoryTimestamp(version.timestamp)}</p>
        </div>
        {version.mode === "evaluate" && <span className="text-xl font-extrabold text-navy">{(deterministicRoundOverallScore(version) ?? 0).toFixed(1)}<span className="ml-1 text-xs font-semibold text-slate-500">/ 10</span></span>}
      </header>
      <MaterialPreview material={material} previewUrl={previewUrl} />
      {version.mode === "brief" ? (
        <>
          <PreDesignBlueprintCard
            blueprint={version.fullResults.preDesignBlueprint}
              format={version.format || "Poster / Banner"}
              targetVideoDurationSeconds={version.targetVideoDurationSeconds}
            onTestDraft={(copy) => onTestDraft(copy, version.selectedPersonas, version.scoreDisplayMode)}
            onCopy={() => {
              void navigator.clipboard.writeText(makePreDesignText(version.fullResults)).then(() => setCopied(true));
            }}
            copied={copied}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {orderedBriefGuidance.map((guidance) => {
              const persona = personas.find((item) => item.id === guidance.personaId);
              return persona ? <BriefPersonaCard key={persona.id} persona={persona} guidance={guidance} /> : null;
            })}
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <SummaryList title="Key strengths" items={version.fullResults.executiveSummary.strengths} tone="green" />
            <SummaryList title="Key issues" items={version.fullResults.executiveSummary.criticalBlockers} tone="red" />
          </div>
          <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-900">Recommended action</p>
            <p className="text-sm leading-5 text-slate-700">{version.fullResults.executiveSummary.recommendedAction}</p>
          </div>
        </>
      )}
    </section>
  );
}

export default function Home() {
  const [mode, setMode] = useState<Mode>("draft");
  const [personas, setPersonas] = useState<PersonaOption[]>([]);
  const [personaLoading, setPersonaLoading] = useState(true);
  const [personaLoadError, setPersonaLoadError] = useState("");
  const [draftInput, setDraftInput] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [documentSummary, setDocumentSummary] = useState<{ fileType: "PPTX Deck" | "DOCX Document"; count: number; countLabel: "slides" | "sections" } | null>(null);
  const [draftText, setDraftText] = useState("");
  const [brief, setBrief] = useState("");
  const [format, setFormat] = useState("Poster / Banner");
  const [targetVideoPreset, setTargetVideoPreset] = useState("30");
  const [customTargetSeconds, setCustomTargetSeconds] = useState("45");
  const [detectedDurationSeconds, setDetectedDurationSeconds] = useState<number | null>(null);
  const [focusTimeRange, setFocusTimeRange] = useState(false);
  const [rangeStart, setRangeStart] = useState("0:00");
  const [rangeEnd, setRangeEnd] = useState("0:00");
  const [scoringPrecision, setScoringPrecision] = useState<ScoringPrecision>("exact");
  const [selectedPersonas, setSelectedPersonas] = useState<PersonaId[]>([]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [material, setMaterial] = useState<Material>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [statusText, setStatusText] = useState("Preparing your evaluation");
  const [customApiKey, setCustomApiKey] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [keySaveMessage, setKeySaveMessage] = useState("");
  const [keySaveFailed, setKeySaveFailed] = useState(false);
  const [personaStudioOpen, setPersonaStudioOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [sessions, setSessions] = useState<(EvaluationSession & { creator?: CreatorIdentity })[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [authUser, setAuthUser] = useState<{ id: string; email?: string } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [adminView, setAdminView] = useState(false);
  const [localHistoryDetected, setLocalHistoryDetected] = useState(false);
  const [importingHistory, setImportingHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<"all" | "evaluations" | "briefs">("all");
  const [activeSession, setActiveSession] = useState<EvaluationSession | null>(null);
  const [sessionGroupingOverride, setSessionGroupingOverride] = useState<"auto" | "continue" | "new">("auto");
  const [activeRoundNumber, setActiveRoundNumber] = useState<number | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compareRoundNumbers, setCompareRoundNumbers] = useState<{ left: number | null; right: number | null }>({ left: null, right: null });
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [sessionTitleDraft, setSessionTitleDraft] = useState("");
  const [historyStorageWarning, setHistoryStorageWarning] = useState("");
  const [undoClearedSessions, setUndoClearedSessions] = useState<EvaluationSession[] | null>(null);
  const [personaPreset, setPersonaPreset] = useState("all");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionTitleInputRef = useRef<HTMLInputElement>(null);
  const clearUndoTimeoutRef = useRef<number | null>(null);
  const titleSaveInProgressRef = useRef(false);
  const cancelTitleBlurRef = useRef(false);
  const personaOptionsRef = useRef<PersonaOption[]>([]);

  const handlePersonaProfilesChange = useCallback((profiles: PersonaProfile[]) => {
    const options = personaOptions(profiles);
    const previousIds = new Set(personaOptionsRef.current.map((persona) => persona.id));
    const addedIds = options.filter((persona) => !previousIds.has(persona.id)).map((persona) => persona.id);
    const validIds = new Set(options.map((persona) => persona.id));
    const wasEmpty = personaOptionsRef.current.length === 0;
    personaOptionsRef.current = options;
    setPersonas(options);
    setSelectedPersonas((current) => {
      if (wasEmpty && current.length === 0) return options.map((persona) => persona.id);
      return [...new Set([...current.filter((id) => validIds.has(id)), ...addedIds])];
    });
    setPersonaLoading(false);
    setPersonaLoadError("");
  }, []);

  const refreshHistory = useCallback(async () => {
    if (!authUser) {
      setSessions([]);
      return;
    }
    try {
      const refreshedSessions = await listSupabaseSessions(adminView && profile?.role === "admin", authUser.id);
      setSessions(refreshedSessions);
      setHistoryStorageWarning("");
    } catch (reason) {
      console.error("Could not refresh evaluation sessions:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not load saved evaluation sessions.");
    }
  }, [adminView, authUser, profile?.role]);

  useEffect(() => {
    const savedKey = window.localStorage.getItem("tnb-gemini-api-key") || "";
    setCustomApiKey(savedKey);
    setKeyDraft(savedKey);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const user = data.session?.user ?? null;
      setAuthUser(user ? { id: user.id, email: user.email } : null);
      setProfile(user ? await getProfile(user.id).catch(() => null) : null);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (!active) return;
      const user = session?.user ?? null;
      setAuthUser(user ? { id: user.id, email: user.email } : null);
      setProfile(user ? await getProfile(user.id).catch(() => null) : null);
      setAuthLoading(false);
    });
    listEvaluationSessions().then((local) => setLocalHistoryDetected(local.length > 0)).catch(() => setLocalHistoryDetected(false));
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    if (renamingSessionId) sessionTitleInputRef.current?.focus();
  }, [renamingSessionId]);

  useEffect(() => () => {
    if (clearUndoTimeoutRef.current !== null) {
      window.clearTimeout(clearUndoTimeoutRef.current);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/personas", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok) {
          const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not load persona profiles.";
          throw new Error(detail);
        }
        handlePersonaProfilesChange(parsePersonaProfiles(data));
      })
      .catch((reason: unknown) => {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setPersonaLoadError(reason.message);
          setPersonaLoading(false);
        }
      });
    return () => controller.abort();
  }, [handlePersonaProfilesChange]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    try {
      const supabase = createClient();
      const result = authMode === "signin"
        ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
        : await supabase.auth.signUp({ email: authEmail, password: authPassword });
      if (result.error) throw result.error;
      if (authMode === "signup" && !result.data.session) {
        setAuthError("Account created. Check your email to confirm your account, then sign in.");
      }
    } catch (reason) {
      setAuthError(reason instanceof Error ? reason.message : "Authentication failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    await createClient().auth.signOut();
  }

  async function importLocalHistory() {
    setImportingHistory(true);
    setHistoryStorageWarning("");
    try {
      const localSessions = await listEvaluationSessions();
      await Promise.all(localSessions.map((session) => saveSupabaseSession(session)));
      setLocalHistoryDetected(false);
      await refreshHistory();
    } catch (reason) {
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not import local history.");
    } finally {
      setImportingHistory(false);
    }
  }

  function authHeaders(): Record<string, string> {
    return customApiKey ? { "x-custom-api-key": customApiKey } : {};
  }

  function beginSessionRename(session: EvaluationSession) {
    cancelTitleBlurRef.current = false;
    setSessionTitleDraft(session.title);
    setRenamingSessionId(session.id);
  }

  function cancelSessionRename() {
    cancelTitleBlurRef.current = true;
    setRenamingSessionId(null);
    setSessionTitleDraft("");
  }

  async function saveSessionTitle(session: EvaluationSession) {
    if (cancelTitleBlurRef.current) {
      cancelTitleBlurRef.current = false;
      return;
    }
    if (titleSaveInProgressRef.current) return;
    const title = sessionTitleDraft.trim();
    if (!title) {
      setHistoryStorageWarning("A session title cannot be empty.");
      return;
    }
    if (title === session.title) {
      cancelSessionRename();
      return;
    }

    titleSaveInProgressRef.current = true;
    try {
      await renameSupabaseSession(session.id, title);
      const updatedSession = { ...session, title, updatedAt: new Date().toISOString() };
      setSessions((current) => [updatedSession, ...current.filter((item) => item.id !== updatedSession.id)]
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)));
      setActiveSession((current) => current?.id === updatedSession.id ? updatedSession : current);
      setHistoryStorageWarning("");
      cancelSessionRename();
    } catch (reason) {
      console.error("Could not rename evaluation session:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not save the session title.");
    } finally {
      titleSaveInProgressRef.current = false;
    }
  }

  function handleSessionTitleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>, session: EvaluationSession) {
    if (event.key === "Enter") {
      event.preventDefault();
      void saveSessionTitle(session);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelSessionRename();
    }
  }

  function autoContinueCurrentSession() {
    if (!activeSession) return false;
    if (mode === "brief" || (mode === "draft" && draftInput === "text")) return true;
    if (mode !== "draft" || !file) return false;
    const latestVersion = activeSession.versions[activeSession.versions.length - 1];
    return Boolean(latestVersion.fileName && shareMaterialTopic(latestVersion.fileName, file.name));
  }

  const continueCurrentSession = sessionGroupingOverride === "continue" ||
    (sessionGroupingOverride === "auto" && autoContinueCurrentSession());

  async function persistEvaluationRound(currentMaterial: Material, fullResults: EvaluationResult | PreDesignResult) {
    const timestamp = new Date().toISOString();
    const materialType: MaterialType = mode === "brief"
      ? "brief"
      : draftInput === "text"
        ? "text"
        : getFileKind(file || undefined) === "image"
          ? "image"
          : getFileKind(file || undefined) === "video"
            ? "video"
            : "text";
    const textContent = mode === "brief" ? brief.trim() : draftInput === "text" ? draftText.trim() : "";
    const sourceTitle = mode === "brief"
      ? textContent
      : materialType === "text"
        ? textContent
        : file?.name || "Untitled material";
    const title = activeSession && continueCurrentSession
      ? activeSession.title
      : sourceTitle.replace(/\s+/g, " ").slice(0, materialType === "image" || materialType === "video" ? 120 : 40) || "Untitled evaluation";
    const versionBase = {
      versionNumber: activeSession && continueCurrentSession ? activeSession.versions.length + 1 : 1,
      timestamp,
      materialType,
      materialTitle: materialType === "text" ? title : undefined,
      format: mode === "brief" ? format : undefined,
      targetVideoDurationSeconds: mode === "brief" && /video|promo/i.test(format)
        ? getTargetVideoDurationSeconds()
        : undefined,
      detectedDurationSeconds: selectedFileKind === "video" ? detectedDurationSeconds ?? undefined : undefined,
      startTimeSeconds: selectedFileKind === "video" && focusTimeRange ? parseTimestamp(rangeStart) ?? undefined : undefined,
      endTimeSeconds: selectedFileKind === "video" && focusTimeRange ? parseTimestamp(rangeEnd) ?? undefined : undefined,
      fileName: file?.name,
      fileMimeType: file ? getFileMimeType(file) : undefined,
      fileBlob: file ? file.slice(0, file.size, file.type) : undefined,
      textContent,
      selectedPersonas: [...selectedPersonas],
      scoreDisplayMode: scoringPrecision,
    };
    let version: EvaluationVersion;
    if (mode === "brief") {
      if (!isPreDesignResult(fullResults)) throw new Error("The pre-design response did not contain a valid blueprint.");
      version = { ...versionBase, mode: "brief", fullResults };
    } else {
      if (!isEvaluationResult(fullResults)) throw new Error("The evaluation response did not contain valid persona results.");
      version = {
        ...versionBase,
        mode: "evaluate",
        overallScore: averageForPrecision(
          fullResults.evaluations.filter((evaluation) => selectedPersonas.includes(evaluation.personaId)),
          "exact",
        ),
        fullResults,
      };
    }
    const continuing = Boolean(activeSession && continueCurrentSession);
    const updatedSession: EvaluationSession = continuing && activeSession
      ? { ...activeSession, updatedAt: timestamp, versions: [...activeSession.versions, version] }
      : {
          id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          title,
          createdAt: timestamp,
          updatedAt: timestamp,
          versions: [version],
        };
    setActiveSession(updatedSession);
    setActiveRoundNumber(version.versionNumber);
    setCompareRoundNumbers({
      left: updatedSession.versions[0].versionNumber,
      right: version.versionNumber,
    });
    setCompareMode(false);
    setSessions((current) => [updatedSession, ...current.filter((session) => session.id !== updatedSession.id)]
      .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)));
    setSessionGroupingOverride("auto");
    setMaterial(currentMaterial);
    try {
      await saveSupabaseSession(updatedSession);
      setHistoryStorageWarning("");
      await refreshHistory();
    } catch (reason) {
      console.error("Could not save evaluation session:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "The result is available, but this session could not be saved in Supabase.");
    }
  }

  function restoreSession(session: EvaluationSession) {
    const matchingVersions = historyFilter === "briefs"
      ? session.versions.filter((item) => item.mode === "brief")
      : historyFilter === "evaluations"
        ? session.versions.filter((item) => item.mode === "evaluate")
        : session.versions;
    const version = matchingVersions[matchingVersions.length - 1];
    if (!version) return;
    const validIds = new Set(personas.map((persona) => persona.id));
    const restoredFile = version.fileBlob && version.fileName
      ? new File([version.fileBlob], version.fileName, { type: version.fileMimeType || "application/octet-stream" })
      : null;
    setActiveSession(session);
    setActiveRoundNumber(version.versionNumber);
    setCompareRoundNumbers({
      left: matchingVersions[0].versionNumber,
      right: version.versionNumber,
    });
    setCompareMode(false);
    setMode(version.mode === "brief" ? "brief" : "draft");
    setDraftInput(version.fileBlob && version.fileName ? "file" : version.materialType === "text" ? "text" : "file");
    setFile(restoredFile);
    setDraftText(version.mode === "evaluate" && version.materialType === "text" ? version.textContent : "");
    setBrief(version.mode === "brief" ? version.textContent : "");
    setFormat(version.format || "Poster / Banner");
    setDetectedDurationSeconds(version.detectedDurationSeconds ?? null);
    setRangeStart(version.startTimeSeconds !== undefined ? formatDuration(version.startTimeSeconds) : "0:00");
    setRangeEnd(
      version.endTimeSeconds !== undefined
        ? formatDuration(version.endTimeSeconds)
        : version.detectedDurationSeconds !== undefined
          ? formatDuration(version.detectedDurationSeconds)
          : "0:00",
    );
    setFocusTimeRange(version.startTimeSeconds !== undefined || version.endTimeSeconds !== undefined);
    setTargetVideoPreset(
      version.targetVideoDurationSeconds === 15 || version.targetVideoDurationSeconds === 30 ||
      version.targetVideoDurationSeconds === 60 || version.targetVideoDurationSeconds === 120 ||
      version.targetVideoDurationSeconds === 150
        ? String(version.targetVideoDurationSeconds)
        : "custom",
    );
    setCustomTargetSeconds(String(version.targetVideoDurationSeconds || 45));
    setSelectedPersonas(version.selectedPersonas.filter((id) => validIds.has(id)));
    setScoringPrecision(version.scoreDisplayMode);
    setMaterial({
      file: restoredFile || undefined,
      fileBlob: version.fileBlob,
      name: version.fileName || version.materialTitle || session.title,
      mimeType: version.fileMimeType,
      text: version.mode === "evaluate" ? version.textContent : "",
      brief: version.mode === "brief" ? version.textContent : "",
      format: version.format,
    });
    setError("");
    setStep(3);
    setHistoryOpen(false);
  }

  function startNewChat() {
    startOver();
    setActiveSession(null);
    setActiveRoundNumber(null);
    setCompareRoundNumbers({ left: null, right: null });
    setCompareMode(false);
    setSessionGroupingOverride("auto");
    setHistoryOpen(false);
  }

  async function removeSession(id: string) {
    try {
      await deleteSupabaseSession(id);
      setSessions((current) => current.filter((session) => session.id !== id));
      if (activeSession?.id === id) {
        setActiveSession(null);
        setActiveRoundNumber(null);
        setCompareRoundNumbers({ left: null, right: null });
        setCompareMode(false);
        startOver();
      }
      setHistoryStorageWarning("");
    } catch (reason) {
      console.error("Could not delete evaluation session:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not delete this session.");
    }
  }

  async function removeAllSessions() {
    if (!window.confirm("Clear all evaluation and brief history?")) return;
    const snapshot = sessions.map((session) => ({
      ...session,
      versions: [...session.versions],
    }));
    try {
      if (!authUser) throw new Error("Sign in before clearing history.");
      await clearSupabaseSessions(authUser.id);
      setUndoClearedSessions(snapshot);
      if (clearUndoTimeoutRef.current !== null) {
        window.clearTimeout(clearUndoTimeoutRef.current);
      }
      clearUndoTimeoutRef.current = window.setTimeout(() => {
        setUndoClearedSessions(null);
        clearUndoTimeoutRef.current = null;
      }, 10_000);
      setSessions([]);
      setActiveSession(null);
      setActiveRoundNumber(null);
      setCompareRoundNumbers({ left: null, right: null });
      setCompareMode(false);
      startOver();
      setHistoryStorageWarning("");
    } catch (reason) {
      console.error("Could not clear evaluation sessions:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not clear saved sessions.");
    }
  }

  async function undoClearSessions() {
    if (!undoClearedSessions) return;
    const snapshot = undoClearedSessions;
    try {
      await Promise.all(snapshot.map((session) => saveSupabaseSession(session)));
      if (clearUndoTimeoutRef.current !== null) {
        window.clearTimeout(clearUndoTimeoutRef.current);
        clearUndoTimeoutRef.current = null;
      }
      setUndoClearedSessions(null);
      await refreshHistory();
    } catch (reason) {
      console.error("Could not restore cleared evaluation sessions:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not restore cleared sessions.");
    }
  }

  async function updateRoundScoreMode(versionNumber: number, precision: ScoringPrecision) {
    if (!activeSession) return;
    const timestamp = new Date().toISOString();
    const updatedSession: EvaluationSession = {
      ...activeSession,
      updatedAt: timestamp,
      versions: activeSession.versions.map((version) =>
        version.versionNumber === versionNumber ? { ...version, scoreDisplayMode: precision } : version,
      ),
    };
    setActiveSession(updatedSession);
    setSessions((current) => [updatedSession, ...current.filter((session) => session.id !== updatedSession.id)]
      .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt)));
    try {
      await saveSupabaseSession(updatedSession);
    } catch (reason) {
      console.error("Could not update score display mode:", reason);
      setHistoryStorageWarning(reason instanceof Error ? reason.message : "Could not save the selected score display mode.");
    }
  }

  function resetMediaAndWorkspaceState() {
    setFile(null);
    setDocumentSummary(null);
    setDraftText("");
    setBrief("");
    setFormat("Poster / Banner");
    setTargetVideoPreset("30");
    setCustomTargetSeconds("45");
    setDetectedDurationSeconds(null);
    setFocusTimeRange(false);
    setRangeStart("0:00");
    setRangeEnd("0:00");
    setDraftInput("file");
  }

  function acceptFile(candidate: File) {
    const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
    if (!acceptedExtensions.has(extension)) {
      setError("Choose a PNG, JPG, WEBP, PDF, TXT, PPTX, DOCX, MP4, MOV or WEBM file.");
      return;
    }
    if (candidate.size === 0 || candidate.size > maxFileSize) {
      setError("The file must be non-empty and no larger than 2 GB.");
      return;
    }
    setError("");
    resetMediaAndWorkspaceState();
    setFile(candidate);
    setDocumentSummary(null);
    if (extension === "pptx" || extension === "docx") {
      const formData = new FormData();
      formData.set("file", candidate);
      void fetch("/api/document-preview", { method: "POST", body: formData, headers: authHeaders() })
        .then(async (response) => {
          const data: unknown = await response.json();
          if (!response.ok || !isRecord(data)) {
            throw new Error(isRecord(data) && typeof data.error === "string" ? data.error : "Could not extract this document.");
          }
          if (data.fileType === "PPTX Deck" && typeof data.slideCount === "number") {
            setDocumentSummary({ fileType: "PPTX Deck", count: data.slideCount, countLabel: "slides" });
          } else if (data.fileType === "DOCX Document" && typeof data.sectionCount === "number") {
            setDocumentSummary({ fileType: "DOCX Document", count: data.sectionCount, countLabel: "sections" });
          }
        })
        .catch((reason) => setError(reason instanceof Error ? reason.message : "Could not extract this document."));
    }
    if (candidate.type.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(candidate.name)) {
      const objectUrl = URL.createObjectURL(candidate);
      const video = document.createElement("video");
      video.preload = "metadata";
      let detected = false;
      const detectionTimeout = window.setTimeout(() => {
        if (detected) return;
        detected = true;
        setDetectedDurationSeconds(null);
        setError("Could not detect this video's runtime within 12 seconds. Try a supported MP4, MOV or WEBM file.");
        URL.revokeObjectURL(objectUrl);
        video.removeAttribute("src");
      }, 12_000);
      video.onloadedmetadata = () => {
        if (detected) return;
        detected = true;
        window.clearTimeout(detectionTimeout);
        const duration = Number.isFinite(video.duration) ? Math.max(0, video.duration) : null;
        setDetectedDurationSeconds(duration);
        if (duration !== null) setRangeEnd(formatDuration(duration));
        URL.revokeObjectURL(objectUrl);
      };
      video.onerror = () => {
        if (detected) return;
        detected = true;
        window.clearTimeout(detectionTimeout);
        setDetectedDurationSeconds(null);
        setError("Could not read this video's metadata. Check the codec or try an MP4, MOV or WEBM file.");
        URL.revokeObjectURL(objectUrl);
      };
      video.src = objectUrl;
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const candidate = event.target.files?.[0];
    if (candidate) acceptFile(candidate);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const candidate = event.dataTransfer.files[0];
    if (candidate) acceptFile(candidate);
  }

  function uploadWithProgress(uploadUrl: string, selectedFile: File) {
    return new Promise<{ fileName: string; fileUri?: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("Content-Length", String(selectedFile.size));
      xhr.setRequestHeader("X-Goog-Upload-Offset", "0");
      xhr.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
      xhr.setRequestHeader("Content-Type", getFileMimeType(selectedFile));
      xhr.timeout = 30 * 60 * 1000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round((event.loaded / event.total) * 100);
          setUploadProgress(Math.min(70, percent));
          setStatusText(`Uploading ${getFileKind(selectedFile)}: ${percent}%...`);
        }
      };
      xhr.onerror = () => reject(new Error("Browser upload fallback failed: network or CORS error while reaching the AI service."));
      xhr.ontimeout = () => reject(new Error("Browser upload fallback timed out after 30 minutes."));
      xhr.onabort = () => reject(new Error("Browser upload fallback was interrupted."));
      xhr.onload = () => {
        if (xhr.status < 200 || xhr.status >= 300) {
          let detail = xhr.responseText.trim();
          try {
            const body: unknown = JSON.parse(detail);
            if (isRecord(body) && isRecord(body.error) && typeof body.error.message === "string") {
              detail = body.error.message;
            } else if (isRecord(body) && typeof body.error === "string") {
              detail = body.error;
            }
          } catch {
            detail = detail.replace(/\s+/g, " ").slice(0, 400);
          }
          reject(new Error(sanitizeUserMessage(`AI service resumable upload returned HTTP ${xhr.status}${detail ? `: ${detail}` : "."}`)));
          return;
        }
        try {
          const response: unknown = JSON.parse(xhr.responseText);
          if (!isRecord(response)) throw new Error("The AI service returned an invalid upload response.");
          const file = isRecord(response.file) ? response.file : undefined;
          const fileName = file && typeof file.name === "string"
            ? file.name
            : typeof response.name === "string"
              ? response.name
              : undefined;
          const fileUri = file && typeof file.uri === "string"
            ? file.uri
            : typeof response.uri === "string"
              ? response.uri
              : undefined;
          if (!fileName) throw new Error("The AI service did not return a file name.");
          resolve({ fileName, fileUri });
        } catch (reason) {
          reject(reason instanceof Error ? new Error(sanitizeUserMessage(reason.message)) : new Error("The AI service returned an invalid upload response."));
        }
      };
      xhr.send(selectedFile);
    });
  }

  async function uploadViaResumable(selectedFile: File) {
    setStatusText("Starting direct Gemini resumable upload...");
    const sessionResponse = await fetchWithTimeout(
      "/api/upload/session",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: getFileMimeType(selectedFile),
          fileSize: selectedFile.size,
          apiKey: customApiKey || undefined,
        }),
      },
      30_000,
      "The Gemini upload-session request timed out. Please try again.",
    );
    if (!sessionResponse.ok) {
      throw new Error(await responseErrorMessage(sessionResponse, "Could not initialize the AI service upload session"));
    }
    const session: unknown = await sessionResponse.json();
    if (!isRecord(session) || typeof session.uploadUrl !== "string") {
      throw new Error("The upload-session route returned an invalid response.");
    }
    setStatusText("Uploading through resumable fallback");
    setStatusText(`Uploading ${getFileKind(selectedFile)}: 0%...`);
    const uploadedFile = await uploadWithProgress(session.uploadUrl, selectedFile);
    const fileName = uploadedFile.fileName;
    setUploadProgress(72);
    setStatusText(getFileKind(selectedFile) === "video"
      ? "Processing video with Gemini AI..."
      : "Processing file with Gemini AI...");

    for (let attempt = 0; attempt < 60; attempt += 1) {
      const statusResponse = await fetchWithTimeout(
        "/api/upload/status",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ fileNameResource: fileName, apiKey: customApiKey || undefined }),
        },
        300_000,
        "The uploaded-file status check timed out. Please retry with a smaller file.",
      );
      if (!statusResponse.ok) {
        throw new Error(await responseErrorMessage(statusResponse, "Could not check the uploaded file"));
      }
      const status: unknown = await statusResponse.json();
      if (!isRecord(status)) throw new Error("The file-status route returned an invalid response.");
      if (status.state === "ACTIVE" && typeof status.fileUri === "string") {
        setUploadProgress(80);
        return {
          fileName,
          fileUri: status.fileUri,
          mimeType: typeof status.mimeType === "string" ? status.mimeType : getFileMimeType(selectedFile),
        };
      }
      if (status.state === "FAILED") {
        throw new Error(typeof status.error === "string" ? sanitizeUserMessage(status.error) : "The AI service could not process this file. Check its codec and format.");
      }
      await new Promise((resolve) => window.setTimeout(resolve, 3000));
    }
    throw new Error("File processing took too long. Please try again with a smaller file.");
  }

  function uploadFallbackAdvice(selectedFile: File) {
    if (selectedFile.size > maxFileSize) {
      return "The file exceeds the 2 GB Gemini upload limit.";
    }
    return "Check the API key, network connection, file format and codec.";
  }

  async function uploadLargeFile(selectedFile: File) {
    try {
      return await uploadViaResumable(selectedFile);
    } catch (reason) {
      const fallbackError = reason instanceof Error ? reason.message : "Unknown resumable upload error.";
      throw new Error(`Direct Gemini resumable upload failed: ${fallbackError} ${uploadFallbackAdvice(selectedFile)}`);
    }
  }

  async function startEvaluation() {
    setError("");
    if (mode === "brief" && brief.trim().length < 5) {
      setError("Describe your planned material in 1–2 sentences before continuing.");
      return;
    }
    if (mode === "draft" && draftInput === "file" && !file) {
      setError("Choose a draft file to evaluate.");
      return;
    }
    if (mode === "draft" && draftInput === "text" && !draftText.trim()) {
      setError("Paste the announcement, WhatsApp or email text to evaluate.");
      return;
    }
    if (personas.length === 0 || selectedPersonas.length === 0) {
      setError("Select at least one persona card to display.");
      return;
    }

    setHistoryOpen(false);
    setBusy(true);
    setStep(2);
    setUploadProgress(0);
    setStatusText("Preparing your evaluation");
    try {
      let payload: RequestInit;
      let currentMaterial: Material;

      if (mode === "brief") {
        const targetVideoDurationSeconds = /video|promo/i.test(format) ? getTargetVideoDurationSeconds() : undefined;
        currentMaterial = { brief: brief.trim(), format, targetVideoDurationSeconds };
        payload = {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            mode,
            brief: brief.trim(),
            format,
            targetVideoDurationSeconds,
            selectedPersonaIds: selectedPersonas,
            scoringPrecision: "exact",
          }),
        };
        setUploadProgress(16);
      } else if (draftInput === "text") {
        currentMaterial = { text: draftText.trim() };
        const startTimeSeconds = focusTimeRange && detectedDurationSeconds !== null ? parseTimestamp(rangeStart) : undefined;
        const endTimeSeconds = focusTimeRange && detectedDurationSeconds !== null ? parseTimestamp(rangeEnd) : undefined;
        payload = {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            mode,
            text: draftText.trim(),
            scoringPrecision: "exact",
            selectedPersonaIds: selectedPersonas,
            ...(detectedDurationSeconds !== null ? { detectedDurationSeconds } : {}),
            ...(startTimeSeconds !== undefined ? { startTimeSeconds } : {}),
            ...(endTimeSeconds !== undefined ? { endTimeSeconds } : {}),
          }),
        };
        setUploadProgress(16);
      } else if (file && ["text", "pptx", "docx"].includes(getFileKind(file))) {
        currentMaterial = { file, name: file.name, mimeType: getFileMimeType(file) };
        const formData = new FormData();
        formData.set("mode", "draft");
        formData.set("file", file);
        formData.set("text", "");
        formData.set("scoringPrecision", "exact");
        formData.set("selectedPersonaIds", JSON.stringify(selectedPersonas));
        if (selectedFileKind === "video" && detectedDurationSeconds !== null) {
          formData.set("detectedDurationSeconds", String(detectedDurationSeconds));
          if (focusTimeRange) {
            const startTimeSeconds = parseTimestamp(rangeStart);
            const endTimeSeconds = parseTimestamp(rangeEnd);
            if (startTimeSeconds !== undefined) formData.set("startTimeSeconds", String(startTimeSeconds));
            if (endTimeSeconds !== undefined) formData.set("endTimeSeconds", String(endTimeSeconds));
          }
        }
        payload = { method: "POST", headers: authHeaders(), body: formData };
        setUploadProgress(16);
      } else if (file) {
        currentMaterial = { file, name: file.name, mimeType: getFileMimeType(file) };
        const uploaded = await uploadLargeFile(file);
        payload = {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            mode: "draft",
            fileName: uploaded.fileName,
            fileUri: uploaded.fileUri,
            mimeType: uploaded.mimeType,
            scoringPrecision: "exact",
            selectedPersonaIds: selectedPersonas,
            detectedDurationSeconds: selectedFileKind === "video" ? detectedDurationSeconds : undefined,
            startTimeSeconds: selectedFileKind === "video" && focusTimeRange ? parseTimestamp(rangeStart) : undefined,
            endTimeSeconds: selectedFileKind === "video" && focusTimeRange ? parseTimestamp(rangeEnd) : undefined,
          }),
        };
      } else {
        throw new Error("Select a file or switch to pasted text.");
      }

      setMaterial(currentMaterial);
      setStatusText("Running one combined persona evaluation");
      setUploadProgress((current) => Math.max(current, 84));
      const response = await fetchWithTimeout(
        "/api/evaluate",
        payload,
        60_000,
        "The AI evaluation request timed out. Try again or use a smaller file.",
      );
      const data: unknown = await response.json();
      if (!response.ok) {
        const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Evaluation failed. Please try again.";
        throw new Error(detail);
      }
      let parsedResult: EvaluationResult | PreDesignResult;
      if (mode === "brief") {
        if (!isPreDesignResult(data)) throw new Error("The pre-design service returned an invalid blueprint.");
        parsedResult = data;
      } else {
        if (!isEvaluationResult(data)) throw new Error("The evaluation service returned an invalid result.");
        parsedResult = data;
      }
      await persistEvaluationRound(currentMaterial, parsedResult);
      setUploadProgress(100);
      setStep(3);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Something went wrong during evaluation.";
      setError(sanitizeUserMessage(message));
      if (isApiKeyError(message)) {
        setKeyDraft(customApiKey);
        setKeySaveMessage("");
        setSettingsOpen(true);
      }
      setStep(1);
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setStep(1);
    setMaterial({});
    setError("");
    setUploadProgress(0);
    resetMediaAndWorkspaceState();
    setMode("draft");
    setHistoryStorageWarning("");
  }

  function testBlueprintDraft(copy: string, personaIds: PersonaId[], precision: ScoringPrecision) {
    resetMediaAndWorkspaceState();
    setMode("draft");
    setDraftInput("text");
    setFile(null);
    setDraftText(copy);
    setSelectedPersonas(personaIds);
    setScoringPrecision(precision);
    setSessionGroupingOverride(activeSession ? "continue" : "auto");
    setMaterial({});
    setError("");
    setStep(1);
    setHistoryOpen(false);
  }

  function saveApiKey() {
    const cleaned = keyDraft.trim();
    if (!cleaned) {
      setKeySaveFailed(true);
      setKeySaveMessage("Enter your API key, or choose Remove saved key.");
      return;
    }

    try {
      window.localStorage.setItem("tnb-gemini-api-key", cleaned);
      setCustomApiKey(cleaned);
      setKeySaveFailed(false);
      setKeySaveMessage("API key saved in this browser. You can now use it for evaluations.");
    } catch {
      setKeySaveFailed(true);
      setKeySaveMessage("Could not save the key in this browser. Check your browser storage settings.");
    }
  }

  function removeSavedApiKey() {
    try {
      window.localStorage.removeItem("tnb-gemini-api-key");
      setCustomApiKey("");
      setKeyDraft("");
      setKeySaveFailed(false);
      setKeySaveMessage("Saved API key removed.");
    } catch {
      setKeySaveFailed(true);
      setKeySaveMessage("Could not remove the saved key. Check your browser storage settings.");
    }
  }

  function openSettings() {
    setKeyDraft(customApiKey);
    setShowApiKey(false);
    setKeySaveMessage("");
    setSettingsOpen(true);
  }

  function togglePersona(id: PersonaId) {
    setPersonaPreset("custom");
    setSelectedPersonas((current) =>
      current.includes(id) ? current.filter((personaId) => personaId !== id) : [...current, id],
    );
  }

  function selectPersonaPreset(preset: string) {
    setPersonaPreset(preset);
    if (preset === "all") {
      setSelectedPersonas(personas.map((persona) => persona.id));
      return;
    }
    setSelectedPersonas(personas.filter((persona) => persona.category === preset).map((persona) => persona.id));
  }

  function getTargetVideoDurationSeconds() {
    if (targetVideoPreset === "custom") {
      const parsed = Number(customTargetSeconds);
      return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 30;
    }
    const presetDuration = Number(targetVideoPreset);
    return Number.isFinite(presetDuration) ? presetDuration : 30;
  }

  const activePersonaCategories = sortPersonaCategories(personas.flatMap((persona) => persona.category ? [persona.category] : []));
  const selectedFileKind = getFileKind(file || undefined);
  const filteredSessions = sessions.filter((session) => {
    if (historyFilter === "all") return true;
    return session.versions.some((version) =>
      historyFilter === "briefs" ? version.mode === "brief" : version.mode === "evaluate",
    );
  });
  const visibleRounds = useMemo(
    () => activeSession
      ? activeSession.versions.filter((version) =>
          historyFilter === "all"
            ? true
            : historyFilter === "briefs"
              ? version.mode === "brief"
              : version.mode === "evaluate",
        )
      : [],
    [activeSession, historyFilter],
  );
  const currentRound = visibleRounds.find((version) => version.versionNumber === activeRoundNumber) || visibleRounds[visibleRounds.length - 1];
  const currentRoundIndex = currentRound ? visibleRounds.indexOf(currentRound) : -1;
  const previousRound = currentRoundIndex > 0 ? visibleRounds[currentRoundIndex - 1] : undefined;
  const compareLeftRound = visibleRounds.find((version) => version.versionNumber === compareRoundNumbers.left) || visibleRounds[0];
  const compareRightRound = visibleRounds.find((version) => version.versionNumber === compareRoundNumbers.right) || visibleRounds[visibleRounds.length - 1];
  const canCompareScores = compareLeftRound?.mode === "evaluate" && compareRightRound?.mode === "evaluate";
  const comparedPersonas = compareLeftRound && compareRightRound
    ? personas.filter((persona) =>
        compareLeftRound.selectedPersonas.includes(persona.id) || compareRightRound.selectedPersonas.includes(persona.id),
      )
    : [];

  useEffect(() => {
    if (!activeSession || visibleRounds.length === 0) return;
    const newestVisible = visibleRounds[visibleRounds.length - 1];
    if (!visibleRounds.some((version) => version.versionNumber === activeRoundNumber)) {
      setActiveRoundNumber(newestVisible.versionNumber);
    }
    setCompareRoundNumbers((current) => {
      const left = visibleRounds.some((version) => version.versionNumber === current.left)
        ? current.left
        : visibleRounds[0].versionNumber;
      const right = visibleRounds.some((version) => version.versionNumber === current.right)
        ? current.right
        : newestVisible.versionNumber;
      if (current.left === left && current.right === right) return current;
      return { left, right };
    });
  }, [historyFilter, activeSession, activeRoundNumber, visibleRounds]);

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <LoaderCircle className="animate-spin text-navy" size={28} />
      </main>
    );
  }

  if (!authUser) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-10">
        <section className="w-full max-w-md rounded-2xl border-t-4 border-crimson border-x border-b border-slate-200 bg-white p-7 shadow-xl">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-crimson">TNB</p>
            <h1 className="mt-2 text-2xl font-bold text-navy">GenAI Persona Evaluator</h1>
            <p className="mt-2 text-sm text-slate-500">Sign in to access your workspace and synced evaluation history.</p>
          </div>
          <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            {(["signin", "signup"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => { setAuthMode(mode); setAuthError(""); }}
                className={`rounded-md px-3 py-2 text-sm font-semibold ${authMode === mode ? "bg-white text-navy shadow-sm" : "text-slate-500"}`}
              >
                {mode === "signin" ? "Sign In" : "Sign Up"}
              </button>
            ))}
          </div>
          <form onSubmit={submitAuth} className="space-y-4">
            <label className="block text-sm font-semibold text-slate-700">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Password
              <input
                type="password"
                required
                minLength={6}
                autoComplete={authMode === "signin" ? "current-password" : "new-password"}
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            {authError && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{authError}</p>}
            <button type="submit" disabled={authBusy} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-crimson px-4 py-3 text-sm font-bold text-white hover:bg-[#B91C1C] disabled:opacity-60">
              {authBusy && <LoaderCircle size={16} className="animate-spin" />}
              {authMode === "signin" ? "Sign In" : "Create Account"}
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-30 border-t-4 border-crimson border-b-2 border-blue-900/20 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-white">
              <Sparkles size={20} className="text-crimson" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-navy sm:text-base">TNB GenAI Persona Evaluator</p>
              <p className="hidden text-xs text-slate-500 sm:block">Communications review, from your selected perspectives</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen((open) => !open)}
              disabled={busy}
              aria-expanded={historyOpen}
              aria-controls="evaluation-history-sidebar"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <History size={16} />
              <span className="hidden sm:inline">History</span>
            </button>
            <button
              type="button"
              onClick={() => setPersonaStudioOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <SlidersHorizontal size={15} />
              <span className="hidden sm:inline">Tune Personas</span>
              <span className="sm:hidden">Tune</span>
            </button>
            <button
              type="button"
              onClick={openSettings}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <LockKeyhole size={15} />
              <span>API Key</span>
              {customApiKey && <span className="h-2 w-2 rounded-full bg-emerald-500" aria-label="Custom key saved" />}
            </button>
            <div className="hidden items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 md:flex">
              <div className="min-w-0">
                <p className="max-w-36 truncate text-xs font-semibold text-slate-700">{authUser.email}</p>
                <p className="text-[10px] font-bold uppercase tracking-wide text-blue-800">{profile?.role ?? "user"}</p>
              </div>
              <button type="button" onClick={() => void signOut()} className="rounded-md px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>

      {historyOpen && (
        <>
          <button type="button" aria-label="Close history sidebar" onClick={() => setHistoryOpen(false)} className="fixed inset-x-0 bottom-0 top-[76px] z-30 bg-slate-950/30 lg:hidden" />
          <aside id="evaluation-history-sidebar" className="fixed bottom-0 left-0 top-[76px] z-40 flex w-[calc(100vw-24px)] max-w-[320px] flex-col border-r border-slate-200 bg-white shadow-xl lg:z-20 lg:shadow-md">
            <div className="flex items-center justify-between border-b border-slate-100 p-4">
              <h2 className="font-bold text-slate-900">Evaluation history</h2>
              <button type="button" onClick={() => setHistoryOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Close history">
                <PanelLeftClose size={17} />
              </button>
            </div>
            <div className="flex gap-2 border-b border-slate-100 p-3">
              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-crimson px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#B91C1C]"
              >
                <Plus size={16} /> New Chat
              </button>
              <button
                type="button"
                onClick={removeAllSessions}
                disabled={!sessions.length}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Clear All
              </button>
            </div>
            {(profile?.role === "admin" || localHistoryDetected) && (
              <div className="space-y-2 border-b border-slate-100 p-3">
                {profile?.role === "admin" && (
                  <label className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                    <span>Admin View</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={adminView}
                      onClick={() => setAdminView((current) => !current)}
                      className={`relative h-5 w-9 rounded-full transition ${adminView ? "bg-crimson" : "bg-slate-300"}`}
                    >
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition ${adminView ? "left-[18px]" : "left-0.5"}`} />
                    </button>
                  </label>
                )}
                {localHistoryDetected && (
                  <button
                    type="button"
                    onClick={() => void importLocalHistory()}
                    disabled={importingHistory}
                    className="w-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900 hover:bg-blue-100 disabled:opacity-60"
                  >
                    {importingHistory ? "Importing..." : "Import Local History"}
                  </button>
                )}
              </div>
            )}
            <div className="flex gap-1 border-b border-slate-100 px-3 py-2" role="group" aria-label="Filter evaluation history">
              {([
                ["all", "All"],
                ["evaluations", "Evaluations"],
                ["briefs", "Briefs"],
              ] as const).map(([filter, label]) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setHistoryFilter(filter)}
                  aria-pressed={historyFilter === filter}
                  className={`flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${historyFilter === filter ? "bg-blue-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
              {filteredSessions.length ? filteredSessions.map((session) => {
                const matchingVersions = historyFilter === "briefs"
                  ? session.versions.filter((version) => version.mode === "brief")
                  : historyFilter === "evaluations"
                    ? session.versions.filter((version) => version.mode === "evaluate")
                    : session.versions;
                const scoredVersions = matchingVersions.filter((version) => version.mode === "evaluate");
                const latestMode = historyFilter === "briefs" ? "brief" : historyFilter === "evaluations" ? "evaluate" : matchingVersions[matchingVersions.length - 1]?.mode;
                const briefOnly = latestMode === "brief";
                const deterministicFirstScore = scoredVersions[0]?.mode === "evaluate" ? deterministicRoundOverallScore(scoredVersions[0]) : undefined;
                const deterministicLatestScore = scoredVersions[scoredVersions.length - 1]?.mode === "evaluate"
                  ? deterministicRoundOverallScore(scoredVersions[scoredVersions.length - 1])
                  : undefined;
                return (
                  <div key={session.id} className={`group flex items-start gap-1 rounded-xl ${activeSession?.id === session.id ? "bg-blue-50 ring-1 ring-blue-100" : "hover:bg-slate-50"}`}>
                    <div className="min-w-0 flex-1">
                      {renamingSessionId === session.id ? (
                        <div className="p-3">
                          <input
                            ref={sessionTitleInputRef}
                            value={sessionTitleDraft}
                            onChange={(event) => setSessionTitleDraft(event.target.value)}
                            onKeyDown={(event) => handleSessionTitleKeyDown(event, session)}
                            onBlur={() => { void saveSessionTitle(session); }}
                            aria-label="Rename session"
                            className="w-full rounded-lg border border-blue-300 px-2.5 py-2 text-sm font-semibold text-slate-800 outline-none ring-2 ring-blue-100"
                          />
                          <p className="mt-1 text-[10px] text-slate-400">Enter to save · Esc to cancel</p>
                        </div>
                      ) : (
                        <button type="button" onClick={() => restoreSession(session)} className="block min-w-0 w-full p-3 text-left">
                          <span className={`mb-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${latestMode === "brief" ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-700"}`}>
                            {latestMode === "brief" ? "Brief" : "Draft evaluation"}
                          </span>
                          <span className="block truncate text-sm font-semibold text-slate-800">{session.title}</span>
                          {adminView && session.creator && (
                            <span className="mt-1 block truncate text-[11px] font-semibold text-blue-800">
                              {session.creator.name || session.creator.email || "Team member"}
                            </span>
                          )}
                          <span className="mt-1 block text-xs text-slate-500">{matchingVersions.length} {matchingVersions.length === 1 ? "round" : "rounds"}</span>
                          {!briefOnly && deterministicFirstScore !== undefined && deterministicLatestScore !== undefined && (
                            <span className="mt-1 inline-flex rounded-full bg-white px-2 py-1 text-xs font-bold text-blue-900 ring-1 ring-blue-100">
                              {deterministicFirstScore.toFixed(1)}{scoredVersions.length > 1 ? ` → ${deterministicLatestScore.toFixed(1)}` : ""}
                            </span>
                          )}
                          <span className="mt-1 block truncate text-[11px] text-slate-400">{formatHistoryTimestamp(session.updatedAt)}</span>
                        </button>
                      )}
                    </div>
                    <div className="mr-1 mt-2 flex shrink-0 flex-col">
                      <button
                        type="button"
                        onClick={() => beginSessionRename(session)}
                        aria-label={`Rename ${session.title} session`}
                        title="Rename session"
                        className="rounded-md p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-800"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeSession(session.id)}
                        aria-label={`Delete ${session.title} session`}
                        className="rounded-md p-2 text-slate-400 opacity-100 hover:bg-rose-50 hover:text-rose-700 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              }) : (
                <p className="px-3 py-8 text-center text-sm text-slate-500">
                  {historyFilter === "briefs"
                    ? "No briefs yet"
                    : historyFilter === "evaluations"
                      ? "No evaluations yet"
                      : "Completed evaluation sessions will appear here."}
                </p>
              )}
            </div>
            <p className="border-t border-slate-100 px-4 py-3 text-[11px] leading-4 text-slate-400">Sessions and rounds are synced securely with Supabase.</p>
            {historyStorageWarning && <p role="status" className="px-4 pb-3 text-xs text-rose-700">{historyStorageWarning}</p>}
          </aside>
        </>
      )}

      <div className={`mx-auto max-w-[1440px] px-5 pb-16 pt-8 lg:px-8 lg:pt-10 ${historyOpen ? "lg:pl-72" : ""}`}>
        {step === 1 && (
          <>
            <div className="mx-auto mb-8 max-w-3xl text-center">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900">
                <ShieldCheck size={14} /> TNB communications quality check
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">Make every message land.</h1>
              <p className="mx-auto mt-3 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                Review a finished draft or get a practical audience brief before design begins.
              </p>
            </div>
            <StepIndicator step={step} />

            <section className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
              <div className="mb-7 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => { resetMediaAndWorkspaceState(); setMode("draft"); setError(""); }}
                  className={`rounded-lg px-3 py-3 text-sm font-bold transition ${mode === "draft" ? "bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"}`}
                >
                  <span className="block">Evaluate Finished Draft</span>
                  <span className="mt-1 block text-xs font-normal opacity-75">Score &amp; Fix</span>
                </button>
                <button
                  type="button"
                  onClick={() => { resetMediaAndWorkspaceState(); setMode("brief"); setError(""); }}
                  className={`rounded-lg px-3 py-3 text-sm font-bold transition ${mode === "brief" ? "bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"}`}
                >
                  <span className="block">Ask Before Designing</span>
                  <span className="mt-1 block text-xs font-normal opacity-75">Pre-Design Brief</span>
                </button>
              </div>

              {mode === "draft" ? (
                <div>
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-bold text-slate-900">Your communication material</h2>
                      <p className="mt-1 text-sm text-slate-500">Upload a visual or paste the message itself.</p>
                    </div>
                    <div className="flex rounded-lg bg-slate-100 p-1">
                      <button
                        type="button"
                        onClick={() => { setDraftInput("file"); setError(""); }}
                        className={`rounded-md px-3 py-1.5 text-xs transition ${draftInput === "file" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        Upload file
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDraftInput("text"); setError(""); }}
                        className={`rounded-md px-3 py-1.5 text-xs transition ${draftInput === "text" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                      >
                        Paste text
                      </button>
                    </div>
                  </div>

                  {draftInput === "file" ? (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.pptx,.docx,.mp4,.mov,.webm,image/png,image/jpeg,image/webp,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.wordprocessingml.document,video/mp4,video/quicktime,video/webm"
                        className="sr-only"
                        onChange={onFileChange}
                      />
                      <div
                        onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
                        onDragOver={(event) => event.preventDefault()}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={onDrop}
                        className={`flex min-h-64 flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-8 text-center transition ${isDragging ? "border-blue-700 bg-blue-50" : "border-slate-300 bg-slate-50/60"}`}
                      >
                        {file ? (
                          <>
                            <FileBadge kind={selectedFileKind} />
                            <p className="mt-4 max-w-full truncate font-semibold text-slate-800">{file.name}</p>
                            <p className="mt-1 text-sm text-slate-500">{formatBytes(file.size)} · {file.type || "Unknown type"}</p>
                            {documentSummary && (
                              <div className="mt-3 flex items-center gap-2 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-900">
                                <span>{documentSummary.fileType}</span>
                                <span aria-hidden="true">·</span>
                                <span>{documentSummary.count} {documentSummary.countLabel}</span>
                              </div>
                            )}
                            {selectedFileKind === "video" && (
                              <div className="mt-3 w-full max-w-md rounded-xl border border-blue-100 bg-white p-4 text-left">
                                <p className="text-xs font-semibold text-slate-700">
                                  {detectedDurationSeconds === null ? "Detecting video runtime…" : `Detected runtime: ${formatDuration(detectedDurationSeconds)} (${Math.floor(detectedDurationSeconds)} seconds)`}
                                </p>
                                <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-700">
                                  <input type="checkbox" checked={focusTimeRange} onChange={(event) => setFocusTimeRange(event.target.checked)} className="h-4 w-4 accent-[#1E3A8A]" />
                                  Focus on a specific time range
                                </label>
                                {focusTimeRange && (
                                  <div className="mt-3 grid grid-cols-2 gap-3">
                                    <label className="text-xs font-semibold text-slate-700">Start
                                      <input value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} placeholder="0:00" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                    </label>
                                    <label className="text-xs font-semibold text-slate-700">End
                                      <input value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} placeholder={detectedDurationSeconds === null ? "0:00" : formatDuration(detectedDurationSeconds)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                                    </label>
                                  </div>
                                )}
                              </div>
                            )}
                            <div className="mt-5 flex gap-2">
                              <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Replace file</button>
                              <button type="button" onClick={resetMediaAndWorkspaceState} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-white">Remove</button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="mb-4 rounded-2xl bg-blue-100 p-4 text-blue-900"><Upload size={24} /></div>
                            <p className="font-semibold text-slate-800">Drag a file here, or <button type="button" onClick={() => fileInputRef.current?.click()} className="text-blue-800 underline underline-offset-2">browse files</button></p>
                            <p className="mt-2 text-sm text-slate-500">PNG, JPG, WEBP, PDF, TXT, PPTX, DOCX, MP4, MOV or WEBM · up to 2 GB</p>
                            <p className="mt-1 text-xs text-slate-400">PPTX and DOCX files are parsed locally for slide or section-level critique.</p>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <label className="block">
                      <span className="sr-only">Paste your announcement, WhatsApp or email text</span>
                      <textarea
                        value={draftText}
                        onChange={(event) => setDraftText(event.target.value)}
                        rows={8}
                        maxLength={30000}
                        placeholder="Paste the poster copy, announcement, WhatsApp message or email text here…"
                        className="w-full resize-y rounded-xl border border-slate-300 bg-white p-4 text-sm leading-6 text-slate-800 placeholder:text-slate-400"
                      />
                      <span className="mt-2 block text-right text-xs text-slate-400">{draftText.length.toLocaleString()} / 30,000</span>
                    </label>
                  )}
                </div>
              ) : (
                <div>
                  <div className="mb-4">
                    <h2 className="font-bold text-slate-900">What are you planning to create?</h2>
                    <p className="mt-1 text-sm text-slate-500">Give the idea in 1–2 sentences. We’ll turn it into persona-specific design requirements.</p>
                  </div>
                  <textarea
                    value={brief}
                    onChange={(event) => setBrief(event.target.value)}
                    rows={5}
                    maxLength={5000}
                    placeholder="Example: A video to explain the new NEM application steps to homeowners and small businesses."
                    className="w-full resize-y rounded-xl border border-slate-300 p-4 text-sm leading-6 text-slate-800 placeholder:text-slate-400"
                  />
                  <div className="mt-4 max-w-sm">
                    <label htmlFor="format" className="mb-2 block text-sm font-semibold text-slate-700">Planned format</label>
                    <select id="format" value={format} onChange={(event) => setFormat(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
                      <option>Poster / Banner</option>
                      <option>Promotional Video</option>
                      <option>Text</option>
                    </select>
                    {format === "Text" && (
                      <p className="mt-2 text-xs leading-5 text-slate-500">Captions, announcements, greetings (such as Hari Raya messages), and short copy.</p>
                    )}
                  </div>
                  {/video|promo/i.test(format) && (
                    <div className="mt-4 max-w-sm">
                      <label htmlFor="target-video-length" className="mb-2 block text-sm font-semibold text-slate-700">Target Video Length</label>
                      <select
                        id="target-video-length"
                        value={targetVideoPreset}
                        onChange={(event) => setTargetVideoPreset(event.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800"
                      >
                        <option value="15">15s — Short / Reel</option>
                        <option value="30">30s — Standard Promo</option>
                        <option value="60">60s — Explainer</option>
                        <option value="150">2–3 min — Walkthrough</option>
                        <option value="custom">Custom</option>
                      </select>
                      {targetVideoPreset === "custom" && (
                        <input
                          type="number"
                          min="5"
                          max="3600"
                          value={customTargetSeconds}
                          onChange={(event) => setCustomTargetSeconds(event.target.value)}
                          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                          aria-label="Custom target video duration in seconds"
                          placeholder="Duration in seconds"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="my-7 border-t border-slate-100" />
              <div>
                <div className="mb-4 flex items-start gap-2">
                  <div>
                    <h2 className="font-bold text-slate-900">Persona perspectives</h2>
                    <p className="mt-1 text-sm text-slate-500">Only checked personas are evaluated and averaged.</p>
                  </div>
                  <span className="group relative mt-0.5 text-slate-400" title="All configured personas are evaluated in one combined AI request.">
                    <CircleHelp size={17} />
                  </span>
                </div>
                {personaLoading && <p className="mb-3 text-sm text-slate-500">Loading persona profiles…</p>}
                {personaLoadError && <ErrorBanner message={personaLoadError} />}
                <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Quick persona filters">
                  {[["all", "All Personas"], ...activePersonaCategories.map((category) => [category, category])].map(([preset, label]) => (
                    <button
                      type="button"
                      key={preset}
                      onClick={() => selectPersonaPreset(preset)}
                      aria-pressed={personaPreset === preset}
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${personaPreset === preset ? "border-[#1E3A8A] bg-[#1E3A8A] text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {personas.map((persona) => (
                    <label key={persona.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${selectedPersonas.includes(persona.id) ? "border-blue-900 bg-blue-50/40" : "border-slate-200 bg-white"}`}>
                      <input
                        type="checkbox"
                        checked={selectedPersonas.includes(persona.id)}
                        onChange={() => togglePersona(persona.id)}
                        className="mt-0.5 h-4 w-4 accent-[#1E3A8A]"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-800">{persona.title}</span>
                        <span className="mt-1 block text-xs text-slate-500">{persona.detail}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {mode !== "brief" && <div className="mt-5 rounded-xl border border-blue-100 bg-slate-50 p-4">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-slate-900">Initial Results Display</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">All evaluations retain exact scores; you can switch between both views on the results screen.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setScoringPrecision("exact")}
                      aria-pressed={scoringPrecision === "exact"}
                      className={`rounded-lg px-3 py-2 text-sm transition ${scoringPrecision === "exact" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"}`}
                    >
                      Exact (0.1 steps, e.g. 6.6, 7.2)
                    </button>
                    <button
                      type="button"
                      onClick={() => setScoringPrecision("half")}
                      aria-pressed={scoringPrecision === "half"}
                      className={`rounded-lg px-3 py-2 text-sm transition ${scoringPrecision === "half" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"}`}
                    >
                      Half-Steps (0.5)
                    </button>
                  </div>
                </div>}
              </div>

              {error && <ErrorBanner message={error} />}
              <div className="mt-8 flex flex-col-reverse items-center justify-between gap-4 border-t border-slate-100 pt-6 sm:flex-row">
                <p className="flex items-center gap-2 text-xs text-slate-500"><LockKeyhole size={14} /> Your material is evaluated for this request only.</p>
                <div className="w-full space-y-3 sm:w-auto">
                  {activeSession && (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <div className="inline-flex max-w-full rounded-lg bg-slate-100 p-1" role="group" aria-label="Evaluation session destination">
                        <button
                          type="button"
                          onClick={() => setSessionGroupingOverride("continue")}
                          aria-pressed={continueCurrentSession}
                          title={`Continue in current chat: ${activeSession.title}`}
                          className={`max-w-[min(60vw,320px)] rounded-md px-3 py-2 text-xs font-semibold transition ${continueCurrentSession ? "bg-blue-900 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                        >
                          <span className="block truncate">Continue in current chat: {activeSession.title}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSessionGroupingOverride("new")}
                          aria-pressed={!continueCurrentSession}
                          className={`shrink-0 rounded-md px-3 py-2 text-xs font-semibold transition ${!continueCurrentSession ? "bg-blue-900 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                        >
                          Start new chat
                        </button>
                      </div>
                      {mode === "draft" && draftInput === "file" && file && !autoContinueCurrentSession() && (
                        <p className="max-w-xs text-xs text-amber-700">This filename looks like a different topic. Start a new chat, or continue here to override.</p>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={startEvaluation}
                    disabled={busy || personaLoading || personas.length === 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-crimson px-6 py-3.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-60 sm:w-full"
                  >
                    {mode === "brief" ? <Mic2 size={17} /> : <Gauge size={17} />}
                    {mode === "brief" ? "Get Pre-Design Brief" : "Evaluate with TNB Personas"}
                    <ArrowRight size={16} />
                  </button>
                  {mode === "brief" && (
                    <p className="mt-3 text-xs leading-5 text-slate-500">
                      Tip: You can keep iterating in this same thread to refine your brief, or click New Chat in the sidebar to start a separate topic.
                    </p>
                  )}
                </div>
              </div>
            </section>
            <p className="mx-auto mt-5 flex max-w-5xl items-start gap-2 text-xs leading-5 text-slate-500">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-slate-400" />
              Do not upload sensitive, personal, Sulit or Terhad data. AI feedback is advisory; confirm safety, policy and technical claims with the responsible TNB owner.
            </p>
          </>
        )}

        {step === 2 && (
          <section className="mx-auto max-w-4xl py-10">
            <StepIndicator step={step} />
            <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-900">
                  <LoaderCircle size={28} className="animate-spin" />
                </div>
                <p className="text-sm font-semibold text-blue-900">{mode === "brief" ? "STEP 2 · PRE-DESIGN BRIEF" : "STEP 2 · LIVE EVALUATION"}</p>
                <h1 className="mt-2 text-2xl font-bold text-navy">{mode === "brief" ? "Preparing the design blueprint" : "Listening to every perspective"}</h1>
                <p className="mt-2 max-w-xl text-sm text-slate-500">{statusText}</p>
              </div>
              <div className="mt-7">
                <div className="mb-2 flex justify-between text-xs font-medium text-slate-500">
                  <span>{mode === "draft" && file && getFileKind(file) !== "text" ? "Direct Gemini upload" : "Combined analysis"}</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-blue-800 transition-all duration-500" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
              <div className="mt-7 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-3">
                  {material.file ? <FileBadge kind={getFileKind(material.file)} small /> : <div className="rounded-lg bg-blue-100 p-2 text-blue-900"><FileText size={18} /></div>}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{mode === "brief" ? format : file?.name || material.name || "Pasted communication text"}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500">{mode === "brief" ? brief : file ? formatBytes(file.size) : draftText.slice(0, 100)}</p>
                  </div>
                </div>
              </div>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {personas.filter((persona) => selectedPersonas.includes(persona.id)).map((persona) => (
                  <div key={persona.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                    <LoaderCircle size={17} className="animate-spin text-blue-700" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{persona.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">Analyzing in combined request…</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-6 text-center text-xs text-slate-400">{mode === "brief" ? "One combined AI request is preparing persona-specific guidance and a format-matched design blueprint—without evaluation scores." : "One combined AI request is generating all configured persona evaluations and the executive summary."}</p>
            </div>
          </section>
        )}

        {step === 3 && activeSession && (
          <>
            {historyStorageWarning && <div className="mb-4"><ErrorBanner message={historyStorageWarning} /></div>}
            <StepIndicator step={step} />
            <div className="mb-6 mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <button type="button" onClick={startOver} className="inline-flex items-center gap-2 self-start rounded-lg px-2 py-2 text-sm font-semibold text-slate-600 hover:bg-white hover:text-blue-900">
                <ArrowLeft size={17} /> Test Another Material
              </button>
              <button type="button" onClick={startNewChat} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <Plus size={16} /> New Chat
              </button>
            </div>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                {renamingSessionId === activeSession.id ? (
                  <input
                    ref={sessionTitleInputRef}
                    value={sessionTitleDraft}
                    onChange={(event) => setSessionTitleDraft(event.target.value)}
                    onKeyDown={(event) => handleSessionTitleKeyDown(event, activeSession)}
                    onBlur={() => { void saveSessionTitle(activeSession); }}
                    aria-label="Rename active session"
                    className="w-full max-w-xl rounded-lg border border-blue-300 px-3 py-2 text-xl font-extrabold tracking-tight text-navy outline-none ring-2 ring-blue-100"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-2xl font-extrabold tracking-tight text-navy">{activeSession.title}</h1>
                    <button
                      type="button"
                      onClick={() => beginSessionRename(activeSession)}
                      aria-label={`Rename ${activeSession.title} session`}
                      title="Rename session"
                      className="rounded-md p-2 text-slate-400 hover:bg-blue-50 hover:text-blue-800"
                    >
                      <Pencil size={16} />
                    </button>
                  </div>
                )}
                <p className="mt-1 text-sm text-slate-500">{visibleRounds.length} {visibleRounds.length === 1 ? "round" : "rounds"} · shown chronologically</p>
              </div>
              <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-900">{visibleRounds.length} {visibleRounds.length === 1 ? "revision" : "revisions"}</span>
            </div>
            {currentRound && (
              <>
                <section className="mb-5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <button
                        type="button"
                        disabled={currentRoundIndex <= 0}
                        onClick={() => {
                          const previous = visibleRounds[currentRoundIndex - 1];
                          if (previous) setActiveRoundNumber(previous.versionNumber);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft size={15} /> Prev
                      </button>
                      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto py-1" role="group" aria-label="Evaluation rounds">
                        {visibleRounds.map((version) => (
                          <button
                            key={version.versionNumber}
                            type="button"
                            onClick={() => setActiveRoundNumber(version.versionNumber)}
                            aria-pressed={version.versionNumber === currentRound.versionNumber}
                            className={`shrink-0 rounded-lg px-3 py-2 text-xs font-bold ${version.versionNumber === currentRound.versionNumber ? "bg-blue-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                          >
                            v{version.versionNumber}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={currentRoundIndex >= visibleRounds.length - 1}
                        onClick={() => {
                          const next = visibleRounds[currentRoundIndex + 1];
                          if (next) setActiveRoundNumber(next.versionNumber);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Next <ChevronRight size={15} />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-slate-500">{formatHistoryTimestamp(currentRound.timestamp)}</span>
                      {currentRound.mode === "evaluate" && (
                        <span className="rounded-full bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-900">
                          {(deterministicRoundOverallScore(currentRound) ?? 0).toFixed(1)} / 10
                          {previousRound?.mode === "evaluate" && (() => {
                            const currentOverall = deterministicRoundOverallScore(currentRound) ?? 0;
                            const previousOverall = deterministicRoundOverallScore(previousRound) ?? 0;
                            const delta = Number((currentOverall - previousOverall).toFixed(1));
                            return ` (${delta > 0 ? "+" : ""}${delta.toFixed(1)} vs v${previousRound.versionNumber})`;
                          })()}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setCompareMode((enabled) => !enabled)}
                        disabled={visibleRounds.length < 2}
                        aria-pressed={compareMode}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${compareMode ? "bg-crimson text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                      >
                        Compare Rounds
                      </button>
                    </div>
                  </div>
                </section>

                {compareMode && compareLeftRound && compareRightRound ? (
                  <section className="space-y-5">
                    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                      <label className="text-xs font-semibold text-slate-700">
                        First round
                        <select
                          value={compareLeftRound.versionNumber}
                          onChange={(event) => setCompareRoundNumbers((current) => ({ ...current, left: Number(event.target.value) }))}
                          className="mt-1 block min-w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {visibleRounds.map((version) => <option key={version.versionNumber} value={version.versionNumber}>v{version.versionNumber}</option>)}
                        </select>
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Second round
                        <select
                          value={compareRightRound.versionNumber}
                          onChange={(event) => setCompareRoundNumbers((current) => ({ ...current, right: Number(event.target.value) }))}
                          className="mt-1 block min-w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        >
                          {visibleRounds.map((version) => <option key={version.versionNumber} value={version.versionNumber}>v{version.versionNumber}</option>)}
                        </select>
                      </label>
                      {canCompareScores && (() => {
                        const leftOverall = deterministicRoundOverallScore(compareLeftRound) ?? 0;
                        const rightOverall = deterministicRoundOverallScore(compareRightRound) ?? 0;
                        const delta = Number((rightOverall - leftOverall).toFixed(1));
                        return (
                          <div className="ml-auto flex flex-wrap items-center gap-2">
                            <span className="text-lg font-extrabold text-navy">
                              {leftOverall.toFixed(1)} <ArrowRight size={16} className="mx-1 inline" /> {rightOverall.toFixed(1)}
                            </span>
                            <span className={`rounded-full px-3 py-1.5 text-sm font-bold ${delta > 0 ? "bg-emerald-100 text-emerald-800" : delta < 0 ? "bg-rose-100 text-rose-800" : "bg-slate-200 text-slate-700"}`}>
                              {delta > 0 ? "+" : ""}{delta.toFixed(1)} pts
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    {canCompareScores ? <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-navy">Persona score comparison</h2>
                      <div className="divide-y divide-slate-100">
                        {comparedPersonas.map((persona) => {
                          const leftScore = personaScoreForRound(compareLeftRound, persona.id);
                          const rightScore = personaScoreForRound(compareRightRound, persona.id);
                          const delta = leftScore !== undefined && rightScore !== undefined
                            ? Number((rightScore - leftScore).toFixed(1))
                            : undefined;
                          return (
                            <div key={persona.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                              <span className="min-w-40 flex-1 text-sm font-semibold text-slate-800">{persona.title}</span>
                              <span className="text-sm font-bold text-slate-600">{leftScore === undefined ? "—" : leftScore.toFixed(1)}</span>
                              <ArrowRight size={14} className="text-slate-400" />
                              <span className="text-sm font-bold text-navy">{rightScore === undefined ? "—" : rightScore.toFixed(1)}</span>
                              {delta !== undefined && (
                                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${delta > 0 ? "bg-emerald-100 text-emerald-800" : delta < 0 ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-600"}`}>
                                  {delta > 0 ? "+" : ""}{delta.toFixed(1)}
                                </span>
                              )}
                            </div>
                          );
                        })}
                        {comparedPersonas.length === 0 && <p className="px-4 py-4 text-sm text-slate-500">No persona scores are available in these rounds.</p>}
                      </div>
                    </section> : <p className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">Concept briefs are readiness checks, not scored evaluations. Score comparison is available between finished-draft evaluation rounds.</p>}

                    <div className="grid items-start gap-4 xl:grid-cols-2">
                      <ComparisonRoundPanel version={compareLeftRound} onTestDraft={testBlueprintDraft} personas={personas} />
                      <ComparisonRoundPanel version={compareRightRound} onTestDraft={testBlueprintDraft} personas={personas} />
                    </div>
                  </section>
                ) : (
                <EvaluationRound
                  key={`${activeSession.id}-${currentRound.versionNumber}`}
                  version={currentRound}
                  previousScore={previousRound ? deterministicRoundOverallScore(previousRound) : undefined}
                  personas={personas}
                  onScoreModeChange={updateRoundScoreMode}
                  onTestDraft={testBlueprintDraft}
                />
                )}
              </>
            )}
          </>
        )}
      </div>

      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="api-key-title" className="max-h-[calc(100vh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="mb-3 inline-flex rounded-xl bg-blue-50 p-2.5 text-blue-900"><LockKeyhole size={20} /></div>
                <h2 id="api-key-title" className="text-lg font-bold text-slate-900">AI Engine API Key</h2>
                <p className="mt-1 text-sm leading-5 text-slate-500">Optional: Enter a custom LLM API key to override the default server configuration.</p>
              </div>
              <button type="button" onClick={() => setSettingsOpen(false)} aria-label="Close settings" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={18} /></button>
            </div>
            <form
              className="mt-5"
              onSubmit={(event) => {
                event.preventDefault();
                saveApiKey();
              }}
            >
              <label htmlFor="api-key" className="mb-2 block text-sm font-semibold text-slate-700">API key</label>
              <div className="relative">
                <input
                  id="api-key"
                  type={showApiKey ? "text" : "password"}
                  autoComplete="off"
                  value={keyDraft}
                  onChange={(event) => {
                    setKeyDraft(event.target.value);
                    setKeySaveMessage("");
                  }}
                  placeholder="Paste your custom LLM API key"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-11 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((visible) => !visible)}
                  aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                >
                  {showApiKey ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-500">Stored in this browser’s local storage and sent only to this app. It is not written to the server environment.</p>
              {keySaveMessage && (
                <p role="status" className={`mt-3 text-sm ${keySaveFailed ? "text-rose-700" : "text-emerald-700"}`}>
                  {keySaveMessage}
                </p>
              )}
              <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row">
                <button type="button" onClick={removeSavedApiKey} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-50">Remove saved key</button>
                <button type="submit" className="rounded-lg bg-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[#B91C1C]">Save API Key</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {undoClearedSessions && (
        <div className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-4 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl" role="status" aria-live="polite">
          <span>History cleared.</span>
          <button
            type="button"
            onClick={undoClearSessions}
            className="rounded-md bg-white px-3 py-1.5 font-bold text-slate-900 hover:bg-slate-100"
          >
            Undo
          </button>
        </div>
      )}
      <PersonaStudio
        open={personaStudioOpen}
        apiKey={customApiKey}
        onApiKeyError={() => {
          setKeyDraft(customApiKey);
          setKeySaveMessage("");
          setSettingsOpen(true);
        }}
        onClose={() => setPersonaStudioOpen(false)}
        onProfilesChange={handlePersonaProfilesChange}
      />
    </main>
  );
}

function StepIndicator({ step }: { step: 1 | 2 | 3 }) {
  const labels = ["Add material", "Evaluate", "Review results"];
  return (
    <nav aria-label="Evaluation steps" className="mx-auto mb-7 flex max-w-2xl items-center justify-center">
      {labels.map((label, index) => {
        const number = index + 1;
        const complete = number < step;
        const active = number === step;
        return (
          <div key={label} className="flex flex-1 items-center last:flex-none">
            <div className="flex items-center gap-2">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${complete ? "bg-emerald-100 text-emerald-800" : active ? "bg-[#1E3A8A] text-white" : "bg-slate-200 text-slate-700"}`}>
                {complete ? <Check size={15} /> : number}
              </span>
              <span className={`hidden text-xs font-semibold sm:block ${active ? "text-[#1E3A8A]" : "text-slate-600"}`}>{label}</span>
            </div>
            {index < labels.length - 1 && <div className={`mx-3 h-px flex-1 sm:mx-5 ${complete ? "bg-emerald-300" : "bg-slate-200"}`} />}
          </div>
        );
      })}
    </nav>
  );
}

function FileBadge({ kind, small = false }: { kind: string; small?: boolean }) {
  const Icon = kind === "image" ? FileImage : kind === "video" ? Film : kind === "text" ? FileText : FileText;
  return (
    <div className={`rounded-xl bg-blue-50 text-blue-900 ${small ? "p-2" : "p-4"}`}>
      <Icon size={small ? 20 : 26} aria-hidden="true" />
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
      <AlertCircle size={17} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SummaryList({ title, items, tone }: { title: string; items: string[]; tone: "green" | "red" }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">{title}</h3>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={`${item}-${index}`} className="flex gap-2 text-sm leading-5 text-slate-600">
            <span className={`mt-0.5 ${tone === "green" ? "text-emerald-600" : "text-rose-600"}`}>•</span>
            <span>{item}</span>
          </li>
        ))}
        {items.length === 0 && <li className="text-sm text-slate-400">None identified.</li>}
      </ul>
    </div>
  );
}

function MaterialPreview({ material, previewUrl }: { material: Material; previewUrl: string }) {
  const fileKind = getFileKind(material.file);
  const title = material.name || material.file?.name || (material.format ? `Pre-design brief · ${material.format}` : "Pasted communication text");
  const fileSize = material.file?.size ?? material.fileBlob?.size;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Material reviewed</p>
          <h2 className="mt-1 truncate text-sm font-bold text-slate-800">{title}</h2>
        </div>
        {(material.file || material.fileBlob) && (
          <button type="button" onClick={() => downloadMaterial(material)} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Download size={14} /> Download Material
          </button>
        )}
      </div>
      {previewUrl && fileKind === "image" ? (
        <div className="flex max-h-[360px] min-h-48 items-center justify-center bg-slate-100 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt={`Preview of ${title}`} className="max-h-[330px] max-w-full rounded-lg object-contain" />
        </div>
      ) : previewUrl && fileKind === "video" ? (
        <video src={previewUrl} controls className="mx-auto max-h-[420px] w-auto max-w-full rounded-lg bg-slate-950 object-contain" aria-label={`Preview of ${title}`} />
      ) : (
        <div className="max-h-[360px] min-h-48 overflow-auto p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {material.brief ? <MessageSquareText size={15} /> : <FileText size={15} />}
            {material.brief ? "Planned concept" : fileSize !== undefined ? `${material.file?.type || material.mimeType || "Document"} · ${formatBytes(fileSize)}` : "Text content"}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
            {material.brief || material.text || (fileSize !== undefined ? "This document was reviewed and is available to download." : "No text preview is available.")}
          </p>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
        <ShieldCheck size={14} /> Synced with Supabase
      </div>
    </section>
  );
}
