import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Bookmark } from "../api/client";
import { hasWork, keyId, KINDS, useLibrary } from "../lib/library";

/** "Save" toggle for a paper or an item of a paper. Once saved, a menu files it into projects. */
export function BookmarkButton({ paper, kind = "paper", title, text = "", identity }: {
  paper: { id: string; title: string }; kind?: Bookmark["kind"]; title?: string; text?: string; identity?: string;
}) {
  const label = title ?? paper.title;
  const key = JSON.stringify([kind, paper.id, kind === "paper" ? "" : identity ?? label]);
  return <SaveToggle item={{ key, kind, paper_id: paper.id, paper_title: paper.title, title: label, text }} />;
}

function SaveToggle({ item }: { item: Bookmark }) {
  const { lib, error, byKey, toggle, setMember, newProject } = useLibrary();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const saved = byKey.get(item.key);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setFailure("");
    try { await fn(); } catch (e) { setFailure(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const kindLabel = KINDS[item.kind].label.toLowerCase();
  if (!saved) {
    return <span className="save-wrap">
      <button type="button" className={`btn btn-quiet btn-sm save-btn kind-${item.kind}`} aria-pressed={false}
        aria-label={`Bookmark ${kindLabel}`} title={error || "Save to your library"} disabled={busy || !lib}
        onClick={() => run(() => toggle(item, true))}>Save</button>
      {failure && <span role="alert" className="small error">{failure}</span>}
    </span>;
  }
  return <span className="save-wrap" ref={box}>
    <button type="button" className={`btn btn-quiet btn-sm save-btn on kind-${item.kind}`} aria-pressed={true}
      aria-haspopup="menu" aria-expanded={open} aria-label={`Saved ${kindLabel}: file into projects or remove`}
      disabled={busy} onClick={() => setOpen((o) => !o)}>
      Saved{saved.projects.length > 0 && <span className="save-n">· {saved.projects.length}</span>} ▾
    </button>
    {open && <div className="save-menu card" role="menu">
      <div className="eyebrow">Add to project</div>
      {lib!.projects.filter((p) => p.status !== "done" || saved.projects.includes(p.id)).map((p) =>
        <label key={p.id} className="check">
          <input type="checkbox" checked={saved.projects.includes(p.id)} disabled={busy}
            onChange={(e) => run(() => setMember(p.id, item.key, e.target.checked))} />
          <span className={`status-dot s-${p.status}`} />{p.name}
        </label>)}
      <button type="button" className="link-btn small" disabled={busy} onClick={() => {
        const name = window.prompt("Name of the new project", item.title.slice(0, 80));
        if (name?.trim()) run(() => newProject({ name: name.trim(), keys: [item.key] }));
      }}>＋ Start a new project with this</button>
      <hr />
      <Link to={`/library#${keyId(item.key)}`} className="small" onClick={() => setOpen(false)}>Open in library (notes, connections)</Link>
      <button type="button" className="link-btn small danger" disabled={busy} onClick={() => {
        if (hasWork(lib, saved) && !window.confirm("This item has your notes, projects or connections. Remove it anyway?")) return;
        setOpen(false);
        run(() => toggle(item, false));
      }}>Remove from library</button>
    </div>}
    {failure && <span role="alert" className="small error">{failure}</span>}
  </span>;
}
