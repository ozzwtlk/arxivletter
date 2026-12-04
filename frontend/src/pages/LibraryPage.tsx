import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { ItemKind, Project, SavedItem } from "../api/client";
import { Icon } from "../components/Icon";
import { MdInline } from "../components/Md";
import { NewNoteButton, SavedItemCard } from "../components/Workspace";
import { KIND_ORDER, KINDS, STATUS_LABEL, useLibrary } from "../lib/library";
import { load, save } from "../lib/storage";

type Group = "kind" | "paper" | "none";

/** Left column shared by the library and project pages. */
export function WorkspaceNav({ current }: { current: "all" | "unfiled" | number }) {
  const { lib } = useLibrary();
  const items = lib?.items ?? [];
  const nav = useNavigate();
  return <aside className="ws-side">
    <nav className="ws-nav card">
      <Link to="/library" className={current === "all" ? "on" : ""}><Icon name="book" /> All saved <span className="ws-n">{items.length}</span></Link>
      <Link to="/library?view=unfiled" className={current === "unfiled" ? "on" : ""}><Icon name="layers" /> Not in a project <span className="ws-n">{items.filter((i) => !i.projects.length).length}</span></Link>
      <div className="ws-nav-head"><span className="eyebrow">Projects</span><span className="spacer" />
        <button type="button" className="icon-btn xs" title="Start a project" aria-label="Start a project" onClick={() => nav("/library?new=1")}><Icon name="plus" /></button>
      </div>
      {(lib?.projects ?? []).map((p) => <Link key={p.id} to={`/projects/${p.id}`} className={current === p.id ? "on" : ""} title={STATUS_LABEL[p.status]}>
        <span className={`status-dot s-${p.status}`} /><span className="ws-pname">{p.name}</span><span className="ws-n">{p.item_count}</span>
      </Link>)}
      {lib && !lib.projects.length && <p className="muted small ws-hint">No projects yet. Start one from any saved item, or with the + above.</p>}
    </nav>
  </aside>;
}

export function NewProjectForm({ keys = [], onDone }: { keys?: string[]; onDone?: () => void }) {
  const { newProject } = useLibrary();
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [question, setQuestion] = useState("");
  const [err, setErr] = useState("");
  return <form className="new-project card" onSubmit={async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try { const p = await newProject({ name: name.trim(), question, keys }); onDone?.(); nav(`/projects/${p.id}`); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
  }}>
    <h3>Start a project{keys.length ? ` with ${keys.length} saved item${keys.length > 1 ? "s" : ""}` : ""}</h3>
    <label className="field"><span>Name</span><input className="input" autoFocus required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Axion minihalo survival bounds" /></label>
    <label className="field"><span>Research question (optional, Markdown + math)</span>
      <textarea className="input" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What do you want to find out?" /></label>
    {err && <p role="alert" className="error small">{err}</p>}
    <div className="inline-form"><button className="btn btn-sm" type="submit">Create project</button>
      {onDone && <button type="button" className="btn btn-quiet btn-sm" onClick={onDone}>Cancel</button>}</div>
  </form>;
}

function ProjectTile({ p }: { p: Project }) {
  const done = p.tasks.filter((t) => t.done).length;
  return <Link to={`/projects/${p.id}`} className={`proj-tile card s-${p.status}`}>
    <div className="proj-tile-top"><span className={`status-dot s-${p.status}`} /><span className="small muted">{STATUS_LABEL[p.status]}</span></div>
    <strong className="proj-tile-name">{p.name}</strong>
    {p.question && <span className="proj-tile-q small"><MdInline src={p.question.slice(0, 140)} /></span>}
    <span className="small muted">{p.item_count} item{p.item_count === 1 ? "" : "s"}{p.tasks.length ? ` · ${done}/${p.tasks.length} steps` : ""}</span>
  </Link>;
}

/** Items grouped by kind (each kind its own colour) or by paper. */
export function GroupedItems({ items, group, projectId, selected, onSelect }: {
  items: SavedItem[]; group: Group; projectId?: number; selected?: Set<string>; onSelect?: (k: string, on: boolean) => void;
}) {
  const groups = useMemo(() => {
    if (group === "none") return [{ id: "all", head: null as ReactNode, items }];
    if (group === "kind") {
      return KIND_ORDER.map((k) => ({ id: k, kind: k, head: <><span className={`kdot kind-${k}`} />{KINDS[k].plural}</>, items: items.filter((i) => i.kind === k) }))
        .filter((g) => g.items.length);
    }
    const by = new Map<string, SavedItem[]>();
    for (const i of items) {
      const id = i.kind === "note" ? "" : i.paper_id;
      by.set(id, [...(by.get(id) ?? []), i]);
    }
    return [...by.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : 0)).map(([id, xs]) => ({
      id, head: id ? <><Link to={`/paper/${id}`}><MdInline src={xs[0].paper_title} /></Link><span className="muted arxiv-id">{id}</span></> : <>My notes</>, items: xs,
    }));
  }, [items, group]);
  return <>{groups.map((g) => <section key={g.id} className="ws-group">
    {g.head && <h2 className="ws-group-head">{g.head}<span className="ws-n">{g.items.length}</span></h2>}
    <div className="si-list">{g.items.map((i) => <SavedItemCard key={i.key} item={i} projectId={projectId}
      selected={selected?.has(i.key)} onSelect={onSelect && ((on) => onSelect(i.key, on))} />)}</div>
  </section>)}</>;
}

export function KindFilter({ items, kinds, setKinds }: { items: SavedItem[]; kinds: Set<ItemKind>; setKinds: (k: Set<ItemKind>) => void }) {
  return <div className="chips" role="group" aria-label="Filter by type">
    {KIND_ORDER.map((k) => {
      const n = items.filter((i) => i.kind === k).length;
      if (!n) return null;
      const on = kinds.has(k);
      return <button key={k} type="button" className={`kchip kind-${k} ${on ? "on" : ""}`} aria-pressed={on} onClick={() => {
        const s = new Set(kinds); if (on) s.delete(k); else s.add(k); setKinds(s);
      }}>{KINDS[k].plural} <span className="chip-n">{n}</span></button>;
    })}
    {kinds.size > 0 && <button type="button" className="link-btn small" onClick={() => setKinds(new Set())}>clear</button>}
  </div>;
}

export function matches(i: SavedItem, q: string) {
  const s = q.trim().toLowerCase();
  return !s || [i.title, i.paper_title, i.paper_id, i.text, i.note].some((x) => x.toLowerCase().includes(s));
}

export function GroupSwitch({ group, setGroup }: { group: Group; setGroup: (g: Group) => void }) {
  return <div className="seg" role="group" aria-label="Group by">
    {(["kind", "paper", "none"] as Group[]).map((g) => <button key={g} type="button" className={group === g ? "on" : ""}
      onClick={() => setGroup(g)}>{g === "kind" ? "By type" : g === "paper" ? "By paper" : "Newest"}</button>)}
  </div>;
}

export function useGroup(): [Group, (g: Group) => void] {
  const [group, setGroupState] = useState<Group>(() => load("axl.ws.group", "kind" as Group));
  return [group, (g) => { setGroupState(g); save("axl.ws.group", g); }];
}

export function LibraryPage() {
  const { lib, error } = useLibrary();
  const [params, setParams] = useSearchParams();
  const loc = useLocation();
  const view = params.get("view") === "unfiled" ? "unfiled" : "all";
  const creating = params.get("new") === "1";
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<Set<ItemKind>>(new Set());
  const [group, setGroup] = useGroup();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [startWith, setStartWith] = useState<string[] | null>(null);

  useEffect(() => {  // deep link from a "Saved" menu: /library#si-…
    if (!lib || !loc.hash) return;
    const el = document.getElementById(loc.hash.slice(1));
    if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2200); }
  }, [lib, loc.hash]);

  const scoped = (lib?.items ?? []).filter((i) => view === "all" || !i.projects.length);
  const visible = scoped.filter((i) => (!kinds.size || kinds.has(i.kind)) && matches(i, q));
  const closeNew = () => { const p = new URLSearchParams(params); p.delete("new"); setParams(p); };

  return <main className="page page-wide ws">
    <WorkspaceNav current={view} />
    <div className="ws-main">
      <div className="page-head">
        <div><span className="eyebrow">Library</span><h1>{view === "all" ? "Everything you saved" : "Not in a project yet"}</h1></div>
        <div className="inline-form">
          <NewNoteButton />
          <button type="button" className="btn btn-sm" onClick={() => setParams({ new: "1" })}><Icon name="plus" /> Start a project</button>
        </div>
      </div>

      {creating && <NewProjectForm onDone={closeNew} />}
      {startWith && <NewProjectForm keys={startWith} onDone={() => { setStartWith(null); setSelected(new Set()); }} />}

      {view === "all" && !!lib?.projects.length && <section className="proj-strip">
        {lib.projects.filter((p) => p.status !== "done").map((p) => <ProjectTile key={p.id} p={p} />)}
        {lib.projects.some((p) => p.status === "done") && <span className="muted small proj-strip-done">
          + {lib.projects.filter((p) => p.status === "done").length} finished (see sidebar)</span>}
      </section>}

      <div className="ws-toolbar">
        <input className="input" type="search" placeholder="Filter titles, text, notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter saved items" />
        <KindFilter items={scoped} kinds={kinds} setKinds={setKinds} />
        <span className="spacer" />
        <GroupSwitch group={group} setGroup={setGroup} />
      </div>

      {selected.size > 0 && <div className="sel-bar card">
        <strong>{selected.size} selected</strong>
        <button type="button" className="btn btn-sm" onClick={() => setStartWith([...selected])}>Start a project with these</button>
        <AddSelectedTo keys={[...selected]} onDone={() => setSelected(new Set())} />
        <span className="spacer" />
        <button type="button" className="link-btn small" onClick={() => setSelected(new Set())}>Clear selection</button>
      </div>}

      {error ? <p role="alert" className="error">{error}</p>
        : !lib ? <p>Loading…</p>
        : !lib.items.length ? <div className="card empty">
            <p>Nothing saved yet.</p>
            <p className="muted small">Use <strong>Save</strong> on papers, author statements, AI gaps and ideas — or write your own note. Then group them into projects, annotate and connect them.</p>
          </div>
        : !visible.length ? <p className="muted">Nothing matches.</p>
        : <GroupedItems items={visible} group={group} selected={selected}
            onSelect={(k, on) => setSelected((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; })} />}
    </div>
  </main>;
}

function AddSelectedTo({ keys, onDone }: { keys: string[]; onDone: () => void }) {
  const { lib, setMember } = useLibrary();
  const open = (lib?.projects ?? []).filter((p) => p.status !== "done");
  if (!open.length) return null;
  return <select className="input" value="" aria-label="Add selected to project" onChange={async (e) => {
    const id = Number(e.target.value);
    if (!id) return;
    for (const k of keys) await setMember(id, k, true);
    onDone();
  }}>
    <option value="">Add to project…</option>
    {open.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
  </select>;
}
