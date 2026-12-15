import { z } from 'zod';

const root = 'https://api.themoviedb.org/3/';
const officialSite = 'https://www.themoviedb.org';
const movie = z.object({
  id: z.number().int().positive(), title: z.string().min(1), overview: z.string().optional(),
  release_date: z.string().optional(), poster_path: z.string().nullish(),
  vote_average: z.number().optional(), vote_count: z.number().optional(),
  genre_ids: z.array(z.number()).default([]), original_language: z.string().optional(),
  adult: z.boolean().default(false),
});
const results = z.object({ page: z.number().int(), total_pages: z.number().int(), results: z.array(movie) });
const provider = z.object({ provider_id: z.number().int(), provider_name: z.string() });
const countryProviders = z.object({
  link: z.string(), flatrate: z.array(provider).optional(), free: z.array(provider).optional(),
  ads: z.array(provider).optional(), rent: z.array(provider).optional(), buy: z.array(provider).optional(),
});
const availability = z.object({ results: z.record(z.string(), countryProviders) });
export const catalogQuery = z.object({
  query: z.string().trim().max(100).default(''), anime: z.enum(['true','false']).default('false'),
  page: z.coerce.number().int().min(1).max(500).default(1),
  genre: z.coerce.number().int().positive().max(10_000).optional(),
  sort: z.enum(['popularity.desc','vote_average.desc','primary_release_date.desc']).default('popularity.desc'),
});
type CatalogQuery = z.infer<typeof catalogQuery>;

export class CatalogUnavailable extends Error {}
export const isCatalogConfigured = () => Boolean(process.env.TMDB_API_KEY?.trim());

async function request(path: string, params: URLSearchParams, send = fetch): Promise<unknown> {
  const key = process.env.TMDB_API_KEY?.trim();
  if (!key) throw new CatalogUnavailable('Live catalog is not configured.');
  const url = new URL(path, root);
  url.search = params.toString();
  let response: Response;
  try {
    response = await send(url, {
      headers: { Authorization: 'Bearer '+key, Accept:'application/json' },
      signal: AbortSignal.timeout(6000), redirect:'error',
    });
  } catch { throw new CatalogUnavailable('The live catalog did not respond.'); }
  if (!response.ok) throw new CatalogUnavailable('The live catalog is temporarily unavailable.');
  return response.json();
}

export async function browseCatalog(input: CatalogQuery, send = fetch) {
  const anime = input.anime === 'true';
  const params = new URLSearchParams({ page:String(input.page), include_adult:'false' });
  if (input.query) params.set('query',input.query);
  else {
    params.set('sort_by',input.sort);
    const genres = [...new Set([...(anime ? [16] : []), ...(input.genre ? [input.genre] : [])])];
    if (genres.length) params.set('with_genres',genres.join(','));
    if (anime) params.set('with_original_language','ja');
    if (input.sort === 'vote_average.desc') params.set('vote_count.gte','50');
  }
  const result = results.parse(await request(input.query ? 'search/movie' : 'discover/movie',params,send));
  const films = result.results.filter((m) => !m.adult
    && (!anime || (m.original_language==='ja' && m.genre_ids.includes(16)))
    && (!input.genre || m.genre_ids.includes(input.genre)));
  return {
    source:'tmdb' as const, page:result.page, hasMore:result.page<Math.min(result.total_pages,500),
    films:films.map((m) => ({
      sourceId:'tmdb:'+m.id, tmdbId:m.id, title:m.title, year:m.release_date?.slice(0,4) || null,
      genres:m.genre_ids, anime:m.original_language==='ja' && m.genre_ids.includes(16),
      description:m.overview ?? '', rating:m.vote_average ?? null, ratingCount:m.vote_count ?? 0,
      poster:m.poster_path && /^\/[a-zA-Z0-9_.-]+$/.test(m.poster_path)
        ? 'https://image.tmdb.org/t/p/w500'+m.poster_path : null,
    })),
  };
}
export async function movieWatchProviders(tmdbId: number, region: string, send = fetch) {
  const id = z.number().int().positive().max(2147483647).parse(tmdbId);
  const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).parse(region);
  const parsed = availability.parse(await request('movie/'+id+'/watch/providers',new URLSearchParams(),send));
  const options = parsed.results[country];
  let watchPage = null;
  if (options) {
    try {
      const link = new URL(options.link);
      if (link.origin===officialSite) watchPage=link.toString();
    } catch { /* Missing or invalid official link. */ }
  }
  return { country, attribution:'JustWatch via TMDB', watchPage,
    providers:options ? { subscription:options.flatrate ?? [], free:options.free ?? [],
      ads:options.ads ?? [], rent:options.rent ?? [], buy:options.buy ?? [] } : null,
  };
}
