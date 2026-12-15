import { WatchButton } from '../cinema/Watch';
import { useEffect, useState } from 'react';
import {
  browseMovies, whereToWatch,
  type Availability, type CatalogFilm, type CatalogResults, type CatalogSort,
} from './catalogApi';
import './catalog.css';

const genres = [
  ['', 'All genres'], ['28', 'Action'], ['12', 'Adventure'], ['16', 'Animation'],
  ['35', 'Comedy'], ['80', 'Crime'], ['99', 'Documentary'], ['18', 'Drama'],
  ['10751', 'Family'], ['14', 'Fantasy'], ['36', 'History'], ['27', 'Horror'],
  ['10402', 'Music'], ['9648', 'Mystery'], ['10749', 'Romance'],
  ['878', 'Science fiction'], ['53', 'Thriller'], ['10752', 'War'], ['37', 'Western'],
] as const;

const providerGroups = [
  ['subscription', 'Subscription'], ['free', 'Free'], ['ads', 'With ads'],
  ['rent', 'Rent'], ['buy', 'Buy'],
] as const;

function WhereToWatch({ film }: { film: CatalogFilm }) {
  const [country, setCountry] = useState('IN');
  const [region, setRegion] = useState('IN');
  const [data, setData] = useState<Availability | null>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    setData(undefined);
    setError('');
    whereToWatch(film.tmdbId, region, abort.signal)
      .then(result => { if (!abort.signal.aborted) setData(result); })
      .catch(() => { if (!abort.signal.aborted) setError('Provider lookup is unavailable right now.'); });
    return () => abort.abort();
  }, [film.tmdbId, region, retry]);

  return <div className="live-catalog-providers">
    <form onSubmit={event => {
      event.preventDefault();
      const code = country.trim().toUpperCase();
      if (code === region) setRetry(value => value + 1);
      else setRegion(code);
    }}>
      <label>Country code <input value={country} onChange={event => setCountry(event.target.value)}
        required maxLength={2} pattern="[A-Za-z]{2}" title="Two-letter country code, such as IN or US" /></label>
      <button type="submit">Check providers</button>
    </form>
    <div aria-live="polite">
      {error ? <p>{error}</p> : !data ? <p>Checking providers in {region}…</p> : <>
        {!data.providers || !Object.values(data.providers).some(list => list.length)
          ? <p>No providers listed for {data.country}.</p>
          : <ul>{providerGroups.map(([key, label]) => data.providers?.[key].length
            ? <li key={key}><strong>{label}:</strong> {data.providers[key].map(item => item.provider_name).join(', ')}</li>
            : null)}</ul>}
        {data.watchPage && <p><a href={data.watchPage} target="_blank" rel="noreferrer">Open official viewing options ↗</a></p>}
        <small>Availability: {data.attribution}. Not all titles can play on Movie Time.</small>
      </>}
    </div>
  </div>;
}

export default function LiveCatalog() {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [anime, setAnime] = useState(false);
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState<CatalogSort>('popularity.desc');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<CatalogResults>();
  const [error, setError] = useState('');
  const [watchFor, setWatchFor] = useState<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    setResult(undefined);
    setError('');
    setWatchFor(null);
    browseMovies(query, anime, page, genre, sort, abort.signal)
      .then(data => { if (!abort.signal.aborted) setResult(data); })
      .catch(err => { if (!abort.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load titles.'); });
    return () => abort.abort();
  }, [query, anime, page, genre, sort, retry]);

  return <section className="live-catalog" aria-labelledby="live-catalog-title">
    <h2 id="live-catalog-title">Live movie catalog</h2>
    <p>Discover movies or anime films and check where to watch them. For films you can play here, visit <a href="/watch-online">Open Cinema</a>.</p>
    <form className="live-catalog-filters" onSubmit={event => {
      event.preventDefault(); setQuery(draft.trim()); setPage(1);
    }}>
      <label>Movie title <input type="search" value={draft} maxLength={100} onChange={event => setDraft(event.target.value)} /></label>
      <button type="submit">Search</button>
      {query && <button type="button" onClick={() => { setDraft(''); setQuery(''); setPage(1); }}>Clear search</button>}
      <label>Genre <select value={genre} onChange={event => { setGenre(event.target.value); setPage(1); }}>
        {genres.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Sort <select value={sort} disabled={Boolean(query)} onChange={event => {
        setSort(event.target.value as CatalogSort); setPage(1);
      }}>
        <option value="popularity.desc">Popular</option>
        <option value="primary_release_date.desc">Newest</option>
        <option value="vote_average.desc">Top rated on TMDB</option>
      </select></label>
      <label><input type="checkbox" checked={anime} onChange={event => { setAnime(event.target.checked); setPage(1); }} /> Anime films only</label>
    </form>
    <div role="status">
      {error || (result ? (result.films.length ? '' : result.hasMore
        ? 'No matching films on this page. Try the next page.' : 'No matching films. Try changing your search or filters.') : 'Loading films…')}
    </div>
    {error && <button type="button" onClick={() => setRetry(value => value + 1)}>Try again</button>}
    {!!result?.films.length && <ul className="live-catalog-grid">
      {result.films.map(film => <li key={film.sourceId} className="live-catalog-film">
        <div className="live-catalog-poster">
          {film.poster && <img src={film.poster} alt="" loading="lazy" decoding="async" />}
        </div>
        <div className="live-catalog-info">
          <h3>{film.title}</h3>
          <p>{[film.year, film.anime ? 'Anime' : null,
            film.rating && film.ratingCount ? 'TMDB ' + film.rating.toFixed(1) + '/10' : null].filter(Boolean).join(' · ')}</p>
          {film.description && <details><summary>About this film</summary><p>{film.description}</p></details>}
          {film.year&&<WatchButton movie={{title:film.title,year:film.year}}/>}<button type="button" aria-expanded={watchFor === film.sourceId}
            onClick={() => setWatchFor(current => current === film.sourceId ? null : film.sourceId)}>
            {watchFor === film.sourceId ? 'Hide viewing options' : 'Where to watch'}
          </button>
          {watchFor === film.sourceId && <WhereToWatch film={film} />}
        </div>
      </li>)}
    </ul>}
    {result && (page > 1 || result.hasMore) && <nav aria-label="Live catalog pages" className="live-catalog-pagination">
      <button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
      <span>Page {result.page}</span>
      <button type="button" disabled={!result.hasMore} onClick={() => setPage(value => value + 1)}>Next</button>
    </nav>}
    <small>Movie metadata from <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a>. This product is not endorsed or certified by TMDB.</small>
  </section>;
}