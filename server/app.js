import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { requestSchema, editSchema, approveSchema, exportSchema } from './schema.js';
import { z } from 'zod';
import { ServiceError } from './planner.js';
import { createExporter } from './github.js';
export function createApp({ store, planner, github, dist = path.resolve('dist') }) {
  const app = express();
  app.disable('x-powered-by');
  const exporter = createExporter(store, github);
  let planning = false;
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });
    if (req.path.startsWith('/api')) {
      res.set('Cache-Control', 'no-store');
      const host = req.headers.host?.split(':')[0];
      if (!['localhost', '127.0.0.1'].includes(host))
        return res.status(403).json({ error: 'Relay only accepts local requests.' });
      if (req.method !== 'GET') {
        const origin = req.headers.origin;
        if (origin) {
          try {
            if (new URL(origin).host !== req.headers.host)
              return res.status(403).json({ error: 'Cross-origin requests are blocked.' });
          } catch {
            return res.status(403).json({ error: 'Invalid origin.' });
          }
        }
        if (!req.is('application/json'))
          return res.status(415).json({ error: 'Use application/json.' });
      }
    }
    next();
  });
  app.use(express.json({ limit: '32kb' }));
  app.get('/api/status', async (req, res) =>
    res.json({
      ai: await planner.health(),
      github: await github.health(),
      storage: 'SQLite',
      defaultRepository: process.env.GITHUB_REPO || '',
    }),
  );
  app.get('/api/workflows', (req, res) => res.json(store.list()));
  app.get('/api/workflows/:id', (req, res) => {
    const w = store.get(req.params.id);
    if (!w) return res.status(404).json({ error: 'Workflow not found.' });
    res.json(w);
  });
  app.post('/api/workflows', async (req, res) => {
    const { text } = requestSchema.parse(req.body);
    if (planning) throw new ServiceError('Another request is being planned. Please wait.', 409);
    planning = true;
    try {
      const result = await planner.generate(text);
      res.status(201).json(store.create(text, result));
    } finally {
      planning = false;
    }
  });
  app.put('/api/workflows/:id', (req, res) => {
    const { version, plan } = editSchema.parse(req.body);
    const w = store.edit(req.params.id, version, plan);
    if (!w)
      throw new ServiceError(
        'This draft changed or was already approved. Reload before editing.',
        409,
      );
    res.json(w);
  });
  app.post('/api/workflows/:id/approve', (req, res) => {
    const { version, acceptUnresolved } = approveSchema.parse(req.body);
    const w = store.get(req.params.id);
    if (!w) throw new ServiceError('Workflow not found.', 404);
    if (w.status !== 'draft') {
      if (w.version === version + 1) return res.json(w);
      throw new ServiceError('This workflow has already been approved. Reload it.', 409);
    }
    if (w.plan.questions.length && !acceptUnresolved)
      throw new ServiceError('Resolve the questions or acknowledge them before approving.', 422);
    const updated = store.approve(w.id, version, acceptUnresolved);
    if (!updated) throw new ServiceError('This draft changed. Reload before approving.', 409);
    res.json(updated);
  });
  app.patch('/api/tasks/:id', (req, res) => {
    const { status } = z
      .object({ status: z.enum(['todo', 'done']) })
      .strict()
      .parse(req.body);
    const w = store.setTask(req.params.id, status);
    if (!w) throw new ServiceError('Task not found.', 404);
    res.json(w);
  });
  app.post('/api/workflows/:id/export', async (req, res) => {
    const { version, repository } = exportSchema.parse(req.body);
    const w = store.get(req.params.id);
    if (!w) throw new ServiceError('Workflow not found.', 404);
    if (w.version !== version)
      throw new ServiceError('Workflow changed. Reload before exporting.', 409);
    res.json(await exporter(w.id, repository));
  });
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => {
      if (req.path.startsWith('/api/'))
        return res.status(404).json({ error: 'Endpoint not found.' });
      res.sendFile(path.join(dist, 'index.html'));
    });
  }
  app.use((err, req, res, next) => {
    if (err instanceof z.ZodError)
      return res
        .status(422)
        .json({
          error: 'Please check the request fields.',
          fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        });
    if (err instanceof ServiceError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.too.large')
      return res.status(413).json({ error: 'This request is too large.' });
    if (err instanceof SyntaxError && 'body' in err)
      return res.status(400).json({ error: 'Invalid JSON.' });
    console.error('Request failed:', err.name);
    res.status(500).json({ error: 'Something went wrong. Your saved workflows are preserved.' });
  });
  return app;
}
