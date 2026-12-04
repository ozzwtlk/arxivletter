"""Research workspace API: saved items (bookmarks) with notes, projects that group them, and links between them.

A saved item is one of: a paper, a verified author statement, an AI-inferred gap or idea, or the user's own note
(kind 'note', no paper). Items are identified by their stable `key`. Projects and links only reference keys, so
removing a saved item also removes its project memberships and links. All handlers are sync (threadpool)."""

from __future__ import annotations

import json
import uuid
from typing import Literal

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from arxivletter.storage import db

Kind = Literal["paper", "question", "gap", "idea", "note"]
Status = Literal["active", "paused", "done"]


class BookmarkBody(BaseModel):
    key: str = Field(min_length=1, max_length=12000)
    paper_id: str = Field(max_length=100)
    kind: Kind
    paper_title: str = Field(max_length=4000)
    title: str = Field(max_length=4000)
    text: str = Field(max_length=50000)
    saved: bool
    project_id: int | None = None  # also add to this project when saving


class BookmarkPatch(BaseModel):
    key: str = Field(min_length=1, max_length=12000)
    note: str | None = Field(default=None, max_length=100000)
    title: str | None = Field(default=None, max_length=4000)  # own notes only
    text: str | None = Field(default=None, max_length=100000)  # own notes only


class NoteBody(BaseModel):
    title: str = Field(min_length=1, max_length=4000)
    text: str = Field(default="", max_length=100000)
    project_id: int | None = None


class Task(BaseModel):
    text: str = Field(max_length=2000)
    done: bool = False


class ProjectBody(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    question: str = Field(default="", max_length=8000)
    keys: list[str] = Field(default_factory=list, max_length=500)  # saved items to start the project with


class ProjectPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=300)
    question: str | None = Field(default=None, max_length=8000)
    status: Status | None = None
    notes: str | None = Field(default=None, max_length=200000)
    tasks: list[Task] | None = Field(default=None, max_length=500)


class MemberBody(BaseModel):
    key: str = Field(min_length=1, max_length=12000)
    member: bool


class LinkBody(BaseModel):
    a: str = Field(min_length=1, max_length=12000)
    b: str = Field(min_length=1, max_length=12000)
    label: str = Field(default="", max_length=200)
    linked: bool


def _items() -> list[dict]:
    member: dict[str, list[int]] = {}
    for r in db.q("SELECT project_id, key FROM project_items ORDER BY added_at"):
        member.setdefault(r["key"], []).append(r["project_id"])
    return [dict(r, projects=member.get(r["key"], []))
            for r in db.q("SELECT * FROM bookmarks ORDER BY created_at DESC, key")]


def _project(r) -> dict:
    p = dict(r)
    p["tasks"] = json.loads(p["tasks"] or "[]")
    return p


def _projects() -> list[dict]:
    return [_project(r) for r in db.q(
        "SELECT p.*, (SELECT COUNT(*) FROM project_items i WHERE i.project_id=p.id) AS item_count "
        "FROM projects p ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, updated_at DESC")]


def _require_project(c, pid: int) -> None:
    if not c.execute("SELECT 1 FROM projects WHERE id=?", (pid,)).fetchone():
        raise HTTPException(404, "project not found")


def _require_items(c, keys: list[str]) -> None:
    for k in keys:
        if not c.execute("SELECT 1 FROM bookmarks WHERE key=?", (k,)).fetchone():
            raise HTTPException(404, "saved item not found")


def _touch(c, pid: int) -> None:
    c.execute("UPDATE projects SET updated_at=CURRENT_TIMESTAMP WHERE id=?", (pid,))


def install(app: FastAPI) -> None:
    @app.get("/api/library")
    def library():
        return {"items": _items(), "projects": _projects(),
                "links": [dict(r) for r in db.q("SELECT * FROM bookmark_links ORDER BY created_at")]}

    @app.get("/api/bookmarks")
    def bookmarks():
        return {"items": _items()}

    @app.put("/api/bookmarks")
    def set_bookmark(body: BookmarkBody):
        if body.kind != "note" and not body.paper_id:
            raise HTTPException(422, "paper_id is required")
        with db.connect() as c:
            if body.saved:
                c.execute("INSERT OR IGNORE INTO bookmarks(key,paper_id,kind,paper_title,title,text,updated_at) "
                          "VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)",
                          (body.key, body.paper_id, body.kind, body.paper_title, body.title, body.text))
                if body.project_id is not None:
                    _require_project(c, body.project_id)
                    c.execute("INSERT OR IGNORE INTO project_items(project_id,key) VALUES (?,?)",
                              (body.project_id, body.key))
                    _touch(c, body.project_id)
            else:
                c.execute("DELETE FROM bookmarks WHERE key=?", (body.key,))
                c.execute("DELETE FROM project_items WHERE key=?", (body.key,))
                c.execute("DELETE FROM bookmark_links WHERE a=? OR b=?", (body.key, body.key))
        return {"saved": body.saved}

    @app.patch("/api/bookmarks")
    def edit_bookmark(body: BookmarkPatch):
        with db.connect() as c:
            row = c.execute("SELECT kind FROM bookmarks WHERE key=?", (body.key,)).fetchone()
            if not row:
                raise HTTPException(404, "saved item not found")
            if (body.title is not None or body.text is not None) and row["kind"] != "note":
                raise HTTPException(422, "only your own notes can be retitled or rewritten; use `note` instead")
            for col in ("note", "title", "text"):
                v = getattr(body, col)
                if v is not None:
                    c.execute(f"UPDATE bookmarks SET {col}=?, updated_at=CURRENT_TIMESTAMP WHERE key=?", (v, body.key))
        return next(i for i in _items() if i["key"] == body.key)

    @app.post("/api/notes")
    def new_note(body: NoteBody):
        key = json.dumps(["note", "", uuid.uuid4().hex])
        with db.connect() as c:
            if body.project_id is not None:
                _require_project(c, body.project_id)
            c.execute("INSERT INTO bookmarks(key,paper_id,kind,paper_title,title,text,updated_at) "
                      "VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)", (key, "", "note", "", body.title, body.text))
            if body.project_id is not None:
                c.execute("INSERT INTO project_items(project_id,key) VALUES (?,?)", (body.project_id, key))
                _touch(c, body.project_id)
        return next(i for i in _items() if i["key"] == key)

    @app.post("/api/projects")
    def new_project(body: ProjectBody):
        with db.connect() as c:
            _require_items(c, body.keys)
            pid = c.execute("INSERT INTO projects(name, question) VALUES (?,?)",
                            (body.name.strip(), body.question)).lastrowid
            for k in dict.fromkeys(body.keys):
                c.execute("INSERT OR IGNORE INTO project_items(project_id,key) VALUES (?,?)", (pid, k))
        return next(p for p in _projects() if p["id"] == pid)

    @app.patch("/api/projects/{pid}")
    def edit_project(pid: int, body: ProjectPatch):
        with db.connect() as c:
            _require_project(c, pid)
            vals = body.model_dump(exclude_none=True)
            if "tasks" in vals:
                vals["tasks"] = db.jdump(vals["tasks"])
            if "name" in vals:
                vals["name"] = vals["name"].strip()
            for col, v in vals.items():  # columns come from the pydantic model, never from the client
                c.execute(f"UPDATE projects SET {col}=? WHERE id=?", (v, pid))
            _touch(c, pid)
        return next(p for p in _projects() if p["id"] == pid)

    @app.delete("/api/projects/{pid}")
    def delete_project(pid: int):
        """Removes the project and its memberships; the saved items themselves stay in the library."""
        with db.connect() as c:
            _require_project(c, pid)
            c.execute("DELETE FROM project_items WHERE project_id=?", (pid,))
            c.execute("DELETE FROM projects WHERE id=?", (pid,))
        return {"deleted": pid}

    @app.put("/api/projects/{pid}/items")
    def project_member(pid: int, body: MemberBody):
        with db.connect() as c:
            _require_project(c, pid)
            if body.member:
                _require_items(c, [body.key])
                c.execute("INSERT OR IGNORE INTO project_items(project_id,key) VALUES (?,?)", (pid, body.key))
            else:
                c.execute("DELETE FROM project_items WHERE project_id=? AND key=?", (pid, body.key))
            _touch(c, pid)
        return {"member": body.member}

    @app.put("/api/links")
    def set_link(body: LinkBody):
        if body.a == body.b:
            raise HTTPException(422, "an item cannot be linked to itself")
        a, b = sorted((body.a, body.b))
        with db.connect() as c:
            if body.linked:
                _require_items(c, [a, b])
                c.execute("INSERT INTO bookmark_links(a,b,label) VALUES (?,?,?) "
                          "ON CONFLICT(a,b) DO UPDATE SET label=excluded.label", (a, b, body.label.strip()))
            else:
                c.execute("DELETE FROM bookmark_links WHERE a=? AND b=?", (a, b))
        return {"a": a, "b": b, "label": body.label.strip(), "linked": body.linked}
