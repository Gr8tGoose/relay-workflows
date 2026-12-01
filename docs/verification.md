# Verification record

Checked on December 1, 2026, on an Apple Silicon Mac with 16 GB of memory, Node.js 24.19.0, and the local `qwen3:4b` model.

| Check                                                      | Result                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Backend, persistence, validation, and export failure tests | 14 passing                                                                     |
| TypeScript check and production build                      | Passing                                                                        |
| Browser workflow with real local AI                        | Passing: generate, edit, acknowledge open questions, approve, complete, reload |
| Mobile browser layout                                      | Passing at 390 × 844 with no horizontal overflow                               |
| Live model regression suite                                | 3 of 3 cases passing; actual outputs in evaluation.json                        |
| Production dependency audit                                | No reported vulnerabilities at time of check                                   |
| Authenticated GitHub issue export                          | Not run against a live account; controlled-response tests cover the adapter    |

Browser tests use a separate SQLite database and port from the personal workspace. The saved screenshots show actual browser output. The example input is fictional; task plans are generated live, not prewritten.

A passing small evaluation suite does not establish general accuracy. One development run exposed omitted actions; another exposed self-referential model summaries. The prompt and source validation were tightened, and a regression test now rejects invented dates and planning instructions in user-facing summaries. Human review remains part of the workflow.
