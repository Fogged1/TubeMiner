/**
 * Safe public YouTube channel metadata extractor.
 * Strictly validates URLs against an explicit YouTube hostname allowlist to prevent SSRF,
 * caps response size and timeout, and extracts plain-text metadata + recent video titles.
 */

export interface YoutubeChannelSnapshot {
  canonicalUrl: string;
  channelName: string;
  handle?: string;
  channelId?: string;
  description: string;
  keywords: string[];
  recentVideoTitles: string[];
  looksLikeShorts: boolean;
  fetchedLive: boolean;
}

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
]);

const MAX_HTML_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 8_000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function cleanText(raw: string, maxLen = 400): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Parses and strictly validates a user-supplied YouTube channel link or @handle.
 * Throws a clean user-facing error if the input is not a valid YouTube URL/handle.
 */
export function normalizeAndValidateYoutubeUrl(rawInput: string): {
  fetchUrl: string;
  handleGuess?: string;
  channelIdGuess?: string;
} {
  const trimmed = (rawInput || '').trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error('Please paste a valid YouTube channel URL (e.g. https://www.youtube.com/@ChannelName).');
  }

  // Allow shorthand @handle input like "@kurzgesagt"
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return {
      fetchUrl: `https://www.youtube.com/${encodeURIComponent(trimmed)}`,
      handleGuess: trimmed,
    };
  }

  // Add https:// if user pasted "youtube.com/@..." without protocol
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.|m\.)?youtube\.com\/|^youtu\.be\//i.test(trimmed)
      ? `https://${trimmed}`
      : '';

  if (!candidate) {
    throw new Error(
      'Only YouTube channel links (youtube.com/@..., youtube.com/channel/..., or @handle) are supported.'
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid YouTube URL format. Please paste a full youtube.com channel link.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTPS YouTube links are allowed.');
  }
  if (parsed.username || parsed.password || parsed.port) {
    throw new Error('Invalid YouTube URL format.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) {
    throw new Error(
      'Please enter a YouTube link (youtube.com or youtu.be). Other domains are not allowed.'
    );
  }

  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  if (pathname === '/' && !parsed.searchParams.get('v')) {
    throw new Error('Please paste a specific YouTube channel link (such as youtube.com/@ChannelName).');
  }

  const handleMatch = pathname.match(/^\/(@[a-zA-Z0-9._-]{2,80})/);
  const channelIdMatch = pathname.match(/^\/channel\/(UC[a-zA-Z0-9_-]{18,32})/);

  // Reconstruct strictly on https://www.youtube.com or https://youtu.be with sanitized path/query
  let safeUrl: string;
  if (host === 'youtu.be') {
    const vid = pathname.slice(1).split('/')[0];
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
      throw new Error('Unrecognized YouTube link format.');
    }
    safeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`;
  } else if (pathname === '/watch') {
    const vid = parsed.searchParams.get('v') || '';
    if (!/^[a-zA-Z0-9_-]{6,20}$/.test(vid)) {
      throw new Error('Unrecognized YouTube video URL.');
    }
    safeUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`;
  } else {
    // Allow channel paths: /@handle, /channel/UC..., /c/..., /user/..., /shorts/...
    const cleanSegments = pathname
      .split('/')
      .filter(Boolean)
      .slice(0, 3)
      .map((seg) => {
        try {
          return encodeURIComponent(decodeURIComponent(seg));
        } catch {
          throw new Error('Malformed YouTube URL path.');
        }
      });
    if (cleanSegments.length === 0) {
      throw new Error('Please paste a specific YouTube channel link.');
    }
    safeUrl = `https://www.youtube.com/${cleanSegments.join('/')}`;
  }

  return {
    fetchUrl: safeUrl,
    handleGuess: handleMatch?.[1],
    channelIdGuess: channelIdMatch?.[1],
  };
}

async function safeFetchYoutubeText(url: string, maxRedirects = 2): Promise<string> {
  let currentUrl = url;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = new URL(currentUrl);
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      !ALLOWED_YT_HOSTS.has(parsed.hostname.toLowerCase())
    ) {
      throw new Error('Blocked redirect outside YouTube.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Cookie: 'SOCS=CAISEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) break;
        const resolved = new URL(loc, currentUrl);
        if (
          resolved.protocol !== 'https:' ||
          resolved.username ||
          resolved.password ||
          resolved.port ||
          !ALLOWED_YT_HOSTS.has(resolved.hostname.toLowerCase())
        ) {
          // Ignore consent/off-domain redirects safely
          return '';
        }
        currentUrl = resolved.toString();
        continue;
      }

      if (!res.ok) return '';

      const reader = res.body?.getReader();
      if (!reader) return '';
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        total += value.byteLength;
        if (total > MAX_HTML_BYTES) {
          chunks.push(value.subarray(0, Math.max(0, value.byteLength - (total - MAX_HTML_BYTES))));
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
          break;
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks).toString('utf-8');
    } finally {
      clearTimeout(timer);
    }
  }

  return '';
}

function extractMeta(html: string, attr: 'property' | 'name', value: string): string {
  const re1 = new RegExp(
    `<meta[^>]+${attr}=["']${value}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${value}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? cleanText(m[1], 500) : '';
}

function extractRssTitles(xml: string): { authorName?: string; titles: string[] } {
  const authorMatch = xml.match(/<author>\s*<name>([^<]+)<\/name>/i);
  const authorName = authorMatch?.[1] ? cleanText(authorMatch[1], 120) : undefined;
  const titles: string[] = [];
  const entryRe = /<entry>[\s\S]*?<title>([^<]+)<\/title>[\s\S]*?<\/entry>/gi;
  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(xml)) !== null && titles.length < 10) {
    const t = cleanText(match[1], 160);
    if (t && !titles.includes(t)) {
      titles.push(t);
    }
  }
  return { authorName, titles };
}

export async function inspectYoutubeChannel(rawUrl: string): Promise<YoutubeChannelSnapshot> {
  const { fetchUrl, handleGuess, channelIdGuess } = normalizeAndValidateYoutubeUrl(rawUrl);

  let html = '';
  let fetchedLive = false;
  try {
    html = await safeFetchYoutubeText(fetchUrl);
    fetchedLive = html.length > 500;
  } catch {
    fetchedLive = false;
  }

  const ogTitle = extractMeta(html, 'property', 'og:title');
  const titleTagMatch = html.match(/<title>([^<]+)<\/title>/i);
  const rawTitleTag = titleTagMatch?.[1]
    ? cleanText(titleTagMatch[1].replace(/\s*-\s*YouTube$/i, ''), 140)
    : '';
  const ogDesc =
    extractMeta(html, 'property', 'og:description') ||
    extractMeta(html, 'name', 'description');
  const keywordsRaw = extractMeta(html, 'name', 'keywords');

  // Detect canonical channel ID (UC...)
  const channelIdFromHtml =
    channelIdGuess ||
    html.match(/"externalId"\s*:\s*"(UC[a-zA-Z0-9_-]{18,32})"/)?.[1] ||
    html.match(/"channelId"\s*:\s*"(UC[a-zA-Z0-9_-]{18,32})"/)?.[1] ||
    html.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,32})/)?.[1];

  // Fetch public YouTube RSS feed for real recent video titles when channelId is known
  let rssTitles: string[] = [];
  let rssAuthor: string | undefined;
  if (channelIdFromHtml && /^UC[a-zA-Z0-9_-]{18,32}$/.test(channelIdFromHtml)) {
    try {
      const rssXml = await safeFetchYoutubeText(
        `https://www.youtube.com/feeds/videos.xml?channel_id=${channelIdFromHtml}`,
        1
      );
      if (rssXml.includes('<feed')) {
        const parsedRss = extractRssTitles(rssXml);
        rssTitles = parsedRss.titles;
        rssAuthor = parsedRss.authorName;
        fetchedLive = true;
      }
    } catch {
      // Optional enrichment; proceed cleanly with HTML metadata
    }
  }

  // Fallback video title extraction from ytInitialData JSON text if RSS unavailable
  if (rssTitles.length === 0 && html.length > 0) {
    const titleMatches = html.matchAll(/"title":\{"runs":\[\{"text":"([^"]{8,120})"\}\]/g);
    for (const m of titleMatches) {
      const t = cleanText(m[1].replace(/\\u0026/g, '&').replace(/\\"/g, '"'), 140);
      if (t && !rssTitles.includes(t) && !/^(Home|Videos|Shorts|Live|Playlists|Community)$/i.test(t)) {
        rssTitles.push(t);
        if (rssTitles.length >= 8) break;
      }
    }
  }

  const fallbackNameFromUrl = handleGuess
    ? handleGuess.replace(/^@/, '')
    : decodeURIComponent(new URL(fetchUrl).pathname.split('/').filter(Boolean).pop() || 'Reference Channel');

  let channelName = rssAuthor || ogTitle || rawTitleTag || fallbackNameFromUrl;
  if (/^(YouTube|Before you continue to YouTube)$/i.test(channelName.trim())) {
    channelName = fallbackNameFromUrl;
  }

  const keywords = keywordsRaw
    ? keywordsRaw
        .split(',')
        .map((k) => k.trim().replace(/^"|"$/g, ''))
        .filter((k) => k.length > 1)
        .slice(0, 12)
    : [];

  const combinedText = `${channelName} ${ogDesc} ${rssTitles.join(' ')}`.toLowerCase();
  const shortsHints =
    fetchUrl.includes('/shorts') ||
    rssTitles.filter((t) => t.toLowerCase().includes('#short')).length >= 2 ||
    combinedText.includes('youtube shorts');

  return {
    canonicalUrl: fetchUrl,
    channelName: cleanText(channelName, 120),
    handle: handleGuess,
    channelId: channelIdFromHtml,
    description: cleanText(ogDesc, 600),
    keywords,
    recentVideoTitles: rssTitles.slice(0, 8),
    looksLikeShorts: shortsHints,
    fetchedLive,
  };
}
