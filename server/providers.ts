/**
 * Multi-Provider BYOK Execution Router (Server-Side Only).
 * Reads private keys exclusively from process.env (configured in Settings > Secrets)
 * and calls strictly allowlisted official HTTPS provider endpoints.
 */

export interface ExternalImageRef {
  label: string;
  mimeType: string;
  base64: string;
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const firstObj = candidate.indexOf('{');
  const lastObj = candidate.lastIndexOf('}');
  const firstArr = candidate.indexOf('[');
  const lastArr = candidate.lastIndexOf(']');

  const objSlice = firstObj >= 0 && lastObj > firstObj ? candidate.slice(firstObj, lastObj + 1) : '';
  const arrSlice = firstArr >= 0 && lastArr > firstArr ? candidate.slice(firstArr, lastArr + 1) : '';

  // Prefer whichever top-level structure parses cleanly as valid JSON
  if (arrSlice && (!objSlice || firstArr < firstObj)) {
    try {
      JSON.parse(arrSlice);
      return arrSlice;
    } catch {
      // Fall through to object slice if `[...]` was just preamble text like `[Note]`
    }
  }
  if (objSlice) {
    try {
      JSON.parse(objSlice);
      return objSlice;
    } catch {
      // Fall through
    }
  }
  if (arrSlice) {
    try {
      JSON.parse(arrSlice);
      return arrSlice;
    } catch {
      // Fall through
    }
  }
  return objSlice || arrSlice || candidate;
}

function flattenGeminiContents(contents: unknown): {
  promptText: string;
  images: Array<{ mimeType: string; base64: string }>;
} {
  if (typeof contents === 'string') {
    return { promptText: contents, images: [] };
  }
  const texts: string[] = [];
  const images: Array<{ mimeType: string; base64: string }> = [];

  const visitParts = (parts: unknown) => {
    if (!Array.isArray(parts)) return;
    for (const part of parts) {
      if (typeof part === 'string') {
        texts.push(part);
      } else if (part && typeof part === 'object') {
        const p = part as { text?: string; inlineData?: { mimeType?: string; data?: string } };
        if (typeof p.text === 'string') texts.push(p.text);
        if (p.inlineData?.data) {
          images.push({
            mimeType: p.inlineData.mimeType || 'image/png',
            base64: p.inlineData.data,
          });
        }
      }
    }
  };

  if (Array.isArray(contents)) {
    for (const item of contents) {
      if (typeof item === 'string') texts.push(item);
      else if (item && typeof item === 'object') {
        const obj = item as { text?: string; parts?: unknown };
        if (obj.text) texts.push(obj.text);
        if (obj.parts) visitParts(obj.parts);
      }
    }
  } else if (contents && typeof contents === 'object') {
    const obj = contents as { parts?: unknown; text?: string };
    if (obj.text) texts.push(obj.text);
    if (obj.parts) visitParts(obj.parts);
  }

  return { promptText: texts.join('\n\n'), images };
}

function schemaNodeToExample(node: unknown, depth = 0): unknown {
  if (!node || typeof node !== 'object' || depth > 6) return 'string';
  const obj = node as Record<string, unknown>;
  const rawType = String(obj.type || '').toUpperCase();
  if (Array.isArray(obj.enum) && obj.enum.length > 0) {
    return obj.enum.join(' | ');
  }
  if (rawType === 'OBJECT' || (obj.properties && typeof obj.properties === 'object')) {
    const out: Record<string, unknown> = {};
    const props = (obj.properties || {}) as Record<string, unknown>;
    for (const [key, val] of Object.entries(props)) {
      out[key] = schemaNodeToExample(val, depth + 1);
    }
    return out;
  }
  if (rawType === 'ARRAY' || obj.items) {
    return [schemaNodeToExample(obj.items, depth + 1)];
  }
  if (rawType === 'INTEGER' || rawType === 'NUMBER') return 1;
  if (rawType === 'BOOLEAN') return true;
  return 'string';
}

export function summarizeSchemaForPrompt(schema: Record<string, unknown>): string {
  try {
    const example = schemaNodeToExample(schema);
    return `\n\nSTRICT JSON OUTPUT REQUIREMENT:\nReturn ONLY a single valid, populated JSON object (no markdown fences, no commentary, and do NOT echo schema metadata like "type"/"properties") matching this exact JSON shape:\n${JSON.stringify(example, null, 2)}`;
  } catch {
    return '\n\nReturn ONLY a single valid JSON object matching all requested keys.';
  }
}

export async function callExternalJsonProvider(params: {
  provider: 'openrouter' | 'openai' | 'anthropic';
  model: string;
  contents: unknown;
  responseSchema: Record<string, unknown>;
  maxTokens?: number;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { promptText, images } = flattenGeminiContents(params.contents);
  const fullPrompt = `${promptText}${summarizeSchemaForPrompt(params.responseSchema)}`;
  const systemMsg =
    params.systemPrompt ||
    'You are a structured JSON creative director engine. Always respond with strictly valid JSON and no surrounding prose.';

  if (params.provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured in Settings > Secrets.');
    }
    const contentParts: Array<Record<string, unknown>> = [{ type: 'text', text: fullPrompt }];
    for (const img of images.slice(0, 3)) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
      });
    }

    const controller = new AbortController();
    const effectiveTimeoutMs = params.timeoutMs && params.timeoutMs > 0 ? params.timeoutMs : 35_000;
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);

    const modelLower = (params.model || '').toLowerCase();
    const isAnthropicClaude = modelLower.startsWith('anthropic/') || modelLower.includes('claude');
    const isReasoningCapable =
      /gpt-6|gpt-5|o1|o3|o4|claude-sonnet-5|claude-opus-5|gemini-3\.1-pro|deepseek-r1/.test(
        modelLower
      );

    let res: Response;
    try {
      res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'Stickman Video Director Studio',
        },
        body: JSON.stringify({
          model: params.model || 'google/gemini-2.5-flash',
          max_tokens: params.maxTokens || 4096,
          ...(isReasoningCapable ? { reasoning: { effort: 'low' } } : {}),
          messages: [
            {
              role: 'system',
              content: systemMsg,
            },
            {
              role: 'user',
              content: images.length > 0 ? contentParts : fullPrompt,
            },
          ],
          // Anthropic Claude endpoints reject or misbehave with OpenAI-style response_format: json_object
          ...(!isAnthropicClaude ? { response_format: { type: 'json_object' } } : {}),
        }),
      });
    } catch (fetchErr) {
      if (controller.signal.aborted) {
        throw new Error(
          `OpenRouter (${params.model}) took longer than ${Math.round(effectiveTimeoutMs / 1000)}s and was stopped safely before the server limit. Try a faster model like Gemini 3 Flash or Claude Sonnet 5.5 in Settings.`
        );
      }
      throw fetchErr;
    } finally {
      clearTimeout(timer);
    }

    const json = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
      model?: string;
    };
    if (!res.ok) {
      throw new Error(
        `OpenRouter error (${params.model}): ${json.error?.message || `HTTP ${res.status}`}`
      );
    }
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`OpenRouter (${params.model}) returned empty content.`);
    }
    return {
      text: extractJsonString(content),
      modelUsed: `openrouter/${json.model || params.model}`,
    };
  }

  if (params.provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured in Settings > Secrets.');
    }
    const contentParts: Array<Record<string, unknown>> = [{ type: 'text', text: fullPrompt }];
    for (const img of images.slice(0, 3)) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
      });
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.model || 'gpt-4.1-mini',
        ...(params.maxTokens ? { max_tokens: params.maxTokens } : {}),
        messages: [
          {
            role: 'system',
            content: systemMsg,
          },
          {
            role: 'user',
            content: images.length > 0 ? contentParts : fullPrompt,
          },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    const json = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(
        `OpenAI error (${params.model}): ${json.error?.message || `HTTP ${res.status}`}`
      );
    }
    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`OpenAI (${params.model}) returned empty content.`);
    }
    return {
      text: extractJsonString(content),
      modelUsed: `openai/${params.model}`,
    };
  }

  // Anthropic Direct
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY is not configured in Settings > Secrets.');
  }
  const anthropicContent: Array<Record<string, unknown>> = [];
  for (const img of images.slice(0, 3)) {
    anthropicContent.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: img.mimeType,
        data: img.base64,
      },
    });
  }
  anthropicContent.push({ type: 'text', text: fullPrompt });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model || 'claude-3-7-sonnet-latest',
      max_tokens: params.maxTokens || 4096,
      system: params.systemPrompt || 'Respond ONLY with strictly valid raw JSON matching the schema. No markdown fences or prose.',
      messages: [{ role: 'user', content: anthropicContent }],
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(
      `Anthropic error (${params.model}): ${json.error?.message || `HTTP ${res.status}`}`
    );
  }
  const textBlock = json.content?.find((c) => c.type === 'text')?.text;
  if (!textBlock) {
    throw new Error(`Anthropic (${params.model}) returned empty content.`);
  }
  return {
    text: extractJsonString(textBlock),
    modelUsed: `anthropic/${params.model}`,
  };
}

export async function callExternalImageProvider(params: {
  provider: 'openrouter' | 'openai';
  model: string;
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  references?: ExternalImageRef[];
}): Promise<{ buffer: Buffer; mimeType: string; ext: string; modelUsed: string; estimatedCostUsd: number }> {
  if (params.provider === 'openrouter') {
    const apiKey = process.env.OPENROUTER_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured in Settings > Secrets.');
    }
    const contentParts: Array<Record<string, unknown>> = [];
    for (const ref of (params.references || []).slice(0, 3)) {
      contentParts.push({
        type: 'text',
        text: `VISUAL REFERENCE — ${ref.label} (keep exact design, outfit, colors, and style consistent):`,
      });
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${ref.mimeType};base64,${ref.base64}` },
      });
    }
    contentParts.push({ type: 'text', text: params.prompt });

    const normalizedRequested =
      !params.model || params.model === 'google/gemini-2.5-flash-image-preview'
        ? 'google/gemini-2.5-flash-image'
        : params.model;
    const candidateModels = Array.from(
      new Set([
        normalizedRequested,
        'google/gemini-2.5-flash-image',
        'google/gemini-3.1-flash-lite-image',
      ])
    );

    let lastErrMsg = 'OpenRouter image generation failed.';
    for (const targetModel of candidateModels) {
      const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'Stickman Video Director Studio',
        },
        body: JSON.stringify({
          model: targetModel,
          modalities: ['image', 'text'],
          image_config: { aspect_ratio: params.aspectRatio },
          messages: [{ role: 'user', content: contentParts }],
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        choices?: Array<{
          message?: {
            images?: Array<{ image_url?: { url?: string }; url?: string }>;
            content?: string | Array<{ type?: string; image_url?: { url?: string } }>;
          };
        }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        lastErrMsg = `OpenRouter image error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}`;
        continue;
      }

      const msg = json.choices?.[0]?.message;
      let imageDataUrl: string | undefined =
        msg?.images?.[0]?.image_url?.url || msg?.images?.[0]?.url;

      if (!imageDataUrl && Array.isArray(msg?.content)) {
        const found = msg.content.find((p) => p.image_url?.url);
        imageDataUrl = found?.image_url?.url;
      }

      if (!imageDataUrl || !imageDataUrl.startsWith('data:image/')) {
        lastErrMsg = `OpenRouter model "${targetModel}" did not return an inline image payload.`;
        continue;
      }

      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        lastErrMsg = 'OpenRouter returned an unrecognized image data format.';
        continue;
      }
      const mimeType = match[1];
      const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
        ? 'jpg'
        : mimeType.includes('webp')
          ? 'webp'
          : 'png';
      return {
        buffer: Buffer.from(match[2], 'base64'),
        mimeType,
        ext,
        modelUsed: `openrouter/${targetModel}`,
        estimatedCostUsd: 0.035,
      };
    }

    throw new Error(lastErrMsg);
  }

  // OpenAI Direct Images (gpt-image-1 / dall-e-3)
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured in Settings > Secrets.');
  }
  const targetModel = params.model || 'gpt-image-1';
  const size =
    params.aspectRatio === '16:9'
      ? '1536x1024'
      : params.aspectRatio === '9:16'
        ? '1024x1536'
        : '1024x1024';

  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: targetModel,
      prompt: params.prompt,
      size: targetModel === 'dall-e-3' ? (params.aspectRatio === '16:9' ? '1792x1024' : params.aspectRatio === '9:16' ? '1024x1792' : '1024x1024') : size,
      ...(targetModel === 'dall-e-3' ? { response_format: 'b64_json' } : {}),
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    data?: Array<{ b64_json?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(
      `OpenAI image error (${targetModel}): ${json.error?.message || `HTTP ${res.status}`}`
    );
  }
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error(`OpenAI (${targetModel}) returned no image bytes.`);
  }
  return {
    buffer: Buffer.from(b64, 'base64'),
    mimeType: 'image/png',
    ext: 'png',
    modelUsed: `openai/${targetModel}`,
    estimatedCostUsd: 0.04,
  };
}

export async function callExternalTtsProvider(params: {
  provider: 'openai' | 'elevenlabs';
  model: string;
  text: string;
  voiceId?: string;
}): Promise<{ audioBuffer: Buffer; ext: 'wav' | 'mp3'; voiceUsed: string; estimatedCostUsd: number }> {
  if (params.provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured in Settings > Secrets.');
    }
    const voice = params.voiceId || 'alloy';
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.model || 'gpt-4o-mini-tts',
        input: params.text,
        voice,
        response_format: 'wav',
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`);
      throw new Error(`OpenAI TTS error: ${errText.slice(0, 200)}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return {
      audioBuffer: buf,
      ext: 'wav',
      voiceUsed: `openai:${voice}`,
      estimatedCostUsd: Number(((params.text.length / 1000) * 0.015).toFixed(4)),
    };
  }

  // ElevenLabs Direct TTS
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('ELEVENLABS_API_KEY is not configured in Settings > Secrets.');
  }
  const voiceId = (params.voiceId || '21m00Tcm4TlvDq8ikWAM').replace(/[^a-zA-Z0-9_-]/g, '');
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: params.text,
      model_id: params.model || 'eleven_multilingual_v2',
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(`ElevenLabs TTS error: ${errText.slice(0, 200)}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    audioBuffer: buf,
    ext: 'mp3',
    voiceUsed: `elevenlabs:${voiceId}`,
    estimatedCostUsd: Number(((params.text.length / 1000) * 0.12).toFixed(4)),
  };
}

// ============================================================================
// OpenRouter Text-to-Speech (/api/v1/audio/speech + v2 model discovery)
// ============================================================================

import {
  HEYGEN_DEFAULT_VOICES,
  OPENROUTER_VIDEO_MODELS,
} from '../src/shared/catalog.ts';
import type { OpenRouterSpeechCatalogModel } from '../src/shared/types.ts';

const speechCatalogCache = new Map<
  string,
  { expiresAt: number; data: OpenRouterSpeechCatalogModel }
>();

export function wrapRawPcmAsWav(
  pcmData: Buffer,
  sampleRate = 44100,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmData.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format = 1
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmData]);
}

export async function fetchOpenRouterSpeechModelCatalog(
  modelId = 'heygen/heygen-voice-1-turbo'
): Promise<OpenRouterSpeechCatalogModel> {
  const slug = (modelId || 'heygen/heygen-voice-1-turbo').trim();
  const cached = speechCatalogCache.get(slug);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const isHeygen = slug.startsWith('heygen/');
  const fallback: OpenRouterSpeechCatalogModel = {
    id: slug,
    name: isHeygen ? 'HeyGen: HeyGen Voice Turbo' : slug,
    voices: isHeygen ? [...HEYGEN_DEFAULT_VOICES] : ['Kore', 'Puck', 'Charon'],
    responseFormats: isHeygen ? ['pcm'] : ['pcm', 'mp3'],
    supportsSpeed: false,
    supportsInstructions: !isHeygen,
    fetchedLive: false,
  };

  const parts = slug.split('/');
  if (parts.length !== 2) return fallback;

  try {
    const res = await fetch(
      `https://openrouter.ai/api/v1/audio/speech/models/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`,
      {
        headers: {
          'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
          'X-Title': 'Stickman Video Director Studio',
        },
      }
    );
    if (!res.ok) return fallback;

    const json = (await res.json()) as {
      id?: string;
      name?: string;
      description?: string;
      output_modalities?: Array<{
        type?: string;
        supported_parameters?: {
          voice?: { type?: string; values?: string[] };
          response_format?: { type?: string; values?: string[] };
          speed?: unknown;
          instructions?: unknown;
        };
      }>;
      endpoints?: Array<{
        output_modalities?: Array<{
          type?: string;
          supported_parameters?: {
            voice?: { type?: string; values?: string[] };
            response_format?: { type?: string; values?: string[] };
            speed?: unknown;
            instructions?: unknown;
          };
        }>;
      }>;
    };

    const speechMod = json.output_modalities?.find((m) => m.type === 'speech');
    const sp = speechMod?.supported_parameters;

    let voices: string[] = Array.isArray(sp?.voice?.values) ? sp!.voice!.values! : [];
    if (voices.length === 0 && Array.isArray(json.endpoints)) {
      const merged = new Set<string>();
      for (const ep of json.endpoints) {
        const epSpeech = ep.output_modalities?.find((m) => m.type === 'speech');
        const epVoices = epSpeech?.supported_parameters?.voice?.values;
        if (Array.isArray(epVoices)) {
          for (const v of epVoices) merged.add(v);
        }
      }
      voices = Array.from(merged);
    }
    if (voices.length === 0) voices = fallback.voices;

    const responseFormats = Array.isArray(sp?.response_format?.values) && sp!.response_format!.values!.length > 0
      ? sp!.response_format!.values!
      : fallback.responseFormats;

    const result: OpenRouterSpeechCatalogModel = {
      id: json.id || slug,
      name: json.name || fallback.name,
      description: json.description,
      voices,
      responseFormats,
      supportsSpeed: Boolean(sp?.speed),
      supportsInstructions: Boolean(sp?.instructions),
      fetchedLive: true,
    };
    speechCatalogCache.set(slug, { expiresAt: Date.now() + 15 * 60_000, data: result });
    return result;
  } catch {
    return fallback;
  }
}

export async function callOpenRouterSpeech(params: {
  model: string;
  text: string;
  voiceId?: string;
  styleTag?: string;
  instructions?: string;
}): Promise<{
  audioBuffer: Buffer;
  ext: 'wav' | 'mp3';
  durationSec?: number;
  voiceUsed: string;
  generationId?: string;
  estimatedCostUsd: number;
}> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured in Vercel / Settings > Secrets.');
  }

  const targetModel = (params.model || 'heygen/heygen-voice-1-turbo').trim();
  const isHeygen = targetModel.startsWith('heygen/');
  const catalog = await fetchOpenRouterSpeechModelCatalog(targetModel);

  const requestedVoice = (params.voiceId || '').trim();
  const validVoice =
    requestedVoice && (catalog.voices.length === 0 || catalog.voices.includes(requestedVoice) || !isHeygen)
      ? requestedVoice
      : catalog.voices[0] || (isHeygen ? 'nadine' : 'Kore');

  // Prefer PCM -> pure-Node WAV (works cleanly on Vercel Serverless with zero FFmpeg!),
  // or MP3 only if model doesn't support PCM.
  const responseFormat: 'pcm' | 'mp3' = catalog.responseFormats.includes('pcm') ? 'pcm' : 'mp3';

  // HeyGen Voice performs bracketed lowercase style tags inside input (e.g. [cheerful] ...)
  // and ignores the `instructions` parameter.
  const cleanTag = (params.styleTag || '').trim().toLowerCase().replace(/[^a-z ]/g, '');
  let inputText = params.text.trim();
  if (isHeygen && cleanTag && !inputText.startsWith('[')) {
    inputText = `[${cleanTag}] ${inputText}`;
  }

  const body: Record<string, unknown> = {
    model: targetModel,
    input: inputText.slice(0, 9500),
    voice: validVoice,
    response_format: responseFormat,
  };

  if (!isHeygen && catalog.supportsInstructions && params.instructions?.trim()) {
    body.instructions = params.instructions.trim();
  }

  const res = await fetch('https://openrouter.ai/api/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Stickman Video Director Studio',
    },
    body: JSON.stringify(body),
  });

  const generationId = res.headers.get('x-generation-id') || undefined;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    let errMsg = errText.slice(0, 260);
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed?.error?.message) errMsg = parsed.error.message;
    } catch {
      // plain text fallback
    }
    throw new Error(
      `OpenRouter Speech error (${targetModel}${generationId ? ` · ${generationId}` : ''}): ${errMsg}`
    );
  }

  const rawBuf = Buffer.from(await res.arrayBuffer());
  if (rawBuf.length < 64) {
    throw new Error(`OpenRouter Speech (${targetModel}) returned an empty audio stream.`);
  }

  const estCost = Number(((inputText.length / 1000) * 0.03).toFixed(4));

  if (responseFormat === 'pcm') {
    // Detect sample rate from Content-Type (e.g. audio/pcm;rate=44100), defaulting to 44100 for HeyGen and 24000 for Gemini/other
    const rateMatch = contentType.match(/rate=(\d+)/);
    const sampleRate = rateMatch
      ? Number(rateMatch[1])
      : isHeygen
        ? 44100
        : 24000;

    // If provider already sent a RIFF WAV header, keep as-is; otherwise wrap raw 16-bit mono PCM in WAV header
    const isAlreadyWav = rawBuf.subarray(0, 4).toString('ascii') === 'RIFF';
    const wavBuffer = isAlreadyWav ? rawBuf : wrapRawPcmAsWav(rawBuf, sampleRate, 1, 16);
    const pcmByteLength = isAlreadyWav ? Math.max(0, rawBuf.length - 44) : rawBuf.length;
    const durationSec = Math.max(0.5, Number((pcmByteLength / (sampleRate * 2)).toFixed(2)));

    return {
      audioBuffer: wavBuffer,
      ext: 'wav',
      durationSec,
      voiceUsed: `${targetModel}:${validVoice}${isHeygen && cleanTag ? `[${cleanTag}]` : ''}`,
      generationId,
      estimatedCostUsd: estCost,
    };
  }

  return {
    audioBuffer: rawBuf,
    ext: 'mp3',
    voiceUsed: `${targetModel}:${validVoice}`,
    generationId,
    estimatedCostUsd: estCost,
  };
}

// ============================================================================
// OpenRouter Asynchronous Video Generation API (/api/v1/videos)
// ============================================================================

export interface OpenRouterVideoJob {
  id: string;
  generation_id?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled' | 'expired';
  polling_url?: string;
  urls?: string[];
  unsigned_urls?: string[];
  expires_at?: number;
  error?: string;
  usage?: { cost?: number | null };
}

export function resolveOpenRouterVideoSpec(
  modelId: string,
  requestedDurationSec: number,
  aspectRatio: '16:9' | '9:16'
): {
  model: string;
  duration: number;
  resolution: string;
  aspectRatio: '16:9' | '9:16';
  supportsGenerateAudioParam: boolean;
  estCostUsd: number;
} {
  const cleanId = (modelId || 'x-ai/grok-imagine-video-1.5-lite').trim();
  const spec = OPENROUTER_VIDEO_MODELS.find((m) => m.id === cleanId) || {
    id: cleanId,
    defaultResolution: cleanId.includes('heygen') ? '768p' : '720p',
    supportedDurations: cleanId.includes('veo-3.1')
      ? [4, 6, 8]
      : cleanId.includes('heygen')
        ? [5, 6, 7, 8, 9, 10]
        : [3, 4, 5, 6, 7, 8, 9, 10, 12, 15],
    supportsGenerateAudioParam: !cleanId.includes('heygen'),
    estCostPerSec: 0.04,
  };

  // Snap duration to the closest value supported by this exact model
  const target = Math.max(1, Math.round(requestedDurationSec || 5));
  let bestDur = spec.supportedDurations[0] ?? 5;
  let bestDiff = Math.abs(bestDur - target);
  for (const candidate of spec.supportedDurations) {
    const diff = Math.abs(candidate - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDur = candidate;
    }
  }

  return {
    model: spec.id,
    duration: bestDur,
    resolution: spec.defaultResolution,
    aspectRatio: aspectRatio === '9:16' ? '9:16' : '16:9',
    supportsGenerateAudioParam: spec.supportsGenerateAudioParam,
    estCostUsd: Number((bestDur * spec.estCostPerSec).toFixed(3)),
  };
}

export async function submitOpenRouterVideoJob(params: {
  model: string;
  prompt: string;
  durationSec: number;
  aspectRatio: '16:9' | '9:16';
  firstFrameUrl?: string;
  firstFrameDataUri?: string;
}): Promise<{
  job: OpenRouterVideoJob;
  modelUsed: string;
  durationSec: number;
  estimatedCostUsd: number;
}> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured in Vercel / Settings > Secrets.');
  }

  const resolved = resolveOpenRouterVideoSpec(
    params.model,
    params.durationSec,
    params.aspectRatio
  );

  const buildPayload = (frameUrl?: string): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      model: resolved.model,
      prompt: params.prompt,
      duration: resolved.duration,
      resolution: resolved.resolution,
      aspect_ratio: resolved.aspectRatio,
    };
    if (resolved.supportsGenerateAudioParam) {
      payload.generate_audio = false;
    }
    if (frameUrl) {
      payload.frame_images = [
        {
          type: 'image_url',
          image_url: { url: frameUrl },
          frame_type: 'first_frame',
        },
      ];
    }
    return payload;
  };

  const preferredFrame =
    params.firstFrameUrl && /^https?:\/\//i.test(params.firstFrameUrl)
      ? params.firstFrameUrl
      : params.firstFrameDataUri;

  const attemptSubmit = async (payload: Record<string, unknown>) => {
    const res = await fetch('https://openrouter.ai/api/v1/videos', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
        'X-Title': 'Stickman Video Director Studio',
      },
      body: JSON.stringify(payload),
    });
    const text = await res.text().catch(() => '');
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // plain error text
    }
    return { ok: res.ok, status: res.status, text, parsed };
  };

  let attempt = await attemptSubmit(buildPayload(preferredFrame));

  // If a provider rejects an inline data: URI (requiring a public URL), retry text-to-video cleanly
  if (!attempt.ok && preferredFrame && preferredFrame.startsWith('data:')) {
    attempt = await attemptSubmit(buildPayload(undefined));
  }

  if (!attempt.ok) {
    const msg =
      (attempt.parsed?.error as { message?: string } | undefined)?.message ||
      attempt.text.slice(0, 260) ||
      `HTTP ${attempt.status}`;
    throw new Error(`OpenRouter Video submit error (${resolved.model}): ${msg}`);
  }

  const job = attempt.parsed as unknown as OpenRouterVideoJob;
  if (!job?.id) {
    throw new Error(`OpenRouter Video (${resolved.model}) did not return a job ID.`);
  }

  return {
    job,
    modelUsed: `openrouter/${resolved.model}`,
    durationSec: resolved.duration,
    estimatedCostUsd: resolved.estCostUsd,
  };
}

export async function pollOpenRouterVideoJob(jobId: string): Promise<OpenRouterVideoJob> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured.');
  }

  const res = await fetch(`https://openrouter.ai/api/v1/videos/${encodeURIComponent(jobId)}`, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
      'X-Title': 'Stickman Video Director Studio',
    },
  });
  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new Error(`OpenRouter Video poll error (${res.status}): ${text.slice(0, 220)}`);
  }
  return JSON.parse(text) as OpenRouterVideoJob;
}

export async function downloadOpenRouterVideoBytes(job: OpenRouterVideoJob): Promise<Buffer> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured.');
  }

  // Prefer pre-signed storage URL if present, fallback to authenticated /content endpoint
  const signedUrl = job.urls?.[0];
  if (signedUrl && /^https?:\/\//i.test(signedUrl)) {
    const res = await fetch(signedUrl);
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  }

  const contentUrl = job.unsigned_urls?.[0]
    ? new URL(job.unsigned_urls[0], 'https://openrouter.ai').toString()
    : `https://openrouter.ai/api/v1/videos/${encodeURIComponent(job.id)}/content?index=0`;

  const res = await fetch(contentUrl, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(`OpenRouter Video download error (${res.status}): ${errText.slice(0, 200)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

