import { movies as catalog } from '../../../../shared/sampleCatalog';
export type { Movie } from '../../../../shared/sampleCatalog';

export const movies = catalog.map(movie=>({...movie,image:movie.id<=20?'/cinema/poster-'+movie.id+'.jpg':movie.image}));
