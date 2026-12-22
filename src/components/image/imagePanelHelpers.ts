export function isFakeGenericSearchUrl(rawUrl?: string | null): boolean {
  const clean = String(rawUrl || '').trim().toLowerCase();
  if (!clean || !/^https?:\/\//i.test(clean)) return true;
  return (
    /google\.[a-z.]+\/search\?/i.test(clean) ||
    /youtube\.com\/results\?search_query=/i.test(clean) ||
    /reddit\.com\/search\/?\?q=/i.test(clean) ||
    /tiktok\.com\/search\?q=/i.test(clean) ||
    /(?:x\.com|twitter\.com)\/search\?q=/i.test(clean) ||
    /imdb\.com\/find\/?\?q=/i.test(clean) ||
    /duckduckgo\.com\/\?q=/i.test(clean) ||
    /bing\.com\/search\?q=/i.test(clean) ||
    /pinterest\.[a-z.]+\/search\//i.test(clean)
  );
}

export function extractSocialHandleBadge(url?: string, title?: string): string | null {
  const u = String(url || '');
  const t = String(title || '');
  const redditUser = u.match(/reddit\.com\/(?:user|u)\/([A-Za-z0-9_-]{2,32})/i);
  if (redditUser?.[1]) return `u/${redditUser[1]}`;
  const tiktokUser = u.match(/tiktok\.com\/@([A-Za-z0-9_.]{2,36})/i);
  if (tiktokUser?.[1]) return `@${tiktokUser[1]}`;
  const xUser = u.match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{2,24})\/status\//i);
  if (xUser?.[1] && !/^(?:i|home|explore|search)$/i.test(xUser[1])) return `@${xUser[1]}`;
  const igUser = u.match(/instagram\.com\/([A-Za-z0-9_.]{2,32})(?:\/|$|\?)/i);
  if (igUser?.[1] && !/^(?:p|reel|reels|tv|explore|stories)$/i.test(igUser[1])) return `@${igUser[1]}`;
  const textU = t.match(/(?:^|\s|\()(u\/[A-Za-z0-9_-]{3,28})\b/);
  if (textU?.[1]) return textU[1];
  const textAt = t.match(/(?:^|\s|\()(@[A-Za-z0-9_.]{3,30})\b/);
  if (textAt?.[1]) return textAt[1];
  const subMatch =
    u.match(/reddit\.com\/r\/([A-Za-z0-9_]{2,32})/i) ||
    t.match(/(?:^|\s|\()(r\/[A-Za-z0-9_]{2,32})\b/);
  if (subMatch?.[1]) return subMatch[1].startsWith('r/') ? subMatch[1] : `r/${subMatch[1]}`;
  return null;
}

export function normalizeImageMatchKey(rawUrl?: string | null): string {
  return String(rawUrl || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^(www\.|m\.)/, '')
    .replace(/#.*$/, '')
    .replace(/\/+$/, '');
}
