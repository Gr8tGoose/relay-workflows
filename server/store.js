import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
export function createStore(path) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS workflows(id TEXT PRIMARY KEY, source TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, model TEXT NOT NULL, duration_ms INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL REFERENCES workflows(id), position INTEGER NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'todo', UNIQUE(workflow_id,position));
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, workflow_id TEXT REFERENCES workflows(id), kind TEXT NOT NULL, detail TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS exports(task_id TEXT PRIMARY KEY REFERENCES tasks(id),repository TEXT NOT NULL,state TEXT NOT NULL,url TEXT,error TEXT,updated_at TEXT NOT NULL);
    UPDATE exports SET state='uncertain',error='The app restarted during export. Recheck GitHub before retrying.' WHERE state='sending';`);
  const now = () => new Date().toISOString();
  function event(id, kind, detail) {
    db.prepare('INSERT INTO events(workflow_id,kind,detail,at) VALUES(?,?,?,?)').run(
      id,
      kind,
      detail,
      now(),
    );
  }
  function get(id) {
    const row = db.prepare('SELECT * FROM workflows WHERE id=?').get(id);
    if (!row) return null;
    return {
      id: row.id,
      source: row.source,
      plan: JSON.parse(row.payload),
      status: row.status,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      model: row.model,
      durationMs: row.duration_ms,
      tasks: db
        .prepare(
          'SELECT t.*,e.repository,e.state AS export_state,e.url,e.error FROM tasks t LEFT JOIN exports e ON e.task_id=t.id WHERE workflow_id=? ORDER BY position',
        )
        .all(id)
        .map((t) => ({
          id: t.id,
          ...JSON.parse(t.payload),
          status: t.status,
          export: t.export_state
            ? { state: t.export_state, repository: t.repository, url: t.url, error: t.error }
            : null,
        })),
      events: db
        .prepare('SELECT kind,detail,at FROM events WHERE workflow_id=? ORDER BY id DESC')
        .all(id),
    };
  }
  return {
    db,
    get,
    event,
    list() {
      return db
        .prepare('SELECT id FROM workflows ORDER BY created_at DESC')
        .all()
        .map((r) => get(r.id));
    },
    create(source, result) {
      const id = randomUUID(),
        at = now();
      db.prepare('INSERT INTO workflows VALUES(?,?,?,?,?,?,?,?,?)').run(
        id,
        source,
        JSON.stringify(result.plan),
        'draft',
        1,
        at,
        at,
        result.model,
        result.durationMs,
      );
      event(id, 'planned', 'AI generated a draft. Review before creating tasks.');
      return get(id);
    },
    edit(id, version, plan) {
      const r = db
        .prepare(
          "UPDATE workflows SET payload=?,version=version+1,updated_at=? WHERE id=? AND version=? AND status='draft'",
        )
        .run(JSON.stringify(plan), now(), id, version);
      if (!r.changes) return false;
      event(id, 'edited', 'Draft updated by the reviewer.');
      return get(id);
    },
    approve(id, version, acceptUnresolved) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const w = get(id);
        if (!w || w.status !== 'draft' || w.version !== version) {
          db.exec('ROLLBACK');
          return false;
        }
        for (let i = 0; i < w.plan.tasks.length; i++)
          db.prepare('INSERT INTO tasks(id,workflow_id,position,payload) VALUES(?,?,?,?)').run(
            randomUUID(),
            id,
            i,
            JSON.stringify(w.plan.tasks[i]),
          );
        db.prepare(
          "UPDATE workflows SET status='active',version=version+1,updated_at=? WHERE id=?",
        ).run(now(), id);
        event(
          id,
          'approved',
          acceptUnresolved && w.plan.questions.length
            ? 'Approved with unresolved questions acknowledged.'
            : 'Plan approved. Tasks created in Relay.',
        );
        db.exec('COMMIT');
        return get(id);
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    setTask(id, status) {
      const t = db.prepare('SELECT workflow_id,status FROM tasks WHERE id=?').get(id);
      if (!t) return null;
      if (t.status === status) return get(t.workflow_id);
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('UPDATE tasks SET status=? WHERE id=?').run(status, id);
        const remaining = db
          .prepare("SELECT COUNT(*) AS n FROM tasks WHERE workflow_id=? AND status!='done'")
          .get(t.workflow_id).n;
        db.prepare('UPDATE workflows SET status=?,version=version+1,updated_at=? WHERE id=?').run(
          remaining ? 'active' : 'completed',
          now(),
          t.workflow_id,
        );
        event(
          t.workflow_id,
          'task_updated',
          status === 'done' ? 'A task was marked complete.' : 'A task was reopened.',
        );
        db.exec('COMMIT');
        return get(t.workflow_id);
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    exportState(taskId) {
      return db.prepare('SELECT * FROM exports WHERE task_id=?').get(taskId);
    },
    setExport(taskId, repository, state, url = null, error = null) {
      db.prepare(
        'INSERT INTO exports VALUES(?,?,?,?,?,?) ON CONFLICT(task_id) DO UPDATE SET state=excluded.state,url=excluded.url,error=excluded.error,updated_at=excluded.updated_at',
      ).run(taskId, repository, state, url, error, now());
    },
    close() {
      db.close();
    },
  };
}
