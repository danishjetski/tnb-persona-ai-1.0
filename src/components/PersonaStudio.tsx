"use client";

import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  LoaderCircle,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from "react";
import type { PersonaKnowledgeSuggestions, PersonaProfile, PersonaReferenceDocument } from "@/lib/types";
import { PERSONA_CATEGORIES, defaultPersonaCategory, getPersonaCategory, sortPersonaCategories, sortPersonaProfiles } from "@/lib/persona-utils";

type SuggestionBundle = PersonaKnowledgeSuggestions & { source_name: string };
type SuggestionGroup = "priorities" | "good" | "bad";
type SuggestionSelections = Record<SuggestionGroup, boolean[]>;
type NewPersonaForm = {
  name: string;
  code: string;
  role: string;
  context: string;
  voice: string;
  category: string;
  priorities: string;
  antiPatterns: string;
  goodFeedbackExamples: string;
  badFeedbackExamples: string;
};

const referenceAccept = ".xlsx,.xls,.csv,.docx,.pdf,.txt";
const policyFileAccept = ".docx,.xlsx,.xls,.csv,.txt,.md";
const maxReferenceBytes = 4 * 1024 * 1024;
const defaultPersonaIds = new Set(["field-ops", "operations-control", "engineer", "customer-facing", "corporate"]);
const customCategoryOption = "__create_category__";
const noCategoryOption = "__no_category__";

function CategoryField({
  value,
  categories,
  onChange,
}: {
  value: string | undefined;
  categories: string[];
  onChange: (value: string | undefined) => void;
}) {
  const [customMode, setCustomMode] = useState(false);
  const [customValue, setCustomValue] = useState("");

  useEffect(() => {
    if (value && !categories.includes(value)) {
      setCustomMode(true);
      setCustomValue(value);
    } else if (value) {
      setCustomMode(false);
    }
  }, [value, categories]);

  return (
    <div className="text-sm font-semibold text-slate-700">
      Category / Filter Group
      <select
        value={customMode ? customCategoryOption : value || noCategoryOption}
        onChange={(event) => {
          if (event.target.value === customCategoryOption) {
            setCustomMode(true);
            setCustomValue("");
            onChange(undefined);
          } else if (event.target.value === noCategoryOption) {
            setCustomMode(false);
            setCustomValue("");
            onChange(undefined);
          } else {
            setCustomMode(false);
            setCustomValue("");
            onChange(event.target.value);
          }
        }}
        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
      >
        <option value={noCategoryOption}>No category</option>
        {categories.map((category) => <option key={category} value={category}>{category}</option>)}
        <option value={customCategoryOption}>+ Create new category</option>
      </select>
      {customMode && (
        <input
          value={customValue}
          onChange={(event) => {
            const nextValue = event.target.value.slice(0, 120);
            setCustomValue(nextValue);
            onChange(nextValue.trim() || undefined);
          }}
          maxLength={120}
          placeholder="Enter a category name"
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
          aria-label="Custom category name"
        />
      )}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function parsePersona(value: unknown): PersonaProfile {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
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
    !(isStringList(value.changelog_notes) || typeof value.changelog_notes === "string") ||
    !(value.category === undefined || typeof value.category === "string")
  ) {
    throw new Error("The persona profile has an unexpected format. Check its JSON file.");
  }

  return {
    ...value,
    category: typeof value.category === "string"
      ? value.category
      : typeof value.code === "string"
        ? defaultPersonaCategory(value.code)
        : undefined,
    reference_knowledge_base: value.reference_knowledge_base || [],
    referenceDocuments: value.referenceDocuments || [],
  } as PersonaProfile;
}

function parseSuggestions(value: unknown): SuggestionBundle {
  if (
    !isRecord(value) ||
    typeof value.extracted_summary !== "string" ||
    !isStringList(value.suggested_priorities) ||
    !isStringList(value.suggested_good_examples) ||
    !isStringList(value.suggested_bad_examples) ||
    typeof value.source_name !== "string"
  ) {
    throw new Error("The knowledge extraction response has an unexpected format.");
  }
  return {
    extracted_summary: value.extracted_summary,
    suggested_priorities: value.suggested_priorities,
    suggested_good_examples: value.suggested_good_examples,
    suggested_bad_examples: value.suggested_bad_examples,
    source_name: value.source_name,
  };
}

function cleanList(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean);
}

function textList(value: string) {
  return cleanList(value.split(/\r?\n/));
}

function makeSelections(suggestions: SuggestionBundle): SuggestionSelections {
  return {
    priorities: suggestions.suggested_priorities.map(() => true),
    good: suggestions.suggested_good_examples.map(() => true),
    bad: suggestions.suggested_bad_examples.map(() => true),
  };
}

function mergeUnique(current: string[], additions: string[]) {
  const present = new Set(current.map((item) => item.trim().toLocaleLowerCase()));
  return [...current, ...additions.filter((item) => {
    const key = item.trim().toLocaleLowerCase();
    if (!key || present.has(key)) return false;
    present.add(key);
    return true;
  })];
}

function makeSlug(name: string, code: string) {
  return `${name}-${code}`
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

function profileLabel(profile: PersonaProfile) {
  return profile.code && !profile.name.toLowerCase().includes(profile.code.toLowerCase())
    ? `${profile.name} (${profile.code})`
    : profile.name;
}

function ListEditor({
  title,
  description,
  items,
  onChange,
  placeholder,
  addLabel,
}: {
  title: string;
  description: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  addLabel: string;
}) {
  const idPrefix = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
      </div>
      <div className="space-y-3">
        {items.map((item, index) => (
          <div className="flex items-start gap-2" key={`${idPrefix}-${index}`}>
            <label className="sr-only" htmlFor={`${idPrefix}-${index}`}>{`${title} item ${index + 1}`}</label>
            <textarea
              id={`${idPrefix}-${index}`}
              rows={3}
              maxLength={800}
              value={item}
              onChange={(event) => onChange(items.map((entry, itemIndex) => itemIndex === index ? event.target.value : entry))}
              placeholder={placeholder}
              className="min-h-[88px] min-w-0 flex-1 resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-5 text-slate-800"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
              className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              aria-label={`Remove ${title} item ${index + 1}`}
            >
              Remove
            </button>
          </div>
        ))}
        {items.length === 0 && <p className="text-sm text-slate-400">No items yet. Add one to guide future evaluations.</p>}
      </div>
      <button
        type="button"
        onClick={() => onChange([...items, ""])}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50"
      >
        <Plus size={16} /> {addLabel}
      </button>
    </section>
  );
}

function SuggestionReview({
  suggestions,
  selections,
  onToggle,
  onApply,
}: {
  suggestions: SuggestionBundle;
  selections: SuggestionSelections;
  onToggle: (group: SuggestionGroup, index: number) => void;
  onApply?: () => void;
}) {
  const groups: { id: SuggestionGroup; title: string; values: string[] }[] = [
    { id: "priorities", title: "Suggested priorities", values: suggestions.suggested_priorities },
    { id: "good", title: "Good feedback examples", values: suggestions.suggested_good_examples },
    { id: "bad", title: "Bad examples to avoid", values: suggestions.suggested_bad_examples },
  ];
  return (
    <section className="mt-5 rounded-xl border border-blue-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-blue-100 p-2 text-blue-900"><Sparkles size={18} /></div>
        <div>
          <h4 className="font-bold text-slate-900">Review generated calibration</h4>
          <p className="mt-1 text-xs text-slate-500">Source: {suggestions.source_name}. Select the items to keep; the source file itself is not saved.</p>
        </div>
      </div>
      <div className="mt-4 rounded-lg bg-blue-50 p-4">
        <p className="text-xs font-bold uppercase tracking-wide text-blue-900">Knowledge digest</p>
        <p className="mt-1 text-sm leading-6 text-slate-700">{suggestions.extracted_summary}</p>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {groups.map((group) => (
          <fieldset key={group.id} className="space-y-2">
            <legend className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-700">{group.title}</legend>
            {group.values.map((item, index) => (
              <label key={`${group.id}-${index}`} className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 text-sm leading-5 text-slate-700">
                <input
                  type="checkbox"
                  checked={selections[group.id][index] ?? false}
                  onChange={() => onToggle(group.id, index)}
                  className="mt-0.5 h-4 w-4 accent-[#1E3A8A]"
                />
                <span>{item}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      {onApply && (
        <button type="button" onClick={onApply} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#B91C1C]">
          <Plus size={16} /> Merge into Persona
        </button>
      )}
    </section>
  );
}

function saveDownload(profile: PersonaProfile) {
  const blob = new Blob([`${JSON.stringify(profile, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${profile.id}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PersonaStudio({
  open,
  apiKey,
  onApiKeyError,
  onClose,
  onProfilesChange,
}: {
  open: boolean;
  apiKey: string;
  onApiKeyError: () => void;
  onClose: () => void;
  onProfilesChange: (profiles: PersonaProfile[]) => void;
}) {
  const [profiles, setProfiles] = useState<PersonaProfile[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [profile, setProfile] = useState<PersonaProfile | null>(null);
  const [updateNote, setUpdateNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(false);
  const [showNewPersona, setShowNewPersona] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [policyFile, setPolicyFile] = useState<File | null>(null);
  const [extractingPolicy, setExtractingPolicy] = useState(false);
  const [referenceSuggestions, setReferenceSuggestions] = useState<SuggestionBundle | null>(null);
  const [referenceSelections, setReferenceSelections] = useState<SuggestionSelections | null>(null);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [newSuggestions, setNewSuggestions] = useState<SuggestionBundle | null>(null);
  const [newSelections, setNewSelections] = useState<SuggestionSelections | null>(null);
  const [newNote, setNewNote] = useState("Created a new audience persona in Persona Studio.");
  const [newPersona, setNewPersona] = useState<NewPersonaForm>({
    name: "",
    code: "",
    role: "",
    context: "",
    voice: "Clear, respectful Malaysian English or Bahasa Melayu using relevant role terminology.",
    category: "",
    priorities: "",
    antiPatterns: "",
    goodFeedbackExamples: "",
    badFeedbackExamples: "",
  });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const newFileInputRef = useRef<HTMLInputElement>(null);
  const draftsRef = useRef<Record<string, { profile: PersonaProfile; updateNote: string }>>({});
  const selectedIdRef = useRef("");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setMessage("");
    setShowNewPersona(false);

    fetch("/api/personas", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data: unknown = await response.json();
        if (!response.ok || !Array.isArray(data)) {
          const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not load persona profiles.";
          throw new Error(detail);
        }
        const loadedProfiles = sortPersonaProfiles(data.map((item) => parsePersona(item)));
        if (loadedProfiles.length === 0) throw new Error("Add at least one persona JSON file before opening Persona Studio.");
        setProfiles(loadedProfiles);
        onProfilesChange(loadedProfiles);
        const selected = loadedProfiles.find((item) => item.id === selectedIdRef.current) || loadedProfiles[0];
        selectedIdRef.current = selected.id;
        setSelectedId(selected.id);
        const savedDraft = draftsRef.current[selected.id];
        setProfile(savedDraft?.profile || selected);
        setUpdateNote(savedDraft?.updateNote || "");
      })
      .catch((reason: unknown) => {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setProfile(null);
          setError(reason.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [open, onProfilesChange]);

  function chooseProfile(id: string) {
    const next = draftsRef.current[id];
    const selected = profiles.find((item) => item.id === id);
    if (!next && !selected) return;
    selectedIdRef.current = id;
    setSelectedId(id);
    setProfile(next?.profile || selected || null);
    setUpdateNote(next?.updateNote || "");
    setShowNewPersona(false);
    setReferenceFile(null);
    setReferenceSuggestions(null);
    setReferenceSelections(null);
    setError("");
    setMessage("");
  }

  function updateProfile(next: PersonaProfile) {
    setProfile(next);
    draftsRef.current[next.id] = { profile: next, updateNote };
    setMessage("");
    setError("");
  }

  function updateList(field: "core_priorities" | "anti_patterns_avoid_generic_feedback", items: string[]) {
    if (profile) updateProfile({ ...profile, [field]: items });
  }

  function updateExamples(field: keyof PersonaProfile["calibration_examples"], items: string[]) {
    if (profile) updateProfile({ ...profile, calibration_examples: { ...profile.calibration_examples, [field]: items } });
  }

  function updateReferenceKnowledge(items: string[]) {
    if (profile) updateProfile({ ...profile, reference_knowledge_base: items });
  }

  function acceptReferenceFile(candidate: File, target: "reference" | "new") {
    const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
    if (!["xlsx", "xls", "csv", "docx", "pdf", "txt"].includes(extension)) {
      setError("Choose an XLSX, XLS, CSV, DOCX, PDF or TXT reference document.");
      return;
    }
    if (!candidate.size || candidate.size > maxReferenceBytes) {
      setError("Reference documents must be non-empty and no larger than 4 MB.");
      return;
    }
    setError("");
    if (target === "reference") setReferenceFile(candidate);
    else setNewFile(candidate);
  }

  function onReferenceFileChange(event: ChangeEvent<HTMLInputElement>, target: "reference" | "new") {
    const candidate = event.target.files?.[0];
    if (candidate) acceptReferenceFile(candidate, target);
    event.target.value = "";
  }

  function onReferenceDrop(event: DragEvent<HTMLDivElement>, target: "reference" | "new") {
    event.preventDefault();
    const candidate = event.dataTransfer.files[0];
    if (candidate) acceptReferenceFile(candidate, target);
  }

  function onPolicyFileChange(event: ChangeEvent<HTMLInputElement>) {
    const candidate = event.target.files?.[0];
    if (candidate) {
      const extension = candidate.name.split(".").pop()?.toLowerCase() || "";
      if (!["docx", "xlsx", "xls", "csv", "txt", "md"].includes(extension)) {
        setError("Choose a DOCX, XLSX, XLS, CSV, TXT or MD reference document.");
      } else if (!candidate.size || candidate.size > maxReferenceBytes) {
        setError("Reference documents must be non-empty and no larger than 4 MB.");
      } else {
        setPolicyFile(candidate);
        setError("");
      }
    }
    event.target.value = "";
  }

  function adminHeaders() {
    const headers: Record<string, string> = {};
    if (adminToken.trim()) headers["x-admin-token"] = adminToken.trim();
    return headers;
  }

  async function requestSuggestions(options: {
    personaName: string;
    personaRole: string;
    personaContext: string;
    personaVoice: string;
    file?: File;
  }) {
    if (!privacyConfirmed) throw new Error("Confirm that the document is authorized and contains no direct personal identifiers before analysis.");
    const formData = new FormData();
    formData.set("personaName", options.personaName);
    formData.set("personaRole", options.personaRole);
    formData.set("personaContext", options.personaContext);
    formData.set("personaVoice", options.personaVoice);
    formData.set("purpose", options.file ? "reference" : "starter");
    if (options.file) formData.set("file", options.file);
    const headers = adminHeaders();
    if (apiKey) headers["x-custom-api-key"] = apiKey;
    const response = await fetch("/api/personas/extract-knowledge", { method: "POST", headers, body: formData });
    const data: unknown = await response.json();
    if (!response.ok) {
      const rawDetail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not generate persona suggestions.";
      if (isApiKeyError(rawDetail)) onApiKeyError();
      const detail = sanitizeUserMessage(rawDetail);
      throw new Error(detail);
    }
    return parseSuggestions(data);
  }

  async function extractReferencePolicyRules() {
    if (!profile || !policyFile) {
      setError("Choose a reference document to extract policy rules.");
      return;
    }
    if (!privacyConfirmed) {
      setError("Confirm that the document is authorized and de-identified before extracting policy rules.");
      return;
    }
    setExtractingPolicy(true);
    setError("");
    setMessage("");
    try {
      const formData = new FormData();
      formData.set("file", policyFile);
      formData.set("personaId", profile.id);
      formData.set("personaName", profile.name);
      formData.set("personaRole", profile.role);
      const headers = adminHeaders();
      if (apiKey) headers["x-custom-api-key"] = apiKey;
      const response = await fetch("/api/personas/extract-doc", { method: "POST", headers, body: formData });
      const data: unknown = await response.json();
      if (!response.ok) {
        const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not extract reference policy rules.";
        if (isApiKeyError(detail)) onApiKeyError();
        throw new Error(sanitizeUserMessage(detail));
      }
      if (
        !isRecord(data) ||
        !isRecord(data.document) ||
        typeof data.document.id !== "string" ||
        typeof data.document.fileName !== "string" ||
        typeof data.document.uploadedAt !== "string" ||
        !isStringList(data.document.extractedRules) ||
        data.document.extractedRules.length < 5 ||
        data.document.extractedRules.length > 8
      ) {
        throw new Error("The document extraction route returned an invalid response.");
      }
      const document: PersonaReferenceDocument = {
        id: data.document.id,
        fileName: data.document.fileName,
        uploadedAt: data.document.uploadedAt,
        extractedRules: data.document.extractedRules,
      };
      updateProfile({ ...profile, referenceDocuments: [...profile.referenceDocuments, document] });
      setPolicyFile(null);
      setMessage("Reference rules were extracted and added to this persona. Save locally or export the JSON to keep them.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not extract reference policy rules.");
    } finally {
      setExtractingPolicy(false);
    }
  }

  async function analyzeReferenceFile() {
    if (!profile || !referenceFile) {
      setError("Choose a reference file to analyze.");
      return;
    }
    setAnalyzing(true);
    setError("");
    setMessage("");
    try {
      const suggestions = await requestSuggestions({
        personaName: profile.name,
        personaRole: profile.role,
        personaContext: profile.context,
        personaVoice: profile.voice,
        file: referenceFile,
      });
      setReferenceSuggestions(suggestions);
      setReferenceSelections(makeSelections(suggestions));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not analyze the reference document.");
    } finally {
      setAnalyzing(false);
    }
  }

  function toggleSelection(
    group: SuggestionGroup,
    index: number,
    current: SuggestionSelections | null,
    setCurrent: (next: SuggestionSelections) => void,
  ) {
    if (!current) return;
    setCurrent({ ...current, [group]: current[group].map((selected, itemIndex) => itemIndex === index ? !selected : selected) });
  }

  function selectedSuggestions(suggestions: SuggestionBundle, selections: SuggestionSelections) {
    return {
      priorities: suggestions.suggested_priorities.filter((_, index) => selections.priorities[index]),
      good: suggestions.suggested_good_examples.filter((_, index) => selections.good[index]),
      bad: suggestions.suggested_bad_examples.filter((_, index) => selections.bad[index]),
    };
  }

  function mergeReferenceSuggestions() {
    if (!profile || !referenceSuggestions || !referenceSelections) return;
    const selected = selectedSuggestions(referenceSuggestions, referenceSelections);
    const digest = `${referenceSuggestions.source_name}: ${referenceSuggestions.extracted_summary}`;
    const updated = {
      ...profile,
      core_priorities: mergeUnique(profile.core_priorities, selected.priorities),
      anti_patterns_avoid_generic_feedback: mergeUnique(
        profile.anti_patterns_avoid_generic_feedback,
        selected.bad.map((item) => `Avoid feedback like: ${item}`),
      ),
      calibration_examples: {
        good_critique_examples: mergeUnique(profile.calibration_examples.good_critique_examples, selected.good),
        bad_critique_examples: mergeUnique(profile.calibration_examples.bad_critique_examples, selected.bad),
      },
      reference_knowledge_base: mergeUnique(profile.reference_knowledge_base, [digest]),
    };
    const nextNote = updateNote || `Added reviewed guidance from ${referenceSuggestions.source_name}.`;
    setProfile(updated);
    setUpdateNote(nextNote);
    draftsRef.current[updated.id] = { profile: updated, updateNote: nextNote };
    setReferenceSuggestions(null);
    setReferenceSelections(null);
    setReferenceFile(null);
    setMessage("Selected guidance merged into this persona. Save or export to keep it.");
  }

  function setNewField(field: keyof NewPersonaForm, value: string) {
    setNewPersona((current) => ({ ...current, [field]: value }));
    setError("");
  }

  async function generateNewPersonaSuggestions() {
    if (!newPersona.name.trim() || !newPersona.code.trim() || !newPersona.role.trim() || !newPersona.context.trim() || !newPersona.voice.trim()) {
      setError("Enter the persona name, code, role, work environment and language/tone first.");
      return;
    }
    if (!makeSlug(newPersona.name, newPersona.code)) {
      setError("The persona name and code must produce a valid filename.");
      return;
    }
    setGenerating(true);
    setError("");
    setMessage("");
    try {
      const suggestions = await requestSuggestions({
        personaName: newPersona.name.trim(),
        personaRole: newPersona.role.trim(),
        personaContext: newPersona.context.trim(),
        personaVoice: newPersona.voice.trim(),
        file: newFile || undefined,
      });
      setNewSuggestions(suggestions);
      setNewSelections(makeSelections(suggestions));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not draft starter persona guidance.");
    } finally {
      setGenerating(false);
    }
  }

  function buildNewProfile(): PersonaProfile {
    const name = newPersona.name.trim();
    const code = newPersona.code.trim().toUpperCase();
    const id = makeSlug(name, code);
    if (!id) throw new Error("The persona name and code must produce a valid filename.");
    if (profiles.some((item) => item.id === id)) throw new Error("A persona with this name and code already exists.");
    const suggested = newSuggestions && newSelections ? selectedSuggestions(newSuggestions, newSelections) : null;
    const priorities = mergeUnique(textList(newPersona.priorities), suggested?.priorities || []);
    const antiPatterns = textList(newPersona.antiPatterns);
    const goodExamples = mergeUnique(textList(newPersona.goodFeedbackExamples), suggested?.good || []);
    const badExamples = mergeUnique(textList(newPersona.badFeedbackExamples), suggested?.bad || []);
    if (!priorities.length || !antiPatterns.length || goodExamples.length < 2 || badExamples.length < 2) {
      throw new Error("Add at least one core priority and anti-pattern, plus two good and two bad feedback examples, or generate examples with AI.");
    }
    if (
      priorities.length > 30 ||
      antiPatterns.length > 30 ||
      goodExamples.length > 20 ||
      badExamples.length > 20 ||
      [...priorities, ...antiPatterns, ...goodExamples, ...badExamples].some((item) => item.length > 800)
    ) {
      throw new Error("Use at most 30 priorities and anti-patterns, 20 good and bad examples each, and 800 characters per item.");
    }
    return {
      id,
      code,
      name,
      role: newPersona.role.trim(),
      context: newPersona.context.trim(),
      voice: newPersona.voice.trim(),
      ...(newPersona.category.trim() ? { category: newPersona.category.trim() } : {}),
      needs: priorities,
      watchFors: antiPatterns,
      core_priorities: priorities,
      anti_patterns_avoid_generic_feedback: antiPatterns,
      calibration_examples: {
        good_critique_examples: goodExamples,
        bad_critique_examples: badExamples,
      },
      reference_knowledge_base: newSuggestions ? [`${newSuggestions.source_name}: ${newSuggestions.extracted_summary}`] : [],
      referenceDocuments: [],
      changelog_notes: [],
    };
  }

  async function createPersona() {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const newProfile = buildNewProfile();
      const response = await fetch("/api/personas", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...adminHeaders() },
        body: JSON.stringify({ create: true, profile: newProfile, updateNote: newNote.trim() }),
      });
      const data: unknown = await response.json();
      if (!response.ok) {
        const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not create this persona.";
        if (response.status === 403 && detail.includes("only be saved from localhost")) {
          const exported = {
            ...newProfile,
            changelog_notes: [`${new Date().toISOString().slice(0, 10)} - ${newNote.trim()}`],
          };
          saveDownload(exported);
          setMessageIsError(false);
          setMessage("This deployment cannot save persona files. The JSON was exported; add it to src/personas and redeploy.");
          return;
        }
        throw new Error(detail);
      }
      if (!isRecord(data) || typeof data.message !== "string") throw new Error("The create route returned an unexpected response.");
      const saved = parsePersona(data.persona);
      const updatedProfiles = sortPersonaProfiles([...profiles, saved]);
      setProfiles(updatedProfiles);
      onProfilesChange(updatedProfiles);
      draftsRef.current[saved.id] = { profile: saved, updateNote: "" };
      selectedIdRef.current = saved.id;
      setSelectedId(saved.id);
      setProfile(saved);
      setUpdateNote("");
      setShowNewPersona(false);
      setMessageIsError(false);
      setMessage(data.message);
      setNewPersona({
        name: "",
        code: "",
        role: "",
        context: "",
        voice: "Clear, respectful Malaysian English or Bahasa Melayu using relevant role terminology.",
        category: "",
        priorities: "",
        antiPatterns: "",
        goodFeedbackExamples: "",
        badFeedbackExamples: "",
      });
      setNewFile(null);
      setNewSuggestions(null);
      setNewSelections(null);
    } catch (reason) {
      setMessageIsError(true);
      setError(reason instanceof Error ? reason.message : "Could not create this persona.");
    } finally {
      setSaving(false);
    }
  }

  function exportNewPersona() {
    setError("");
    try {
      const exported = buildNewProfile();
      const note = newNote.trim();
      if (!note) throw new Error("Add a short creation note before exporting.");
      exported.changelog_notes = [`${new Date().toISOString().slice(0, 10)} - ${note}`];
      saveDownload(exported);
      setMessageIsError(false);
      setMessage("Persona JSON downloaded. Add it to src/personas and commit it to GitHub.");
    } catch (reason) {
      setMessageIsError(true);
      setError(reason instanceof Error ? reason.message : "Could not export this persona.");
    }
  }

  function updatedPersona(note: string): PersonaProfile {
    if (!profile) throw new Error("Load a persona before exporting or saving.");
    const cleanedNote = note.trim();
    if (!cleanedNote) throw new Error("Add an update note so the calibration change is documented.");
    const corePriorities = cleanList(profile.core_priorities);
    const antiPatterns = cleanList(profile.anti_patterns_avoid_generic_feedback);
    const goodExamples = cleanList(profile.calibration_examples.good_critique_examples);
    const badExamples = cleanList(profile.calibration_examples.bad_critique_examples);
    if (!corePriorities.length || !antiPatterns.length || goodExamples.length < 2 || badExamples.length < 2) {
      throw new Error("Keep at least one priority and anti-pattern, plus two good and two bad feedback examples.");
    }
    const existingNotes = Array.isArray(profile.changelog_notes) ? profile.changelog_notes : [profile.changelog_notes];
    return {
      ...profile,
      core_priorities: corePriorities,
      anti_patterns_avoid_generic_feedback: antiPatterns,
      calibration_examples: {
        good_critique_examples: goodExamples,
        bad_critique_examples: badExamples,
      },
      reference_knowledge_base: cleanList(profile.reference_knowledge_base),
      changelog_notes: existingNotes.filter(Boolean).slice(-30),
    };
  }

  async function saveLocally() {
    setError("");
    setMessage("");
    setMessageIsError(false);
    let updated: PersonaProfile;
    try {
      updated = updatedPersona(updateNote);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not prepare this persona.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/personas", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...adminHeaders() },
        body: JSON.stringify({ profile: updated, updateNote: updateNote.trim() }),
      });
      const data: unknown = await response.json();
      if (!response.ok) {
        const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not save this persona.";
        if (response.status === 403 && detail.includes("only be saved from localhost")) {
          saveDownload({
            ...updated,
            changelog_notes: [
              ...(Array.isArray(updated.changelog_notes) ? updated.changelog_notes : [updated.changelog_notes]),
              `${new Date().toISOString().slice(0, 10)} - ${updateNote.trim()}`,
            ].slice(-30),
          });
          setMessageIsError(false);
          setMessage("This deployment cannot save persona files. Updated JSON was exported; commit it to src/personas and redeploy.");
          return;
        }
        throw new Error(detail);
      }
      if (!isRecord(data) || typeof data.message !== "string") throw new Error("The save route returned an unexpected response.");
      const savedProfile = parsePersona(data.persona);
      const updatedProfiles = sortPersonaProfiles(profiles.map((item) => item.id === savedProfile.id ? savedProfile : item));
      setProfiles(updatedProfiles);
      onProfilesChange(updatedProfiles);
      setProfile(savedProfile);
      setUpdateNote("");
      draftsRef.current[selectedId] = { profile: savedProfile, updateNote: "" };
      setMessage(data.message);
    } catch (reason) {
      setMessageIsError(true);
      setError(reason instanceof Error ? reason.message : "Could not save this persona.");
    } finally {
      setSaving(false);
    }
  }

  function exportJson() {
    setError("");
    setMessage("");
    try {
      const updated = updatedPersona(updateNote);
      const withNote = {
        ...updated,
        changelog_notes: [
          ...(Array.isArray(updated.changelog_notes) ? updated.changelog_notes : [updated.changelog_notes]),
          `${new Date().toISOString().slice(0, 10)} - ${updateNote.trim()}`,
        ].slice(-30),
      };
      saveDownload(withNote);
      setProfile(withNote);
      setUpdateNote("");
      draftsRef.current[withNote.id] = { profile: withNote, updateNote: "" };
      setMessageIsError(false);
      setMessage("Updated JSON downloaded. Replace the matching file in src/personas and commit the change.");
    } catch (reason) {
      setMessageIsError(true);
      setError(reason instanceof Error ? reason.message : "Could not export this persona.");
    }
  }

  async function deleteCustomPersona() {
    if (!profile || defaultPersonaIds.has(profile.id)) return;
    if (!window.confirm(`Delete the custom persona “${profile.name}”? This cannot be undone.`)) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/personas", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...adminHeaders() },
        body: JSON.stringify({ id: profile.id }),
      });
      const data: unknown = await response.json();
      if (!response.ok) {
        const detail = isRecord(data) && typeof data.error === "string" ? data.error : "Could not delete this persona.";
        throw new Error(detail);
      }
      const updatedProfiles = sortPersonaProfiles(profiles.filter((item) => item.id !== profile.id));
      delete draftsRef.current[profile.id];
      setProfiles(updatedProfiles);
      onProfilesChange(updatedProfiles);
      const next = updatedProfiles[0] || null;
      selectedIdRef.current = next?.id || "";
      setSelectedId(next?.id || "");
      setProfile(next);
      setUpdateNote("");
      setMessageIsError(false);
      setMessage("Custom persona deleted.");
    } catch (reason) {
      setMessageIsError(true);
      setError(reason instanceof Error ? reason.message : "Could not delete this persona.");
    } finally {
      setSaving(false);
    }
  }

  const categoryOptions = useMemo(
    () => sortPersonaCategories([
      ...PERSONA_CATEGORIES,
      ...profiles.flatMap((item) => {
        const category = getPersonaCategory(item);
        return category ? [category] : [];
      }),
    ]),
    [profiles],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-5"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="persona-studio-title"
        className="w-[95vw] max-h-[90vh] max-w-6xl overflow-y-auto rounded-2xl bg-slate-50 p-6 shadow-2xl sm:p-8"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-5 sm:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-800">Continuous calibration</p>
            <h2 id="persona-studio-title" className="mt-1 text-xl font-bold text-slate-900">Persona Studio</h2>
            <p className="mt-1 text-sm text-slate-500">Refine audience guidance and create new audience profiles.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Persona Studio" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </header>

        <nav aria-label="Choose a persona to calibrate" className="flex min-h-fit flex-wrap items-center gap-3 overflow-visible border-b border-slate-200 bg-white px-6 py-4 leading-normal">
          {profiles.map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => chooseProfile(item.id)}
              className={`min-h-fit rounded-full px-4 py-2.5 text-sm leading-normal transition ${selectedId === item.id && !showNewPersona ? "bg-[#1E3A8A] font-semibold text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
              aria-pressed={selectedId === item.id && !showNewPersona}
            >
              {profileLabel(item)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setShowNewPersona(true);
              setError("");
              setMessage("");
            }}
            className={`inline-flex min-h-fit items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold leading-normal transition ${showNewPersona ? "bg-crimson text-white shadow-sm" : "bg-rose-50 text-crimson hover:bg-rose-100"}`}
            aria-pressed={showNewPersona}
          >
            <Plus size={16} /> New Persona
          </button>
        </nav>

        <div className="min-h-fit space-y-6 overflow-visible py-6">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <LoaderCircle size={18} className="animate-spin" /> Loading persona guidance…
            </div>
          )}
          {!loading && error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              <AlertCircle size={18} className="mt-0.5 shrink-0" /> {error}
            </div>
          )}

          {!loading && showNewPersona && (
            <section className="space-y-5 rounded-xl border border-blue-200 bg-blue-50/50 p-5 sm:p-7">
              <div>
                <h3 className="text-lg font-bold text-navy">Create a new persona</h3>
                <p className="mt-1 text-sm text-slate-600">Describe the role, then generate starter rules with the AI service. You can review each suggestion before creating the profile.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm font-semibold text-slate-700">
                  Persona name
                  <input value={newPersona.name} onChange={(event) => setNewField("name", event.target.value)} maxLength={100} placeholder="Generation Plant Ops" className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Persona code (master survey)
                  <input value={newPersona.code} onChange={(event) => setNewField("code", event.target.value)} maxLength={20} placeholder="A2" className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <CategoryField
                  value={newPersona.category || undefined}
                  categories={categoryOptions}
                  onChange={(category) => setNewField("category", category || "")}
                />
                <label className="text-sm font-semibold text-slate-700 md:col-span-2">
                  Role & division
                  <input value={newPersona.role} onChange={(event) => setNewField("role", event.target.value)} maxLength={500} placeholder="Shift Engineer / Technician at Power Station" className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700 md:col-span-2">
                  Work environment & devices
                  <textarea rows={3} value={newPersona.context} onChange={(event) => setNewField("context", event.target.value)} maxLength={3000} placeholder="Control room desktop + rugged tablet on plant floor, shift handover..." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700 md:col-span-2">
                  Authentic language & tone
                  <textarea rows={2} value={newPersona.voice} onChange={(event) => setNewField("voice", event.target.value)} maxLength={1500} placeholder="Direct Malaysian English + relevant plant terminology..." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Core priorities (one per line)
                  <textarea rows={4} value={newPersona.priorities} onChange={(event) => setNewField("priorities", event.target.value)} maxLength={8000} placeholder="What must this audience know or be able to do?" className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Anti-patterns (one per line)
                  <textarea rows={4} value={newPersona.antiPatterns} onChange={(event) => setNewField("antiPatterns", event.target.value)} maxLength={8000} placeholder="What generic, risky or unhelpful advice should be avoided?" className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Good Feedback Examples (one per line)
                  <textarea rows={4} value={newPersona.goodFeedbackExamples} onChange={(event) => setNewField("goodFeedbackExamples", event.target.value)} maxLength={8000} placeholder="Specific, realistic feedback in this persona's voice." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Bad Feedback Examples (one per line)
                  <textarea rows={4} value={newPersona.badFeedbackExamples} onChange={(event) => setNewField("badFeedbackExamples", event.target.value)} maxLength={8000} placeholder="Robotic, generic, or off-character feedback not to repeat." className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
                </label>
              </div>

              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => onReferenceDrop(event, "new")}
                className="rounded-xl border-2 border-dashed border-blue-200 bg-white p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <FileText size={20} className="mt-0.5 text-blue-800" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Optional seed document</p>
                      <p className="mt-1 text-xs text-slate-500">Excel, CSV, Word, PDF or TXT · maximum 4 MB</p>
                      {newFile && <p className="mt-2 text-xs font-semibold text-blue-800">{newFile.name}</p>}
                    </div>
                  </div>
                  <button type="button" onClick={() => newFileInputRef.current?.click()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Choose file</button>
                  <input ref={newFileInputRef} type="file" accept={referenceAccept} className="hidden" onChange={(event) => onReferenceFileChange(event, "new")} />
                </div>
              </div>

              <label className="block text-sm font-semibold text-slate-700">
                Admin token (required on hosted deployments)
                <input type="password" autoComplete="off" value={adminToken} onChange={(event) => setAdminToken(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
              </label>
              <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
                <input type="checkbox" checked={privacyConfirmed} onChange={(event) => setPrivacyConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1E3A8A]" />
                <span>I am authorized to use this document with the AI service and have removed direct employee/customer identifiers and restricted operational data.</span>
              </label>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={generateNewPersonaSuggestions} disabled={generating} className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-950 disabled:opacity-60">
                  {generating ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
                  {newFile ? "Analyze Seed Document & Draft Rules" : "Auto-Generate Starter Priorities & Examples"}
                </button>
                <button type="button" onClick={exportNewPersona} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Download size={16} /> Export JSON</button>
                <button type="button" onClick={createPersona} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#B91C1C] disabled:opacity-60">
                  {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Plus size={16} />} Add New Persona
                </button>
              </div>
              {newSuggestions && newSelections && (
                <SuggestionReview
                  suggestions={newSuggestions}
                  selections={newSelections}
                  onToggle={(group, index) => toggleSelection(group, index, newSelections, setNewSelections)}
                />
              )}
              <label className="block text-sm font-semibold text-slate-700">
                Creation note
                <textarea rows={2} maxLength={500} value={newNote} onChange={(event) => setNewNote(event.target.value)} className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal" />
              </label>
            </section>
          )}

          {!loading && !showNewPersona && profile && (
            <>
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-bold text-blue-950">{profileLabel(profile)}</h3>
                    <p className="mt-1 text-sm text-blue-900">{profile.role}</p>
                    <p className="mt-2 text-sm leading-5 text-slate-600">{profile.context}</p>
                  </div>
                  {!defaultPersonaIds.has(profile.id) && (
                    <button
                      type="button"
                      onClick={deleteCustomPersona}
                      disabled={saving}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 size={14} /> Delete custom persona
                    </button>
                  )}
                </div>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <CategoryField
                  key={profile.id}
                  value={profile.category || getPersonaCategory(profile)}
                  categories={categoryOptions}
                  onChange={(category) => updateProfile({ ...profile, category })}
                />
                <p className="mt-2 text-xs leading-5 text-slate-500">The category determines which audience filter includes this persona on the evaluation screen.</p>
              </section>

              <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-blue-100 p-2 text-blue-900"><Sparkles size={19} /></div>
                  <div>
                    <h3 className="font-bold text-navy">Grounding Data & Auto-Calibration (Excel, Word, PDF)</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-600">Analyze an authorized, de-identified reference file. The AI service returns suggestions for review; the original file is not retained.</p>
                  </div>
                </div>
                <div
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => onReferenceDrop(event, "reference")}
                  className="mt-4 flex flex-col gap-3 rounded-xl border-2 border-dashed border-blue-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <Upload size={19} className="mt-0.5 text-blue-800" />
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{referenceFile ? referenceFile.name : "Drop a reference file here or choose one"}</p>
                      <p className="mt-1 text-xs text-slate-500">.xlsx, .xls, .csv, .docx, .pdf, .txt · maximum 4 MB</p>
                    </div>
                  </div>
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Choose file</button>
                  <input ref={fileInputRef} type="file" accept={referenceAccept} className="hidden" onChange={(event) => onReferenceFileChange(event, "reference")} />
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                  <label className="block text-xs font-semibold text-slate-700">
                    Admin token (required on hosted deployments)
                    <input type="password" autoComplete="off" value={adminToken} onChange={(event) => setAdminToken(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" />
                  </label>
                  <button type="button" onClick={analyzeReferenceFile} disabled={!referenceFile || analyzing} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-950 disabled:cursor-not-allowed disabled:opacity-50">
                    {analyzing ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />} Analyze File & Generate Persona Rules/Examples
                  </button>
                </div>
                <label className="mt-3 flex items-start gap-2 text-xs leading-5 text-slate-600">
                  <input type="checkbox" checked={privacyConfirmed} onChange={(event) => setPrivacyConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1E3A8A]" />
                  <span>I am authorized to use this document with the AI service and have removed direct employee/customer identifiers and restricted operational data.</span>
                </label>

                {referenceSuggestions && referenceSelections && (
                  <SuggestionReview
                    suggestions={referenceSuggestions}
                    selections={referenceSelections}
                    onToggle={(group, index) => toggleSelection(group, index, referenceSelections, setReferenceSelections)}
                    onApply={mergeReferenceSuggestions}
                  />
                )}

                <div className="mt-5 rounded-xl border border-blue-100 bg-white p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-800">Reference policy documents</h4>
                      <p className="mt-1 text-xs leading-5 text-slate-500">Extracted rules are attached to this persona and included in both evaluation modes after you save or export.</p>
                      <p className="mt-1 truncate text-xs font-medium text-blue-800">{policyFile?.name || "DOCX, XLSX, XLS, CSV, TXT or MD · max 4 MB"}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <input type="file" accept={policyFileAccept} className="sr-only" id="persona-policy-file" onChange={onPolicyFileChange} />
                      <label htmlFor="persona-policy-file" className="cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Choose file</label>
                      <button
                        type="button"
                        onClick={extractReferencePolicyRules}
                        disabled={!policyFile || extractingPolicy}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {extractingPolicy ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        Extract Rules
                      </button>
                    </div>
                  </div>
                  {profile.referenceDocuments.length ? (
                    <ul className="mt-4 space-y-3">
                      {profile.referenceDocuments.map((document) => (
                        <li key={document.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="inline-flex max-w-full items-center truncate rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-900">{document.fileName}</span>
                              <p className="mt-1 text-[11px] text-slate-500">Added {new Date(document.uploadedAt).toLocaleDateString()}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => updateProfile({
                                ...profile,
                                referenceDocuments: profile.referenceDocuments.filter((item) => item.id !== document.id),
                              })}
                              className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                              aria-label={`Remove ${document.fileName}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                          <ul className="mt-3 space-y-1.5">
                            {document.extractedRules.map((rule, index) => (
                              <li key={`${document.id}-${index}`} className="flex gap-2 text-xs leading-5 text-slate-600">
                                <span className="font-bold text-blue-700">•</span><span>{rule}</span>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-3 text-xs text-slate-500">No reference policy documents attached.</p>}
                </div>

                <div className="mt-5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">Saved reference knowledge</h4>
                  {profile.reference_knowledge_base.length ? (
                    <ul className="mt-2 space-y-2">
                      {profile.reference_knowledge_base.map((digest, index) => (
                        <li key={`${digest}-${index}`} className="flex items-start justify-between gap-3 rounded-lg border border-blue-100 bg-white p-3">
                          <p className="text-sm leading-5 text-slate-700">{digest}</p>
                          <button
                            type="button"
                            onClick={() => updateReferenceKnowledge(profile.reference_knowledge_base.filter((_, itemIndex) => itemIndex !== index))}
                            className="shrink-0 rounded px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-slate-500">No reference digests saved for this persona.</p>}
                </div>
              </section>

              <div className="grid gap-6 xl:grid-cols-2">
                <ListEditor
                  title="Core Priorities"
                  description="Concrete non-negotiables this audience expects the material to address."
                  items={profile.core_priorities}
                  onChange={(items) => updateList("core_priorities", items)}
                  placeholder="Name a specific requirement or decision criterion."
                  addLabel="Add Rule"
                />
                <ListEditor
                  title="Anti-Patterns (Stop Saying This)"
                  description="Generic, misleading or repetitive feedback the AI service must avoid."
                  items={profile.anti_patterns_avoid_generic_feedback}
                  onChange={(items) => updateList("anti_patterns_avoid_generic_feedback", items)}
                  placeholder="Describe an unhelpful response to avoid."
                  addLabel="Add Rule"
                />
                <ListEditor
                  title="Good Feedback Examples"
                  description="Specific, authentic critique that sets the quality benchmark. The AI service uses these as examples, not scripts."
                  items={profile.calibration_examples.good_critique_examples}
                  onChange={(items) => updateExamples("good_critique_examples", items)}
                  placeholder="Write an evidence-based example in this persona’s voice."
                  addLabel="Add Example"
                />
                <ListEditor
                  title="Bad Feedback Examples"
                  description="Robotic or overly generic feedback that should not be repeated."
                  items={profile.calibration_examples.bad_critique_examples}
                  onChange={(items) => updateExamples("bad_critique_examples", items)}
                  placeholder="Write a generic or repetitive response to avoid."
                  addLabel="Add Example"
                />
              </div>

              <div>
                <label htmlFor="persona-update-note" className="block text-sm font-bold text-slate-800">Update Note</label>
                <p className="mt-1 text-xs leading-5 text-slate-500">Required. This note is added to the persona changelog when saved or exported.</p>
                <textarea
                  id="persona-update-note"
                  rows={2}
                  maxLength={500}
                  value={updateNote}
                  onChange={(event) => {
                    const note = event.target.value;
                    setUpdateNote(note);
                    if (profile) draftsRef.current[profile.id] = { profile, updateNote: note };
                    setMessage("");
                    setError("");
                  }}
                  placeholder="Example: Added clearer mobile-data checks after field-team review."
                  className="mt-2 w-full resize-y rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm leading-5 text-slate-800"
                />
                <p className="mt-1 text-right text-xs text-slate-400">{updateNote.length}/500</p>
              </div>
            </>
          )}

          {(message || error) && !loading && (
            <p
              role={error ? "alert" : "status"}
              className={`mt-3 flex items-start gap-2 text-sm ${error || messageIsError ? "text-rose-700" : "text-emerald-700"}`}
            >
              {error || messageIsError
                ? <AlertCircle size={17} className="mt-0.5 shrink-0" />
                : <CheckCircle2 size={17} className="mt-0.5 shrink-0" />}
              {error || message}
            </p>
          )}
        </div>

        <footer className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-white px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">Local save works on localhost in development. On hosted deployments, export the JSON and commit it to GitHub.</p>
          {!showNewPersona && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button
                type="button"
                onClick={exportJson}
                disabled={!profile || loading}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download size={16} /> Export Updated JSON
              </button>
              <button
                type="button"
                onClick={saveLocally}
                disabled={!profile || loading || saving}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-crimson px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
                Save Locally
              </button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}
