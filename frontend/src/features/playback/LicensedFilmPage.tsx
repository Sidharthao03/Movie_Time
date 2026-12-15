import { useState } from 'react';
import { embedUrl, licensedFilms, officialWatchUrl } from './licensedFilms';
import { LicensedFilmCredits } from './LicensedFilmCredits';

export default function LicensedFilmPage() {
  const [selected,setSelected]=useState(()=>licensedFilms.find(f=>f.id===new URLSearchParams(location.search).get('film'))||licensedFilms[0]);
  const [player,setPlayer]=useState<'direct'|'youtube'|null>(null);
  const [problem,setProblem]=useState('');
  const selectFilm=(film:typeof selected)=>{setSelected(film);setPlayer(null);setProblem('');};
  return (
    <main className="licensed-watch">
      <a href="/" className="licensed-back">← Movie Time</a>
      <p className="licensed-kicker">Movie Time · Open Cinema</p>
      <h1>Watch official films</h1>
      <p className="licensed-intro">Watch open films and official uploads, from animated shorts to full-length features. Movie Time does not host these videos.</p>
      <section className="licensed-screen" aria-label={selected.title}>
        {player==='direct'&&selected.direct?<video key={selected.id} src={selected.direct.url} controls playsInline preload="metadata"
          aria-label={selected.title+' direct player'} onError={()=>{setPlayer(null);setProblem('Direct playback is unavailable. Try the official YouTube player.');}}/>:
        player==='youtube'?<iframe key={selected.id} src={embedUrl(selected)} title={selected.title+' · official full film'}
          allow="encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen/>:
        <div><p>{selected.genre} · {selected.year} · {selected.format||'Short film'}</p>
          <h2>{selected.title}</h2><p>{selected.summary}</p>
          <button type="button" onClick={()=>{setProblem('');setPlayer(selected.direct?'direct':'youtube');}}>Load official player</button>
        </div>}
      </section>
      {problem&&<p className="licensed-intro" role="status">{problem}</p>}
      {selected.direct&&player!=='youtube'&&<button className="licensed-player-alternative" type="button" onClick={()=>{setProblem('');setPlayer('youtube');}}>Use YouTube player instead</button>}
      <p className="licensed-links"><a href={officialWatchUrl(selected)} target="_blank" rel="noreferrer">Open on YouTube</a>{' · '}
        <LicensedFilmCredits film={selected}/></p>
      <section className="licensed-shelf" aria-label="Choose an open film">
        {licensedFilms.map(film=>(
          <button type="button" key={film.id} aria-pressed={film.id===selected.id} onClick={()=>selectFilm(film)}>
            <strong>{film.title}</strong><span>{film.genre} · {film.year}</span>
          </button>
        ))}
      </section>
      <p className="licensed-intro">Some films and captions are only available through the creator’s YouTube player. Movie Time’s other catalog entries are listings, not streams.</p>
    </main>
  );
}