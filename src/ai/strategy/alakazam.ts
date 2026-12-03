import type { DeckStrategy } from './types';

/**
 * Alakazam Dudunsparce, from the bootstrap Q&A (see docs/ai/alakazam-dudunsparce.md, which also lists the rules the
 * schema cannot express yet: the hand-size KO model above all).
 */
export const alakazam: DeckStrategy = {
  deck: 'Alakazam Dudunsparce',
  plan:
    'Bench Abra (Telepathic Psychic Energy fetches more) and Dunsparce, evolve with Psychic Draw or Rare Candy, ' +
    'and hold a big hand for Powerful Hand. Dudunsparce draws and clears itself away.',
  opening: ['Buddy-Buddy Poffin', 'Dawn', 'Poké Pad'],
  priorities: {
    setupActive: [
      {
        card: 'Dunsparce',
        note: 'Evolves and Run Away Draw clears it off the Active without a retreat',
      },
      { card: 'Abra' },
    ],
  },
  board: [
    { card: 'Alakazam' },
    { card: 'Dudunsparce' },
    { card: 'Alakazam', note: 'the second Abra line' },
    { card: 'Dudunsparce', note: 'the second Dunsparce' },
    { card: 'Genesect', note: 'always early, with a Tool for ACE Nullifier' },
    { card: 'Alakazam', note: 'more Abra: Dudunsparce frees Bench space' },
  ],
  attackers: { main: ['Alakazam'], secondary: ["Lillie's Clefairy ex"] },
  // Hoard the hand for Powerful Hand: play only what setup or the Knock Out needs (see handAttack.ts).
  handAttack: { pokemon: 'Alakazam', attack: 'Powerful Hand', perCard: 20 },
  uses: [
    {
      card: 'Special Red Card',
      use: 'only',
      // (3 Prizes or fewer is the card's own condition.) Into a hand of 4 or more: below that, 3 new cards are no
      // loss to them, and the Red Card is 20 damage kept in hand.
      when: {
        all: [
          { prizesLeft: { max: 3 }, of: 'opponent' },
          { handSize: { min: 4 }, of: 'opponent' },
        ],
      },
      note: 'Late-game disruption: the opponent trades their hand for 3 cards',
    },
    {
      card: 'Dudunsparce',
      use: 'only',
      when: { any: [{ settingUp: true }, { handShortOfKnockOut: true }] },
      note: 'Run Away Draw only when the hand is short of the Knock Out, or pieces are missing in setup',
    },
  ],
  benchOnly: [
    {
      card: 'Fezandipiti ex',
      when: { knockedOutLastTurn: true },
      note: 'draw only, never attacks',
    },
  ],
  attach: [
    { card: 'Telepathic Psychic Energy', to: 'Abra', note: 'Turn 1: fetches 2 more Abra' },
    { card: 'Mist Energy', to: 'Alakazam' },
    { card: 'Enriching Energy', to: 'Dunsparce', note: 'Draw 4; Run Away Draw shuffles it back' },
    { card: 'Enriching Energy', to: 'Dudunsparce' },
    { card: "Lillie's Pearl", to: "Lillie's Clefairy ex" },
    { card: "Lillie's Pearl", to: 'Genesect', note: 'Any Tool turns on ACE Nullifier' },
    { card: 'Handheld Fan', to: 'Genesect' },
  ],
  attacks: [
    { pokemon: 'Dudunsparce', attack: 'Land Crush', use: 'never', note: 'A draw engine only' },
    { pokemon: 'Fezandipiti ex', attack: 'Cruel Arrow', use: 'never' },
  ],
};
