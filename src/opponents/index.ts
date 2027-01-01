import { BOT_CARDS } from '../cards/data';
import { readDeckList } from '../cards/decklist';
import { ASC_TRIALS } from '../ai/pilot/ascNets';
import { isTrial } from '../ai/strategy/decks';
import type { CardDef } from '../engine/types';
import aiProfilesJson from './ai-profiles.json';

/**
 * Placeholder shape for per-opponent AI tuning.
 * The concrete parameters will be defined later; for now a deck with no entry
 * (or an empty entry) simply uses the standard AI.
 */
export interface OpponentAiConfig {
  profile?: string;
  instructions?: string[];
  params?: Record<string, unknown>;
}

interface OpponentAiOverride extends OpponentAiConfig {
  deckName: string;
}

interface AiProfilesFile {
  version?: number;
  decks?: OpponentAiOverride[];
}

export interface OpponentDeck {
  /** Deck name (currently derived from the .txt filename). */
  id: string;
  name: string;
  /** Raw standard deck-list text. */
  deckList: string;
  /** Parsed card ids. */
  cards: string[];
  /** AI configuration (standard AI when no override is present). */
  ai: OpponentAiConfig;
}

const STANDARD_AI: OpponentAiConfig = { profile: 'standard', params: {} };

const deckFiles = import.meta.glob('./decks/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

/** The ASC format's decks: lists of Regional Orlando 2026, chosen by the owner. */
const ascDeckFiles = import.meta.glob('./decks/asc/*.txt', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>;

const aiProfiles = aiProfilesJson as unknown as AiProfilesFile;

function deckNameFromPath(filePath: string): string {
  const file = filePath.split('/').pop() ?? filePath;
  return file.replace(/\.txt$/i, '');
}

/**
 * Master importer: every file becomes an opponent, with an optional AI override pulled from `ai-profiles.json` (matched by
 * deck filename). `cards`: the cards a list may name (the main game's own when left out).
 */
const importDecks = (files: Record<string, string>, cards?: CardDef[]): OpponentDeck[] =>
  Object.entries(files)
    .map(([filePath, deckList]) => {
      const name = deckNameFromPath(filePath);
      const override = aiProfiles.decks?.find((entry) => entry.deckName === name);
      const ai: OpponentAiConfig = override
        ? {
            profile: override.profile ?? STANDARD_AI.profile,
            instructions: override.instructions ?? STANDARD_AI.instructions,
            params: { ...STANDARD_AI.params, ...override.params },
          }
        : STANDARD_AI;
      return { id: name, name, deckList, cards: readDeckList(deckList, cards).cards, ai };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

/** The bot decks of the Delta Reign format. */
export const OPPONENT_DECKS: OpponentDeck[] = importDecks(deckFiles);

/** The ASC format's ten decks. */
export const SETTLED_ASC_DECKS: OpponentDeck[] = importDecks(ascDeckFiles, BOT_CARDS);

/**
 * The bot decks of the ASC format: the ten, and the copies that try out a pilot (pilot/ascNets.ts). No name may also be a
 * Delta Reign deck's: a deck's name finds its plan and its format.
 */
export const ASC_DECKS: OpponentDeck[] = [
  ...SETTLED_ASC_DECKS,
  ...Object.entries(ASC_TRIALS).flatMap(([name, of]) =>
    SETTLED_ASC_DECKS.filter((deck) => deck.name === of).map((deck) => ({ ...deck, id: name, name })),
  ),
].sort((a, b) => a.name.localeCompare(b.name));

/** The bot deck of this name, in either format. */
export const botDeck = (name: string): OpponentDeck | undefined =>
  [...OPPONENT_DECKS, ...ASC_DECKS].find((deck) => deck.name === name);

/** The decks without the ones that only try out a new bot for another deck: what tournaments and runs over all decks use. */
export const SETTLED_DECKS: OpponentDeck[] = OPPONENT_DECKS.filter((deck) => !isTrial(deck.name));
