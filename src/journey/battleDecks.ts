import { readDeckList } from '../cards/decklist';
import { JOURNEY_POOL } from './pool';

/**
 * The ex Battle Decks a Journey starts with, as they were sold (Bulbapedia, "ex Battle Decks—Ampharos & Lucario (TCG)";
 * the Lucario ex list also checked against pokewiki.de).
 */

const TRAINERS = `
4 Nemona SVI 180
4 Youngster SVI 198
1 Jacq SVI 175
2 Energy Retrieval SVI 171
2 Nest Ball SVI 181
2 Potion SVI 188
2 Switch SVI 194
2 Ultra Ball SVI 196
1 Pokégear 3.0 SVI 186`;

const LUCARIO = `
1 Lucario ex SVP 17
3 Riolu SVI 112
2 Oinkologne SVI 157
2 Lechonk SVI 155
1 Annihilape SVI 109
2 Primeape SVI 108
3 Mankey SVI 107
1 Medicham SVI 111
2 Meditite SVI 110
1 Koraidon SVI 124
3 Squawkabilly SVI 162
1 Cyclizar SVI 164
${TRAINERS}
18 Fighting Energy SVE 6`;

const AMPHAROS = `
1 Ampharos ex SVP 16
2 Flaaffy SVP 15
3 Mareep SVI 66
3 Kilowattrel SVI 79
3 Wattrel SVI 77
1 Staraptor SVI 150
2 Staravia SVI 149
3 Starly SVI 148
1 Miraidon SVI 80
2 Rotom SVI 69
1 Flamigo SVI 165
${TRAINERS}
18 Lightning Energy SVE 4`;

const deck = (id: string, name: string, list: string) => ({
  id,
  name,
  cards: readDeckList(list, JOURNEY_POOL).cards,
});

export const BATTLE_DECKS = [
  deck('battle-lucario', 'Lucario ex Battle Deck', LUCARIO),
  deck('battle-ampharos', 'Ampharos ex Battle Deck', AMPHAROS),
];
