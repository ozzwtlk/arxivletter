import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { ItemKind, Project, Task } from "../api/client";
import { Icon } from "../components/Icon";
import { MdInline } from "../components/Md";
import { EditableMd, ItemPicker, NewNoteButton } from "../components/Workspace";
import { KINDS, keyId, STATUS_LABEL, useLibrary } from "../lib/library";
import { GroupedItems, GroupSwitch, KindFilter, matches, useGroup, WorkspaceNav } from "./LibraryPage";

export function ProjectPage() {
  const { id } = useParams();
  const pid = Number(id);
  const { lib, error } = useLibrary();
  const p = lib?.projects.find((x) => x.id === pid);
  if (error) return <main className="page"><p role="alert" className="error">{error}</p></main>;
  if (!lib) return <main className="page"><p>Loading…</p></main>;
  if (!p) return <main className="page"><p>Project not found. <Link to="/library">Library</Link></p></main>;
  return <ProjectView p={p} />;
}

function ProjectView({ p }: { p: Project }) {
  const { lib, editProject, deleteProject, setMember } = useLibrary();
  const nav = useNavigate();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [kinds, setKinds] = useState<Set<ItemKind>>(new Set());
  const [group, setGroup] = useGroup();
  const items = (lib?.items ?? []).filter((i) => i.projects.includes(p.id));
  const visible = items.filter((i) => (!kinds.size || kinds.has(i.kind)) && matches(i, q));
  const inProject = new Set(items.map((i) => i.key));
  const links = (lib?.links ?? []).filter((l) => inProject.has(l.a) && inProject.has(l.b));
  const byKey = new Map(items.map((i) => [i.key, i]));
  const papers = [...new Map(items.filter((i) => i.paper_id).map((i) => [i.paper_id, i.paper_title])).entries()];

  return <main className="page page-wide ws">
    <WorkspaceNav current={p.id} />
    <div className="ws-main proj">
      <div className="crumbs"><Link to="/library">Library</Link> / <span>Project</span></div>
      <div className="proj-head">
        <ProjectName p={p} />
        <div className="seg" role="group" aria-label="Status">
          {(["active", "paused", "done"] as const).map((s) => <button key={s} type="button" className={p.status === s ? "on" : ""}
            onClick={() => editProject(p.id, { status: s })}>{STATUS_LABEL[s]}</button>)}
        </div>
        <button type="button" className="icon-btn" title="Delete project (saved items stay in the library)" aria-label="Delete project"
          onClick={async () => {
            if (!window.confirm(`Delete the project “${p.name}”? Its notebook and steps are lost; saved items stay in your library.`)) return;
            await deleteProject(p.id);
            nav("/library");
          }}><Icon name="trash" /></button>
      </div>
      <div className="proj-q">
        <span className="eyebrow">Research question</span>
        <EditableMd value={p.question} rows={2} placeholder="＋ State the question this project answers"
          onSave={(v) => editProject(p.id, { question: v })} />
      </div>

      <div className="proj-grid">
        <div className="proj-col">
          <section className="proj-notebook card">
            <div className="sec-title-row"><h2><Icon name="pencil" /> Notebook</h2><span className="muted small">updated {p.updated_at.slice(0, 16).replace("T", " ")} UTC</span></div>
            <EditableMd value={p.notes} rows={8}
              placeholder="＋ Start the notebook: ideas, derivations, log of what you tried…"
              onSave={(v) => editProject(p.id, { notes: v })} />
          </section>

          <section>
            <div className="sec-title-row">
              <h2><Icon name="layers" /> Material <span className="ws-n">{items.length}</span></h2>
              <div className="inline-form">
                <NewNoteButton projectId={p.id} />
                <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" /> Add from library</button>
              </div>
            </div>
            {items.length > 0 && <div className="ws-toolbar">
              <input className="input" type="search" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter project items" />
              <KindFilter items={items} kinds={kinds} setKinds={setKinds} />
              <span className="spacer" />
              <GroupSwitch group={group} setGroup={setGroup} />
            </div>}
            {!items.length
              ? <div className="card empty"><p className="muted small">No material yet. Add saved papers, author statements and AI gaps from your library,
                  or use <strong>Saved ▾</strong> on any paper page to file items here.</p></div>
              : <GroupedItems items={visible} group={group} projectId={p.id} />}
          </section>
        </div>

        <aside className="proj-side">
          <Tasks p={p} />
          <section className="card side-box">
            <h3><Icon name="link" /> Connections</h3>
            {!links.length ? <p className="muted small">Use <strong>Connect</strong> on an item to relate it to another (e.g. a gap that <em>builds on</em> an author statement).</p>
              : <ul className="conn-list">{links.map((l) => {
                  const a = byKey.get(l.a)!, b = byKey.get(l.b)!;
                  const jump = (k: string) => document.getElementById(keyId(k))?.scrollIntoView({ behavior: "smooth", block: "center" });
                  return <li key={l.a + l.b}>
                    <button type="button" className={`link-chip kind-${a.kind}`} onClick={() => jump(a.key)}><span className="link-kind">{KINDS[a.kind].short}</span> <MdInline src={a.title.slice(0, 60)} /></button>
                    <span className="conn-label">{l.label || "related to"}</span>
                    <button type="button" className={`link-chip kind-${b.kind}`} onClick={() => jump(b.key)}><span className="link-kind">{KINDS[b.kind].short}</span> <MdInline src={b.title.slice(0, 60)} /></button>
                  </li>;
                })}</ul>}
          </section>
          {papers.length > 0 && <section className="card side-box">
            <h3><Icon name="book" /> Papers involved</h3>
            <ul className="paper-mini">{papers.map(([id, title]) => <li key={id}><Link to={`/paper/${id}`}><MdInline src={title} /></Link> <span className="arxiv-id">{id}</span></li>)}</ul>
          </section>}
        </aside>
      </div>

      {adding && <ItemPicker title={`Add to “${p.name}”`} multi exclude={inProject} onClose={() => setAdding(false)}
        onPick={async (keys) => { for (const k of keys) await setMember(p.id, k, true); }} />}
    </div>
  </main>;
}

function ProjectName({ p }: { p: Project }) {
  const { editProject } = useLibrary();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.name]);
  if (!edit) return <h1 className="proj-name" role="button" tabIndex={0} title="Click to rename" onClick={() => setEdit(true)}
    onKeyDown={(e) => { if (e.key === "Enter") setEdit(true); }}>{p.name}</h1>;
  return <input className="input proj-name-input" autoFocus value={name} onChange={(e) => setName(e.target.value)}
    onBlur={async () => { if (name.trim() && name !== p.name) await editProject(p.id, { name: name.trim() }); setEdit(false); }}
    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setName(p.name); setEdit(false); } }} />;
}

function Tasks({ p }: { p: Project }) {
  const { editProject } = useLibrary();
  const [text, setText] = useState("");
  const save = (tasks: Task[]) => editProject(p.id, { tasks });
  const done = p.tasks.filter((t) => t.done).length;
  return <section className="card side-box">
    <h3><Icon name="check" /> Next steps {p.tasks.length > 0 && <span className="muted small">{done}/{p.tasks.length}</span>}</h3>
    {p.tasks.length > 0 && <div className="bar"><div style={{ width: `${(100 * done) / p.tasks.length}%` }} /></div>}
    <ul className="tasks">
      {p.tasks.map((t, i) => <li key={i} className={t.done ? "done" : ""}>
        <label className="check"><input type="checkbox" checked={t.done}
          onChange={() => save(p.tasks.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} /><MdInline src={t.text} /></label>
        <button type="button" className="icon-btn xs" aria-label="Delete step" onClick={() => save(p.tasks.filter((_, j) => j !== i))}><Icon name="x" /></button>
      </li>)}
    </ul>
    <form className="task-add" onSubmit={async (e) => {
      e.preventDefault();
      if (!text.trim()) return;
      await save([...p.tasks, { text: text.trim(), done: false }]);
      setText("");
    }}><input className="input" placeholder="＋ Add a step (Enter)" value={text} onChange={(e) => setText(e.target.value)} /></form>
  </section>;
}

