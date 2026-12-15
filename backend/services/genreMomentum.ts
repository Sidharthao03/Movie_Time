export type RankingFilm = {
  id: string;
  genres: readonly string[];
  externalRating?: { average: number; votes: number; source: string };
};

export type InterestSignal = {
  filmId: string;
  memberKey: string;
  time: number;
  kind: 'vote' | 'watch-interest' | 'public-room-pick';
};

const HOUR = 60 * 60 * 1000;
const weights = { vote: 1, 'watch-interest': 0.7, 'public-room-pick': 0.35 } as const;

function externalScore(rating: RankingFilm['externalRating']) {
  if (!rating || !Number.isFinite(rating.average) || !Number.isFinite(rating.votes) || rating.votes < 1) return null;
  const count = Math.floor(rating.votes);
  const normalized = Math.max(0, Math.min(10, rating.average)) / 10;
  // Pull ratings with very few votes toward a neutral prior.
  return (normalized * count + 0.65 * 50) / (count + 50);
}

// No message text enters this service. Public room picks are explicit user actions.
// The result is a ranking index, not a calibrated probability of watching.
export function rankGenre(
  films: readonly RankingFilm[],
  signals: readonly InterestSignal[],
  genre: string,
  now = Date.now(),
) {
  const groups = new Map<string, Map<string, number>>();
  for (const signal of signals) {
    const age = now - signal.time;
    if (!Number.isFinite(age) || age < 0 || age >= 7 * 24 * HOUR || !signal.memberKey) continue;
    const weight = weights[signal.kind] * 0.5 ** (age / (36 * HOUR));
    const members = groups.get(signal.filmId) ?? new Map<string, number>();
    members.set(signal.memberKey, Math.max(members.get(signal.memberKey) ?? 0, weight));
    groups.set(signal.filmId, members);
  }
  const key = genre.trim().toLowerCase();
  return films.filter(film => film.genres.some(value => value.trim().toLowerCase() === key)).map(film => {
    const members = groups.get(film.id);
    const momentum = members ? [...members.values()].reduce((sum, value) => sum + value, 0) : 0;
    const external = externalScore(film.externalRating);
    const score = 0.85 * (1 - Math.exp(-momentum / 5)) + 0.15 * (external ?? 0.65);
    return {
      filmId: film.id, score, uniqueMembers: members?.size ?? 0,
      externalSource: external === null ? null : film.externalRating?.source ?? null,
    };
  }).sort((a,b) => b.score - a.score || b.uniqueMembers - a.uniqueMembers || a.filmId.localeCompare(b.filmId));
}