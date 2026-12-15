import { Router } from 'express';
import { homeFilms } from '../integrations/homeFilms';
import { getListings } from '../integrations/freeFilms';
import { z } from 'zod';
import { browseCatalog, CatalogUnavailable, catalogQuery, movieWatchProviders } from '../integrations/tmdbCatalog';

const providerQuery = z.object({
  region: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
});
const tmdbMovieId = z.coerce.number().int().positive().max(2_147_483_647);

function unavailable(error: unknown) {
  return { error: error instanceof CatalogUnavailable
    ? error.message : 'The live catalog is temporarily unavailable.' };
}

// Mount at /api/catalog. This route never shares or returns the server's TMDB credential.
export function createCatalogRouter(send = fetch) {
  const catalog = Router();
  catalog.get('/home',async (_req,res)=>{
    try {return res.json(await homeFilms());}
    catch {return res.status(503).json({error:'Movie directory unavailable'});}
  });
  catalog.get('/listings',async(req,res)=>{
    const input=z.object({
      region:z.enum(['IN','US','GB','CA','AU']).default('IN'),
      genre:z.enum(['act','ani','cmy','drm','fml','fnt','hrr','rma','scf','trl','doc']).default('act'),
      q:z.string().trim().max(140).default('')
    }).safeParse(req.query);
    if(!input.success)return res.status(400).json({error:'Check search and country.'});
    const {region,q,genre}=input.data;
    try{return res.json({films:await getListings(region,q,genre)});}
    catch{return res.status(503).json({error:'Free listings are temporarily unavailable.'});}
  });

  catalog.get('/movies', async (req, res) => {
    const query = catalogQuery.safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Check your catalog filters.' });
    try {
      return res.json(await browseCatalog(query.data, send));
    } catch (error) {
      return res.status(503).json(unavailable(error));
    }
  });

  catalog.get('/movies/:id/providers', async (req, res) => {
    const id = tmdbMovieId.safeParse(req.params.id);
    const query = providerQuery.safeParse(req.query);
    if (!id.success || !query.success) {
      return res.status(400).json({ error: 'Choose a valid film and country.' });
    }
    try {
      return res.json(await movieWatchProviders(id.data, query.data.region, send));
    } catch (error) {
      return res.status(503).json(unavailable(error));
    }
  });

  return catalog;
}
