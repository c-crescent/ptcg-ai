import { parseDeckList } from '../cards/decklist';
import { isTrial } from '../ai/strategy/decks';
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

const aiProfiles = aiProfilesJson as unknown as AiProfilesFile;

function deckNameFromPath(filePath: string): string {
  const file = filePath.split('/').pop() ?? filePath;
  return file.replace(/\.txt$/i, '');
}

/**
 * Master importer: every `decks/*.txt` becomes an opponent, with an optional AI
 * override pulled from `ai-profiles.json` (matched by deck filename).
 */
export const OPPONENT_DECKS: OpponentDeck[] = Object.entries(deckFiles)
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
    return {
      id: name,
      name,
      deckList,
      cards: parseDeckList(deckList),
      ai,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name));

/** The decks without the ones that only try out a new bot for another deck: what tournaments and runs over all decks use. */
export const SETTLED_DECKS: OpponentDeck[] = OPPONENT_DECKS.filter((deck) => !isTrial(deck.name));
