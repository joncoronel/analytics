/** In this order: gemini.google.com is AI, and not the search engine. */
const CHANNELS: [string, RegExp][] = [
  [
    'AI',
    /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|perplexity(\.ai)?|gemini\.google\.com|copilot\.(microsoft\.)?com|deepseek\.com|grok\.com|mistral\.ai|meta\.ai|poe\.com|you\.com|phind\.com)$|^(chatgpt|claude|gemini|copilot|deepseek|grok)$/,
  ],
  [
    'Search',
    /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.[a-z.]+|ecosia\.org|baidu\.com|yandex\.[a-z.]+|search\.brave\.com|kagi\.com|startpage\.com|qwant\.com|naver\.com)$|^(google|bing|duckduckgo|com\.google\.android\.googlequicksearchbox)$/,
  ],
  [
    'Social',
    /(^|\.)(x\.com|t\.co|twitter\.com|facebook\.com|instagram\.com|threads\.(net|com)|linkedin\.com|lnkd\.in|reddit\.com|youtube\.com|youtu\.be|tiktok\.com|pinterest\.[a-z.]+|bsky\.app|mastodon\.social|news\.ycombinator\.com|discord\.com|whatsapp\.com|t\.me|telegram\.org|snapchat\.com)$|^(x|twitter|facebook|instagram|threads|linkedin|reddit|youtube|tiktok|pinterest|bluesky|hackernews|discord|whatsapp|telegram)$/,
  ],
]

/** The kind of place a visit came from. */
export function channelOf(source: string | null, medium: string | null) {
  const name = source?.toLowerCase() ?? ''
  if (/^(cpc|ppc|cpm|paid.*|display|retargeting)$/i.test(medium ?? '')) return 'Paid'
  if (/^(e-?mail|newsletter)$/i.test(medium ?? '') || /^(email|newsletter)$/.test(name)) return 'Email'
  if (!name) return 'Direct'
  return CHANNELS.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Referral'
}
