import type { EvaluationResult, PersonaId, PreDesignResult, ScoringPrecision } from "@/lib/types";

export type EvaluationMode = "evaluate" | "brief";
export type MaterialType = "image" | "video" | "text" | "brief";

interface EvaluationVersionBase {
  versionNumber: number;
  timestamp: string;
  materialType: MaterialType;
  materialTitle?: string;
  format?: string;
  fileName?: string;
  fileMimeType?: string;
  fileBlob?: Blob;
  textContent: string;
  selectedPersonas: PersonaId[];
  scoreDisplayMode: ScoringPrecision;
}

export type EvaluationVersion =
  | (EvaluationVersionBase & {
      mode: "brief";
      overallScore?: undefined;
      fullResults: PreDesignResult;
    })
  | (EvaluationVersionBase & {
      mode: "evaluate";
      overallScore: number;
      fullResults: EvaluationResult;
    });

export interface EvaluationSession {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  versions: EvaluationVersion[];
}

const databaseName = "tnb_persona_sessions_db";
const databaseVersion = 1;
const sessionsStoreName = "sessions";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function storedStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function normalizeBriefVersion(version: EvaluationVersion): EvaluationVersion {
  if (version.mode !== "brief") return version;

  const rawResults: unknown = version.fullResults;
  if (!isRecord(rawResults)) return version;

  const rawBlueprint = isRecord(rawResults.preDesignBlueprint) ? rawResults.preDesignBlueprint : {};
  const rawGuidance = Array.isArray(rawResults.personaGuidance)
    ? rawResults.personaGuidance
    : Array.isArray(rawResults.evaluations)
      ? rawResults.evaluations
      : [];
  const personaGuidance = rawGuidance.flatMap((item) => {
    if (!isRecord(item) || typeof item.personaId !== "string") return [];
    const considerations = storedStrings(item.keyConsiderations);
    if (!considerations.length) {
      considerations.push(...storedStrings(item.mustHaves), ...storedStrings(item.whatWorks), ...storedStrings(item.whatFails));
    }
    return [{
      personaId: item.personaId,
      advice: typeof item.advice === "string" ? item.advice : typeof item.immediateReaction === "string" ? item.immediateReaction : "Use this audience perspective to refine the concept before production.",
      idealHook: typeof item.idealHook === "string" ? item.idealHook : "",
      keyConsiderations: considerations,
    }];
  });
  const rawZones = Array.isArray(rawBlueprint.visualWireframeZones) ? rawBlueprint.visualWireframeZones : [];
  const visualWireframeZones = rawZones.flatMap((zone) =>
    isRecord(zone) && typeof zone.label === "string" && typeof zone.content === "string"
      ? [{ label: zone.label, content: zone.content }]
      : [],
  );
  const fallbackZones = /video|promo/i.test(version.format || "")
    ? [
      { label: "0–3s: Attention Hook", content: "Open with a clear visual and concise hook." },
      { label: "3–10s: Workplace Problem / Context", content: "Show the relevant workplace context." },
      { label: "10–25s: Solution & 3-Step Demo", content: "Demonstrate three clear actions." },
      { label: "25–30s: Direct Access CTA & Governance/UAT Disclaimer", content: "Close with verified access guidance and the appropriate disclaimer." },
    ]
    : /whatsapp|email/i.test(version.format || "")
      ? [
        { label: "Hook / Subject Line", content: "Lead with a clear, relevant hook." },
        { label: "3-Bullet Key Info", content: "Present the essential information in three short bullets." },
        { label: "Mobile-Friendly CTA Link", content: "Provide a verified, mobile-friendly action link." },
        { label: "Governance/UAT Footer", content: "Add the relevant review and governance note." },
      ]
      : [
        { label: "Top Header & Division Branding", content: "Show the approved TNB identity and issuing division." },
        { label: "Main Visual / Gambar", content: "Use one clear, relevant visual with sufficient negative space." },
        { label: "Key Info & 3-Step Action", content: "Show the key information as three actionable steps." },
        { label: "Bottom QR / Direct Access & Governance/UAT Disclaimer", content: "Include verified access and governance details." },
      ];

  const normalizedResults: PreDesignResult = {
    personaGuidance,
    preDesignBlueprint: {
      personaMustHaves: storedStrings(rawBlueprint.personaMustHaves),
      visualWireframeZones: visualWireframeZones.length === 4 ? visualWireframeZones : fallbackZones,
      readyToUseDraftCopy: typeof rawBlueprint.readyToUseDraftCopy === "string"
        ? rawBlueprint.readyToUseDraftCopy
        : version.textContent || "",
      visualDesignerDirection: typeof rawBlueprint.visualDesignerDirection === "string"
        ? rawBlueprint.visualDesignerDirection
        : "Use a clear, accessible visual hierarchy and verify all operational details before circulation.",
    },
  };
  return { ...version, fullResults: normalizedResults };
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support IndexedDB evaluation history."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(sessionsStoreName)) {
        const store = database.createObjectStore(sessionsStoreName, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => {
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error || new Error("Could not open evaluation history storage."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Evaluation history storage is busy in another tab. Close other app tabs and retry."));
    };
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    let transaction: IDBTransaction;
    let request: IDBRequest<T>;
    let result: T;
    let settled = false;
    const fail = (reason: Error) => {
      if (settled) return;
      settled = true;
      database.close();
      reject(reason);
    };

    try {
      transaction = database.transaction(sessionsStoreName, mode);
      request = operation(transaction.objectStore(sessionsStoreName));
    } catch (reason) {
      fail(reason instanceof Error ? reason : new Error("Could not start evaluation history storage transaction."));
      return;
    }

    request.onsuccess = () => {
      result = request.result;
    };
    request.onerror = () => fail(request.error || new Error("Evaluation history storage request failed."));
    transaction.onabort = () => fail(transaction.error || new Error("Evaluation history storage transaction was aborted."));
    transaction.onerror = () => fail(transaction.error || new Error("Evaluation history storage transaction failed."));
    transaction.oncomplete = () => {
      if (settled) return;
      settled = true;
      database.close();
      resolve(result);
    };
  }));
}

export async function listEvaluationSessions(): Promise<EvaluationSession[]> {
  const sessions = await runTransaction("readonly", (store) => store.getAll());
  return sessions
    .map((session) => ({
      ...session,
      versions: session.versions.map(normalizeBriefVersion),
    }))
    .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
}

export function saveEvaluationSession(session: EvaluationSession): Promise<IDBValidKey> {
  return runTransaction("readwrite", (store) => store.put(session));
}

export function updateSessionTitle(id: string, title: string): Promise<EvaluationSession> {
  const cleanedTitle = title.trim();
  if (!cleanedTitle) {
    return Promise.reject(new Error("A session title cannot be empty."));
  }

  return openDatabase().then((database) => new Promise<EvaluationSession>((resolve, reject) => {
    let updatedSession: EvaluationSession | undefined;
    let settled = false;
    const fail = (reason: Error) => {
      if (settled) return;
      settled = true;
      database.close();
      reject(reason);
    };

    let transaction: IDBTransaction;
    try {
      transaction = database.transaction(sessionsStoreName, "readwrite");
    } catch (reason) {
      fail(reason instanceof Error ? reason : new Error("Could not start evaluation history storage transaction."));
      return;
    }

    const store = transaction.objectStore(sessionsStoreName);
    const request = store.get(id);
    request.onsuccess = () => {
      const session = request.result as EvaluationSession | undefined;
      if (!session) {
        fail(new Error("This evaluation session no longer exists."));
        return;
      }

      updatedSession = {
        ...session,
        title: cleanedTitle,
        updatedAt: new Date().toISOString(),
      };
      const putRequest = store.put(updatedSession);
      putRequest.onerror = () => fail(putRequest.error || new Error("Could not save the session title."));
    };
    request.onerror = () => fail(request.error || new Error("Could not read the evaluation session."));
    transaction.onabort = () => fail(transaction.error || new Error("Evaluation history storage transaction was aborted."));
    transaction.onerror = () => fail(transaction.error || new Error("Evaluation history storage transaction failed."));
    transaction.oncomplete = () => {
      if (settled) return;
      if (!updatedSession) {
        fail(new Error("Could not update the evaluation session title."));
        return;
      }
      settled = true;
      database.close();
      resolve(updatedSession);
    };
  }));
}

export function deleteEvaluationSession(id: string): Promise<undefined> {
  return runTransaction("readwrite", (store) => store.delete(id));
}

export function clearEvaluationSessions(): Promise<undefined> {
  return runTransaction("readwrite", (store) => store.clear());
}
