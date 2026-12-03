"""Extended project management endpoints. All writes are SQLite transactions."""
import json
import sqlite3
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from .main import connection, now

router=APIRouter(prefix="/api")
STAGES=("Pendientes","Activas","Terminadas")
DEFAULT=[{"id":"pending","name":"Pendientes","color":"#dce8f6","kind":"pending"},{"id":"active","name":"Activas","color":"#d8eee4","kind":"active"},{"id":"review","name":"Revisión","color":"#ebe4fc","kind":"custom"},{"id":"done","name":"Terminadas","color":"#e6e8e8","kind":"done"}]

with connection() as db:
    columns={r[1] for r in db.execute("PRAGMA table_info(tasks)")}
    for name,definition in [
        ("description","TEXT NOT NULL DEFAULT ''"),("priority","INTEGER NOT NULL DEFAULT 2"),
        ("estimated_minutes","INTEGER NOT NULL DEFAULT 0"),("parent_id","INTEGER REFERENCES tasks(id)"),
        ("canceled","INTEGER NOT NULL DEFAULT 0"),("stage_id","TEXT NOT NULL DEFAULT 'pending'"),
        ("updated_at","TEXT"),("resume_note","TEXT NOT NULL DEFAULT ''")]:
        if name not in columns:
            db.execute(f"ALTER TABLE tasks ADD COLUMN {name} {definition}")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY,name TEXT NOT NULL,columns_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS project_templates(project_id INTEGER PRIMARY KEY REFERENCES projects(id),template_id INTEGER NOT NULL REFERENCES templates(id));
    CREATE TABLE IF NOT EXISTS task_contexts(task_id INTEGER NOT NULL REFERENCES tasks(id),context TEXT NOT NULL,PRIMARY KEY(task_id,context));
    CREATE TABLE IF NOT EXISTS task_events(id INTEGER PRIMARY KEY,task_id INTEGER NOT NULL REFERENCES tasks(id),action TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS contexts(name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS note_meta(note_id INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE, title TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'inbox', updated_at TEXT NOT NULL);
    """)
    for context in ("Casa","Trabajo","Coche","Paseo"):
        db.execute("INSERT OR IGNORE INTO contexts(name) VALUES (?)",(context,))
    db.execute("INSERT OR IGNORE INTO templates(id,name,columns_json) VALUES (1,'General',?)",(json.dumps(DEFAULT),))
    db.execute("INSERT OR IGNORE INTO project_templates(project_id,template_id) SELECT id,1 FROM projects")
    template=db.execute("SELECT columns_json FROM templates WHERE id=1").fetchone()
    if template and [c["id"] for c in json.loads(template["columns_json"])]==["pending","active","done"]:
        db.execute("UPDATE templates SET columns_json=? WHERE id=1",(json.dumps(DEFAULT),))
    db.execute("UPDATE tasks SET stage_id=CASE status WHEN 'Activas' THEN 'active' WHEN 'Terminadas' THEN 'done' ELSE 'pending' END WHERE stage_id='pending' AND status!='Pendientes' AND id NOT IN (SELECT task_id FROM task_events WHERE action='edit')")
    db.execute("INSERT OR IGNORE INTO task_contexts(task_id,context) SELECT id,context FROM tasks")

def get_template(db,project_id):
    r=db.execute("""SELECT t.* FROM templates t JOIN project_templates p ON p.template_id=t.id WHERE p.project_id=?""",(project_id,)).fetchone()
    return json.loads(r["columns_json"]) if r else DEFAULT

def event(db,tid,action,detail=""):
    db.execute("INSERT INTO task_events(task_id,action,detail,created_at) VALUES (?,?,?,?)",(tid,action,detail,now()))

def refresh_parent(db,task_id):
    r=db.execute("SELECT parent_id FROM tasks WHERE id=?",(task_id,)).fetchone()
    if not r or r["parent_id"] is None: return
    parent=r["parent_id"]
    children=db.execute("SELECT status,canceled FROM tasks WHERE parent_id=?",(parent,)).fetchall()
    active=[c for c in children if not c["canceled"]]
    if active and all(c["status"]=="Terminadas" for c in active):
        p=db.execute("SELECT status,canceled FROM tasks WHERE id=?",(parent,)).fetchone()
        if p and p["status"]!="Terminadas" and not p["canceled"]:
            db.execute("UPDATE tasks SET status='Terminadas',stage_id='done',updated_at=? WHERE id=?",(now(),parent))
            event(db,parent,"auto_complete")
    if active and any(c["status"]!="Terminadas" for c in active):
        p=db.execute("SELECT status,canceled FROM tasks WHERE id=?",(parent,)).fetchone()
        if p and p["status"]=="Terminadas" and not p["canceled"]:
            db.execute("UPDATE tasks SET status='Activas',stage_id='active',updated_at=? WHERE id=?",(now(),parent))
            event(db,parent,"reopened")
    refresh_parent(db,parent)

class TaskEdit(BaseModel):
    title:str|None=None
    description:str|None=None
    priority:int|None=Field(default=None,ge=1,le=3)
    estimated_minutes:int|None=Field(default=None,ge=0)
    contexts:list[str]|None=None
    parent_id:int|None=None
    stage_id:str|None=None
    canceled:bool|None=None
    resume_note:str|None=None

@router.get("/full")
def full():
    with connection() as db:
        return {key:[dict(x) for x in db.execute(query)] for key,query in {
            "projects":"SELECT * FROM projects ORDER BY id DESC",
            "tasks":"SELECT * FROM tasks ORDER BY id DESC",
            "sessions":"SELECT * FROM sessions ORDER BY id DESC",
            "notes":"SELECT * FROM notes ORDER BY id DESC",
            "note_meta":"SELECT * FROM note_meta",
            "templates":"SELECT * FROM templates",
            "project_templates":"SELECT * FROM project_templates",
            "task_contexts":"SELECT * FROM task_contexts",
            "contexts":"SELECT * FROM contexts ORDER BY name",
            "events":"SELECT * FROM task_events ORDER BY id DESC LIMIT 1000"}.items()}

@router.patch("/tasks/{tid}")
def edit_task(tid:int,body:TaskEdit):
    with connection() as db:
        task=db.execute("SELECT * FROM tasks WHERE id=?",(tid,)).fetchone()
        if not task: raise HTTPException(404,"Tarea inexistente")
        fields=body.model_dump(exclude_unset=True)
        if "parent_id" in fields and fields["parent_id"] is None and task["parent_id"] is not None:
            raise HTTPException(400,"No se permite convertir una subtarea en tarea raíz mediante edición")
        if "parent_id" in fields and fields["parent_id"] is not None:
            parent=db.execute("SELECT * FROM tasks WHERE id=?",(fields["parent_id"],)).fetchone()
            if not parent or parent["project_id"]!=task["project_id"] or parent["id"]==tid or parent["parent_id"] is not None:
                raise HTTPException(400,"Padre no válido")
        if "stage_id" in fields and fields["stage_id"] is None:
            raise HTTPException(400,"La columna no puede ser nula")
        if "stage_id" in fields:
            stages=get_template(db,task["project_id"])
            stage=next((x for x in stages if x["id"]==fields["stage_id"]),None)
            if not stage: raise HTTPException(400,"Columna inexistente")
            fields["status"]="Terminadas" if stage["kind"]=="done" else "Pendientes" if stage["kind"]=="pending" else "Activas"
        if fields.get("canceled") is True:
            fields["stage_id"]="done";fields["status"]="Terminadas"
        elif fields.get("canceled") is False and task["canceled"] and "stage_id" not in fields:
            fields["stage_id"]="pending";fields["status"]="Pendientes"
        if task["canceled"] and "stage_id" in fields and fields.get("canceled") is not False and fields.get("canceled") is not True:
            raise HTTPException(409,"Reactiva la tarea antes de moverla")
        if "stage_id" in fields or fields.get("canceled") is True:
            if db.execute("SELECT 1 FROM sessions WHERE task_id=? AND ended_at IS NULL",(tid,)).fetchone():
                raise HTTPException(409,"Detén la sesión antes de mover o cancelar")
        contexts=fields.pop("contexts",None)
        if contexts is not None:
            contexts=list(dict.fromkeys(x.strip() for x in contexts if x.strip()))
            if not contexts or any(len(x)>80 for x in contexts): raise HTTPException(400,"Contextos no válidos")
            db.execute("DELETE FROM task_contexts WHERE task_id=?",(tid,))
            for c in contexts:
                db.execute("INSERT OR IGNORE INTO contexts(name) VALUES (?)",(c,))
                db.execute("INSERT INTO task_contexts(task_id,context) VALUES (?,?)",(tid,c))
            fields["context"]=contexts[0]
        if "canceled" in fields:fields["canceled"]=int(fields["canceled"])
        if "parent_id" in fields and fields["parent_id"]!=task["parent_id"]:
            raise HTTPException(400,"Cambiar el padre de una tarea requiere una operación específica")
        if "title" in fields and (not isinstance(fields["title"],str) or not fields["title"].strip()):
            raise HTTPException(400,"El título no puede estar vacío")
        if "title" in fields:fields["title"]=fields["title"].strip()
        fields["updated_at"]=now()
        for key,value in fields.items():
            db.execute(f"UPDATE tasks SET {key}=? WHERE id=?",(value,tid))
        event(db,tid,"edit",json.dumps(fields,ensure_ascii=False))
        refresh_parent(db,tid)
        return {"ok":True}

class TaskNew(BaseModel):
    project_id:int
    title:str=Field(min_length=1,max_length=240)
    description:str=""
    priority:int=Field(default=2,ge=1,le=3)
    estimated_minutes:int=Field(default=0,ge=0)
    parent_id:int|None=None
    contexts:list[str]=["Casa"]

@router.post("/tasks/full",status_code=201)
def create_task_full(body:TaskNew):
    with connection() as db:
        if not db.execute("SELECT 1 FROM projects WHERE id=?",(body.project_id,)).fetchone():
            raise HTTPException(404,"Proyecto inexistente")
        if body.parent_id is not None:
            p=db.execute("SELECT * FROM tasks WHERE id=?",(body.parent_id,)).fetchone()
            if not p or p["project_id"]!=body.project_id or p["parent_id"] is not None:
                raise HTTPException(400,"Subtarea no válida")
        contexts=list(dict.fromkeys(x.strip() for x in body.contexts if x.strip()))
        if not contexts or any(len(x)>80 for x in contexts):raise HTTPException(400,"Contextos no válidos")
        cur=db.execute("""INSERT INTO tasks(project_id,title,description,priority,estimated_minutes,parent_id,context,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?)""",(body.project_id,body.title.strip(),body.description,body.priority,body.estimated_minutes,body.parent_id,contexts[0],now(),now()))
        for c in contexts:
            db.execute("INSERT OR IGNORE INTO contexts(name) VALUES (?)",(c,))
            db.execute("INSERT INTO task_contexts(task_id,context) VALUES (?,?)",(cur.lastrowid,c))
        event(db,cur.lastrowid,"create")
        if body.parent_id is not None: refresh_parent(db,cur.lastrowid)
        return {"id":cur.lastrowid}

@router.post("/tasks/{tid}/play/full")
def play_full(tid:int):
    with connection() as db:
        task=db.execute("SELECT * FROM tasks WHERE id=?",(tid,)).fetchone()
        if not task:raise HTTPException(404,"Tarea inexistente")
        if task["canceled"] or task["status"]=="Terminadas":
            raise HTTPException(409,"La tarea está terminada o cancelada")
        if db.execute("SELECT 1 FROM sessions WHERE ended_at IS NULL").fetchone():
            raise HTTPException(409,"Detén primero la sesión activa")
        db.execute("INSERT INTO sessions(task_id,started_at,context) VALUES (?,?,?)",(tid,now(),task["context"]))
        if task["status"]=="Pendientes":
            active=next(c for c in get_template(db,task["project_id"]) if c["kind"]=="active")
            db.execute("UPDATE tasks SET status='Activas',stage_id=?,updated_at=? WHERE id=?",(active["id"],now(),tid))
        event(db,tid,"play")
        return {"ok":True}

class SwitchBody(BaseModel):
    completed_previous:bool=False
    resume_note:str=""

@router.post("/tasks/{tid}/switch")
def switch_task(tid:int,body:SwitchBody):
    """Atomically stop the previous task and start another one."""
    with connection() as db:
        target=db.execute("SELECT * FROM tasks WHERE id=?",(tid,)).fetchone()
        if not target:raise HTTPException(404,"Tarea inexistente")
        if target["canceled"] or target["status"]=="Terminadas":
            raise HTTPException(409,"No se puede iniciar una tarea terminada o cancelada")
        active=db.execute("SELECT * FROM sessions WHERE ended_at IS NULL").fetchone()
        if active and active["task_id"]==tid:
            return {"ok":True,"already_running":True}
        if active:
            previous=db.execute("SELECT * FROM tasks WHERE id=?",(active["task_id"],)).fetchone()
            db.execute("UPDATE sessions SET ended_at=? WHERE id=?",(now(),active["id"]))
            db.execute("UPDATE tasks SET resume_note=?,updated_at=? WHERE id=?",
                       (body.resume_note,now(),active["task_id"]))
            event(db,active["task_id"],"stop","switch")
            if body.completed_previous and previous:
                columns=get_template(db,previous["project_id"])
                idx=next((i for i,c in enumerate(columns) if c["id"]==previous["stage_id"]),1)
                dest=columns[min(idx+1,len(columns)-1)]
                status="Terminadas" if dest["kind"]=="done" else "Activas"
                db.execute("UPDATE tasks SET stage_id=?,status=? WHERE id=?",(dest["id"],status,active["task_id"]))
                event(db,active["task_id"],"advance",dest["id"])
                refresh_parent(db,active["task_id"])
        db.execute("INSERT INTO sessions(task_id,started_at,context) VALUES (?,?,?)",
                   (tid,now(),target["context"]))
        if target["status"]=="Pendientes":
            column=next(c for c in get_template(db,target["project_id"]) if c["kind"]=="active")
            db.execute("UPDATE tasks SET status='Activas',stage_id=?,updated_at=? WHERE id=?",
                       (column["id"],now(),tid))
        event(db,tid,"play","switch" if active else "")
        return {"ok":True,"switched":bool(active)}

class StopBody(BaseModel):
    completed:bool=False
    resume_note:str=""

@router.post("/tasks/{tid}/stop/full")
def stop_full(tid:int,body:StopBody):
    with connection() as db:
        t=db.execute("SELECT * FROM tasks WHERE id=?",(tid,)).fetchone()
        if not t:raise HTTPException(404,"Tarea inexistente")
        s=db.execute("SELECT id FROM sessions WHERE task_id=? AND ended_at IS NULL",(tid,)).fetchone()
        if not s:raise HTTPException(409,"No hay sesión activa")
        db.execute("UPDATE sessions SET ended_at=? WHERE id=?",(now(),s["id"]))
        cols=get_template(db,t["project_id"])
        if body.completed:
            i=next((i for i,c in enumerate(cols) if c["id"]==t["stage_id"]),1)
            target=cols[min(i+1,len(cols)-1)]
            status="Terminadas" if target["kind"]=="done" else "Activas"
            db.execute("UPDATE tasks SET stage_id=?,status=?,resume_note=?,updated_at=? WHERE id=?",(target["id"],status,body.resume_note,now(),tid))
            event(db,tid,"advance",target["id"])
        else:
            db.execute("UPDATE tasks SET resume_note=?,updated_at=? WHERE id=?",(body.resume_note,now(),tid))
        event(db,tid,"stop")
        refresh_parent(db,tid)
        return {"ok":True}

class SessionCorrection(BaseModel):
    started_at:datetime
    ended_at:datetime
    context:str|None=None

@router.patch("/sessions/{session_id}")
def correct_session(session_id:int,body:SessionCorrection):
    """Correct a completed session, retaining the audit trail."""
    start=body.started_at
    end=body.ended_at
    if start.tzinfo is None or end.tzinfo is None:
        raise HTTPException(400,"Las fechas deben incluir zona horaria")
    if end<=start:raise HTTPException(400,"La fecha final debe ser posterior al inicio")
    if (end-start).total_seconds()>86400*7:
        raise HTTPException(400,"Una sesión no puede durar más de siete días")
    if end>datetime.now(timezone.utc):
        raise HTTPException(400,"No se permiten sesiones futuras")
    with connection() as db:
        session=db.execute("SELECT * FROM sessions WHERE id=?",(session_id,)).fetchone()
        if not session:raise HTTPException(404,"Sesión inexistente")
        if session["ended_at"] is None:raise HTTPException(409,"Detén la sesión antes de corregirla")
        overlapping=db.execute("""SELECT id FROM sessions WHERE id!=? AND
            datetime(started_at)<datetime(?) AND
            (ended_at IS NULL OR datetime(ended_at)>datetime(?))""",
            (session_id,end.astimezone(timezone.utc).isoformat(),start.astimezone(timezone.utc).isoformat())).fetchone()
        if overlapping:raise HTTPException(409,"La sesión se solapa con otra sesión")
        old=dict(session)
        new_context=(body.context or session["context"]).strip()
        if not new_context or len(new_context)>80:raise HTTPException(400,"Contexto no válido")
        db.execute("UPDATE sessions SET started_at=?,ended_at=?,context=? WHERE id=?",
                   (start.astimezone(timezone.utc).isoformat(),end.astimezone(timezone.utc).isoformat(),new_context,session_id))
        event(db,session["task_id"],"session_corrected",json.dumps({
            "session_id":session_id,"previous":{"started_at":old["started_at"],
            "ended_at":old["ended_at"],"context":old["context"]},
            "new":{"started_at":start.isoformat(),"ended_at":end.isoformat(),"context":new_context}
        },ensure_ascii=False))
        return {"ok":True}

class TemplateIn(BaseModel):
    name:str=Field(min_length=1,max_length=100)
    columns:list[dict]

def validate_columns(columns):
    if len(columns)<3 or len(columns)>12:raise HTTPException(400,"Se requieren entre 3 y 12 columnas")
    ids=[c.get("id") for c in columns]
    if len(ids)!=len(set(ids)) or any(not isinstance(i,str) or not i for i in ids):
        raise HTTPException(400,"IDs de columna no válidos")
    if [c.get("kind") for c in columns].count("pending")!=1 or [c.get("kind") for c in columns].count("active")!=1 or [c.get("kind") for c in columns].count("done")!=1:
        raise HTTPException(400,"Mantén las tres columnas obligatorias")
    if columns[0]["kind"]!="pending" or columns[-1]["kind"]!="done" or [c["kind"] for c in columns].index("active")!=1:
        raise HTTPException(400,"Pendientes debe ser primera y Terminadas última")
    if any(c.get("kind") not in ("pending","active","custom","done") for c in columns):
        raise HTTPException(400,"Tipo de columna no válido")
    if any(not isinstance(c.get("name"),str) or not c["name"].strip() or not isinstance(c.get("color"),str) or not __import__("re").fullmatch(r"#[0-9a-fA-F]{6}",c["color"]) for c in columns):
        raise HTTPException(400,"Nombre o color no válido")

@router.post("/templates",status_code=201)
def create_template(body:TemplateIn):
    validate_columns(body.columns)
    with connection() as db:
        cur=db.execute("INSERT INTO templates(name,columns_json) VALUES (?,?)",(body.name,json.dumps(body.columns)))
        return {"id":cur.lastrowid}

@router.put("/templates/{template_id}")
def edit_template(template_id:int,body:TemplateIn):
    validate_columns(body.columns)
    with connection() as db:
        old=db.execute("SELECT * FROM templates WHERE id=?",(template_id,)).fetchone()
        if not old:raise HTTPException(404,"Plantilla inexistente")
        previous=json.loads(old["columns_json"])
        removed=[x["id"] for x in previous if x["id"] not in [c["id"] for c in body.columns]]
        if any(c["kind"] in ("pending","active","done") for c in previous if c["id"] in removed):
            raise HTTPException(400,"No se pueden borrar columnas obligatorias")
        for missing in removed:
            index=next(i for i,c in enumerate(previous) if c["id"]==missing)
            prior=next((c for c in reversed(previous[:index]) if c["id"] in [n["id"] for n in body.columns]),body.columns[0])
            affected=db.execute("""SELECT id FROM tasks WHERE stage_id=? AND project_id IN (SELECT project_id FROM project_templates WHERE template_id=?)""",(missing,template_id)).fetchall()
            db.execute("""UPDATE tasks SET stage_id=?,status=? WHERE stage_id=? AND project_id IN
              (SELECT project_id FROM project_templates WHERE template_id=?)""",
              (prior["id"],"Pendientes" if prior["kind"]=="pending" else "Activas",missing,template_id))
            for task in affected:event(db,task["id"],"stage_reassigned",json.dumps({"removed":missing,"to":prior["id"]}))
        db.execute("UPDATE templates SET name=?,columns_json=? WHERE id=?",(body.name,json.dumps(body.columns),template_id))
        return {"ok":True}

class Assign(BaseModel):
    template_id:int

@router.put("/projects/{project_id}/template")
def assign_template(project_id:int,body:Assign):
    with connection() as db:
        if not db.execute("SELECT 1 FROM projects WHERE id=?",(project_id,)).fetchone():raise HTTPException(404,"Proyecto inexistente")
        target=db.execute("SELECT * FROM templates WHERE id=?",(body.template_id,)).fetchone()
        if not target:raise HTTPException(404,"Plantilla inexistente")
        old=get_template(db,project_id);new=json.loads(target["columns_json"])
        db.execute("INSERT OR REPLACE INTO project_templates(project_id,template_id) VALUES (?,?)",(project_id,body.template_id))
        for t in db.execute("SELECT id,stage_id,status FROM tasks WHERE project_id=?",(project_id,)).fetchall():
            if t["status"]=="Terminadas": dest=next(c for c in new if c["kind"]=="done")
            elif t["status"]=="Pendientes":dest=next(c for c in new if c["kind"]=="pending")
            else:
                previous=next((c for c in old if c["id"]==t["stage_id"]),None)
                dest=next((c for c in new if c["id"]==t["stage_id"]),None)
                if dest is None and previous and previous["kind"]=="custom":
                    pos=old.index(previous)
                    candidate=next((c for c in reversed(old[:pos]) if c["id"] in {n["id"] for n in new}),None)
                    dest=next((c for c in new if c["id"]==candidate["id"]),None) if candidate else None
                if dest is None:dest=next(c for c in new if c["kind"]=="active")
            db.execute("UPDATE tasks SET stage_id=? WHERE id=?",(dest["id"],t["id"]))
            if dest["id"]!=t["stage_id"]:event(db,t["id"],"template_reassigned",dest["id"])
        return {"ok":True}

class ContextIn(BaseModel):
    name:str=Field(min_length=1,max_length=80)

@router.post("/contexts",status_code=201)
def add_context(body:ContextIn):
    with connection() as db:
        db.execute("INSERT OR IGNORE INTO contexts(name) VALUES (?)",(body.name.strip(),))
        return {"ok":True}

class NoteEdit(BaseModel):
    body:str|None=Field(default=None,min_length=1,max_length=20000)
    title:str|None=Field(default=None,max_length=200)
    task_id:int|None=None
    status:str|None=None

@router.patch("/notes/{note_id}")
def edit_note(note_id:int,body:NoteEdit):
    changes=body.model_dump(exclude_unset=True)
    if not changes:raise HTTPException(400,"Sin cambios")
    if "status" in changes and changes["status"] not in ("inbox","archived"):
        raise HTTPException(400,"Estado de nota no válido")
    if "body" in changes and not changes["body"].strip():
        raise HTTPException(400,"La nota no puede estar vacía")
    with connection() as db:
        if not db.execute("SELECT 1 FROM notes WHERE id=?",(note_id,)).fetchone():
            raise HTTPException(404,"Nota inexistente")
        if "task_id" in changes and changes["task_id"] is not None and not db.execute("SELECT 1 FROM tasks WHERE id=?",(changes["task_id"],)).fetchone():
            raise HTTPException(404,"Tarea inexistente")
        if "body" in changes:db.execute("UPDATE notes SET body=? WHERE id=?",(changes["body"].strip(),note_id))
        if "task_id" in changes:db.execute("UPDATE notes SET task_id=? WHERE id=?",(changes["task_id"],note_id))
        if "title" in changes or "status" in changes:
            db.execute("INSERT OR IGNORE INTO note_meta(note_id,updated_at) VALUES (?,?)",(note_id,now()))
            for field in ("title","status"):
                if field in changes:db.execute(f"UPDATE note_meta SET {field}=?,updated_at=? WHERE note_id=?",(changes[field],now(),note_id))
        return {"ok":True}

class IdeaToTask(BaseModel):
    project_id:int
    parent_id:int|None=None
    contexts:list[str]=["Casa"]

@router.post("/notes/{note_id}/convert",status_code=201)
def convert_idea(note_id:int,body:IdeaToTask):
    with connection() as db:
        note=db.execute("SELECT * FROM notes WHERE id=?",(note_id,)).fetchone()
        if not note:raise HTTPException(404,"Idea inexistente")
        meta=db.execute("SELECT * FROM note_meta WHERE note_id=?",(note_id,)).fetchone()
        if meta and meta["status"]=="archived":raise HTTPException(409,"La idea está archivada")
        project=db.execute("SELECT 1 FROM projects WHERE id=?",(body.project_id,)).fetchone()
        if not project:raise HTTPException(404,"Proyecto inexistente")
        if body.parent_id is not None:
            parent=db.execute("SELECT * FROM tasks WHERE id=?",(body.parent_id,)).fetchone()
            if not parent or parent["project_id"]!=body.project_id or parent["parent_id"] is not None:
                raise HTTPException(400,"Padre no válido")
        contexts=list(dict.fromkeys(x.strip() for x in body.contexts if x.strip()))
        if not contexts or any(len(x)>80 for x in contexts):raise HTTPException(400,"Entornos no válidos")
        title=(meta["title"] if meta and meta["title"].strip() else note["body"].splitlines()[0])[:240].strip()
        if not title:raise HTTPException(400,"La idea no tiene título")
        cur=db.execute("""INSERT INTO tasks(project_id,title,description,priority,estimated_minutes,parent_id,context,created_at,updated_at)
            VALUES (?,?,?,?,?,?,?,?,?)""",(body.project_id,title,note["body"],2,0,body.parent_id,contexts[0],now(),now()))
        tid=cur.lastrowid
        for c in contexts:
            db.execute("INSERT OR IGNORE INTO contexts(name) VALUES (?)",(c,))
            db.execute("INSERT INTO task_contexts(task_id,context) VALUES (?,?)",(tid,c))
        db.execute("UPDATE notes SET task_id=? WHERE id=?",(tid,note_id))
        db.execute("INSERT OR IGNORE INTO note_meta(note_id,updated_at) VALUES (?,?)",(note_id,now()))
        db.execute("UPDATE note_meta SET status='archived',updated_at=? WHERE note_id=?",(now(),note_id))
        event(db,tid,"created_from_idea",str(note_id))
        if body.parent_id is not None:refresh_parent(db,tid)
        return {"id":tid}

class RenameIn(BaseModel):
    name:str=Field(min_length=1,max_length=120)

@router.patch("/projects/{project_id}")
def rename_project(project_id:int,body:RenameIn):
    name=body.name.strip()
    if not name:raise HTTPException(400,"Nombre vacío")
    with connection() as db:
        updated=db.execute("UPDATE projects SET name=? WHERE id=?",(name,project_id))
        if not updated.rowcount:raise HTTPException(404,"Proyecto inexistente")
        return {"ok":True}

@router.patch("/contexts/{old_name}")
def rename_context(old_name:str,body:ContextIn):
    name=body.name.strip()
    if not name:raise HTTPException(400,"Nombre vacío")
    with connection() as db:
        if not db.execute("SELECT 1 FROM contexts WHERE name=?",(old_name,)).fetchone():
            raise HTTPException(404,"Entorno inexistente")
        if old_name==name:return {"ok":True}
        if db.execute("SELECT 1 FROM contexts WHERE name=?",(name,)).fetchone():
            raise HTTPException(409,"Ya existe un entorno con ese nombre")
        db.execute("INSERT INTO contexts(name) VALUES (?)",(name,))
        db.execute("UPDATE task_contexts SET context=? WHERE context=?",(name,old_name))
        db.execute("UPDATE tasks SET context=? WHERE context=?",(name,old_name))
        db.execute("DELETE FROM contexts WHERE name=?",(old_name,))
        return {"ok":True}

@router.delete("/contexts/{name}")
def delete_context(name:str):
    with connection() as db:
        if not db.execute("SELECT 1 FROM contexts WHERE name=?",(name,)).fetchone():
            raise HTTPException(404,"Entorno inexistente")
        if db.execute("SELECT 1 FROM task_contexts WHERE context=?",(name,)).fetchone():
            raise HTTPException(409,"Entorno en uso por tareas")
        db.execute("DELETE FROM contexts WHERE name=?",(name,))
        return {"ok":True}

@router.get("/export")
def export_data():
    return full()
