"""Smoke tests. Run: pip install httpx && python -m unittest discover -s tests -v"""
import os
import tempfile
import unittest

_temp=tempfile.TemporaryDirectory()
os.environ["IMPULSO_DB"]=os.path.join(_temp.name,"test.sqlite3")
from fastapi.testclient import TestClient
from app.main import app

class ImpulsoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client=TestClient(app)

    def test_health(self):
        self.assertEqual(self.client.get("/api/health").json(),{"ok":True})

    def test_project_task_timer_and_history(self):
        c=self.client
        p=c.post("/api/projects",json={"name":"Test"}).json()["id"]
        task=c.post("/api/tasks/full",json={"project_id":p,"title":"Trabajo","contexts":["Casa","Trabajo"]}).json()["id"]
        self.assertEqual(c.post(f"/api/tasks/{task}/play/full").status_code,200)
        self.assertEqual(c.post(f"/api/tasks/{task}/play/full").status_code,409)
        self.assertEqual(c.post(f"/api/tasks/{task}/stop/full",json={"completed":False,"resume_note":"Retomar mañana"}).status_code,200)
        t=next(t for t in c.get("/api/full").json()["tasks"] if t["id"]==task)
        self.assertEqual(t["status"],"Activas")
        self.assertEqual(t["resume_note"],"Retomar mañana")
        self.assertEqual(c.post(f"/api/tasks/{task}/play/full").status_code,200)
        self.assertEqual(c.post(f"/api/tasks/{task}/stop/full",json={"completed":True}).status_code,200)
        t=next(t for t in c.get("/api/full").json()["tasks"] if t["id"]==task)
        self.assertEqual(t["status"],"Terminadas")
        self.assertEqual(len([s for s in c.get("/api/full").json()["sessions"] if s["task_id"]==task]),2)

    def test_switch_tasks_and_stage_advance(self):
        c=self.client
        p=c.post("/api/projects",json={"name":"Switch"}).json()["id"]
        a=c.post("/api/tasks/full",json={"project_id":p,"title":"Primera"}).json()["id"]
        b=c.post("/api/tasks/full",json={"project_id":p,"title":"Segunda"}).json()["id"]
        self.assertEqual(c.post(f"/api/tasks/{a}/play/full").status_code,200)
        result=c.post(f"/api/tasks/{b}/switch",json={"completed_previous":True,"resume_note":"Continuar"})
        self.assertEqual(result.status_code,200,result.text)
        state=c.get("/api/full").json()
        first=next(t for t in state["tasks"] if t["id"]==a)
        self.assertEqual(first["stage_id"],"review")
        self.assertEqual(first["resume_note"],"Continuar")
        self.assertEqual(len([s for s in state["sessions"] if s["ended_at"] is None]),1)
        self.assertEqual(c.post(f"/api/tasks/{b}/stop/full",json={"completed":True}).status_code,200)

    def test_parent_progress_and_reopen(self):
        c=self.client
        p=c.post("/api/projects",json={"name":"Hierarchy"}).json()["id"]
        parent=c.post("/api/tasks/full",json={"project_id":p,"title":"Padre"}).json()["id"]
        first=c.post("/api/tasks/full",json={"project_id":p,"title":"Hija 1","parent_id":parent}).json()["id"]
        second=c.post("/api/tasks/full",json={"project_id":p,"title":"Hija 2","parent_id":parent}).json()["id"]
        self.assertEqual(c.patch(f"/api/tasks/{first}",json={"stage_id":"done"}).status_code,200)
        self.assertEqual(c.patch(f"/api/tasks/{second}",json={"canceled":True}).status_code,200)
        tasks={t["id"]:t for t in c.get("/api/full").json()["tasks"]}
        self.assertEqual(tasks[parent]["status"],"Terminadas")
        self.assertEqual(c.patch(f"/api/tasks/{second}",json={"canceled":False}).status_code,200)
        tasks={t["id"]:t for t in c.get("/api/full").json()["tasks"]}
        self.assertEqual(tasks[parent]["status"],"Activas")
        self.assertEqual(tasks[second]["stage_id"],"pending")

    def test_invalid_hierarchy_and_empty_title(self):
        c=self.client
        p=c.post("/api/projects",json={"name":"Validation"}).json()["id"]
        a=c.post("/api/tasks/full",json={"project_id":p,"title":"Root"}).json()["id"]
        b=c.post("/api/tasks/full",json={"project_id":p,"title":"Child","parent_id":a}).json()["id"]
        self.assertEqual(c.post("/api/tasks/full",json={"project_id":p,"title":"Grandchild","parent_id":b}).status_code,400)
        self.assertEqual(c.patch(f"/api/tasks/{a}",json={"parent_id":b}).status_code,400)
        self.assertEqual(c.patch(f"/api/tasks/{b}",json={"title":"  "}).status_code,400)
        self.assertEqual(c.patch(f"/api/tasks/{b}",json={"stage_id":None}).status_code,400)

    def test_templates_and_contexts(self):
        c=self.client
        cols=[{"id":"pending","name":"Pendientes","color":"#dce8f6","kind":"pending"},
              {"id":"active","name":"Activas","color":"#d8eee4","kind":"active"},
              {"id":"review","name":"Revisión","color":"#d9e3f7","kind":"custom"},
              {"id":"done","name":"Terminadas","color":"#e6e8e8","kind":"done"}]
        r=c.post("/api/templates",json={"name":"Trabajo","columns":cols})
        self.assertEqual(r.status_code,201,r.text)
        p=c.post("/api/projects",json={"name":"Otro"}).json()["id"]
        self.assertEqual(c.put(f"/api/projects/{p}/template",json={"template_id":r.json()["id"]}).status_code,200)
        t=c.post("/api/tasks/full",json={"project_id":p,"title":"Revisar","contexts":["Paseo"]}).json()["id"]
        self.assertEqual(c.patch(f"/api/tasks/{t}",json={"stage_id":"review"}).status_code,200)
        self.assertEqual(c.patch(f"/api/tasks/{t}",json={"canceled":True}).status_code,200)
        self.assertEqual(c.patch(f"/api/tasks/{t}",json={"canceled":False,"stage_id":"pending"}).status_code,200)

if __name__=="__main__":
    unittest.main()
