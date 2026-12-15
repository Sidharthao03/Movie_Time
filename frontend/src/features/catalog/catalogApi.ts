export type CatalogFilm = {
  sourceId: string; tmdbId: number; title: string; year: string | null;
  genres: number[]; anime: boolean; description: string; rating: number | null;
  ratingCount: number; poster: string | null;
};
export type CatalogResults = { films: CatalogFilm[]; page: number; hasMore: boolean };
type Provider = { provider_id: number; provider_name: string };
export type Availability = {
  country: string; attribution: string; watchPage: string | null;
  providers: Record<'subscription' | 'free' | 'ads' | 'rent' | 'buy', Provider[]> | null;
};
export type CatalogSort = 'popularity.desc' | 'vote_average.desc' | 'primary_release_date.desc';

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const origin = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(origin + '/api/catalog' + path, { signal });
  if (response.status === 503) throw new Error('Live catalog is unavailable. You can still browse the local collection.');
  if (!response.ok) throw new Error('Could not load the live catalog. Please try again.');
  return await response.json() as T;
}

export function browseMovies(query: string, anime: boolean, page: number, genre: string, sort: CatalogSort, signal: AbortSignal) {
  const parameters = new URLSearchParams({ query, anime: String(anime), page: String(page), sort });
  if (genre) parameters.set('genre', genre);
  return get<CatalogResults>('/movies?' + parameters, signal);
}

export function whereToWatch(id: number, region: string, signal: AbortSignal) {
  return get<Availability>('/movies/' + id + '/providers?' + new URLSearchParams({ region }), signal);
}