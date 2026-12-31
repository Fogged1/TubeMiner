// Supabase Edge Function: Long-Running AI Director Runner (150s Free / 400s Pro wall-clock)
// Offloads heavy Script & Storyboard LLM calls (GPT-6, Claude 5.5, Gemini 3.1 Pro) off Vercel's 60s Hobby limit.

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function extractJsonString(raw: string): string {
  const trimmed = (raw || '').trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const firstObj = candidate.indexOf('{');
  const lastObj = candidate.lastIndexOf('}');
  const firstArr = candidate.indexOf('[');
  const lastArr = candidate.lastIndexOf(']');

  const objSlice = firstObj >= 0 && lastObj > firstObj ? candidate.slice(firstObj, lastObj + 1) : '';
  const arrSlice = firstArr >= 0 && lastArr > firstArr ? candidate.slice(firstArr, lastArr + 1) : '';

  if (arrSlice && (!objSlice || firstArr < firstObj)) {
    try {
      JSON.parse(arrSlice);
      return arrSlice;
    } catch {
      // fall through
    }
  }
  if (objSlice) {
    try {
      JSON.parse(objSlice);
      return objSlice;
    } catch {
      // fall through
    }
  }
  if (arrSlice) {
    try {
      JSON.parse(arrSlice);
      return arrSlice;
    } catch {
      // fall through
    }
  }
  return objSlice || arrSlice || candidate;
}

interface RunnerRequest {
  provider: 'openrouter' | 'openai' | 'anthropic' | 'gemini';
  model: string;
  systemPrompt?: string;
  userPrompt: string;
  maxTokens?: number;
  responseSchema?: Record<string, unknown>;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  // Verify the token with Supabase Auth; a Bearer prefix alone is not authentication.
  const authHeader = req.headers.get('authorization') || '';
  if (!/^Bearer\s+\S+$/i.test(authHeader)) return jsonResponse({ error: 'Authentication required' }, 401);
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const allowedUsers = new Set((Deno.env.get('STUDIO_ALLOWED_USER_IDS') || '').split(',').map(s => s.trim()).filter(Boolean));
  if (!url || !key || !allowedUsers.size) return jsonResponse({ error: 'AI runner not configured by operator' }, 503);
  try {
    const response = await fetch(url + '/auth/v1/user', { headers: { apikey: key, Authorization: authHeader }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return jsonResponse({ error: 'Invalid session' }, 401);
    const user = await response.json();
    if (!user?.id || !allowedUsers.has(user.id)) return jsonResponse({ error: 'Account not approved' }, 403);
  } catch { return jsonResponse({ error: 'Unable to verify session' }, 503); }

  let payload: RunnerRequest;
  try {
    payload = (await req.json()) as RunnerRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400);
  }

  const {
    provider = 'openrouter',
    model,
    systemPrompt = 'You are a structured JSON creative director engine. Always respond with strictly valid JSON and no surrounding prose.',
    userPrompt,
    maxTokens = 7500,
    responseSchema,
  } = payload;

  if (!['openrouter', 'openai', 'anthropic', 'gemini'].includes(provider) || typeof model !== 'string' || !model.trim() || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 32768) return jsonResponse({ error: 'Invalid provider, model or token limit' }, 400);
  if (!userPrompt || typeof userPrompt !== 'string' || userPrompt.length > 500000) {
    return jsonResponse({ error: 'Missing userPrompt' }, 400);
  }

  const controller = new AbortController();
  const timeoutMs = 135_000; // 135s — safely inside Supabase Edge 150s Free / 400s Pro limit
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'openrouter') {
      const apiKey = Deno.env.get('OPENROUTER_API_KEY')?.trim();
      if (!apiKey) {
        return jsonResponse(
          {
            error: 'EDGE_SECRET_MISSING',
            missingSecret: 'OPENROUTER_API_KEY',
            message: 'OPENROUTER_API_KEY is not set in Supabase Edge Function Secrets.',
          },
          503
        );
      }

      const targetModel = model || 'anthropic/claude-sonnet-5.5';
      const modelLower = targetModel.toLowerCase();
      const isAnthropicClaude = modelLower.startsWith('anthropic/') || modelLower.includes('claude');
      const isReasoningCapable =
        /gpt-6|gpt-5|o1|o3|o4|claude-sonnet-5|claude-opus-5|gemini-3\.1-pro|deepseek-r1/.test(
          modelLower
        );

      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': Deno.env.get('APP_URL') || 'http://localhost:3000',
          'X-Title': 'Stickman Video Director Studio (Edge)',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: maxTokens,
          ...(isReasoningCapable ? { reasoning: { effort: 'low' } } : {}),
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          ...(!isAnthropicClaude ? { response_format: { type: 'json_object' } } : {}),
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
        model?: string;
      };
      if (!res.ok) {
        return jsonResponse(
          { error: `OpenRouter error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}` },
          502
        );
      }
      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        return jsonResponse({ error: `OpenRouter (${targetModel}) returned empty content.` }, 502);
      }
      return jsonResponse({
        text: extractJsonString(content),
        modelUsed: `openrouter/${json.model || targetModel}`,
      });
    }

    if (provider === 'openai') {
      const apiKey = Deno.env.get('OPENAI_API_KEY')?.trim();
      if (!apiKey) {
        return jsonResponse(
          {
            error: 'EDGE_SECRET_MISSING',
            missingSecret: 'OPENAI_API_KEY',
            message: 'OPENAI_API_KEY is not set in Supabase Edge Function Secrets.',
          },
          503
        );
      }
      const targetModel = model || 'gpt-4.1-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        return jsonResponse(
          { error: `OpenAI error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}` },
          502
        );
      }
      const content = json.choices?.[0]?.message?.content;
      if (!content) {
        return jsonResponse({ error: `OpenAI (${targetModel}) returned empty content.` }, 502);
      }
      return jsonResponse({
        text: extractJsonString(content),
        modelUsed: `openai/${targetModel}`,
      });
    }

    if (provider === 'anthropic') {
      const apiKey = Deno.env.get('ANTHROPIC_API_KEY')?.trim();
      if (!apiKey) {
        return jsonResponse(
          {
            error: 'EDGE_SECRET_MISSING',
            missingSecret: 'ANTHROPIC_API_KEY',
            message: 'ANTHROPIC_API_KEY is not set in Supabase Edge Function Secrets.',
          },
          503
        );
      }
      const targetModel = model || 'claude-3-7-sonnet-latest';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: maxTokens,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        content?: Array<{ type?: string; text?: string }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        return jsonResponse(
          { error: `Anthropic error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}` },
          502
        );
      }
      const textBlock = json.content?.find((c) => c.type === 'text')?.text;
      if (!textBlock) {
        return jsonResponse({ error: `Anthropic (${targetModel}) returned empty content.` }, 502);
      }
      return jsonResponse({
        text: extractJsonString(textBlock),
        modelUsed: `anthropic/${targetModel}`,
      });
    }

    // Gemini Direct via REST
    const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!geminiKey) {
      return jsonResponse(
        {
          error: 'EDGE_SECRET_MISSING',
          missingSecret: 'GEMINI_API_KEY',
          message: 'GEMINI_API_KEY is not set in Supabase Edge Function Secrets.',
        },
        503
      );
    }
    const targetModel = model || 'gemini-2.5-flash';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            maxOutputTokens: maxTokens,
            ...(responseSchema ? { responseSchema } : {}),
          },
        }),
      }
    );
    const json = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return jsonResponse(
        { error: `Gemini error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}` },
        502
      );
    }
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text.trim()) {
      return jsonResponse({ error: `Gemini (${targetModel}) returned empty content.` }, 502);
    }
    return jsonResponse({
      text: extractJsonString(text),
      modelUsed: `gemini/${targetModel}`,
    });
  } catch (err) {
    if (controller.signal.aborted) {
      return jsonResponse(
        { error: `AI provider (${model}) exceeded the 135s Supabase Edge Function timeout.` },
        504
      );
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Supabase Edge AI execution failed.' },
      500
    );
  } finally {
    clearTimeout(timer);
  }
});
