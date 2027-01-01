import { readDeckList } from '../cards/decklist';
import { JOURNEY_POOL } from './pool';

/** The rivals of Chapter 1 in order, the boss last. Their lists hold only Scarlet & Violet cards and basic Energy. */
export interface Rival {
  id: string;
  name: string;
  /** What the deck is built around, as shown beside the name. */
  deck: string;
  boss?: boolean;
  /** The Trainer card whose art is the portrait. */
  portrait: string;
  cards: string[];
}

const rival = (
  id: string,
  name: string,
  deck: string,
  portrait: string,
  list: string,
  extra?: { boss: boolean },
): Rival => ({
  id,
  name,
  deck,
  portrait,
  ...extra,
  cards: readDeckList(list, JOURNEY_POOL).cards,
});

export const RIVALS: readonly Rival[] = [
  rival(
    'rival-youngster',
    'Youngster',
    'Oinkologne & Staraptor',
    'SVI-198',
    `
4 Lechonk SVI 155
3 Oinkologne SVI 157
4 Starly SVI 148
3 Staravia SVI 149
2 Staraptor SVI 150
3 Cyclizar SVI 164
3 Squawkabilly SVI 162
4 Youngster SVI 198
4 Nemona SVI 180
2 Jacq SVI 175
4 Nest Ball SVI 181
2 Poké Ball SVI 185
2 Ultra Ball SVI 196
2 Switch SVI 194
2 Potion SVI 188
16 Water Energy SVE 3`,
  ),
  rival(
    'rival-miriam',
    'Miriam',
    'Blissey & Florges',
    'SVI-179',
    `
3 Chansey SVI 144
3 Blissey SVI 145
4 Flabébé SVI 91
3 Floette SVI 92
3 Florges SVI 93
3 Fidough SVI 97
2 Dachsbun SVI 99
1 Dedenne SVI 94
3 Miriam SVI 179
4 Nemona SVI 180
2 Professor's Research SVI 189
2 Jacq SVI 175
3 Nest Ball SVI 181
3 Ultra Ball SVI 196
2 Rare Candy SVI 191
2 Potion SVI 188
2 Switch SVI 194
15 Psychic Energy SVE 5`,
  ),
  rival(
    'rival-arven',
    'Arven',
    'Mabosstiff & Toxicroak ex',
    'SVI-166',
    `
4 Maschiff SVI 135
3 Mabosstiff SVI 137
3 Croagunk SVI 130
2 Toxicroak ex SVI 131
2 Bombirdier SVI 138
2 Seviper SVI 128
1 Spiritomb SVI 129
4 Arven SVI 166
4 Professor's Research SVI 189
2 Judge SVI 176
4 Nest Ball SVI 181
4 Ultra Ball SVI 196
2 Defiance Band SVI 169
2 Exp. Share SVI 174
2 Switch SVI 194
2 Pokémon Catcher SVI 187
2 Energy Retrieval SVI 171
15 Darkness Energy SVE 7`,
  ),
  rival(
    'rival-katy',
    'Katy',
    'Spidops ex & Vivillon',
    'SVI-177',
    `
3 Tarountula SVI 17
2 Spidops ex SVI 19
4 Scatterbug SVI 8
3 Spewpa SVI 9
3 Vivillon SVI 10
3 Heracross SVI 2
2 Tropius SVI 7
2 Katy SVI 177
4 Nemona SVI 180
3 Youngster SVI 198
3 Jacq SVI 175
4 Nest Ball SVI 181
3 Ultra Ball SVI 196
2 Switch SVI 194
2 Potion SVI 188
1 Energy Retrieval SVI 171
16 Grass Energy SVE 1`,
  ),
  rival(
    'rival-nemona',
    'Nemona',
    'Miraidon ex & Pawmot',
    'SVI-180',
    `
3 Miraidon ex SVI 81
1 Miraidon SVI 80
3 Pawmi SVI 74
2 Pawmo SVI 75
2 Pawmot SVI 76
1 Pachirisu SVI 68
1 Rotom SVI 70
4 Nemona SVI 180
4 Professor's Research SVI 189
2 Arven SVI 166
4 Electric Generator SVI 170
4 Nest Ball SVI 181
4 Ultra Ball SVI 196
2 Rare Candy SVI 191
2 Switch SVI 194
1 Exp. Share SVI 174
2 Beach Court SVI 167
2 Energy Retrieval SVI 171
16 Lightning Energy SVE 4`,
    { boss: true },
  ),
];
