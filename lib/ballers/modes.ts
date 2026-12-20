// (friendly modes, 19 Dec) Which friendly modes reach the engine. Inside the Jar and Survival are the engine's own `mode`
// key (football-engine practice-modes.ts); Picking teams (`draft`) is the app's, its draft made before the freeze, and the
// engine plays it as a plain match. Kept apart from compute.ts so a reader can ask without loading the engine.
export type FriendlyMode='jar'|'survival'|'draft';
/** The engine's mode for an input: the Jar or Survival; nothing for a draft or no mode. */
export const engineMode=(m:FriendlyMode|undefined):'jar'|'survival'|undefined=>m==='jar'||m==='survival'?m:undefined;
