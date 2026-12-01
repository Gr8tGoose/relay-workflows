# Architecture and tradeoffs

## Problem

Operational requests contain actions, context, unresolved details, and implied dependencies in the same paragraph. Moving them into a task board usually requires someone to interpret the request and re-enter the information. Relay proposes that structure, preserves source evidence, and asks a human to decide whether the plan is ready.

## Components

| Component          | Responsibility                                                   |
| ------------------ | ---------------------------------------------------------------- |
| React + TypeScript | Intake, review, task board, connection state, and activity views |
| Express            | Local API, input validation, approval boundary, version checks   |
| Ollama adapter     | Real model calls with a per-request structured-output schema     |
| SQLite store       | Durable workflow, task, event, and export state                  |
| GitHub adapter     | Repository validation, issue reconciliation, and issue creation  |

The source input is not executable code. The model cannot invoke tools, read files, choose a repository, or acquire credentials. Its only output is a candidate plan. Zod validates its shape, and evidence values are constrained to actual source sentences. Owners and deadlines are checked against the original text. These are grounding checks, not guarantees about meaning.

## Workflow lifecycle

`draft → active → completed`

Drafts are editable. Every edit increments a version, and approval requires the current version. Approval inserts the task snapshot and records the transition in one SQLite transaction. Once all tasks are complete, the workflow is complete. Reopening a task restores the active state.

Missing details appear as questions. A reviewer can resolve them while editing or explicitly acknowledge proceeding with uncertainty. Resolving a question does not automatically rewrite a task; the reviewer updates the relevant task fields.

## Export lifecycle

`not started → sending → succeeded | failed | uncertain`

Each task has one export destination. The app validates repository access before writes. It scans existing issues for a unique workflow/task marker before creating an issue and skips confirmed successful exports on repeated calls. A process-local lock prevents simultaneous exports of the same workflow.

A definitive rejection such as an authorization error is retryable after its cause is corrected. Timeouts, malformed success responses, server errors, and process restarts during a write are uncertain. Relay rechecks those writes for a matching issue but does not automatically recreate them if no match is found. This intentionally favors avoiding duplicate issues over automatic recovery. A later check may find the original issue; otherwise manual GitHub verification is required.

The reconciliation scan is bounded to 2,000 issues. If the repository is larger, Relay refuses to write rather than claiming it checked everything. A multi-process deployment would require database-backed job leases; this version is one local server process.

GitHub descriptions carry the proposed owner and due date as text. Relay does not automatically map people to GitHub accounts or translate deadlines into project fields.

## Privacy and operations

The server binds to `127.0.0.1`. API requests reject unexpected hosts; mutating requests require JSON and a matching Origin when one is supplied. There is no CORS access. Credentials stay server-side. The database, environment files, build output, dependencies, and browser traces are excluded from version control.

SQLite uses WAL journaling and a local database file with owner-only file permissions. Application history can be modified by the local owner and is not a compliance audit trail. A hosted version needs authentication, per-user authorization, encrypted secret storage, request limits, a job queue, and a deployment-specific security review.

## Scope choices

A persistent local board makes the core workflow useful before any external account is connected. The GitHub adapter adds automation without making account setup a prerequisite for planning and tracking work. Local inference trades some model quality and speed for working functionality without cloud credential provisioning.

The first version deliberately keeps plans small (at most 12 tasks) and accepts requests up to 12,000 characters. It does not send emails, enroll employees, grant access, interpret employment eligibility, or perform destructive operations.

## Verification strategy

Deterministic tests exercise lifecycle transitions, version conflicts, transaction persistence, exact-source validation, API boundaries, export pagination, concurrent exports, and uncertain writes. Browser tests exercise the real AI and the review-to-completion workflow. Live evaluations measure specific expected behaviors across a small fixed set of cases and save the generated outputs.

Evaluation failures should drive prompt and validation changes; passing a handful of cases does not justify broad accuracy claims. External GitHub behavior is tested with controlled HTTP responses unless real account verification is explicitly recorded.
