import { Router } from 'express';
import { movies } from '../../shared/sampleCatalog';
import { browseCatalog, catalogQuery, isCatalogConfigured } from '../integrations/tmdbCatalog';
import { rankGenre, type RankingFilm, type InterestSignal } from '../services/genreMomentum';

const genres = [...new Set(movies.map(movie => movie.genre))];
type Rating = NonNullable<RankingFilm['externalRating']>;
const cache = new Map<number, { expires: number; promise: Promise<Rating | undefined> }>();
function named(title: string) { return title.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu,''); }

function readRating(movie: typeof movies[number]) {
  if (!isCatalogConfigured()) return Promise.resolve(undefined);
  const previous = cache.get(movie.id);
  if (previous && previous.expires > Date.now()) return previous.promise;
  const request = (async () => {
    try {
      const { films } = await browseCatalog(catalogQuery.parse({ query: movie.title }));
      const exact = films.find(item => item.year === String(movie.year) && named(item.title) === named(movie.title));
      if (!exact?.ratingCount || exact.rating == null) return;
      return { average: exact.rating, votes: exact.ratingCount, source: 'TMDB' };
    } catch { return; }
  })();
  cache.set(movie.id, { expires: Date.now()+60*60*1000, promise:request });
  return request;
}

export function createTrendingRouter(getSignals: (cutoff: string) => InterestSignal[]) {
  const router = Router();
  router.get('/', async (req, res) => {
    const genre = typeof req.query.genre === 'string'
      ? genres.find(name => name.toLowerCase() === String(req.query.genre).trim().toLowerCase())
      : undefined;
    if (!genre) return res.status(400).json({ error:'Choose a movie genre.' });
    const now = Date.now();
    const signals = getSignals(new Date(now-7*24*60*60*1000).toISOString());
    const films = movies.filter(movie => movie.genre === genre);
    const rankingInputs = await Promise.all(films.map(async movie => ({
      id: String(movie.id), genres: [movie.genre], externalRating: await readRating(movie),
    })));
    const ranked = rankGenre(rankingInputs, signals, genre, now)
      .filter(row => row.uniqueMembers > 0 || row.externalSource)
      .map(row => ({ ...row, title: films.find(movie => String(movie.id) === row.filmId)?.title }));
    return res.json({ genre, films:ranked, outsideRatings:ranked.some(row => row.externalSource === 'TMDB') });
  });
  return router;
}