// Padvinker - hulpfuncties voor de koppeling met de Productgids (catalog.js).
// model.js mag catalog.js niet zelf importeren (puur en los te testen); daarom
// krijgt normalizeState/migrateGids dit object mee (app.js en sync.js).
//   itemOf(naam)    gidsartikel met die naam of alias ("patat" → Friet), of null
//   guessLike(naam) gidsartikel waar een eigen product zeker op lijkt (zelfde regel
//                   als de voorkeuze bij plakken: duidelijk de beste), of null
import { catalogMatch } from './catalog.js';
import { candidates } from './match.js';

export const GIDS = {
  itemOf: (name) => catalogMatch(name),
  guessLike(name) {
    const c = candidates(name);
    if (!c.length) return null;
    const strong = (c[0].score >= 110 || c[0].full) && (c.length === 1 || c[0].score > c[1].score);
    return strong ? c[0].item : null;
  },
};
