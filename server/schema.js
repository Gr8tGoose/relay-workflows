import { z } from 'zod';
export const taskSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(1).max(2000),
  owner: z.string().trim().max(100),
  due: z.string().trim().max(100),
  priority: z.enum(['low', 'medium', 'high']),
  evidence: z.string().trim().min(1).max(1000),
});
export const planSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .describe('A short name for the actual work, such as Prepare a product launch.'),
  summary: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe(
      'One sentence describing the requested business outcome. No analysis, self-reference, or discussion of how you generated the plan.',
    ),
  tasks: z.array(taskSchema).min(1).max(12),
  questions: z.array(z.string().trim().min(3).max(300)).max(8),
});
export const requestSchema = z.object({ text: z.string().trim().min(20).max(12000) }).strict();
export const editSchema = z
  .object({ version: z.number().int().positive(), plan: planSchema })
  .strict();
export const approveSchema = z
  .object({ version: z.number().int().positive(), acceptUnresolved: z.boolean() })
  .strict();
export const exportSchema = z
  .object({
    version: z.number().int().positive(),
    repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  })
  .strict();
export function validateEvidence(plan, source) {
  if (
    /JSON schema|my role|user.s request is data|I need to convert|instructions to change|supplied schema/i.test(
      plan.summary + ' ' + plan.title,
    )
  ) {
    throw new Error('Plan must describe the work, not the planning process.');
  }
  for (const t of plan.tasks) {
    if (!source.includes(t.evidence))
      throw new Error('Evidence must be an exact source quotation.');
    if (t.owner && !source.includes(t.owner)) throw new Error('Owner must appear in the request.');
    if (t.due && !source.includes(t.due)) throw new Error('Due dates must be preserved verbatim.');
  }
  return plan;
}
