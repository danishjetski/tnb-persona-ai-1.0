import { createClient } from "@/lib/supabase/client";
import type {
  EvaluationSession,
  EvaluationVersion,
  MaterialType,
} from "@/lib/history-db";

export type AppRole = "user" | "admin";

export interface Profile {
  id: string;
  role: AppRole;
  email?: string;
  name?: string;
  full_name?: string;
}

export interface CreatorIdentity {
  email?: string;
  name?: string;
}

function toError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    const details = "details" in error && typeof error.details === "string" && error.details ? ` (${error.details})` : "";
    return new Error(`${error.message}${details}`);
  }
  return new Error(fallback);
}

function creatorIdentity(session: Record<string, unknown>, profiles: Map<string, Profile>): CreatorIdentity {
  const userId = typeof session.user_id === "string" ? session.user_id : "";
  const profile = profiles.get(userId);
  return {
    email: typeof session.creator_email === "string" ? session.creator_email : profile?.email,
    name: typeof session.creator_name === "string"
      ? session.creator_name
      : profile?.name || profile?.full_name,
  };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, email, full_name")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw toError(error, "Could not load user profile.");
  if (!data) return null;
  return {
    id: String(data.id),
    role: data.role === "admin" ? "admin" : "user",
    email: data.email ?? undefined,
    name: data.full_name ?? undefined,
    full_name: data.full_name ?? undefined,
  };
}

export async function listSupabaseSessions(adminView = false, userId?: string): Promise<(EvaluationSession & { creator?: CreatorIdentity })[]> {
  const supabase = createClient();
  let query = supabase
    .from("sessions")
    .select("id, user_id, title, created_at, updated_at, creator_email, creator_name");
  if (!adminView && userId) query = query.eq("user_id", userId);
  const { data: sessionRows, error: sessionError } = await query.order("updated_at", { ascending: false });
  if (sessionError) throw toError(sessionError, "Could not load evaluation sessions.");

  const rows = sessionRows ?? [];
  const sessionIds = rows.map((row) => row.id);
  const { data: roundRows, error: roundError } = sessionIds.length
    ? await supabase
        .from("rounds")
        .select("*")
        .in("session_id", sessionIds)
        .order("round_number", { ascending: true })
    : { data: [], error: null };
  if (roundError) throw toError(roundError, "Could not load evaluation rounds.");

  let profiles = new Map<string, Profile>();
  if (adminView) {
    const userIds = [...new Set(rows.map((row) => row.user_id).filter((id): id is string => typeof id === "string"))];
    if (userIds.length) {
      const { data: profileRows } = await supabase
        .from("profiles")
        .select("id, role, email, full_name")
        .in("id", userIds);
      profiles = new Map((profileRows ?? []).map((row) => [String(row.id), {
        id: String(row.id),
        role: row.role === "admin" ? "admin" : "user",
        email: row.email ?? undefined,
        name: row.full_name ?? undefined,
        full_name: row.full_name ?? undefined,
      }]));
    }
  }

  const roundsBySession = new Map<string, EvaluationVersion[]>();
  for (const round of roundRows ?? []) {
    const sessionId = String(round.session_id);
    const versions = roundsBySession.get(sessionId) ?? [];
    const base = {
      versionNumber: Number(round.round_number),
      timestamp: round.timestamp ?? round.created_at ?? new Date().toISOString(),
      materialType: (round.material_type ?? "text") as MaterialType,
      materialTitle: round.material_title ?? undefined,
      format: round.format ?? undefined,
      targetVideoDurationSeconds: round.target_video_duration_seconds ?? undefined,
      detectedDurationSeconds: round.detected_duration_seconds ?? undefined,
      startTimeSeconds: round.start_time_seconds ?? undefined,
      endTimeSeconds: round.end_time_seconds ?? undefined,
      fileName: round.file_name ?? undefined,
      fileMimeType: round.file_mime_type ?? undefined,
      textContent: round.text_content ?? "",
      selectedPersonas: Array.isArray(round.selected_personas) ? round.selected_personas : [],
      scoreDisplayMode: round.score_display_mode === "exact" ? "exact" : "half",
    };
    const version = round.mode === "brief"
      ? { ...base, mode: "brief" as const, fullResults: round.full_results }
      : {
          ...base,
          mode: "evaluate" as const,
          overallScore: Number(round.overall_score ?? 0),
          fullResults: round.full_results,
        };
    versions.push(version as EvaluationVersion);
    roundsBySession.set(sessionId, versions);
  }

  return rows.map((row) => ({
    id: String(row.id),
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    versions: (roundsBySession.get(String(row.id)) ?? []).sort((a, b) => a.versionNumber - b.versionNumber),
    creator: creatorIdentity(row as unknown as Record<string, unknown>, profiles),
  }));
}

export async function saveSupabaseSession(session: EvaluationSession): Promise<void> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Sign in before saving evaluation history.");

  const profile = await getProfile(auth.user.id).catch(() => null);

  const { error: sessionError } = await supabase.from("sessions").upsert({
    id: session.id,
    user_id: auth.user.id,
    title: session.title,
    created_at: session.createdAt,
    updated_at: session.updatedAt,
    creator_email: auth.user.email ?? profile?.email ?? null,
    creator_name: profile?.full_name ?? profile?.name ?? null,
  }, { onConflict: "id" });
  if (sessionError) throw toError(sessionError, "Could not save evaluation session.");

  const rounds = session.versions.map((version) => ({
    session_id: session.id,
    round_number: version.versionNumber,
    timestamp: version.timestamp,
    mode: version.mode,
    material_type: version.materialType,
    material_title: version.materialTitle ?? null,
    format: version.format ?? null,
    target_video_duration_seconds: version.targetVideoDurationSeconds ?? null,
    detected_duration_seconds: version.detectedDurationSeconds ?? null,
    start_time_seconds: version.startTimeSeconds ?? null,
    end_time_seconds: version.endTimeSeconds ?? null,
    file_name: version.fileName ?? null,
    file_mime_type: version.fileMimeType ?? null,
    text_content: version.textContent,
    selected_personas: version.selectedPersonas,
    score_display_mode: version.scoreDisplayMode,
    overall_score: version.mode === "evaluate" ? version.overallScore : null,
    full_results: version.fullResults,
  }));

  if (rounds.length) {
    const { error: roundError } = await supabase
      .from("rounds")
      .upsert(rounds, { onConflict: "session_id,round_number" });
    if (roundError) throw toError(roundError, "Could not save evaluation round.");
  }
}

export async function renameSupabaseSession(id: string, title: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("sessions")
    .update({ title, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw toError(error, "Could not rename evaluation session.");
}

export async function deleteSupabaseSession(id: string): Promise<void> {
  const supabase = createClient();
  const { error: roundsError } = await supabase.from("rounds").delete().eq("session_id", id);
  if (roundsError) throw toError(roundsError, "Could not delete session rounds.");
  const { error } = await supabase.from("sessions").delete().eq("id", id);
  if (error) throw toError(error, "Could not delete evaluation session.");
}

export async function clearSupabaseSessions(userId: string): Promise<void> {
  const supabase = createClient();
  const { data, error: fetchError } = await supabase.from("sessions").select("id").eq("user_id", userId);
  if (fetchError) throw toError(fetchError, "Could not load sessions to clear.");
  const ids = (data ?? []).map((row) => row.id);
  if (ids.length) {
    const { error: roundsError } = await supabase.from("rounds").delete().in("session_id", ids);
    if (roundsError) throw toError(roundsError, "Could not delete session rounds.");
  }
  const { error } = await supabase.from("sessions").delete().eq("user_id", userId);
  if (error) throw toError(error, "Could not clear evaluation sessions.");
}