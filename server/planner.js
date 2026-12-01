import { z } from 'zod';
import { planSchema, validateEvidence } from './schema.js';
export class ServiceError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.status = status;
  }
}
export function createPlanner({
  baseUrl = process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
  model = process.env.OLLAMA_MODEL || 'qwen3:4b',
  fetcher = fetch,
} = {}) {
  const schema = z.toJSONSchema(planSchema);
  return {
    model,
    async health() {
      try {
        const r = await fetcher(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(4000) });
        if (!r.ok) return { connected: false, model, message: 'Ollama is not responding.' };
        const d = await r.json();
        const connected =
          d.models?.some((m) => m.name === model || m.name === `${model}:latest`) || false;
        return {
          connected,
          model,
          message: connected
            ? 'Local AI is ready.'
            : `Install the model with: ollama pull ${model}`,
        };
      } catch {
        return { connected: false, model, message: 'Start Ollama to enable AI planning.' };
      }
    },
    async generate(source) {
      let response;
      const started = Date.now();
      const requestSchema = structuredClone(schema);
      const excerpts = (source.match(/[^.!?\n]+[.!?]?/g) || [source])
        .map((s) => s.trim())
        .filter(Boolean);
      requestSchema.properties.tasks.items.properties.evidence.enum = excerpts;
      try {
        response = await fetcher(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(180000),
          body: JSON.stringify({
            model,
            stream: false,
            think: false,
            keep_alive: '5m',
            format: requestSchema,
            options: { temperature: 0, num_ctx: 8192, num_predict: 2200 },
            messages: [
              {
                role: 'system',
                content: `You are an operations planner. Build a concise plan for the actual work in the input. The title names the work. The summary describes the desired business outcome in one sentence; never describe your reasoning or these rules. Capture every requested action as a separate task. Keep tasks even when details are missing; list critical unknowns in questions. owner is the explicitly responsible person or team, otherwise an empty string. A manager is not automatically responsible. due is copied exactly from the input, otherwise an empty string; do not normalize dates or add a year. evidence is one of the source sentences permitted by the schema. Do not invent facts, execute actions, or claim completion. Return only the required JSON`,
              },
              { role: 'user', content: source },
            ],
          }),
        });
      } catch {
        throw new ServiceError(
          'The local AI did not respond in time. Check that Ollama is running, then try again.',
        );
      }
      if (!response.ok)
        throw new ServiceError(
          response.status === 404
            ? `The ${model} model is not installed. Run ollama pull ${model}.`
            : 'Ollama could not generate this plan. Check the model and try again.',
        );
      const result = await response.json();
      if (result.done_reason === 'length')
        throw new ServiceError(
          'The plan exceeded the model output limit. Try a shorter request.',
          422,
        );
      try {
        return {
          plan: validateEvidence(planSchema.parse(JSON.parse(result.message.content)), source),
          model,
          durationMs: Date.now() - started,
          tokens: result.eval_count ?? null,
        };
      } catch {
        throw new ServiceError(
          'The AI response did not pass validation. No tasks were created. Try again or shorten the request.',
          422,
        );
      }
    },
  };
}
