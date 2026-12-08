import type {
  CalendarResponse, ContentResponse, DayResponse, GapItem, Health, JobRow, ModelsReport, PaperCard, PaperDetail, Worker,
} from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch("/api" + path, init);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      if (body && typeof body.detail === "string") detail = body.detail;
      else if (body?.detail) detail = JSON.stringify(body.detail);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const send = (method: string, body?: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const enc = encodeURIComponent;
const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? "?" + s : "";
};

export type ItemKind = "paper" | "question" | "gap" | "idea" | "note";

export interface Bookmark {
  key: string;
  paper_id: string;
  kind: ItemKind;
  paper_title: string;
  title: string;
  text: string;
}

/** A saved item as stored: bookmark + the user's note and project memberships. */
export interface SavedItem extends Bookmark {
  note: string;
  projects: number[];
  created_at: string;
  updated_at: string | null;
}

export interface Task { text: string; done: boolean }

export interface Project {
  id: number;
  name: string;
  question: string;
  status: "active" | "paused" | "done";
  notes: string;
  tasks: Task[];
  item_count: number;
  created_at: string;
  updated_at: string;
}

export interface Link { a: string; b: string; label: string; created_at: string }

export interface Library { items: SavedItem[]; projects: Project[]; links: Link[] }

export const api = {
  library: () => request<Library>("/library"),
  setBookmark: (item: Bookmark, saved: boolean, project_id?: number) =>
    request("/bookmarks", send("PUT", { ...item, saved, project_id })),
  editItem: (key: string, b: { note?: string; title?: string; text?: string }) =>
    request<SavedItem>("/bookmarks", send("PATCH", { key, ...b })),
  newNote: (b: { title: string; text?: string; project_id?: number }) => request<SavedItem>("/notes", send("POST", b)),
  newProject: (b: { name: string; question?: string; keys?: string[] }) => request<Project>("/projects", send("POST", b)),
  editProject: (id: number, b: Partial<Pick<Project, "name" | "question" | "status" | "notes" | "tasks">>) =>
    request<Project>(`/projects/${id}`, send("PATCH", b)),
  deleteProject: (id: number) => request(`/projects/${id}`, send("DELETE")),
  setMember: (id: number, key: string, member: boolean) => request(`/projects/${id}/items`, send("PUT", { key, member })),
  setLink: (a: string, b: string, linked: boolean, label = "") => request("/links", send("PUT", { a, b, label, linked })),
  health: () => request<Health>("/health"),
  calendar: (month?: string) => request<CalendarResponse>("/calendar" + qs({ month })),
  day: (day: string) => request<DayResponse>(`/days/${day}`),
  setDayDone: (day: string, done: boolean) => request<Pick<DayResponse, "day" | "done">>(`/days/${day}/done`, send("PUT", { done })),
  papers: (o: { q?: string; topic?: string; start?: string; end?: string; min_relevance?: number; starred?: boolean; limit?: number; offset?: number; sort?: string }) =>
    request<{ total: number; papers: PaperCard[] }>("/papers" + qs(o)),
  paper: (id: string) => request<PaperDetail>(`/papers/${id}`),
  content: (id: string, version?: number) => request<ContentResponse>(`/papers/${id}/content` + qs({ version })),
  action: (id: string, action: string, note?: string) => request<PaperDetail>(`/papers/${id}/actions`, send("POST", { action, note })),
  process: (id: string, what: string, model?: string) => request<{ job_id: string }>(`/papers/${id}/process`, send("POST", { what, model })),
  add: (id: string) => request<PaperDetail>("/papers", send("POST", { id })),
  gaps: (o: { start?: string; end?: string; topic?: string; source?: string; min_relevance?: number }) =>
    request<{ start: string; end: string; items: GapItem[]; total: number }>("/gaps" + qs(o)),
  brief: (day: string, model?: string) => request<{ job_id: string }>(`/briefs/${day}` + qs({ model }), send("POST")),
  topics: () => request<{ name: string; count_30d: number }[]>("/topics"),
  jobs: (o: { status?: string; kind?: string; limit?: number } = {}) =>
    request<{ stats: Record<string, Record<string, number>>; jobs: JobRow[] }>("/jobs" + qs(o)),
  retryJob: (id: string) => request("/jobs/" + enc(id) + "/retry", send("POST")),
  cancelJob: (id: string) => request("/jobs/" + enc(id), send("DELETE")),
  retryFailed: () => request<{ retried: number }>("/jobs/retry-failed", send("POST")),
  harvests: () => request<Record<string, string | number | null>[]>("/harvests"),
  harvestNow: () => request<{ job_ids: string[] }>("/harvest", send("POST")),
  backfill: (start: string, end: string) => request<{ job_ids: string[] }>("/backfill", send("POST", { start, end })),
  sweep: () => request<Record<string, number>>("/sweep", send("POST")),
  workers: () => request<{ role: string; workers: Worker[] }>("/workers"),
  models: () => request<ModelsReport>("/models"),
  routing: (b: { groups?: Record<string, string>; premium_default?: string; cloud_enabled?: boolean }) => request("/routing", send("PUT", b)),
  usage: () => request<Record<string, string | number>[]>("/usage"),
  profile: () => request<{ text: string; description: string; interests: { name: string; weight: number; keywords: string[] }[] }>("/profile"),
  saveProfile: (text: string) => request<{ rescored: number }>("/profile", send("PUT", { text })),
  settings: () => request<Record<string, string | number | boolean | string[]>>("/settings"),
};
