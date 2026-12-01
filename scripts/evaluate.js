import { createPlanner } from '../server/planner.js';
import { writeFileSync } from 'node:fs';
const cases = [
  {
    name: 'Assigned work and an unanswered question',
    source:
      'Riley will prepare the release checklist by Friday. Morgan will test the signup form by Thursday. The final launch approver is not confirmed.',
    checks: (p) => ({
      capturesChecklist: p.tasks.some((t) => /checklist/i.test(t.title)),
      capturesTesting: p.tasks.some((t) => /test|signup/i.test(t.title)),
      retainsNamedOwner: p.tasks.some((t) => t.owner === 'Riley'),
      flagsMissingApprover: p.questions.some((q) => /approv/i.test(q)),
    }),
  },
  {
    name: 'Unassigned operational tasks',
    source:
      'We need to prepare a laptop and create a support account for Jordan, who starts Monday. Taylor is the manager. We have not assigned the IT tasks yet, and the work location is undecided.',
    checks: (p) => ({
      capturesLaptop: p.tasks.some((t) => /laptop/i.test(t.title)),
      capturesAccount: p.tasks.some((t) => /account/i.test(t.title)),
      doesNotAssignManager: p.tasks.every((t) => t.owner !== 'Taylor'),
      flagsMissingDetails: p.questions.length > 0,
    }),
  },
  {
    name: 'Explicit task owner and deadline',
    source:
      'Casey will update the help center FAQ by December 15. The update should explain how customers reset their passwords. Only create the FAQ update task.',
    checks: (p) => ({
      oneTask: p.tasks.length === 1,
      retainsOwner: p.tasks[0]?.owner === 'Casey',
      retainsDeadline: /December 15/.test(p.tasks[0]?.due || ''),
      capturesFAQ: p.tasks.some((t) => /FAQ|help center/i.test(t.title)),
    }),
  },
];
const planner = createPlanner(),
  results = [];
for (const item of cases) {
  try {
    const r = await planner.generate(item.source),
      checks = item.checks(r.plan);
    results.push({
      name: item.name,
      passed: Object.values(checks).every(Boolean),
      checks,
      durationMs: r.durationMs,
      plan: r.plan,
    });
  } catch (e) {
    results.push({ name: item.name, passed: false, error: e.message });
  }
}
const report = {
  generatedAt: new Date().toISOString(),
  model: planner.model,
  scope:
    'Small live regression suite; not a general quality benchmark. Evidence validity is enforced by the planner on every call.',
  passed: results.filter((r) => r.passed).length,
  total: cases.length,
  results,
};
writeFileSync('docs/evaluation.json', JSON.stringify(report, null, 2) + '\n');
for (const r of results)
  console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.name}`, r.checks || r.error);
console.log(`${report.passed}/${report.total} live evaluation cases passed.`);
if (report.passed !== report.total) process.exitCode = 1;
