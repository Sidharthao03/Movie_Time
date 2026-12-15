import type {LicensedFilm} from './licensedFilms';
export function LicensedFilmCredits({film}:{film:LicensedFilm}){
  return <>
    <a href={film.projectUrl} target="_blank" rel="noreferrer">{film.direct?.credit||film.credit||'Blender Foundation'} credits</a>
    {film.direct&&<> · <a href={film.direct.licenseUrl} target="_blank" rel="noreferrer">{film.direct.license}</a> · <a href={film.direct.sourceUrl} target="_blank" rel="noreferrer">Wikimedia source (480p transcode)</a></>}
  </>;
}