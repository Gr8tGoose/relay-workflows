# Local API

Base URL: `http://127.0.0.1:4317/api`. Mutations require `Content-Type: application/json`. The application accepts only local hosts and rejects foreign origins. This is a local single-user API with no public authentication layer.

| Method | Path                     | Purpose                                                                   |
| ------ | ------------------------ | ------------------------------------------------------------------------- |
| GET    | `/status`                | Local AI and GitHub connection status; no secrets returned                |
| GET    | `/workflows`             | Saved workflows, tasks, and activity                                      |
| GET    | `/workflows/:id`         | One saved workflow                                                        |
| POST   | `/workflows`             | Generate and save an AI draft from `{ "text": "..." }`                    |
| PUT    | `/workflows/:id`         | Save a draft with `{ "version": 1, "plan": { ... } }`                     |
| POST   | `/workflows/:id/approve` | Create local tasks with `{ "version": 1, "acceptUnresolved": true }`      |
| PATCH  | `/tasks/:id`             | Set `{ "status": "todo" }` or `{ "status": "done" }`                      |
| POST   | `/workflows/:id/export`  | Export approved tasks with `{ "version": 2, "repository": "owner/repo" }` |

A plan contains `title`, `summary`, `tasks`, and `questions`. A task contains `title`, `description`, `owner`, `due`, `priority`, and `evidence`. Unknown owners and due dates are empty strings, not invented values. Priority is `low`, `medium`, or `high`.

The version changes on draft edits, approval, and task status changes. A stale version produces HTTP 409. Validation errors use HTTP 422; unavailable AI uses 503. Errors contain a user-safe `error` string. They do not echo provider responses or credentials.

Planning may take up to three minutes on slower hardware. One model-generation request is accepted at a time. No draft is stored when the model output fails validation. Exports are serialized per workflow and return per-task states; a partially successful batch is not rolled back externally.
