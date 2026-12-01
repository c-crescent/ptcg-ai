import type { GeneralStrategy } from './types';

/** The game counts as late once either player has this many Prize cards left, or fewer. */
export const LATE_GAME_PRIZES = 3;

/** A Pokemon in `swapWhenDamaged` counts as damaged at this share of its HP left, or less. */
export const DAMAGED_SHARE = 0.5;

/** The order of play and the preferences every deck follows. Filled in as the instructions are given. */
export const GENERAL_STRATEGY: GeneralStrategy = {
  sequence: [],
  priorities: {},
  attach: [],
  uses: [],
  // What each Trainer in the opponent decks does, from its text.
  purposes: {
    Dawn: ['search'],
    Hilda: ['search', 'energy'],
    "Boss's Orders": ['gust'],
    'Buddy-Buddy Poffin': ['search'],
    'Poké Pad': ['search'],
    'Rare Candy': ['search'],
    'Wondrous Patch': ['energy'],
    'Sacred Ash': ['recovery'],
    'Night Stretcher': ['recovery'],
    'Special Red Card': ['disruption'],
    Crispin: ['energy', 'search'],
    Cyrano: ['search'],
    "Ciphermaniac's Codebreaking": ['search'],
    Judge: ['shuffleDraw', 'disruption'],
    'Ultra Ball': ['search'],
    'Energy Switch': ['energy'],
    'Unfair Stamp': ['shuffleDraw', 'disruption'],
    "Lillie's Determination": ['shuffleDraw'],
    "Rosa's Encouragement": ['energy'],
    'Crushing Hammer': ['disruption'],
    "Lana's Aid": ['recovery'],
    "Team Rocket's Petrel": ['search'],
    Briar: ['boost'],
    'Bug Catching Set': ['search'],
    'Energy Retrieval': ['recovery'],
    "Brock's Scouting": ['search'],
    Kieran: ['switch', 'boost'],
    'Pokégear 3.0': ['search'],
    'Energy Recycler': ['recovery'],
    Switch: ['switch'],
    'Precious Trolley': ['search'],
    'Jumbo Ice Cream': ['heal'],
    "Wally's Compassion": ['heal'],
    "AZ's Tranquility": ['switch', 'heal'],
    'Fighting Gong': ['search'],
    'Premium Power Pro': ['boost'],
    'Secret Box': ['search'],
    'Adventure Lantern': ['search', 'energy'],
    Blowtorch: ['disruption'],
    "Black Belt's Training": ['boost'],
    "N's PP Up": ['energy'],
    Surfer: ['switch', 'draw'],
  },
};
