export type PlaybackState = {
  filmId: string;
  seconds: number;
  playing: boolean;
  serverTimeMs: number;
  revision: number;
};

type LocalPlayerState = { filmId: string | null; seconds: number; playing: boolean };
type Correction =
  | { type: 'none' }
  | { type: 'load'; filmId: string; seconds: number; playing: boolean }
  | { type: 'seek'; seconds: number; playing: boolean }
  | { type: 'play-state'; playing: boolean };

const finiteSeconds = (seconds: number) => Number.isFinite(seconds) ? Math.max(0,seconds) : 0;

export function projectPlayback(state: PlaybackState, serverNowMs: number, durationSeconds?: number) {
  const elapsed = state.playing && Number.isFinite(serverNowMs) && Number.isFinite(state.serverTimeMs)
    ? Math.max(0,(serverNowMs-state.serverTimeMs)/1000) : 0;
  const position = finiteSeconds(state.seconds)+elapsed;
  return typeof durationSeconds==='number' && Number.isFinite(durationSeconds)
    ? Math.min(finiteSeconds(durationSeconds),position) : position;
}

export function correctionFor(
  local: LocalPlayerState,
  snapshot: PlaybackState,
  serverNowMs: number,
  durationSeconds?: number,
): Correction {
  const seconds=projectPlayback(snapshot,serverNowMs,durationSeconds);
  const playing=snapshot.playing && !(typeof durationSeconds==='number' && Number.isFinite(durationSeconds) && seconds>=durationSeconds);
  if (local.filmId!==snapshot.filmId) return {type:'load',filmId:snapshot.filmId,seconds,playing};
  const tolerance=playing?1.25:0.35;
  if (!Number.isFinite(local.seconds)||Math.abs(local.seconds-seconds)>tolerance) return {type:'seek',seconds,playing};
  if (local.playing!==playing) return {type:'play-state',playing};
  return {type:'none'};
}

export function chooseLatest(current: PlaybackState | null, candidate: PlaybackState) {
  return !current || candidate.revision>current.revision ? candidate : current;
}