"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clipboard,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  Film,
  Gauge,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  Mic2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  ChangeEvent,
  DragEvent,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { demoPresets } from "@/data/demoPresets";
import PersonaStudio from "@/components/PersonaStudio";
import type {
  DemoPreset,
  EvaluationResult,
  Mode,
  PersonaId,
  PersonaEvaluation,
  ReadinessStatus,
  ScoringPrecision,
  PersonaProfile,
} from "@/lib/types";

type PersonaOption = { id: PersonaId; title: string; detail: string; accent: string };
const personaAccents = ["border-t-slate-900", "border-t-blue-700", "border-t-indigo-600", "border-t-crimson"];
const knownPersonaDetails: Record<string, string> = {
  corporate: "Governance, brand & clarity",
  engineer: "Technical accuracy & evidence",
  "customer-facing": "Counter-ready usefulness",
  "field-ops": "Fast, mobile field support",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function personaOptions(profiles: PersonaProfile[]): PersonaOption[] {
  return profiles.map((profile, index) => {
    const roleDetail = profile.role.length > 78 ? `${profile.role.slice(0, 75)}…` : profile.role;
    return {
      id: profile.id,
      title: profile.code && !profile.name.toLowerCase().includes(profile.code.toLowerCase())
        ? `${profile.name} (${profile.code})`
        : profile.name,
      detail: knownPersonaDetails[profile.id] || roleDetail,
      accent: personaAccents[index % personaAccents.length],
    };
  });
}

function parsePersonaProfiles(value: unknown): PersonaProfile[] {
  if (!Array.isArray(value)) throw new Error("The persona API returned an invalid profile list.");
  return value.map((item) => {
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
      !Array.isArray(item.calibration_examples.bad_critique_examples)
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
  });
}

const acceptedExtensions = new Set(["png", "jpg", "jpeg", "webp", "txt", "pdf", "mp4", "mov", "webm"]);
const maxFileSize = 2 * 1024 * 1024 * 1024;
const directUploadLimit = 4 * 1024 * 1024;

type Material = {
  name?: string;
  mimeType?: string;
  text?: string;
  brief?: string;
  format?: string;
  file?: File;
  demo?: boolean;
};

function getFileKind(file?: File) {
  if (!file) return "text";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp"].includes(extension || "")) return "image";
  if (file.type.startsWith("video/") || ["mp4", "mov", "webm"].includes(extension || "")) return "video";
  if (file.type === "application/pdf" || extension === "pdf") return "pdf";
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
  const total = evaluations.reduce((sum, evaluation) => sum + scoreForPrecision(evaluation.hitScore, precision), 0);
  return Number((total / evaluations.length).toFixed(1));
}

function readinessForScore(score: number): ReadinessStatus {
  return score >= 7.5 ? "Ready to Publish" : score >= 5.5 ? "Minor Revisions Needed" : "Revise Before Circulation";
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

function BulletGroup({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "green" | "red";
}) {
  return (
    <section className="mb-4 last:mb-0">
      <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">{title}</h4>
      {items.length > 0 ? (
        <ul className="space-y-2">
          {items.map((item, index) => (
            <li className="flex gap-2 text-sm leading-5 text-slate-600" key={`${item}-${index}`}>
              <span className={`mt-0.5 shrink-0 ${tone === "green" ? "text-emerald-600" : "text-rose-600"}`}>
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

export default function Home() {
  const [mode, setMode] = useState<Mode>("draft");
  const [personas, setPersonas] = useState<PersonaOption[]>([]);
  const [personaLoading, setPersonaLoading] = useState(true);
  const [personaLoadError, setPersonaLoadError] = useState("");
  const [draftInput, setDraftInput] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [draftText, setDraftText] = useState("");
  const [brief, setBrief] = useState("");
  const [format, setFormat] = useState("Poster / Banner");
  const [scoringPrecision, setScoringPrecision] = useState<ScoringPrecision>("exact");
  const [resultsPrecision, setResultsPrecision] = useState<ScoringPrecision>("exact");
  const [selectedPersonas, setSelectedPersonas] = useState<PersonaId[]>([]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [result, setResult] = useState<EvaluationResult | null>(null);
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
  const [demoOpen, setDemoOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  useEffect(() => {
    const savedKey = window.localStorage.getItem("tnb-gemini-api-key") || "";
    setCustomApiKey(savedKey);
    setKeyDraft(savedKey);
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

  const filteredEvaluations = useMemo(
    () => result?.evaluations
      .filter((evaluation) => selectedPersonas.includes(evaluation.personaId))
      .map((evaluation) => ({ ...evaluation, hitScore: scoreForPrecision(evaluation.hitScore, resultsPrecision) })) || [],
    [result, selectedPersonas, resultsPrecision],
  );
  const exactAverage = useMemo(
    () => result ? averageForPrecision(result.evaluations, "exact") : 0,
    [result],
  );
  const halfStepAverage = useMemo(
    () => result ? averageForPrecision(result.evaluations, "half") : 0,
    [result],
  );
  const displayedAverage = resultsPrecision === "exact" ? exactAverage : halfStepAverage;
  const displayedReadiness = readinessForScore(displayedAverage);
  const averageDelta = Number((halfStepAverage - exactAverage).toFixed(1));

  function authHeaders(): Record<string, string> {
    return customApiKey ? { "x-custom-api-key": customApiKey } : {};
  }

  function acceptFile(candidate: File) {
    const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
    if (!acceptedExtensions.has(extension)) {
      setError("Choose a PNG, JPG, WEBP, PDF, TXT, MP4, MOV or WEBM file.");
      return;
    }
    if (candidate.size === 0 || candidate.size > maxFileSize) {
      setError("The file must be non-empty and no larger than 2 GB.");
      return;
    }
    setError("");
    setFile(candidate);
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
    return new Promise<string>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("X-Goog-Upload-Offset", "0");
      xhr.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
      xhr.setRequestHeader("Content-Type", getFileMimeType(selectedFile));
      xhr.timeout = 30 * 60 * 1000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 70));
      };
      xhr.onerror = () => reject(new Error("Browser upload fallback failed: network or CORS error while reaching the AI service."));
      xhr.ontimeout = () => reject(new Error("Browser upload fallback timed out after 120 seconds."));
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
          const response = JSON.parse(xhr.responseText);
          const fileName = response.file?.name || response.name;
          if (typeof fileName !== "string") throw new Error("The AI service did not return a file name.");
          resolve(fileName);
        } catch (reason) {
          reject(reason instanceof Error ? new Error(sanitizeUserMessage(reason.message)) : new Error("The AI service returned an invalid upload response."));
        }
      };
      xhr.send(selectedFile);
    });
  }

  async function uploadViaResumable(selectedFile: File) {
    setStatusText("Starting resumable AI service upload fallback");
    const sessionResponse = await fetch("/api/upload-session", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({
        fileName: selectedFile.name,
        mimeType: getFileMimeType(selectedFile),
        fileSize: selectedFile.size,
      }),
    });
    if (!sessionResponse.ok) {
      throw new Error(await responseErrorMessage(sessionResponse, "Could not initialize the AI service upload session"));
    }
    const session: unknown = await sessionResponse.json();
    if (!isRecord(session) || typeof session.uploadUrl !== "string") {
      throw new Error("The upload-session route returned an invalid response.");
    }
    setStatusText("Uploading through resumable fallback");
    const fileName = await uploadWithProgress(session.uploadUrl, selectedFile);
    setUploadProgress(72);
    setStatusText("Waiting for the AI service to process the file");

    for (let attempt = 0; attempt < 600; attempt += 1) {
      const statusResponse = await fetch("/api/file-status", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ fileName }),
      });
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

  async function uploadViaServer(selectedFile: File) {
    setStatusText("Uploading securely through the app server to the AI service");
    setUploadProgress(20);
    const formData = new FormData();
    formData.set("file", selectedFile);
    const response = await fetch("/api/upload", {
      method: "POST",
      headers: authHeaders(),
      body: formData,
    });
    if (!response.ok) {
      throw new Error(await responseErrorMessage(response, "Server-side AI service upload failed"));
    }
    const data: unknown = await response.json();
    if (
      !isRecord(data) ||
      typeof data.fileUri !== "string" ||
      typeof data.name !== "string" ||
      typeof data.mimeType !== "string"
    ) {
      throw new Error("The server upload route returned an invalid file reference.");
    }
    setUploadProgress(80);
    setStatusText("The AI service has processed the uploaded file");
    return { fileName: data.name, fileUri: data.fileUri, mimeType: data.mimeType };
  }

  function uploadFallbackAdvice(selectedFile: File) {
    const isLocal = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    if (!isLocal && selectedFile.size >= directUploadLimit) {
      return "If this app is hosted on Vercel, compress videos below 4 MB to avoid its serverless request-body limit; for larger MP4 files, run the app locally (server uploads support up to 50 MB).";
    }
    if (selectedFile.size > 50 * 1024 * 1024) {
      return "The server upload limit is 50 MB. Compress the file or use the resumable fallback for a larger upload.";
    }
    return "Check the API key, network connection, file format and codec. Try compressing the video or running locally if this is a Vercel deployment.";
  }

  async function uploadLargeFile(selectedFile: File) {
    let serverError = "";
    if (selectedFile.size <= 50 * 1024 * 1024) {
      try {
        return await uploadViaServer(selectedFile);
      } catch (reason) {
        serverError = reason instanceof Error ? reason.message : "Unknown server upload error.";
      }
    } else {
      serverError = "Server-side upload is limited to 50 MB.";
    }

    setStatusText("Server upload failed; trying the resumable fallback");
    try {
      return await uploadViaResumable(selectedFile);
    } catch (reason) {
      const fallbackError = reason instanceof Error ? reason.message : "Unknown resumable upload error.";
      throw new Error(`Server-side upload failed: ${serverError} Resumable fallback failed: ${fallbackError} ${uploadFallbackAdvice(selectedFile)}`);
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

    setBusy(true);
    setStep(2);
    setUploadProgress(0);
    setStatusText("Preparing your evaluation");
    try {
      let payload: RequestInit;
      let currentMaterial: Material;

      if (mode === "brief") {
        currentMaterial = { brief: brief.trim(), format };
        payload = {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ mode, brief: brief.trim(), format, scoringPrecision: "exact" }),
        };
        setUploadProgress(16);
      } else if (draftInput === "text") {
        currentMaterial = { text: draftText.trim() };
        payload = {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ mode, text: draftText.trim(), scoringPrecision: "exact" }),
        };
        setUploadProgress(16);
      } else if (file && file.size < directUploadLimit) {
        currentMaterial = { file, name: file.name, mimeType: getFileMimeType(file) };
        const formData = new FormData();
        formData.set("mode", "draft");
        formData.set("file", file);
        formData.set("text", "");
        formData.set("scoringPrecision", "exact");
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
          }),
        };
      } else {
        throw new Error("Select a file or switch to pasted text.");
      }

      setMaterial(currentMaterial);
      setStatusText("Running one combined persona evaluation");
      setUploadProgress((current) => Math.max(current, 84));
      const response = await fetch("/api/evaluate", payload);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Evaluation failed. Please try again.");
      setResult(data as EvaluationResult);
      setResultsPrecision(scoringPrecision);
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

  function loadDemoPreset(preset: DemoPreset) {
    setMode("draft");
    setDraftInput("text");
    setFile(null);
    setDraftText(preset.materialText);
    setMaterial({
      name: preset.title,
      text: preset.materialText,
      format: preset.format,
      demo: true,
    });
    setResult(preset.result);
    setResultsPrecision("exact");
    setStep(3);
    setError("");
    setDemoOpen(false);
  }

  function startOver() {
    setStep(1);
    setResult(null);
    setMaterial({});
    setError("");
    setUploadProgress(0);
    setFile(null);
  }

  async function copySummary() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(makeSummaryText(result, displayedAverage, displayedReadiness));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Clipboard access is unavailable in this browser.");
    }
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
    setSelectedPersonas((current) =>
      current.includes(id) ? current.filter((personaId) => personaId !== id) : [...current, id],
    );
  }

  const selectedFileKind = getFileKind(file || undefined);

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
              <p className="hidden text-xs text-slate-500 sm:block">Communications review, from four perspectives</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="relative">
              <button
                type="button"
                onClick={() => setDemoOpen((open) => !open)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                aria-expanded={demoOpen}
              >
                <Sparkles size={16} className="text-blue-800" />
                <span className="hidden sm:inline">Load Demo Sample</span>
                <span className="sm:hidden">Demo</span>
                <ChevronDown size={15} />
              </button>
              {demoOpen && (
                <div className="absolute right-0 top-12 z-40 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  {demoPresets.map((preset) => (
                    <button
                      type="button"
                      key={preset.id}
                      onClick={() => loadDemoPreset(preset)}
                      className="block w-full rounded-lg px-3 py-3 text-left hover:bg-slate-50"
                    >
                      <span className="block text-sm font-semibold text-slate-800">{preset.title}</span>
                      <span className="mt-1 block text-xs text-slate-500">{preset.description}</span>
                    </button>
                  ))}
                  <p className="border-t border-slate-100 px-3 pt-2 text-[11px] text-slate-400">Local examples · no API calls</p>
                </div>
              )}
            </div>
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
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-8 lg:px-8 lg:pt-10">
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
                  onClick={() => { setMode("draft"); setError(""); }}
                  className={`rounded-lg px-3 py-3 text-sm font-bold transition ${mode === "draft" ? "bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:text-slate-900"}`}
                >
                  <span className="block">Evaluate Finished Draft</span>
                  <span className="mt-1 block text-xs font-normal opacity-75">Score &amp; Fix</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setMode("brief"); setError(""); }}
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
                        accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.mp4,.mov,.webm,image/png,image/jpeg,image/webp,application/pdf,text/plain,video/mp4,video/quicktime,video/webm"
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
                            <div className="mt-5 flex gap-2">
                              <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Replace file</button>
                              <button type="button" onClick={() => setFile(null)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-white">Remove</button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="mb-4 rounded-2xl bg-blue-100 p-4 text-blue-900"><Upload size={24} /></div>
                            <p className="font-semibold text-slate-800">Drag a file here, or <button type="button" onClick={() => fileInputRef.current?.click()} className="text-blue-800 underline underline-offset-2">browse files</button></p>
                            <p className="mt-2 text-sm text-slate-500">PNG, JPG, WEBP, PDF, TXT, MP4, MOV or WEBM · up to 2 GB</p>
                            <p className="mt-1 text-xs text-slate-400">Files over 4 MB use a secure upload flow to bypass the app server’s request-size limit.</p>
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
                    placeholder="Example: A 30-second video to explain the new NEM application steps to homeowners and small businesses."
                    className="w-full resize-y rounded-xl border border-slate-300 p-4 text-sm leading-6 text-slate-800 placeholder:text-slate-400"
                  />
                  <div className="mt-4 max-w-sm">
                    <label htmlFor="format" className="mb-2 block text-sm font-semibold text-slate-700">Planned format</label>
                    <select id="format" value={format} onChange={(event) => setFormat(event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800">
                      <option>Poster / Banner</option>
                      <option>Short Promo Video</option>
                      <option>WhatsApp / Email Copy</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="my-7 border-t border-slate-100" />
              <div>
                <div className="mb-4 flex items-start gap-2">
                  <div>
                    <h2 className="font-bold text-slate-900">Persona perspectives</h2>
                    <p className="mt-1 text-sm text-slate-500">Choose which result cards to display; all configured personas contribute to the evaluation.</p>
                  </div>
                  <span className="group relative mt-0.5 text-slate-400" title="All configured personas are evaluated in one combined AI request.">
                    <CircleHelp size={17} />
                  </span>
                </div>
                {personaLoading && <p className="mb-3 text-sm text-slate-500">Loading persona profiles…</p>}
                {personaLoadError && <ErrorBanner message={personaLoadError} />}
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
                <div className="mt-5 rounded-xl border border-blue-100 bg-slate-50 p-4">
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
                </div>
              </div>

              {error && <ErrorBanner message={error} />}
              <div className="mt-8 flex flex-col-reverse items-center justify-between gap-4 border-t border-slate-100 pt-6 sm:flex-row">
                <p className="flex items-center gap-2 text-xs text-slate-500"><LockKeyhole size={14} /> Your material is evaluated for this request only.</p>
                <button
                  type="button"
                  onClick={startEvaluation}
                  disabled={busy || personaLoading || personas.length === 0}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-crimson px-6 py-3.5 text-sm font-semibold text-white shadow-md transition hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                >
                  {mode === "brief" ? <Mic2 size={17} /> : <Gauge size={17} />}
                  {mode === "brief" ? "Get Pre-Design Brief" : "Evaluate with TNB Personas"}
                  <ArrowRight size={16} />
                </button>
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
                <p className="text-sm font-semibold text-blue-900">STEP 2 · LIVE EVALUATION</p>
                <h1 className="mt-2 text-2xl font-bold text-navy">Listening to every perspective</h1>
                <p className="mt-2 max-w-xl text-sm text-slate-500">{statusText}</p>
              </div>
              <div className="mt-7">
                <div className="mb-2 flex justify-between text-xs font-medium text-slate-500">
                  <span>{mode === "draft" && file && file.size >= directUploadLimit ? "Secure file processing" : "Combined analysis"}</span>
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
                {personas.map((persona) => (
                  <div key={persona.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                    <LoaderCircle size={17} className="animate-spin text-blue-700" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{persona.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">Analyzing in combined request…</p>
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-6 text-center text-xs text-slate-400">One combined AI request is generating all configured persona evaluations and the executive summary.</p>
            </div>
          </section>
        )}

        {step === 3 && result && (
          <>
            <StepIndicator step={step} />
            <div className="mb-6 mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <button type="button" onClick={startOver} className="inline-flex items-center gap-2 self-start rounded-lg px-2 py-2 text-sm font-semibold text-slate-600 hover:bg-white hover:text-blue-900">
                <ArrowLeft size={17} /> Test Another Material
              </button>
              <div className="relative">
                <button type="button" onClick={copySummary} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto">
                  {copied ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Clipboard size={16} />}
                  {copied ? "Copied!" : "Copy Executive Summary"}
                </button>
                {copied && <span className="absolute right-0 top-12 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-lg">Copied to clipboard</span>}
              </div>
            </div>

            <div className="mb-5 grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
              <MaterialPreview material={material} previewUrl={previewUrl} />
              <section className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Leadership Overview</p>
                    <h1 className="mt-1 text-xl font-bold text-navy">Executive Summary</h1>
                  </div>
                  <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${readinessClasses(displayedReadiness)}`}>
                    {displayedReadiness}
                  </span>
                </div>
                <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-1">
                  <span className="text-4xl font-extrabold tracking-tight text-navy">{displayedAverage.toFixed(1)}</span>
                  <span className="pb-1 text-sm font-semibold text-slate-500">/ 10 overall average hit score</span>
                  {resultsPrecision === "half" && averageDelta !== 0 && (
                    <span className="mb-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-800">
                      Δ {averageDelta > 0 ? "+" : ""}{averageDelta.toFixed(1)} vs. exact
                    </span>
                  )}
                </div>
                {mode === "brief" && <p className="mt-1 text-xs text-slate-500">Projected audience fit for the proposed concept</p>}
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <SummaryList title="Strengths" items={result.executiveSummary.strengths} tone="green" />
                  <SummaryList title="Critical Blockers" items={result.executiveSummary.criticalBlockers} tone="red" />
                </div>
                <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-blue-900">Recommended Action</p>
                  <p className="text-sm leading-6 text-slate-700">{result.executiveSummary.recommendedAction}</p>
                </div>
              </section>
            </div>

            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-navy">Audience perspectives</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {filteredEvaluations.length} of {personas.length} persona cards · one combined evaluation
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {material.demo && <span className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">Demo result · no API call</span>}
                <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Results scoring precision">
                  <button
                    type="button"
                    onClick={() => setResultsPrecision("exact")}
                    aria-pressed={resultsPrecision === "exact"}
                    className={`rounded-md px-3 py-2 text-sm transition ${resultsPrecision === "exact" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                  >
                    Exact (0.1)
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultsPrecision("half")}
                    aria-pressed={resultsPrecision === "half"}
                    className={`rounded-md px-3 py-2 text-sm transition ${resultsPrecision === "half" ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                  >
                    Half-Step (0.5)
                  </button>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
              {filteredEvaluations.map((evaluation) => {
                const persona = personas.find((item) => item.id === evaluation.personaId);
                return persona ? <PersonaCard key={evaluation.personaId} persona={persona} evaluation={evaluation} mode={mode} /> : null;
              })}
            </div>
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
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Material reviewed</p>
          <h2 className="mt-1 truncate text-sm font-bold text-slate-800">{title}</h2>
        </div>
        {material.demo && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-500">Demo</span>}
      </div>
      {previewUrl && fileKind === "image" ? (
        <div className="flex max-h-[360px] min-h-48 items-center justify-center bg-slate-100 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={previewUrl} alt={`Preview of ${title}`} className="max-h-[330px] max-w-full rounded-lg object-contain" />
        </div>
      ) : previewUrl && fileKind === "video" ? (
        <video src={previewUrl} controls className="max-h-[360px] w-full bg-slate-950" aria-label={`Preview of ${title}`} />
      ) : (
        <div className="max-h-[360px] min-h-48 overflow-auto p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
            {material.brief ? <MessageSquareText size={15} /> : material.file ? <FileText size={15} /> : <FileText size={15} />}
            {material.brief ? "Planned concept" : material.file ? `${material.file.type || "Document"} · ${formatBytes(material.file.size)}` : "Text content"}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
            {material.brief || material.text || "The selected file was sent securely for evaluation. Preview is available only in the originating browser."}
          </p>
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
        <ShieldCheck size={14} /> {material.demo ? "Locally stored demo content" : "Temporary evaluation material"}
      </div>
    </section>
  );
}
