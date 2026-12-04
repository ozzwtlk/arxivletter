import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ItemKind, SavedItem } from "../api/client";
import { hasWork, keyId, KINDS, LINK_LABELS, useLibrary } from "../lib/library";
import { Icon } from "./Icon";
import { Md, MdInline } from "./Md";

export function KindPill({ kind }: { kind: ItemKind }) {
  return <span className={`kpill kind-${kind}`}>{KINDS[kind].label}</span>;
}

/** Markdown text that is either shown or edited in place. Ctrl/⌘+Enter saves, Esc cancels. */
export function EditableMd({ value, onSave, placeholder, empty, rows = 5, startEditing = false, onCancel }: {
  value: string; onSave: (v: string) => Promise<void>; placeholder: string; empty?: ReactNode; rows?: number;
  startEditing?: boolean; onCancel?: () => void;
}) {
  const [editing, setEditing] = useState(startEditing);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (!editing) setDraft(value); }, [value, editing]);
  async function save() {
    setBusy(true); setErr("");
    try { await onSave(draft); setEditing(false); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  function cancel() { setDraft(value); setEditing(false); onCancel?.(); }
  if (!editing) {
    return value.trim()
      ? <div className="editable" role="button" tabIndex={0} title="Click to edit"
          onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) setEditing(true); }}
          onKeyDown={(e) => { if (e.key === "Enter") setEditing(true); }}><Md src={value} /></div>
      : <>{empty ?? <button type="button" className="link-btn small" onClick={() => setEditing(true)}>{placeholder}</button>}</>;
  }
  return <div className="md-editor">
    <textarea className="input" autoFocus rows={Math.max(rows, Math.min(24, draft.split("\n").length + 1))} value={draft}
      placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); }
        if (e.key === "Escape") cancel();
      }} />
    <div className="md-editor-bar">
      <span className="muted small">Markdown + $math$ · Ctrl+Enter saves</span>
      <span className="spacer" />
      <button type="button" className="btn btn-quiet btn-sm" onClick={cancel} disabled={busy}>Cancel</button>
      <button type="button" className="btn btn-sm" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </div>
    {err && <p role="alert" className="error small">{err}</p>}
  </div>;
}

/** Modal list of saved items to choose from (connect, add to project). */
export function ItemPicker({ title, exclude, onPick, onClose, withLabel, multi }: {
  title: string; exclude: Set<string>; onPick: (keys: string[], label: string) => Promise<void>; onClose: () => void;
  withLabel?: boolean; multi?: boolean;
}) {
  const { lib } = useLibrary();
  const [q, setQ] = useState("");
  const [label, setLabel] = useState(LINK_LABELS[0]);
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const dlg = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  const items = (lib?.items ?? []).filter((i) => !exclude.has(i.key)).filter((i) => {
    const s = q.trim().toLowerCase();
    return !s || [i.title, i.paper_title, i.paper_id, i.text, i.note].some((x) => x.toLowerCase().includes(s));
  });
  async function pick(keys: string[]) {
    setBusy(true); setErr("");
    try { await onPick(keys, label); onClose(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }
  return <div className="modal-wrap" onMouseDown={(e) => { if (!dlg.current?.contains(e.target as Node)) onClose(); }}>
    <div className="modal card" role="dialog" aria-modal="true" aria-label={title} ref={dlg}>
      <div className="modal-head"><h3>{title}</h3><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="x" /></button></div>
      <div className="modal-tools">
        <input className="input" autoFocus type="search" placeholder="Filter saved items…" value={q} onChange={(e) => setQ(e.target.value)} />
        {withLabel && <label className="field"><span>Relation</span>
          <input className="input" list="link-labels" value={label} onChange={(e) => setLabel(e.target.value)} />
          <datalist id="link-labels">{LINK_LABELS.map((l) => <option key={l} value={l} />)}</datalist>
        </label>}
      </div>
      {err && <p role="alert" className="error small">{err}</p>}
      <ul className="pick-list">
        {items.length === 0 && <li className="muted small">Nothing to choose from.</li>}
        {items.map((i) => <li key={i.key}>
          <button type="button" className={`pick kind-${i.kind} ${sel.includes(i.key) ? "on" : ""}`} disabled={busy}
            onClick={() => multi ? setSel((s) => s.includes(i.key) ? s.filter((k) => k !== i.key) : [...s, i.key]) : pick([i.key])}>
            {multi && <input type="checkbox" readOnly checked={sel.includes(i.key)} tabIndex={-1} />}
            <KindPill kind={i.kind} />
            <span className="pick-title"><MdInline src={i.title} /></span>
            {i.kind !== "paper" && i.paper_id && <span className="muted small pick-src">{i.paper_id}</span>}
          </button>
        </li>)}
      </ul>
      {multi && <div className="modal-foot">
        <span className="muted small">{sel.length} selected</span><span className="spacer" />
        <button type="button" className="btn btn-sm" disabled={busy || !sel.length} onClick={() => pick(sel)}>Add</button>
      </div>}
    </div>
  </div>;
}

/** One saved item with its note, projects and connections. `projectId` = shown inside that project. */
export function SavedItemCard({ item, projectId, selected, onSelect }: {
  item: SavedItem; projectId?: number; selected?: boolean; onSelect?: (on: boolean) => void;
}) {
  const store = useLibrary();
  const { lib, byKey } = store;
  const [noteOpen, setNoteOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [err, setErr] = useState("");
  const links = useMemo(() => (lib?.links ?? []).filter((l) => l.a === item.key || l.b === item.key)
    .map((l) => ({ ...l, other: byKey.get(l.a === item.key ? l.b : l.a) })).filter((l) => l.other), [lib, byKey, item.key]);
  const projects = (lib?.projects ?? []).filter((p) => item.projects.includes(p.id));
  const others = (lib?.projects ?? []).filter((p) => !item.projects.includes(p.id) && p.status !== "done");
  const long = item.text.length > 420;
  const run = async (fn: () => Promise<unknown>) => {
    setErr("");
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const paperLink = `/paper/${item.paper_id}`;

  return <article id={keyId(item.key)} className={`si card kind-${item.kind} ${selected ? "selected" : ""}`}>
    <div className="si-top">
      {onSelect && <input type="checkbox" className="si-check" checked={!!selected} aria-label="Select"
        onChange={(e) => onSelect(e.target.checked)} />}
      <KindPill kind={item.kind} />
      {item.kind !== "paper" && item.kind !== "note" && <Link to={paperLink} className="si-src small">arXiv:{item.paper_id}</Link>}
      <span className="spacer" />
      <div className="si-actions">
        <button type="button" className="tool-btn" title="Write a note" onClick={() => setNoteOpen(true)}><Icon name="pencil" /> Note</button>
        <button type="button" className="tool-btn" title="Connect to another saved item" onClick={() => setConnecting(true)}><Icon name="link" /> Connect</button>
        {projectId !== undefined
          ? <button type="button" className="tool-btn" title="Remove from this project (stays in the library)"
              onClick={() => run(() => store.setMember(projectId, item.key, false))}><Icon name="x" /> Remove</button>
          : <button type="button" className="tool-btn" title="Remove from library" onClick={() => {
              if (hasWork(lib, item) && !window.confirm("Remove this item together with its note, project memberships and connections?")) return;
              run(() => store.toggle(item, false));
            }}><Icon name="trash" /></button>}
      </div>
    </div>

    {item.kind === "note"
      ? <NoteBody item={item} />
      : <>
          <h3 className="si-title">{item.kind === "paper" ? <Link to={paperLink}><MdInline src={item.title} /></Link> : <MdInline src={item.title} />}</h3>
          {item.text && <div className={`si-text ${long && !expanded ? "clamped" : ""}`}><Md src={item.text} /></div>}
          {long && <button type="button" className="link-btn small" onClick={() => setExpanded((x) => !x)}>{expanded ? "Show less" : "Show more"}</button>}
          {item.kind !== "paper" && <div className="si-from small muted">from <Link to={paperLink}><MdInline src={item.paper_title} /></Link></div>}
        </>}

    {item.kind !== "note" && (item.note.trim() || noteOpen) && <div className="si-note">
      <span className="eyebrow">My note</span>
      <EditableMd value={item.note} placeholder="What do you think about this? Next step?" startEditing={noteOpen && !item.note.trim()}
        onCancel={() => setNoteOpen(false)} onSave={async (v) => { await store.editItem(item.key, { note: v }); setNoteOpen(false); }} />
    </div>}

    {links.length > 0 && <ul className="si-links">
      {links.map((l) => <li key={l.a + "|" + l.b}>
        <Icon name="link" /><span className="muted">{l.label || "related to"}</span>
        <a href={`#${keyId(l.other!.key)}`} className={`link-chip kind-${l.other!.kind}`} onClick={(e) => {
          const el = document.getElementById(keyId(l.other!.key));
          if (el) { e.preventDefault(); el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2200); }
        }}><span className="link-kind">{KINDS[l.other!.kind].short}</span> <MdInline src={l.other!.title.slice(0, 90)} /></a>
        <button type="button" className="icon-btn xs" aria-label="Remove connection" onClick={() => run(() => store.setLink(l.a, l.b, false))}><Icon name="x" /></button>
      </li>)}
    </ul>}

    {projectId === undefined && <div className="si-projects">
      {projects.map((p) => <span key={p.id} className="proj-chip">
        <span className={`status-dot s-${p.status}`} /><Link to={`/projects/${p.id}`}>{p.name}</Link>
        <button type="button" className="icon-btn xs" aria-label={`Remove from ${p.name}`} onClick={() => run(() => store.setMember(p.id, item.key, false))}><Icon name="x" /></button>
      </span>)}
      <select className="proj-add" value="" aria-label="Add to project" onChange={async (e) => {
        const v = e.target.value;
        if (v === "new") {
          const name = window.prompt("Name of the new project", item.title.slice(0, 80));
          if (name?.trim()) run(() => store.newProject({ name: name.trim(), keys: [item.key] }));
        } else if (v) run(() => store.setMember(Number(v), item.key, true));
      }}>
        <option value="">{projects.length ? "＋ project" : "＋ Add to project"}</option>
        {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        <option value="new">Start a new project…</option>
      </select>
    </div>}
    {err && <p role="alert" className="error small">{err}</p>}

    {connecting && <ItemPicker title="Connect to…" withLabel exclude={new Set([item.key, ...links.map((l) => l.other!.key)])}
      onClose={() => setConnecting(false)} onPick={async ([k], label) => store.setLink(item.key, k, true, label)} />}
  </article>;
}

function NoteBody({ item }: { item: SavedItem }) {
  const { editItem } = useLibrary();
  const [editTitle, setEditTitle] = useState(false);
  const [title, setTitle] = useState(item.title);
  useEffect(() => setTitle(item.title), [item.title]);
  return <>
    {editTitle
      ? <input className="input si-title-input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)}
          onBlur={async () => { if (title.trim() && title !== item.title) await editItem(item.key, { title: title.trim() }); setEditTitle(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setTitle(item.title); setEditTitle(false); } }} />
      : <h3 className="si-title" role="button" tabIndex={0} title="Click to rename" onClick={() => setEditTitle(true)}
          onKeyDown={(e) => { if (e.key === "Enter") setEditTitle(true); }}><MdInline src={item.title} /></h3>}
    <EditableMd value={item.text} placeholder="Write the note…" onSave={(v) => editItem(item.key, { text: v })} />
  </>;
}

/** Inline form: title for a new free-standing note. */
export function NewNoteButton({ projectId, className = "btn btn-quiet btn-sm" }: { projectId?: number; className?: string }) {
  const { newNote } = useLibrary();
  return <button type="button" className={className} onClick={async () => {
    const title = window.prompt("Note title");
    if (!title?.trim()) return;
    const n = await newNote({ title: title.trim(), project_id: projectId });
    setTimeout(() => document.getElementById(keyId(n.key))?.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
  }}><Icon name="pencil" /> New note</button>;
}
