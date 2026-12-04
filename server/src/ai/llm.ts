import { config } from '../config.js';

function parseJson(text: string): any | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Calls any OpenAI-compatible chat endpoint and expects a JSON object back.
 * Returns null on any failure so callers can fall back to the rule engine.
 */
export async function chatJson(system: string, user: string): Promise<any | null> {
  if (!config.ai.apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.ai.timeoutMs);
  try {
    const res = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.ai.apiKey}`,
      },
      body: JSON.stringify({
        model: config.ai.model,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error('[ai] http', res.status, (await res.text()).slice(0, 400));
      return null;
    }
    const data = (await res.json()) as any;
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' ? parseJson(content) : null;
  } catch (err) {
    console.error('[ai] request failed', err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
