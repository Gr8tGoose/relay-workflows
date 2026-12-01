import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ServiceError } from './planner.js';
const exec = promisify(execFile);
export async function getGithubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    return (
      await exec('gh', ['auth', 'token', '--hostname', 'github.com'], {
        timeout: 5000,
        maxBuffer: 8192,
      })
    ).stdout.trim();
  } catch {
    return null;
  }
}
export function createGithub({ fetcher = fetch, tokenProvider = getGithubToken } = {}) {
  async function request(path, options = {}) {
    const token = await tokenProvider();
    if (!token) throw new ServiceError('Connect GitHub in Settings before exporting.', 409);
    return fetcher(`https://api.github.com${path}`, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'Relay-Workflows',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(20000),
    });
  }
  return {
    async health() {
      try {
        const token = await tokenProvider();
        if (!token) return { connected: false, login: null };
        const r = await request('/user');
        if (!r.ok) return { connected: false, login: null };
        return { connected: true, login: (await r.json()).login };
      } catch {
        return { connected: false, login: null };
      }
    },
    async checkRepository(repo) {
      const r = await request(`/repos/${repo}`);
      if (!r.ok)
        throw new ServiceError(
          'Repository not found or not accessible to your GitHub account.',
          422,
        );
      const d = await r.json();
      if (!d.has_issues || !d.permissions?.push)
        throw new ServiceError('Choose a repository with Issues enabled and write access.', 422);
      return d;
    },
    async find(repo, marker) {
      for (let page = 1; page <= 20; page++) {
        const r = await request(`/repos/${repo}/issues?state=all&per_page=100&page=${page}`);
        if (!r.ok)
          throw new ServiceError(
            'Could not verify existing issues. No additional issue was created.',
          );
        const list = await r.json();
        const match = list.find((i) => !i.pull_request && i.body?.includes(marker));
        if (match) return match.html_url;
        if (list.length < 100) return null;
      }
      throw new ServiceError(
        'This repository has too many issues to safely reconcile automatically.',
      );
    },
    async create(repo, task, marker, workflowTitle) {
      let r;
      try {
        r = await request(`/repos/${repo}/issues`, {
          method: 'POST',
          body: JSON.stringify({
            title: task.title,
            body: `${task.description}\n\n**Owner:** ${task.owner || 'Unassigned'}\n**Due:** ${task.due || 'Not specified'}\n**Priority:** ${task.priority}\n\n**Source excerpt**\n> ${task.evidence.replace(/\n/g, '\n> ')}\n\nApproved in Relay: ${workflowTitle}\n\n${marker}`,
          }),
        });
      } catch {
        return {
          state: 'uncertain',
          error:
            'GitHub did not confirm the result. Recheck to find the issue before creating anything else.',
        };
      }
      if (!r.ok)
        return {
          state: r.status >= 500 || r.status === 408 ? 'uncertain' : 'failed',
          error: `GitHub returned ${r.status}. ${r.status === 403 ? 'Check repository permissions or rate limits.' : 'No success was confirmed.'}`,
        };
      try {
        const d = await r.json();
        if (!d.html_url) throw Error();
        return { state: 'succeeded', url: d.html_url };
      } catch {
        return {
          state: 'uncertain',
          error:
            'GitHub accepted the request but the response was incomplete. Recheck before retrying.',
        };
      }
    },
  };
}
export function createExporter(store, github) {
  const locks = new Set();
  return async function exportWorkflow(id, repo) {
    if (locks.has(id))
      throw new ServiceError('This workflow is already exporting. Please wait.', 409);
    locks.add(id);
    try {
      const w = store.get(id);
      if (!w || w.status === 'draft')
        throw new ServiceError('Approve this plan before exporting.', 409);
      if (w.tasks.some((t) => t.export && t.export.repository !== repo))
        throw new ServiceError('This workflow is already linked to another repository.', 409);
      await github.checkRepository(repo);
      for (const task of w.tasks) {
        const prior = store.exportState(task.id);
        if (prior?.state === 'succeeded') continue;
        const marker = `<!-- relay:${id}:${task.id} -->`;
        let found;
        try {
          found = await github.find(repo, marker);
        } catch (e) {
          store.event(id, 'export_failed', e.message);
          throw e;
        }
        if (found) {
          store.setExport(task.id, repo, 'succeeded', found);
          continue;
        }
        if (prior?.state === 'uncertain' || prior?.state === 'sending') {
          store.setExport(
            task.id,
            repo,
            'uncertain',
            null,
            'No matching issue found yet. Automatic retry is paused to avoid duplicates. Verify GitHub manually.',
          );
          continue;
        }
        store.setExport(task.id, repo, 'sending');
        const result = await github.create(repo, task, marker, w.plan.title);
        store.setExport(task.id, repo, result.state, result.url ?? null, result.error ?? null);
      }
      const current = store.get(id);
      const complete = current.tasks.every((t) => t.export?.state === 'succeeded');
      store.event(
        id,
        complete ? 'exported' : 'export_attention',
        complete
          ? 'All tasks exported to GitHub.'
          : 'Export needs attention. Confirmed issues are preserved; retries skip them.',
      );
      return store.get(id);
    } finally {
      locks.delete(id);
    }
  };
}
