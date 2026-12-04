import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type Bookmark, type ItemKind, type Library, type Project, type SavedItem } from "../api/client";

/** Each kind of saved item has its own colour (CSS class `kind-<kind>` sets `--k`) and always a text label. */
export const KINDS: Record<ItemKind, { label: string; plural: string; short: string }> = {
  paper: { label: "Paper", plural: "Papers", short: "Paper" },
  question: { label: "Author statement", plural: "Author statements", short: "Authors" },
  gap: { label: "AI research gap", plural: "AI research gaps", short: "AI gap" },
  idea: { label: "AI research idea", plural: "AI research ideas", short: "AI idea" },
  note: { label: "My note", plural: "My notes", short: "Note" },
};
export const KIND_ORDER: ItemKind[] = ["note", "paper", "question", "gap", "idea"];
export const LINK_LABELS = ["related to", "builds on", "addresses", "supports", "contradicts", "same question as", "method for"];
export const STATUS_LABEL: Record<Project["status"], string> = { active: "Active", paused: "Paused", done: "Done" };

/** DOM id for a saved item (keys are JSON strings). */
export function keyId(key: string): string {
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h * 33) ^ key.charCodeAt(i)) >>> 0;
  return "si-" + h.toString(36);
}

/** True if removing the item would lose the user's own work (note, project membership, connections). */
export function hasWork(lib: Library | null, item: SavedItem | undefined): boolean {
  if (!item || !lib) return false;
  return !!item.note.trim() || item.projects.length > 0 || item.kind === "note"
    || lib.links.some((l) => l.a === item.key || l.b === item.key);
}

interface Store {
  lib: Library | null;
  error: string;
  byKey: Map<string, SavedItem>;
  reload: () => Promise<void>;
  toggle: (item: Bookmark, saved: boolean, projectId?: number) => Promise<void>;
  editItem: (key: string, patch: { note?: string; title?: string; text?: string }) => Promise<void>;
  newNote: (b: { title: string; text?: string; project_id?: number }) => Promise<SavedItem>;
  newProject: (b: { name: string; question?: string; keys?: string[] }) => Promise<Project>;
  editProject: (id: number, patch: Parameters<typeof api.editProject>[1]) => Promise<void>;
  deleteProject: (id: number) => Promise<void>;
  setMember: (id: number, key: string, member: boolean) => Promise<void>;
  setLink: (a: string, b: string, linked: boolean, label?: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try { setLib(await api.library()); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const store = useMemo<Store>(() => {
    const after = async <T,>(p: Promise<T>) => { const r = await p; await reload(); return r; };
    return {
      lib, error, reload,
      byKey: new Map((lib?.items ?? []).map((i) => [i.key, i])),
      toggle: (item, saved, projectId) => after(api.setBookmark(item, saved, projectId)).then(() => {}),
      editItem: async (key, patch) => {
        const updated = await api.editItem(key, patch);
        setLib((l) => l && { ...l, items: l.items.map((i) => (i.key === key ? updated : i)) });
      },
      newNote: (b) => after(api.newNote(b)),
      newProject: (b) => after(api.newProject(b)),
      editProject: async (id, patch) => {
        const p = await api.editProject(id, patch);
        setLib((l) => l && { ...l, projects: l.projects.map((x) => (x.id === id ? p : x)) });
      },
      deleteProject: (id) => after(api.deleteProject(id)).then(() => {}),
      setMember: (id, key, member) => after(api.setMember(id, key, member)).then(() => {}),
      setLink: (a, b, linked, label) => after(api.setLink(a, b, linked, label)).then(() => {}),
    };
  }, [lib, error, reload]);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useLibrary(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useLibrary outside LibraryProvider");
  return s;
}
