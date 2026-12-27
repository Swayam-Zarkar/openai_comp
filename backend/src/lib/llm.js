const DEFAULT_BASE = 'https://api.groq.com/openai/v1';
const RATE_LIMIT_COOLDOWN_MS = 30_000;

let cooldownUntil = 0;

function config() {
  return {
    apiKey: process.env.LLM_API_KEY || '',
    model: process.env.LLM_MODEL || 'openai/gpt-oss-20b',
    baseUrl: (process.env.LLM_BASE_URL || DEFAULT_BASE).replace(/\/$/, ''),
  };
}

/**
 * OpenAI-compatible chat completion. Never throws to callers — returns null on
 * missing key, active 429 cooldown, timeout, or HTTP errors so callers can fall back cleanly.
 */
export async function chatCompletion(messages, { timeoutMs = 3500, maxTokens = 120, temperature = 0.4 } = {}) {
  const { apiKey, model, baseUrl } = config();
  if (!apiKey) return null;
  if (Date.now() < cooldownUntil) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: maxTokens,
        temperature,
      }),
      signal: controller.signal,
    });
    if (res.status === 429) {
      cooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      console.warn(`LLM rate limited (HTTP 429, ${model}) — pausing LLM calls for ${RATE_LIMIT_COOLDOWN_MS / 1000}s`);
      return null;
    }
    if (!res.ok) {
      console.warn(`LLM request failed: HTTP ${res.status} (${model})`);
      return null;
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content;
    return typeof text === 'string' ? text.trim() : null;
  } catch (err) {
    console.warn(`LLM request error: ${err?.name || 'Error'} (${err?.message || 'unknown'})`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function fallbackCommentary(ball) {
  const who = ball.batsman;
  if (ball.isWicket) {
    return `WICKET! ${who} is ${ball.wicketType || 'out'} — ${ball.bowler} strikes.`;
  }
  if (ball.extraType === 'wide') return `Wide from ${ball.bowler}. Extra run to the batting side.`;
  if (ball.extraType === 'noball') {
    return `No-ball! Free hit coming, and ${ball.runs ? `${ball.runs} off the bat.` : 'dot off the bat.'}`;
  }
  if (ball.extraType === 'bye') return `${ball.extras} bye${ball.extras === 1 ? '' : 's'} stolen.`;
  if (ball.extraType === 'legbye') return `${ball.extras} leg-bye${ball.extras === 1 ? '' : 's'}.`;
  if (ball.runs === 6) return `${who} launches it for SIX!`;
  if (ball.runs === 4) return `${who} finds the gap for FOUR.`;
  if (ball.runs === 0) return `Dot ball. ${ball.bowler} keeps ${who} quiet.`;
  return `${who} works it away for ${ball.runs}.`;
}

export async function generateBallCommentary(ball) {
  // Always use instant deterministic commentary — reserve Groq/LLM strictly for Ask & Chat moderation.
  return fallbackCommentary(ball);
}
