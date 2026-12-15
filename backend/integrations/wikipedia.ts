export type MovieSource = { title: string; url: string; snippet: string };

function excerpt(value: string) {
  return value.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').slice(0, 360);
}

export async function searchWikipedia(query: string, send = fetch): Promise<MovieSource[]> {
  if (!query.trim()) return [];
  const url = new URL('https://en.wikipedia.org/w/rest.php/v1/search/page');
  url.searchParams.set('q', query.trim().slice(0, 160));
  url.searchParams.set('limit', '4');
  try {
    const response = await send(url, {
      headers: { 'User-Agent': 'MovieTime-MoviePal/1.0 (movie discovery)' },
      signal: AbortSignal.timeout(5000), redirect: 'error',
    });
    if (!response.ok) return [];
    const data = await response.json() as { pages?: Array<{
      title?: string; key?: string; excerpt?: string; description?: string;
    }> };
    if (!Array.isArray(data.pages)) return [];
    return data.pages.slice(0, 4).flatMap(page =>
      typeof page?.title === 'string' && typeof page.key === 'string' ? [{
        title: page.title.slice(0, 180),
        url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.key.replaceAll(' ', '_')),
        snippet: excerpt(page.excerpt || page.description || ''),
      }] : []);
  } catch { return []; }
}
