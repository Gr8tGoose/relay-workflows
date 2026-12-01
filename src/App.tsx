import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Plus,
  LayoutGrid,
  ListTodo,
  Activity,
  Settings,
  Sparkles,
  GitBranch,
  Check,
  CheckCheck,
  Clock3,
  FileText,
  AlertCircle,
  X,
  LoaderCircle,
  ChevronRight,
  Github,
  Pencil,
  Save,
  Trash2,
  Circle,
  ShieldCheck,
  Search,
  Copy,
  CheckCircle2,
  Radio,
} from 'lucide-react';
type Task = {
  title: string;
  description: string;
  owner: string;
  due: string;
  priority: 'low' | 'medium' | 'high';
  evidence: string;
};
type Plan = { title: string; summary: string; tasks: Task[]; questions: string[] };
type SavedTask = Task & {
  id: string;
  status: 'todo' | 'done';
  export: null | { state: string; repository: string; url: string | null; error: string | null };
};
type Workflow = {
  id: string;
  source: string;
  plan: Plan;
  status: 'draft' | 'active' | 'completed';
  version: number;
  createdAt: string;
  updatedAt: string;
  model: string;
  durationMs: number;
  tasks: SavedTask[];
  events: { kind: string; detail: string; at: string }[];
};
type Status = {
  ai: { connected: boolean; model: string; message: string };
  github: { connected: boolean; login: string | null };
  storage: string;
  defaultRepository: string;
};
const examples = [
  {
    label: 'Onboard a teammate',
    icon: '01',
    text: 'Jordan starts Monday as a customer support specialist. Taylor is their manager. IT needs to prepare a laptop and create a support system account before the first day. Taylor will schedule orientation and a first-week check-in. We still need to confirm whether Jordan is working remotely or in the office.',
  },
  {
    label: 'Move a project forward',
    icon: '02',
    text: 'We are launching the new customer help center on December 15. Morgan needs to review the FAQ by Friday, and Casey will test the contact form. Please also prepare a launch checklist. We have not decided who will approve the final content.',
  },
  {
    label: 'Follow up on a meeting',
    icon: '03',
    text: 'From today’s website meeting: Alex will fix the broken signup form by Thursday. Priya needs to review the mobile navigation before launch. We also need to update the pricing page, but nobody volunteered to own that yet. Schedule a follow-up once these tasks are complete.',
  },
];
async function api<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${url}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'The request could not be completed.');
  return d;
}
const date = (s: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(s));
const time = (s: string) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(s));
function Brand() {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <GitBranch size={23} strokeWidth={2.5} />
      </span>
      <span>
        relay<span className="brand-dot">.</span>
      </span>
    </div>
  );
}
function StatusPill({ status }: { status: string }) {
  return (
    <span className={`pill ${status}`}>
      <span />
      {status === 'draft'
        ? 'Needs review'
        : status === 'active'
          ? 'In progress'
          : status === 'completed'
            ? 'Completed'
            : status}
    </span>
  );
}
function Empty({
  icon,
  title,
  body,
  action,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}
export function App() {
  const [page, setPage] = useState('overview'),
    [workflows, setWorkflows] = useState<Workflow[]>([]),
    [selected, setSelected] = useState<Workflow | null>(null),
    [status, setStatus] = useState<Status | null>(null),
    [intake, setIntake] = useState(false),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all'),
    [editing, setEditing] = useState(false),
    [draft, setDraft] = useState<Plan | null>(null),
    [ack, setAck] = useState(false),
    [repo, setRepo] = useState(() => localStorage.getItem('relay-repo') || ''),
    [showExport, setShowExport] = useState(false),
    [loading, setLoading] = useState(true),
    [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  async function refresh() {
    try {
      const [items, s] = await Promise.all([api<Workflow[]>('/workflows'), api<Status>('/status')]);
      setWorkflows(items);
      setStatus(s);
      if (!repo && s.defaultRepository) setRepo(s.defaultRepository);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!intake && !showExport) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog?.querySelector<HTMLElement>('input, textarea')?.focus();
    function trap(event: KeyboardEvent) {
      if (event.key !== 'Tab' || !dialog) return;
      const items = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]',
        ),
      );
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0],
        last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', trap);
    return () => {
      document.removeEventListener('keydown', trap);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [intake, showExport]);
  useEffect(() => {
    if (intake) inputRef.current?.focus();
  }, [intake]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) {
        setIntake(false);
        setShowExport(false);
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [busy]);
  const active = workflows.filter((w) => w.status === 'active'),
    drafts = workflows.filter((w) => w.status === 'draft'),
    done = workflows.filter((w) => w.status === 'completed');
  const tasks = workflows.flatMap((w) => w.tasks.map((t) => ({ ...t, workflow: w })));
  const completedTasks = tasks.filter((t) => t.status === 'done').length;
  function navigate(next: string) {
    setPage(next);
    setSelected(null);
    setEditing(false);
    setQuery('');
    setFilter('all');
    setError('');
  }
  function open(w: Workflow) {
    setSelected(w);
    setEditing(false);
    setAck(false);
    setShowExport(false);
    setError('');
  }
  function update(w: Workflow) {
    setSelected(w);
    setWorkflows((items) =>
      [w, ...items.filter((i) => i.id !== w.id)].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      ),
    );
  }
  async function act(name: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function generate() {
    await act('planning', async () => {
      const w = await api<Workflow>('/workflows', 'POST', { text });
      update(w);
      setIntake(false);
      setText('');
      setPage('workflows');
      setNotice('Your draft is ready to review.');
    });
  }
  async function approve() {
    if (!selected) return;
    await act('approve', async () => {
      update(
        await api<Workflow>(`/workflows/${selected.id}/approve`, 'POST', {
          version: selected.version,
          acceptUnresolved: ack,
        }),
      );
      setNotice('Approved. Your tasks are now on the board.');
    });
  }
  async function toggleTask(task: SavedTask) {
    await act(task.id, async () => {
      const w = await api<Workflow>(`/tasks/${task.id}`, 'PATCH', {
        status: task.status === 'done' ? 'todo' : 'done',
      });
      setWorkflows((items) => items.map((i) => (i.id === w.id ? w : i)));
      if (selected?.id === w.id) setSelected(w);
    });
  }
  function startNew() {
    setText('');
    setIntake(true);
    setError('');
  }
  function editDraft() {
    if (selected) {
      setDraft(structuredClone(selected.plan));
      setEditing(true);
    }
  }
  async function saveDraft() {
    if (!selected || !draft) return;
    await act('save', async () => {
      update(
        await api<Workflow>(`/workflows/${selected.id}`, 'PUT', {
          version: selected.version,
          plan: draft,
        }),
      );
      setEditing(false);
      setNotice('Draft saved.');
    });
  }
  const filtered = workflows.filter(
    (w) =>
      (filter === 'all' || w.status === filter) &&
      `${w.plan.title} ${w.plan.summary}`.toLowerCase().includes(query.toLowerCase()),
  );
  const events = workflows
    .flatMap((w) => w.events.map((e) => ({ ...e, workflow: w })))
    .sort((a, b) => b.at.localeCompare(a.at));
  const nav = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'workflows', label: 'Workflows', icon: GitBranch },
    { id: 'tasks', label: 'Task board', icon: ListTodo },
    { id: 'activity', label: 'Activity', icon: Activity },
  ];
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map((n) => (
            <button
              key={n.id}
              aria-label={n.label}
              className={`nav-item ${page === n.id ? 'selected' : ''}`}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.id === 'workflows' && drafts.length > 0 && (
                <span className="nav-count">{drafts.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-card">
            <span className={`connection-dot ${status?.ai.connected ? 'online' : ''}`} />
            <div>
              <strong>{status?.ai.connected ? 'Local AI connected' : 'Local AI'}</strong>
              <small>{status?.ai.model || 'Checking connection…'}</small>
            </div>
            <ShieldCheck size={17} />
          </div>
          <button
            className={`nav-item ${page === 'settings' ? 'selected' : ''}`}
            onClick={() => navigate('settings')}
          >
            <Settings size={18} />
            Settings
          </button>
          <div className="profile">
            <div className="avatar">{(status?.github.login || 'Y').slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{status?.github.login || 'Your workspace'}</strong>
              <small>Personal workspace</small>
            </div>
            <span className="version">v0.1</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />
            <strong>
              {selected
                ? 'Workflow details'
                : page === 'tasks'
                  ? 'Task board'
                  : page.charAt(0).toUpperCase() + page.slice(1)}
            </strong>
          </div>
          <div className="top-right">
            <span className="private-label">
              <ShieldCheck size={14} />
              Local workspace
            </span>
            <button className="primary compact" onClick={startNew}>
              <Plus size={16} />
              New workflow
            </button>
          </div>
        </header>
        <main>
          {error && (
            <div role="alert" className="alert error">
              <AlertCircle size={18} />
              <span>{error}</span>
              <button aria-label="Dismiss error" onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {loading ? (
            <div className="loading-page">
              <LoaderCircle className="spin" />
              Opening your workspace…
            </div>
          ) : selected ? (
            <>
              <button
                className="back-link"
                onClick={() => {
                  setSelected(null);
                  setEditing(false);
                }}
              >
                <ArrowLeft size={15} />
                All workflows
              </button>
              <div className="page-heading detail-heading">
                <div>
                  <div className="eyebrow">WORKFLOW / {selected.id.slice(0, 8).toUpperCase()}</div>
                  <h1>{selected.plan.title}</h1>
                  <p>{selected.plan.summary}</p>
                </div>
                <StatusPill status={selected.status} />
              </div>
              <div className="detail-grid">
                <section className="panel plan-panel">
                  <div className="section-heading">
                    <div>
                      <h2>{selected.status === 'draft' ? 'Review the plan' : 'Action plan'}</h2>
                      <span>
                        {selected.plan.tasks.length} tasks · {selected.model} ·{' '}
                        {(selected.durationMs / 1000).toFixed(1)}s to plan
                      </span>
                    </div>
                    {selected.status === 'draft' && !editing && (
                      <button className="secondary small" onClick={editDraft}>
                        <Pencil size={14} />
                        Edit plan
                      </button>
                    )}
                    {editing && (
                      <div className="button-row">
                        <button className="text-button" onClick={() => setEditing(false)}>
                          Cancel
                        </button>
                        <button
                          className="primary small"
                          disabled={!!busy}
                          onClick={() => void saveDraft()}
                        >
                          <Save size={14} />
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                  {editing && draft ? (
                    <div className="edit-plan">
                      <label>
                        Workflow title
                        <input
                          value={draft.title}
                          maxLength={120}
                          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                        />
                      </label>
                      <label>
                        Summary
                        <textarea
                          value={draft.summary}
                          onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                        />
                      </label>
                      {draft.tasks.map((t, i) => (
                        <div className="edit-task" key={i}>
                          <div className="edit-task-header">
                            <span>Task {i + 1}</span>
                            <button
                              aria-label={`Remove task ${i + 1}`}
                              disabled={draft.tasks.length === 1}
                              onClick={() =>
                                setDraft({ ...draft, tasks: draft.tasks.filter((_, j) => j !== i) })
                              }
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                          {(['title', 'description', 'owner', 'due'] as const).map((field) => (
                            <label key={field}>
                              {field === 'due'
                                ? 'Due date'
                                : field.charAt(0).toUpperCase() + field.slice(1)}
                              <input
                                value={t[field]}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    tasks: draft.tasks.map((x, j) =>
                                      j === i ? { ...x, [field]: e.target.value } : x,
                                    ),
                                  })
                                }
                              />
                            </label>
                          ))}
                          <label>
                            Priority
                            <select
                              value={t.priority}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  tasks: draft.tasks.map((x, j) =>
                                    j === i
                                      ? { ...x, priority: e.target.value as Task['priority'] }
                                      : x,
                                  ),
                                })
                              }
                            >
                              <option value="low">Low</option>
                              <option value="medium">Medium</option>
                              <option value="high">High</option>
                            </select>
                          </label>
                        </div>
                      ))}
                      <div className="question-editor">
                        <h3>Open questions</h3>
                        {draft.questions.map((q, i) => (
                          <div className="question-edit-row" key={i}>
                            <input
                              aria-label={`Question ${i + 1}`}
                              value={q}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  questions: draft.questions.map((x, j) =>
                                    j === i ? e.target.value : x,
                                  ),
                                })
                              }
                            />
                            <button
                              aria-label={`Resolve question ${i + 1}`}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  questions: draft.questions.filter((_, j) => j !== i),
                                })
                              }
                            >
                              <Check size={16} />
                            </button>
                          </div>
                        ))}
                        <p>
                          Resolve a question after confirming the detail. Update the task plan to
                          reflect the answer.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="plan-tasks">
                      {(
                        (selected.status === 'draft'
                          ? selected.plan.tasks
                          : selected.tasks) as (Task & Partial<SavedTask>)[]
                      ).map((t, i) => (
                        <article
                          className={`plan-task ${'status' in t && t.status === 'done' ? 'task-done' : ''}`}
                          key={t.id || i}
                        >
                          <div className="task-number">
                            {'id' in t ? (
                              <button
                                aria-label={`${t.status === 'done' ? 'Reopen' : 'Complete'} ${t.title}`}
                                disabled={!!busy}
                                onClick={() => void toggleTask(t as SavedTask)}
                              >
                                {t.status === 'done' ? (
                                  <CheckCircle2 size={21} />
                                ) : (
                                  <Circle size={21} />
                                )}
                              </button>
                            ) : (
                              String(i + 1).padStart(2, '0')
                            )}
                          </div>
                          <div className="task-body">
                            <h3>{t.title}</h3>
                            <p>{t.description}</p>
                            <div className="task-meta">
                              <span>
                                <span className="mini-avatar">
                                  {t.owner ? t.owner[0].toUpperCase() : '?'}
                                </span>
                                {t.owner || 'Unassigned'}
                              </span>
                              <span>
                                <Clock3 size={13} />
                                {t.due || 'No due date'}
                              </span>
                              <span className={`priority ${t.priority}`}>
                                <i />
                                {t.priority}
                              </span>
                            </div>
                            <details className="evidence">
                              <summary>Source evidence</summary>
                              <blockquote>{t.evidence}</blockquote>
                            </details>
                            {'export' in t && (t as SavedTask).export && (
                              <div className="export-result">
                                {(t as SavedTask).export?.url ? (
                                  <a
                                    href={(t as SavedTask).export!.url!}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Github size={14} />
                                    View GitHub issue
                                    <ArrowUpRight size={13} />
                                  </a>
                                ) : (
                                  <span>
                                    <AlertCircle size={14} />
                                    {(t as SavedTask).export?.error || 'Export pending'}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {!editing && selected.status === 'draft' && (
                    <div className="approval-footer">
                      <div>
                        <ShieldCheck size={19} />
                        <p>
                          You're in control.
                          <small>
                            Approval creates tasks in this workspace. Nothing is sent externally.
                          </small>
                        </p>
                      </div>
                      <button
                        className="primary"
                        disabled={!!busy || (selected.plan.questions.length > 0 && !ack)}
                        onClick={() => void approve()}
                      >
                        {busy === 'approve' ? (
                          <LoaderCircle className="spin" size={16} />
                        ) : (
                          <CheckCheck size={17} />
                        )}
                        Approve & create tasks
                      </button>
                    </div>
                  )}
                  {selected.status !== 'draft' && (
                    <div className="approval-footer">
                      <div>
                        <Github size={20} />
                        <p>
                          Take your work to GitHub.
                          <small>
                            Export the approved tasks as issues in your chosen repository.
                          </small>
                        </p>
                      </div>
                      <button
                        className="secondary"
                        disabled={!!busy}
                        onClick={() => setShowExport(true)}
                      >
                        <ArrowUpRight size={16} />
                        Export tasks
                      </button>
                    </div>
                  )}
                </section>
                <aside className="detail-aside">
                  {selected.plan.questions.length > 0 && (
                    <section className="panel questions">
                      <div className="aside-title">
                        <AlertCircle size={17} />
                        <h2>Needs clarification</h2>
                        <span>{selected.plan.questions.length}</span>
                      </div>
                      <p>These details weren't confirmed in the request.</p>
                      <ul>
                        {selected.plan.questions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                      {selected.status === 'draft' && !editing && (
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={ack}
                            onChange={(e) => setAck(e.target.checked)}
                          />
                          <span>
                            I’ve reviewed these questions and want to proceed with them unresolved.
                          </span>
                        </label>
                      )}
                    </section>
                  )}
                  <section className="panel source-panel">
                    <div className="aside-title">
                      <FileText size={16} />
                      <h2>Original request</h2>
                    </div>
                    <p className="source-text">{selected.source}</p>
                    <span className="muted tiny">
                      Added {date(selected.createdAt)} at {time(selected.createdAt)}
                    </span>
                  </section>
                  <section className="panel history-panel">
                    <div className="aside-title">
                      <Activity size={16} />
                      <h2>Workflow activity</h2>
                    </div>
                    {selected.events.map((e, i) => (
                      <div className="timeline-item" key={i}>
                        <span className="timeline-dot" />
                        <div>
                          <p>{e.detail}</p>
                          <small>
                            {date(e.at)} · {time(e.at)}
                          </small>
                        </div>
                      </div>
                    ))}
                  </section>
                </aside>
              </div>
            </>
          ) : page === 'overview' ? (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">A LITTLE CLARITY. A LOT OF MOMENTUM.</div>
                  <h1>Good work starts here.</h1>
                  <p>Turn the things on your mind into work that moves forward.</p>
                </div>
                <span className="today">
                  {new Intl.DateTimeFormat(undefined, {
                    weekday: 'short',
                    month: 'long',
                    day: 'numeric',
                  }).format(new Date())}
                </span>
              </div>
              <section className="hero">
                <div className="hero-copy">
                  <span className="hero-label">
                    <Sparkles size={14} />
                    YOUR NEXT MOVE, MADE CLEAR
                  </span>
                  <h2>
                    From “we should”
                    <br />
                    to <em>“it’s in motion.”</em>
                  </h2>
                  <p>
                    Bring an email, meeting notes, or a messy request.
                    <br />
                    Relay finds the next steps. You decide what happens.
                  </p>
                  <button className="lime-button" onClick={startNew}>
                    Create a workflow
                    <ArrowRight size={17} />
                  </button>
                  <span className="hero-footnote">
                    <ShieldCheck size={13} />
                    Real local AI. Every action reviewed by you.
                  </span>
                </div>
                <div className="flow-illustration" aria-hidden="true">
                  <div className="flow-line" />
                  <div className="flow-node request-node">
                    <div className="node-icon">
                      <FileText size={19} />
                    </div>
                    <div>
                      <small>THE STARTING POINT</small>
                      <strong>A request, a little messy</strong>
                      <div className="skeleton long" />
                      <div className="skeleton short" />
                    </div>
                  </div>
                  <div className="connector">
                    <span />
                    <Sparkles size={16} />
                    <span />
                  </div>
                  <div className="flow-node action-node">
                    <div className="action-title">
                      <span className="node-icon">
                        <ListTodo size={18} />
                      </span>
                      <strong>A clear way forward</strong>
                      <span className="illustration-badge">Reviewed</span>
                    </div>
                    <div className="illustration-task">
                      <Check size={14} />
                      <span>Know what needs to happen</span>
                    </div>
                    <div className="illustration-task">
                      <Check size={14} />
                      <span>Give every action a home</span>
                    </div>
                    <div className="illustration-task">
                      <Circle size={13} />
                      <span>Keep the work moving</span>
                    </div>
                  </div>
                  <div className="floating-note">
                    <span className="connection-dot online" />
                    Less chasing. More doing.
                  </div>
                </div>
              </section>
              <div className="stats-grid">
                {[
                  {
                    label: 'Total workflows',
                    value: workflows.length,
                    icon: GitBranch,
                    sub: 'Every request, in one place',
                  },
                  {
                    label: 'Awaiting review',
                    value: drafts.length,
                    icon: Clock3,
                    sub: 'Ready for your judgment',
                  },
                  {
                    label: 'In progress',
                    value: active.length,
                    icon: Radio,
                    sub: 'Plans put into motion',
                  },
                  {
                    label: 'Tasks completed',
                    value: completedTasks,
                    icon: CheckCheck,
                    sub: `${tasks.length} tasks created in total`,
                  },
                ].map((s) => (
                  <div className="stat-card" key={s.label}>
                    <div>
                      <span>{s.label}</span>
                      <s.icon size={17} />
                    </div>
                    <strong>{s.value.toString().padStart(2, '0')}</strong>
                    <small>{s.sub}</small>
                  </div>
                ))}
              </div>
              <section className="recent-section">
                <div className="section-heading standalone">
                  <div>
                    <h2>Your workflows</h2>
                    <p>A home for every next step.</p>
                  </div>
                  <button className="text-button" onClick={() => navigate('workflows')}>
                    View all
                    <ArrowRight size={15} />
                  </button>
                </div>
                {workflows.length ? (
                  <WorkflowTable items={workflows.slice(0, 5)} open={open} />
                ) : (
                  <div className="getting-started">
                    <div className="start-icon">
                      <GitBranch size={25} />
                    </div>
                    <div>
                      <h3>Your first workflow is one request away.</h3>
                      <p>Start with something real, or use an example to see how Relay thinks.</p>
                    </div>
                    <button
                      className="secondary"
                      onClick={() => {
                        setText(examples[0].text);
                        setIntake(true);
                      }}
                    >
                      Try an example
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
                )}
              </section>
              <div className="bottom-note">
                <ShieldCheck size={15} />
                <span>
                  Built for thoughtful automation. AI proposes. You approve. Relay keeps the record.
                </span>
              </div>
            </>
          ) : page === 'workflows' ? (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">FROM REQUEST TO DONE</div>
                  <h1>Your workflows</h1>
                  <p>Plan the work. Review the details. Keep things moving.</p>
                </div>
                <button className="primary" onClick={startNew}>
                  <Plus size={17} />
                  New workflow
                </button>
              </div>
              <div className="toolbar">
                <div className="tabs">
                  {[
                    ['all', 'All workflows'],
                    ['draft', 'Needs review'],
                    ['active', 'In progress'],
                    ['completed', 'Completed'],
                  ].map(([id, label]) => (
                    <button
                      className={filter === id ? 'active' : ''}
                      key={id}
                      onClick={() => setFilter(id)}
                    >
                      {label}
                      {id === 'all' && <span>{workflows.length}</span>}
                    </button>
                  ))}
                </div>
                <label className="search">
                  <Search size={16} />
                  <input
                    aria-label="Search workflows"
                    placeholder="Search workflows…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              </div>
              {filtered.length ? (
                <WorkflowTable items={filtered} open={open} />
              ) : (
                <Empty
                  icon={<GitBranch size={27} />}
                  title={query ? 'No matching workflows' : 'Room for your next idea'}
                  body={
                    query
                      ? 'Try a different search.'
                      : 'Bring a request and turn it into a clear plan.'
                  }
                  action={
                    <button className="primary" onClick={startNew}>
                      <Plus size={16} />
                      Create a workflow
                    </button>
                  }
                />
              )}
            </>
          ) : page === 'tasks' ? (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ONE STEP AT A TIME</div>
                  <h1>Keep the work moving.</h1>
                  <p>Approved tasks from all your workflows, together.</p>
                </div>
                <span className="board-summary">
                  {completedTasks} of {tasks.length} completed
                </span>
              </div>
              {tasks.length ? (
                <div className="board">
                  {(['todo', 'done'] as const).map((state) => (
                    <section className="board-column" key={state}>
                      <div className="board-title">
                        <span className={`connection-dot ${state === 'done' ? 'online' : ''}`} />
                        <h2>{state === 'todo' ? 'To do' : 'Done'}</h2>
                        <span>{tasks.filter((t) => t.status === state).length}</span>
                      </div>
                      {tasks
                        .filter((t) => t.status === state)
                        .map((t) => (
                          <article className="board-card" key={t.id}>
                            <div className="board-card-top">
                              <span className={`priority ${t.priority}`}>
                                <i />
                                {t.priority}
                              </span>
                              <button
                                aria-label={`${state === 'done' ? 'Reopen' : 'Complete'} ${t.title}`}
                                disabled={!!busy}
                                onClick={() => void toggleTask(t)}
                              >
                                {state === 'done' ? (
                                  <CheckCircle2 size={21} />
                                ) : (
                                  <Circle size={21} />
                                )}
                              </button>
                            </div>
                            <h3>{t.title}</h3>
                            <p>{t.description}</p>
                            <button className="workflow-reference" onClick={() => open(t.workflow)}>
                              <GitBranch size={12} />
                              {t.workflow.plan.title}
                              <ArrowUpRight size={13} />
                            </button>
                            <div className="board-card-footer">
                              <span>
                                <span className="mini-avatar">{t.owner ? t.owner[0] : '?'}</span>
                                {t.owner || 'Unassigned'}
                              </span>
                              <span>
                                <Clock3 size={12} />
                                {t.due || 'No due date'}
                              </span>
                            </div>
                          </article>
                        ))}
                    </section>
                  ))}
                </div>
              ) : (
                <Empty
                  icon={<ListTodo size={28} />}
                  title="Good plans become real tasks."
                  body="Review and approve a workflow to add its tasks here."
                  action={
                    <button className="primary" onClick={() => navigate('workflows')}>
                      Go to workflows
                      <ArrowRight size={16} />
                    </button>
                  }
                />
              )}
            </>
          ) : page === 'activity' ? (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">THE FULL PICTURE</div>
                  <h1>A record of the work.</h1>
                  <p>See what was planned, approved, completed, and exported.</p>
                </div>
              </div>
              {events.length ? (
                <section className="panel activity-list">
                  {events.map((e, i) => (
                    <div className="activity-row" key={`${e.workflow.id}-${i}`}>
                      <div className={`event-icon ${e.kind}`}>
                        <Activity size={17} />
                      </div>
                      <div>
                        <p>{e.detail}</p>
                        <button onClick={() => open(e.workflow)}>
                          {e.workflow.plan.title}
                          <ArrowUpRight size={12} />
                        </button>
                      </div>
                      <time>
                        {date(e.at)} · {time(e.at)}
                      </time>
                    </div>
                  ))}
                </section>
              ) : (
                <Empty
                  icon={<Activity size={28} />}
                  title="The story starts with your first workflow."
                  body="Your activity will appear here as you plan and finish work."
                />
              )}
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">MAKE YOURSELF AT HOME</div>
                  <h1>Workspace settings</h1>
                  <p>Your AI, your connections, your data.</p>
                </div>
                <button className="secondary" onClick={() => void refresh()}>
                  <Activity size={15} />
                  Check connections
                </button>
              </div>
              <div className="settings-grid">
                <section className="panel settings-card">
                  <div className="settings-icon">
                    <Sparkles size={23} />
                  </div>
                  <h2>Local intelligence</h2>
                  <p>
                    Planning runs on your Mac through Ollama. Requests stay on your machine when you
                    use a local model.
                  </p>
                  <div className="connection-state">
                    <span className={`connection-dot ${status?.ai.connected ? 'online' : ''}`} />
                    {status?.ai.connected ? 'Connected' : 'Not connected'}
                    <code>{status?.ai.model}</code>
                  </div>
                  <p className="setting-detail">{status?.ai.message}</p>
                  <div className="info-box">
                    <ShieldCheck size={16} />
                    <span>
                      AI creates a draft. It cannot execute tasks, access your files, or connect to
                      GitHub on its own.
                    </span>
                  </div>
                </section>
                <section className="panel settings-card">
                  <div className="settings-icon">
                    <Github size={23} />
                  </div>
                  <h2>GitHub</h2>
                  <p>
                    Export approved tasks as issues. Relay checks for existing issues and records
                    each export result.
                  </p>
                  <div className="connection-state">
                    <span
                      className={`connection-dot ${status?.github.connected ? 'online' : ''}`}
                    />
                    {status?.github.connected
                      ? `Connected as ${status.github.login}`
                      : 'Not connected'}
                  </div>
                  {!status?.github.connected && (
                    <div className="connect-help">
                      <p>Connect your account once using GitHub CLI in Terminal:</p>
                      <div className="code-row">
                        <code>gh auth login</code>
                        <button
                          aria-label="Copy GitHub connection command"
                          onClick={() => {
                            void navigator.clipboard.writeText('gh auth login');
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          }}
                        >
                          {copied ? <Check size={15} /> : <Copy size={15} />}
                        </button>
                      </div>
                      <p>
                        Choose GitHub.com and sign in through your browser. Then check connections
                        above.
                      </p>
                    </div>
                  )}
                  <label>
                    Default repository
                    <input
                      value={repo}
                      placeholder="your-account/your-repository"
                      onChange={(e) => {
                        setRepo(e.target.value);
                        localStorage.setItem('relay-repo', e.target.value);
                      }}
                    />
                  </label>
                  <small className="muted">The destination is shown again before any export.</small>
                </section>
                <section className="panel settings-card wide">
                  <div className="settings-icon">
                    <ShieldCheck size={23} />
                  </div>
                  <h2>A workspace you own</h2>
                  <p>
                    Workflows, tasks, and activity are stored in a local SQLite database. This
                    version runs on localhost for one user. Your source requests stay in Relay;
                    GitHub exports include the approved task details and supporting excerpts.
                  </p>
                  <div className="settings-facts">
                    <span>Local SQLite storage</span>
                    <span>No analytics</span>
                    <span>Explicit export approval</span>
                    <span>Durable task history</span>
                  </div>
                </section>
              </div>
            </>
          )}
        </main>
        <footer className="app-footer">
          <span>
            relay. <span className="muted">A clear way forward.</span>
          </span>
          <span>Built with intention.</span>
        </footer>
      </div>
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {notice}
        </div>
      )}
      {intake && (
        <div
          className="modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setIntake(false);
          }}
        >
          <section
            className="modal intake-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="intake-title"
          >
            <div className="modal-heading">
              <span className="modal-icon">
                <Sparkles size={22} />
              </span>
              <button
                aria-label="Close new workflow"
                disabled={!!busy}
                onClick={() => setIntake(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="eyebrow">START WITH WHAT YOU HAVE</div>
            <h2 id="intake-title">What's on your mind?</h2>
            <p>
              Paste an email, meeting notes, or a request. Relay will find the next steps and flag
              what's missing.
            </p>
            <label className="request-label" htmlFor="request">
              Your request<span>{text.length.toLocaleString()} / 12,000</span>
            </label>
            <textarea
              id="request"
              ref={inputRef}
              value={text}
              disabled={!!busy}
              maxLength={12000}
              placeholder="We need to get a few things moving…"
              onChange={(e) => setText(e.target.value)}
            />
            <div className="example-label">OR START WITH AN EXAMPLE</div>
            <div className="examples">
              {examples.map((ex) => (
                <button disabled={!!busy} key={ex.icon} onClick={() => setText(ex.text)}>
                  <span>{ex.icon}</span>
                  {ex.label}
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
            {error && (
              <div className="alert error" role="alert">
                <AlertCircle size={16} />
                {error}
              </div>
            )}
            <div className="modal-footer">
              <span>
                <ShieldCheck size={14} />
                {busy === 'planning'
                  ? 'Local AI is planning. This can take a minute.'
                  : 'Private planning. Nothing executes without approval.'}
              </span>
              <button
                className="primary"
                disabled={!!busy || text.trim().length < 20 || !status?.ai.connected}
                onClick={() => void generate()}
              >
                {busy === 'planning' ? (
                  <>
                    <LoaderCircle size={16} className="spin" />
                    Building your plan…
                  </>
                ) : (
                  <>
                    Build my plan
                    <Sparkles size={16} />
                  </>
                )}
              </button>
            </div>
            {!status?.ai.connected && (
              <p className="connection-warning">
                Local AI isn't ready. Check Settings for connection details.
              </p>
            )}
          </section>
        </div>
      )}
      {showExport && selected && (
        <div className="modal-backdrop">
          <section
            className="modal export-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-title"
          >
            <div className="modal-heading">
              <span className="modal-icon">
                <Github size={24} />
              </span>
              <button
                aria-label="Close export"
                disabled={!!busy}
                onClick={() => setShowExport(false)}
              >
                <X size={20} />
              </button>
            </div>
            <h2 id="export-title">Send approved tasks to GitHub</h2>
            <p>
              This creates {selected.tasks.length} issues, including task descriptions, proposed
              owners, due dates, and source excerpts. Already exported tasks are skipped.
            </p>
            <label>
              Destination repository
              <input
                placeholder="your-account/your-repository"
                value={repo}
                disabled={!!busy}
                onChange={(e) => setRepo(e.target.value)}
              />
            </label>
            {!status?.github.connected && (
              <div className="alert error">
                <AlertCircle size={16} />
                Connect GitHub in Settings before exporting.
              </div>
            )}
            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}
            <div className="modal-footer">
              <button className="secondary" disabled={!!busy} onClick={() => setShowExport(false)}>
                Cancel
              </button>
              <button
                className="primary"
                disabled={!!busy || !status?.github.connected || !/^[-\w.]+\/[-\w.]+$/.test(repo)}
                onClick={() =>
                  void act('export', async () => {
                    localStorage.setItem('relay-repo', repo);
                    const w = await api<Workflow>(`/workflows/${selected.id}/export`, 'POST', {
                      repository: repo,
                      version: selected.version,
                    });
                    update(w);
                    setShowExport(false);
                    setNotice(
                      w.tasks.every((t) => t.export?.state === 'succeeded')
                        ? 'Tasks exported to GitHub.'
                        : 'Export finished with items that need attention.',
                    );
                  })
                }
              >
                {busy === 'export' ? (
                  <LoaderCircle size={16} className="spin" />
                ) : (
                  <ArrowUpRight size={16} />
                )}
                Export to GitHub
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
function WorkflowTable({ items, open }: { items: Workflow[]; open: (w: Workflow) => void }) {
  return (
    <div className="workflow-table">
      <div className="table-head">
        <span>WORKFLOW</span>
        <span>STATUS</span>
        <span>PROGRESS</span>
        <span>CREATED</span>
        <span />
      </div>
      {items.map((w) => {
        const completed = w.tasks.filter((t) => t.status === 'done').length;
        return (
          <button className="workflow-row" key={w.id} onClick={() => open(w)}>
            <span className="workflow-name">
              <span className={`workflow-icon ${w.status}`}>
                <GitBranch size={18} />
              </span>
              <span>
                <strong>{w.plan.title}</strong>
                <small>
                  {w.plan.tasks.length} tasks
                  {w.plan.questions.length ? ` · ${w.plan.questions.length} open questions` : ''}
                </small>
              </span>
            </span>
            <StatusPill status={w.status} />
            <span className="progress-cell">
              <span className="progress-track">
                <i
                  style={{ width: `${w.tasks.length ? (completed / w.tasks.length) * 100 : 0}%` }}
                />
              </span>
              <small>{w.status === 'draft' ? '—' : `${completed}/${w.tasks.length}`}</small>
            </span>
            <span className="row-date">{date(w.createdAt)}</span>
            <ArrowUpRight size={17} />
          </button>
        );
      })}
    </div>
  );
}
