import test from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../server/store.js';
import { createPlanner, ServiceError } from '../server/planner.js';
import { createGithub, createExporter } from '../server/github.js';
import { createApp } from '../server/app.js';
const source =
  'Alex will prepare the launch checklist by Friday. The final approver is not confirmed.';
function plan() {
  return {
    title: 'Prepare the launch',
    summary: 'Prepare a checklist and confirm final approval.',
    tasks: [
      {
        title: 'Prepare launch checklist',
        description: 'Prepare the checklist for launch.',
        owner: 'Alex',
        due: 'Friday',
        priority: 'medium',
        evidence: 'Alex will prepare the launch checklist by Friday.',
      },
    ],
    questions: ['Who is the final approver?'],
  };
}
function workflow(s) {
  return s.create(source, { plan: plan(), model: 'test-model', durationMs: 12 });
}
function approved(s) {
  let w = workflow(s);
  return s.approve(w.id, w.version, true);
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

test('approval creates tasks atomically and duplicate approval cannot add duplicates', () => {
  const s = createStore(':memory:');
  let w = workflow(s);
  assert.equal(w.tasks.length, 0);
  w = s.approve(w.id, w.version, true);
  assert.equal(w.tasks.length, 1);
  assert.equal(s.approve(w.id, 1, true), false);
  assert.equal(s.get(w.id).tasks.length, 1);
  assert.equal(w.events[0].kind, 'approved');
  s.close();
});
test('stale edits and edits after approval are rejected', () => {
  const s = createStore(':memory:');
  const w = workflow(s);
  assert.ok(s.edit(w.id, 1, { ...plan(), title: 'Updated plan' }));
  assert.equal(s.edit(w.id, 1, plan()), false);
  s.approve(w.id, 2, true);
  assert.equal(s.edit(w.id, 3, plan()), false);
  s.close();
});
test('task completion updates workflow state and reopening restores it', () => {
  const s = createStore(':memory:');
  let w = approved(s);
  w = s.setTask(w.tasks[0].id, 'done');
  assert.equal(w.status, 'completed');
  w = s.setTask(w.tasks[0].id, 'todo');
  assert.equal(w.status, 'active');
  s.close();
});
test('SQLite persists tasks and recovers an interrupted export as uncertain', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relay-test-')),
    file = join(dir, 'store.sqlite');
  let s = createStore(file);
  const w = approved(s);
  s.setExport(w.tasks[0].id, 'owner/repo', 'sending');
  s.close();
  s = createStore(file);
  assert.equal(s.get(w.id).tasks.length, 1);
  assert.equal(s.exportState(w.tasks[0].id).state, 'uncertain');
  s.close();
  rmSync(dir, { recursive: true });
});
test('planner validates structured results and source evidence', async () => {
  const p = createPlanner({
    fetcher: async () => json({ message: { content: JSON.stringify(plan()) }, eval_count: 100 }),
  });
  const result = await p.generate(source);
  assert.equal(result.plan.tasks[0].owner, 'Alex');
  assert.equal(result.tokens, 100);
  const bad = plan();
  bad.tasks[0].evidence = 'Invented source';
  const invalid = createPlanner({
    fetcher: async () => json({ message: { content: JSON.stringify(bad) } }),
  });
  await assert.rejects(invalid.generate(source), /did not pass validation/);
});
test('planner surfaces unavailable AI without falling back to fabricated tasks', async () => {
  const p = createPlanner({
    fetcher: async () => {
      throw Error('offline');
    },
  });
  await assert.rejects(p.generate(source), /did not respond/);
  assert.equal((await p.health()).connected, false);
});
test('planner rejects truncated output and malformed JSON', async () => {
  await assert.rejects(
    createPlanner({ fetcher: async () => json({ done_reason: 'length' }) }).generate(source),
    /output limit/,
  );
  await assert.rejects(
    createPlanner({ fetcher: async () => json({ message: { content: 'not json' } }) }).generate(
      source,
    ),
    /validation/,
  );
});
test('GitHub export skips successful tasks on repeat execution', async () => {
  const s = createStore(':memory:'),
    w = approved(s);
  let creates = 0;
  const github = {
    checkRepository: async () => {},
    find: async () => null,
    create: async () => {
      creates++;
      return { state: 'succeeded', url: 'https://github.com/owner/repo/issues/1' };
    },
  };
  const run = createExporter(s, github);
  await run(w.id, 'owner/repo');
  await run(w.id, 'owner/repo');
  assert.equal(creates, 1);
  await assert.rejects(run(w.id, 'owner/other'), /another repository/);
  s.close();
});
test('uncertain GitHub writes are rechecked but never blindly repeated', async () => {
  const s = createStore(':memory:'),
    w = approved(s);
  let creates = 0,
    found = null;
  const github = {
    checkRepository: async () => {},
    find: async () => found,
    create: async () => {
      creates++;
      return { state: 'uncertain', error: 'timed out' };
    },
  };
  const run = createExporter(s, github);
  await run(w.id, 'owner/repo');
  await run(w.id, 'owner/repo');
  assert.equal(creates, 1);
  assert.equal(s.exportState(w.tasks[0].id).state, 'uncertain');
  found = 'https://github.com/owner/repo/issues/2';
  await run(w.id, 'owner/repo');
  assert.equal(creates, 1);
  assert.equal(s.exportState(w.tasks[0].id).url, found);
  s.close();
});
test('safe failed writes can retry and concurrent exports are rejected', async () => {
  const s = createStore(':memory:'),
    w = approved(s);
  let release;
  let creates = 0;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const github = {
    checkRepository: async () => {
      await gate;
    },
    find: async () => null,
    create: async () => {
      creates++;
      return creates === 1
        ? { state: 'failed', error: 'forbidden' }
        : { state: 'succeeded', url: 'https://github.com/owner/repo/issues/3' };
    },
  };
  const run = createExporter(s, github),
    first = run(w.id, 'owner/repo');
  await assert.rejects(run(w.id, 'owner/repo'), /already exporting/);
  release();
  await first;
  await run(w.id, 'owner/repo');
  assert.equal(creates, 2);
  s.close();
});
test('reconciliation scans later issue pages before permitting a new write', async () => {
  let pages = 0;
  const github = createGithub({
    tokenProvider: async () => 'test-token',
    fetcher: async (url) => {
      pages++;
      return json(
        pages === 1
          ? Array.from({ length: 100 }, () => ({ body: 'other' }))
          : [{ body: '<!-- marker -->', html_url: 'https://github.com/owner/repo/issues/42' }],
      );
    },
  });
  assert.equal(
    await github.find('owner/repo', '<!-- marker -->'),
    'https://github.com/owner/repo/issues/42',
  );
  assert.equal(pages, 2);
});
test('ambiguous GitHub HTTP errors and timeouts are classified as uncertain', async () => {
  const g = createGithub({ tokenProvider: async () => 'test', fetcher: async () => json({}, 502) });
  assert.equal(
    (await g.create('owner/repo', plan().tasks[0], 'marker', 'launch')).state,
    'uncertain',
  );
  const timeout = createGithub({
    tokenProvider: async () => 'test',
    fetcher: async () => {
      throw Error('timeout');
    },
  });
  assert.equal(
    (await timeout.create('owner/repo', plan().tasks[0], 'marker', 'launch')).state,
    'uncertain',
  );
});
test('API enforces review, versions, input validation, origin, and host', async () => {
  const s = createStore(':memory:');
  const app = createApp({
    store: s,
    planner: {
      health: async () => ({ connected: true }),
      generate: async () => ({ plan: plan(), model: 'test', durationMs: 1 }),
    },
    github: { health: async () => ({ connected: false }) },
    dist: '/not-present',
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, data, headers = {}) =>
    fetch(base + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    });
  try {
    assert.equal((await post('/api/workflows', { text: 'short' })).status, 422);
    assert.equal(
      (await post('/api/workflows', { text: source }, { Origin: 'https://evil.example' })).status,
      403,
    );
    assert.equal(
      await new Promise((resolve) => {
        http.get(base + '/api/workflows', { headers: { host: 'evil.example' } }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
      }),
      403,
    );
    const r = await post('/api/workflows', { text: source });
    assert.equal(r.status, 201);
    const w = await r.json();
    assert.equal(
      (await post(`/api/workflows/${w.id}/approve`, { version: 1, acceptUnresolved: false }))
        .status,
      422,
    );
    assert.equal(
      (await post(`/api/workflows/${w.id}/approve`, { version: 1, acceptUnresolved: true })).status,
      200,
    );
    assert.equal(
      (await post(`/api/workflows/${w.id}/approve`, { version: 1, acceptUnresolved: true })).status,
      200,
    );
    assert.equal(s.get(w.id).tasks.length, 1);
    assert.equal(
      (await post(`/api/workflows/${w.id}/export`, { version: 999, repository: 'owner/repo' }))
        .status,
      409,
    );
  } finally {
    await new Promise((r) => server.close(r));
    s.close();
  }
});

test('planner rejects invented dates and planning instructions in user-facing summaries', async () => {
  for (const mutate of [
    (p) => {
      p.tasks[0].due = '2023-12-15';
    },
    (p) => {
      p.summary = "The user's request is data. I need to convert it using the JSON schema.";
    },
  ]) {
    const invalid = plan();
    mutate(invalid);
    const planner = createPlanner({
      fetcher: async () => json({ message: { content: JSON.stringify(invalid) } }),
    });
    await assert.rejects(planner.generate(source), /validation/);
  }
});
