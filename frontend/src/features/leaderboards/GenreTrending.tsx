import { useEffect, useState } from 'react';
import { movies } from '../../../../shared/sampleCatalog';

type Row = { filmId:string; title:string; uniqueMembers:number; externalSource:string | null };
type Result = { films:Row[]; genre:string; outsideRatings:boolean };
const options = [...new Set(movies.map(movie=>movie.genre))];

export default function GenreTrending() {
  const [genre,setGenre] = useState(options[0]);
  const [result,setResult] = useState<Result>();
  const [error,setError] = useState('');
  const [tick,setTick] = useState(0);
  useEffect(() => {
    const refresh=()=>setTick(v=>v+1);
    window.addEventListener('movie-time:leaderboard-updated',refresh);
    return ()=>window.removeEventListener('movie-time:leaderboard-updated',refresh);
  },[]);
  useEffect(() => {
    const abort=new AbortController();
    setResult(undefined);
    setError('');
    const origin=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'');
    fetch(origin+'/api/trending?genre='+encodeURIComponent(genre),{signal:abort.signal})
      .then(async response=>{
        if(!response.ok) throw Error('Could not load the trending board.');
        const value=await response.json() as Result;
        if(!abort.signal.aborted) setResult(value);
      })
      .catch(()=>{ if(!abort.signal.aborted) setError('Trending is temporarily unavailable.'); });
    return ()=>abort.abort();
  },[genre,tick]);
  return <section className="live-catalog" aria-label="Trending by genre">
    <h2>Trending by genre</h2>
    <p>Recent votes and explicit public room picks count more than older activity. Private chats aren’t used.</p>
    <label>Genre <select value={genre} onChange={event=>setGenre(event.target.value)}>
      {options.map(option=><option key={option}>{option}</option>)}
    </select></label>
    <div aria-live="polite">
      {error || (!result?'Loading trending films…':!result.films.length?'Not enough recent activity in this genre yet.':'')}
      {!!result?.films.length&&<ol>{result.films.map(row=><li key={row.filmId}>
        <strong>{row.title}</strong>{' · '}{row.uniqueMembers} {row.uniqueMembers===1?'member':'members'} interested
        {row.externalSource&&' · '+row.externalSource+' rating included'}
      </li>)}</ol>}
    </div>
    <small>{result?.outsideRatings?'External ratings from TMDB.':'No outside ratings are available for this view.'}</small>
  </section>;
}