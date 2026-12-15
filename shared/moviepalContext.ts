export type MoviePalTurn = { role: 'user' | 'assistant'; content: string };
const genreRules = [
  ['sci-fi', /\b(?:sci[ -]?fi|science fiction)\b/i], ['horror', /\b(?:horror|scary|creepy|spooky)\b/i],
  ['comedy', /\b(?:comedy|comedies|funny|lighthearted)\b/i], ['romance', /\b(?:romance|romantic|romcom|date night)\b/i],
  ['action', /\baction\b/i], ['thriller', /\b(?:thrillers?|tense|twisty)\b/i], ['drama', /\bdrama\b/i],
  ['anime', /\banime\b/i], ['animation', /\b(?:animation|animated)\b/i],
  ['documentary', /\b(?:documentary|documentaries)\b/i], ['mystery', /\bmystery\b/i],
] as const;
const languageRules = [
  ['Hindi', /\b(?:hindi|bollywood)\b/i], ['Bengali', /\b(?:bengali|bangla)\b/i],
  ['Japanese', /\bjapanese\b/i], ['Korean', /\bkorean\b/i], ['English', /\benglish\b/i],
  ['Tamil', /\btamil\b/i], ['Telugu', /\btelugu\b/i], ['Malayalam', /\bmalayalam\b/i],
  ['Spanish', /\bspanish\b/i], ['French', /\bfrench\b/i], ['Odia', /\bodia\b/i],
] as const;
type Genre = typeof genreRules[number][0];
type Language = typeof languageRules[number][0];
export type MoviePalMemory = { genre?: Genre; language?: Language; title?: string; year?: number };
const reset = /\b(?:forget my preferences|reset my preferences|start over|new topic)\b/i;
const shortFollowup = /^(?:(?:okay|ok|nice|thanks)[, ]+)?(?:more|(?:show|give) me more|more (?:like that|like this|options|movies|picks)|(?:anything|something) else|other (?:options|movies|picks)|another(?: one)?|same genre|what about that(?: movie)?|tell me more(?: about it)?)(?:[.?! ]*)$/i;
function positiveMatch<T extends string>(text: string, rules: readonly (readonly [T, RegExp])[]): T | undefined {
  let found: { value: T; at: number } | undefined;
  for (const [value,pattern] of rules) {
    const match = pattern.exec(text);
    if (!match || /\b(?:no|not|except|avoid|without)\s*$/i.test(text.slice(Math.max(0,match.index-12),match.index))) continue;
    if (!found || match.index > found.at) found={value,at:match.index};
  }
  return found?.value;
}
function escaped(label: string) { return label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function update(memory: MoviePalMemory, text: string, titles: readonly string[]) {
  if (reset.test(text)) return {};
  const next={...memory};
  const genre=positiveMatch(text,genreRules), language=positiveMatch(text,languageRules);
  if (next.genre && new RegExp('\\b(?:no|not|except|avoid|without)\\s+'+escaped(next.genre)+'\\b','i').test(text)) delete next.genre;
  if (next.language && new RegExp('\\b(?:no|not|except|avoid|without)\\s+'+escaped(next.language)+'\\b','i').test(text)) delete next.language;
  if (genre) next.genre=genre;
  if (language) next.language=language;
  const known=titles.filter((title)=>title.length>=3 && title.length<=120)
    .filter((title)=>new RegExp('(?:^|[^\\p{L}\\p{N}])'+escaped(title)+'(?:$|[^\\p{L}\\p{N}])','iu').test(text))
    .sort((a,b)=>b.length-a.length)[0];
  if (known) next.title=known;
  const year=text.match(/\b(?:from|released in|year)\s+((?:19|20)\d{2})\b/i);
  if (year) next.year=Number(year[1]);
  return next;
}
// Compute memory locally over the saved thread; the client can send the compact object rather than the full conversation.
export function rememberMoviePal(history: readonly MoviePalTurn[], titles: readonly string[], initial: MoviePalMemory = {}) {
  let memory={...initial};
  for (const turn of history.slice(-500)) {
    if (turn.role==='user') memory=update(memory,turn.content.slice(0,1600),titles);
  }
  return memory;
}
export function resolveMoviePalPrompt(message: string, memory: MoviePalMemory, titles: readonly string[]) {
  const clean=message.trim();
  const next=update(memory,clean,titles);
  if (reset.test(clean)) return { memory:next, lookup:'', followup:false };
  if (!shortFollowup.test(clean)) return { memory:next, lookup:clean, followup:false };
  const askingAboutTitle=/\b(?:about|that movie)\b/i.test(clean);
  const terms=askingAboutTitle && next.title ? [next.title,'film'] : [next.language,next.genre,next.year,'films'];
  const hasContext=Boolean(next.language||next.genre||next.year||(askingAboutTitle&&next.title));
  return { memory:next, lookup:hasContext?terms.filter(Boolean).join(' '):clean, followup:hasContext };
}
