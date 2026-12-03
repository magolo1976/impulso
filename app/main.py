import os
import hmac
import hashlib
import secrets
import time
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

ROOT = Path(__file__).parent
DB = Path(os.environ.get("IMPULSO_DB", "./data/impulso.sqlite3"))
DB.parent.mkdir(parents=True, exist_ok=True)
app = FastAPI(title="Impulso", docs_url=None, redoc_url=None)

PASSWORD=os.environ.get("IMPULSO_PASSWORD","")
SECRET=os.environ.get("IMPULSO_SESSION_SECRET","")
if PASSWORD and not SECRET:
    SECRET=secrets.token_hex(32)

def session_token(expiry:int)->str:
    payload=str(expiry)
    signature=hmac.new(SECRET.encode(),payload.encode(),hashlib.sha256).hexdigest()
    return payload+"."+signature

def authenticated(request:Request)->bool:
    if not PASSWORD:return True
    token=request.cookies.get("impulso_session","")
    try:
        expiry,signature=token.split(".",1)
        if int(expiry)<time.time():return False
        return hmac.compare_digest(session_token(int(expiry)).split(".",1)[1],signature)
    except (ValueError,TypeError):return False

@app.middleware("http")
async def protect(request:Request,call_next):
    path=request.url.path
    if path.startswith("/api/") and path not in ("/api/health","/api/auth/status","/api/auth/login"):
        if not authenticated(request):
            return Response('{"detail":"Sesión no autorizada"}',status_code=401,media_type="application/json")
        if PASSWORD and request.method not in ("GET","HEAD","OPTIONS"):
            origin=request.headers.get("origin")
            expected=str(request.base_url).rstrip("/")
            if origin and origin!=expected:
                return Response('{"detail":"Origen no autorizado"}',status_code=403,media_type="application/json")
    return await call_next(request)

class LoginIn(BaseModel):
    password:str

@app.get("/api/auth/status")
def auth_status(request:Request):
    return {"required":bool(PASSWORD),"authenticated":authenticated(request)}

@app.post("/api/auth/login")
def auth_login(body:LoginIn,request:Request,response:Response):
    if not PASSWORD or not hmac.compare_digest(body.password,PASSWORD):
        raise HTTPException(401,"Contraseña incorrecta")
    response.set_cookie("impulso_session",session_token(int(time.time()+86400*7)),
        max_age=86400*7,httponly=True,samesite="strict",secure=request.url.scheme=="https",path="/")
    return {"ok":True}

@app.post("/api/auth/logout")
def auth_logout(response:Response):
    response.delete_cookie("impulso_session",path="/")
    return {"ok":True}

@contextmanager
def connection():
    db = sqlite3.connect(DB, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA busy_timeout=15000")
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

with connection() as db:
    db.execute("PRAGMA journal_mode=WAL")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id),
      title TEXT NOT NULL, context TEXT NOT NULL DEFAULT 'Casa',
      status TEXT NOT NULL DEFAULT 'Pendientes'
        CHECK(status IN ('Pendientes','Activas','Terminadas')),
      created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id),
      started_at TEXT NOT NULL, ended_at TEXT, context TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS one_running_session
      ON sessions((1)) WHERE ended_at IS NULL;
    CREATE TABLE IF NOT EXISTS notes (
      id INTEGER PRIMARY KEY, task_id INTEGER REFERENCES tasks(id),
      body TEXT NOT NULL, created_at TEXT NOT NULL);
    """)

def now():
    return datetime.now(timezone.utc).isoformat()

def rows(db, sql, args=()):
    return [dict(r) for r in db.execute(sql, args).fetchall()]

class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)

class TaskIn(BaseModel):
    project_id: int
    title: str = Field(min_length=1, max_length=240)
    context: str = Field(default="Casa", min_length=1, max_length=80)

class NoteIn(BaseModel):
    body: str = Field(min_length=1, max_length=20000)
    task_id: int | None = None

class StopIn(BaseModel):
    completed: bool = False

@app.get("/api/health")
def health():
    return {"ok": True}

@app.get("/api/state")
def state():
    with connection() as db:
        return {
            "projects": rows(db, "SELECT * FROM projects ORDER BY id DESC"),
            "tasks": rows(db, "SELECT * FROM tasks ORDER BY id DESC"),
            "sessions": rows(db, "SELECT * FROM sessions ORDER BY id DESC"),
            "notes": rows(db, "SELECT * FROM notes ORDER BY id DESC"),
        }

@app.post("/api/projects", status_code=201)
def create_project(item: ProjectIn):
    with connection() as db:
        cur = db.execute("INSERT INTO projects(name,created_at) VALUES (?,?)",
                         (item.name.strip(), now()))
        return {"id": cur.lastrowid}

@app.post("/api/tasks", status_code=201)
def create_task(item: TaskIn):
    with connection() as db:
        if not db.execute("SELECT 1 FROM projects WHERE id=?", (item.project_id,)).fetchone():
            raise HTTPException(404, "Proyecto no encontrado")
        cur = db.execute("INSERT INTO tasks(project_id,title,context,created_at) VALUES (?,?,?,?)",
                         (item.project_id, item.title.strip(), item.context.strip(), now()))
        return {"id": cur.lastrowid}

@app.post("/api/tasks/{task_id}/play")
def play(task_id: int):
    with connection() as db:
        task = db.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
        if not task:
            raise HTTPException(404, "Tarea no encontrada")
        if task["status"] == "Terminadas":
            raise HTTPException(409, "La tarea está terminada")
        if db.execute("SELECT 1 FROM sessions WHERE ended_at IS NULL").fetchone():
            raise HTTPException(409, "Detén primero la sesión activa")
        db.execute("INSERT INTO sessions(task_id,started_at,context) VALUES (?,?,?)",
                   (task_id, now(), task["context"]))
        db.execute("UPDATE tasks SET status='Activas' WHERE id=? AND status='Pendientes'", (task_id,))
        return {"ok": True}

@app.post("/api/tasks/{task_id}/stop")
def stop(task_id: int, item: StopIn):
    with connection() as db:
        running = db.execute("SELECT id FROM sessions WHERE task_id=? AND ended_at IS NULL",
                             (task_id,)).fetchone()
        if not running:
            raise HTTPException(409, "Esta tarea no tiene sesión activa")
        db.execute("UPDATE sessions SET ended_at=? WHERE id=?", (now(), running["id"]))
        if item.completed:
            db.execute("UPDATE tasks SET status='Terminadas' WHERE id=?", (task_id,))
        return {"ok": True}

@app.post("/api/notes", status_code=201)
def create_note(item: NoteIn):
    with connection() as db:
        if item.task_id is not None and not db.execute(
            "SELECT 1 FROM tasks WHERE id=?", (item.task_id,)).fetchone():
            raise HTTPException(404, "Tarea no encontrada")
        cur = db.execute("INSERT INTO notes(task_id,body,created_at) VALUES (?,?,?)",
                         (item.task_id, item.body.strip(), now()))
        return {"id": cur.lastrowid}

app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")

@app.get("/")
def index():
    return FileResponse(ROOT / "static" / "index.html")

# Extended application endpoints and database migrations
from .extended import router as extended_router
app.include_router(extended_router)
