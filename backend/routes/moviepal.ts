import { Router } from 'express';
import { z } from 'zod';
import { searchWikipedia } from '../integrations/wikipedia';
import { rememberMoviePal, resolveMoviePalPrompt } from '../../shared/moviepalContext';

const movie = z.object({
  title: z.string().trim().min(1).max(120), genre: z.string().max(40),
  year: z.number().int().min(1888).max(2200), rating: z.number().min(0).max(10),
  description: z.string().max(300),
});
const memory = z.object({
  genre: z.enum(['sci-fi','horror','comedy','romance','action','thriller','drama','anime','animation','documentary','mystery']).optional(),
  language: z.enum(['Hindi','Bengali','Japanese','Korean','English','Tamil','Telugu','Malayalam','Spanish','French','Odia']).optional(),
  title: z.string().trim().min(1).max(120).optional(), year: z.number().int().min(1900).max(2099).optional(),
});
const chat = z.object({
  message: z.string().trim().min(1).max(1600),
  memory: memory.optional(),
  history: z.array(z.object({ role: z.enum(['user','assistant']), content: z.string().max(1600) })).max(10).optional(),
  recentPicks: z.array(z.string().min(1).max(120)).max(24).default([]),
  catalog: z.array(movie).max(60).default([]),
  taste: z.object({genres:z.array(z.string().max(40)).max(12).default([]),savedTitles:z.array(z.string().max(120)).max(60).default([])}).optional(),
});
const requestPicks = /\b(recommend|picks|recommendations?|suggest|mood|what to watch|watch tonight|feel like|similar to|more|another|something else|other options)\b/i;
const requestLookup = /\b(search|look up|find|plot|director|cast|released|release|who|when|where|about|explain)\b/i;
const greeting = /^(hi|hello|hey|good (morning|evening|afternoon))[!.\s]*$/i;
const titleDetail = /\b(about|plot|cast|director|released|release|where|who|when)\b/i;

export function createMoviePalRouter(lookup = searchWikipedia) {
  const route = Router();
  route.post('/', async (req, res) => {
    const parsed = chat.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please send a message under 1,600 characters.' });
    const { message, catalog, recentPicks, taste } = parsed.data;
    const titles = catalog.map(film => film.title);
    const known = parsed.data.memory ?? rememberMoviePal(parsed.data.history ?? [], titles);
    const { memory: next, lookup: query, followup } = resolveMoviePalPrompt(message, known, titles);
    const respond = (
      answer: string,
      sources: Awaited<ReturnType<typeof searchWikipedia>> = [],
      recommendations: typeof catalog = [],
    ) => res.json({ answer, sources, recommendations, mode: 'web-demo', aiConfigured: false });

    if (!query) return respond('Preferences cleared. What kind of movie sounds good now?');
    if (greeting.test(message)) return respond('Hey, I’m MoviePal. Name a film you like or tell me what you’re in the mood for.');
    const explicitGenre = /\b(movie|movies|film|films|anime|horror|comedy|romance|animation|thriller|drama|documentary|sci[ -]?fi)\b/i.test(message);
    const wantsPicks = requestPicks.test(message) || /\b(what should i watch|watch next|movies like|films like|cozy night|suggestions?)\b/i.test(message) || (followup && !titleDetail.test(message)) ||
      (explicitGenre && Boolean(next.genre) && !requestLookup.test(message));
    const asksAboutTitle = next.title && titleDetail.test(message) &&
      (followup || message.toLowerCase().includes(next.title.toLowerCase()));
    const excluded = new Set(recentPicks.map(title => title.toLowerCase()));
    const favoriteGenres = new Set(taste?.genres.map(genre => genre.toLowerCase()));
    const savedTitles = new Set(taste?.savedTitles.map(title => title.toLowerCase()));
    const reference = catalog.find(film=>film.title===next.title);
    const cozy = /\b(cozy|comfort|feel.good|cheerful)\b/i.test(message);
    const rank = (film: z.infer<typeof movie>) => film.rating
      + (favoriteGenres.has(film.genre.toLowerCase()) ? 1.1 : 0)
      + (reference?.genre===film.genre ? 2 : 0)
      + (cozy && /comedy|romance|animation/i.test(film.genre) ? 3 : 0)
      - (savedTitles.has(film.title.toLowerCase()) ? 1.2 : 0);
    const recommendations = wantsPicks && !asksAboutTitle && !next.language && next.genre !== 'anime'
      ? catalog.filter(film => (!next.genre || film.genre.toLowerCase() === next.genre)
        && (!next.year || film.year === next.year)
        && film.title !== next.title && !(followup && excluded.has(film.title.toLowerCase())))
        .sort((a,b) => rank(b) - rank(a)).slice(0,3) : [];

    if (recommendations.length) {
      const labels = recommendations.map(film => film.title + ' (' + film.year + ')').join(', ');
      return respond('From the Movie Time collection, I’d try ' + labels + '. ' + recommendations[0].description, [], recommendations);
    }

    // History is never sent to the search provider. For recommendation follow-ups
    // use the remembered film terms; when the user asks for a lookup, use their request.
    const subject = query.replace(/^(?:please\s+)?(?:look up|find|search(?: for)?|tell me about|explain)\s+/i,'')
      .replace(/^(?:the )?(?:story behind|plot of|cast of|director of)\s+/i,'')
      .replace(/[?.!]+$/,'').trim();
    const terms = asksAboutTitle ? [next.title, 'film'].join(' ')
      : followup ? query
      : wantsPicks && (next.language || next.genre || next.year)
        ? [next.language, next.genre, next.year, 'films'].filter(Boolean).join(' ')
        : requestLookup.test(message) || explicitGenre || reference ? subject + ' film' : '';
    if (!terms) return respond('Tell me a genre, language, or a movie you like, and I can give you some options.');
    const results = await lookup(terms);
    if (!results.length) return respond('I couldn’t find useful movie sources for that. Try a title, a different genre, or a shorter search.');
    return respond(results[0].title + ' — ' +
      (results[0].snippet || 'Open a source below to read more.'), results);
  });
  return route;
}
