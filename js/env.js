// Padvinker - omgeving: de echte app of de testsite.
//
// De testsite (https://erwinwester-67.github.io/padvinker-test/) staat op hetzelfde
// domein als de echte app. Een browser deelt opslag per domein, dus zonder eigen
// namen zouden test en echt dezelfde lijst, login en instellingen gebruiken.
// Daarom krijgt de test eigen namen voor alles wat op het apparaat wordt bewaard:
// - KEY:     voorvoegsel voor localStorage/sessionStorage ('padvinker.' of 'padvinker-test.');
// - DB_NAME: naam van de IndexedDB ('padvinker' of 'padvinker-test').
// Op de echte site is IS_TEST false en verandert er niets; dezelfde code kan dus
// zonder aanpassen van de test-branch naar main.
// (typeof location: onder Node, in de tests, bestaat location niet.)

export const IS_TEST = typeof location !== 'undefined' && location.pathname.includes('/padvinker-test/');
export const KEY = IS_TEST ? 'padvinker-test.' : 'padvinker.';
export const DB_NAME = IS_TEST ? 'padvinker-test' : 'padvinker';
