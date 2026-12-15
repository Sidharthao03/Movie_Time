import { rememberMoviePal, type MoviePalTurn } from '../../../../shared/moviepalContext';

type Card = { title: string; genre: string; year: number; rating: number; description: string };
type Source = { title: string; url: string; snippet: string };
type Turn = MoviePalTurn & { recommendations?: Card[] };
type Reply = { answer: string; sources: Source[]; recommendations: Card[]; mode: 'web-demo'; aiConfigured: false };

export async function askMoviePal(prompt: string, history: readonly Turn[], catalog: readonly Card[], taste?: { genres?: readonly string[]; savedTitles?: readonly string[] }): Promise<Reply> {
  const movieTitles = catalog.map(movie => movie.title);
  const origin = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  let lastReset = -1;
  history.forEach((turn, index) => {
    if (turn.role === 'user' && /\b(?:forget my preferences|reset my preferences|start over|new topic)\b/i.test(turn.content)) lastReset = index;
  });
  const recentPicks = [...new Set(history.slice(lastReset + 1).slice(-12).flatMap(
    turn => turn.recommendations?.map(movie => movie.title) ?? []
  ))].slice(-24);
  const response = await fetch(origin + '/api/moviepal', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: prompt,
      memory: rememberMoviePal(history, movieTitles),
      recentPicks,
      catalog: catalog.slice(0, 60),
      taste: { genres: taste?.genres?.slice(0, 12), savedTitles: taste?.savedTitles?.slice(0, 60) },
    }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'MoviePal could not answer just now.');
  return result as Reply;
}