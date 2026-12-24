import { applyAction, createInitialState } from '../../engine/actions';
import { CARD_DB } from '../../cards/data';
import type { GameState, PlayerId, PokemonInPlay } from '../../engine/types';
import { actionText, describeMove, gameDecks, inPlayOf, optionsFor, seating } from './gameReplay';
import type { TraceHead, TraceLine } from './digest';

/**
 * What a deck used every card on over a whole run, for a misplay review (.claude/skills/misplay-review): one line per
 * distinct use, so a rare silly one (N's PP Up on N's Zekrom) can be seen without reading every game. It judges nothing
 * and reads what changed on the board, not what the bot was asked, so it knows no rule of the bot's.
 */

/** One line: how often, where to look, and for Energy how often the Pokemon then attacked or used an Ability. */
interface Use {
  count: number;
  at: string[];
  used?: number;
}
type Section = Map<string, Use>;

const nameOf = (id: string) => CARD_DB[id]?.name ?? id;

/** The cards in `now` that weren't in `was`, by name, each as often as it was added. */
function added(was: string[], now: string[]): string[] {
  const left = was.map(nameOf);
  return now.map(nameOf).filter((card) => {
    const at = left.indexOf(card);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

const settled = (state: GameState) =>
  !state.pendingChoice && !state.pendingSearch && !state.pendingAttach && !state.pendingConfirm;

const withEnergy = (pokemon: PokemonInPlay | undefined) =>
  pokemon?.energyCards.length
    ? ` {${pokemon.energyCards.map((id) => nameOf(id).replace(/ Energy$/, '')).join('+')}}`
    : '';

export function cardUses(runs: { label: string; head: TraceHead; traces: TraceLine[] }[]): string {
  const sections: Record<string, Section> = {
    'Energy put on a Pokemon (what it already had), and how often that Pokemon attacked or used an Ability later':
      new Map(),
    'Trainers and Abilities, and what each use did': new Map(),
    'Discarded from the hand, and by what': new Map(),
    'Retreats, promotions and attacks': new Map(),
  };
  const [energy, effects, discards, moves] = Object.values(sections);
  const note = (section: Section, text: string, at: string): Use => {
    const use = section.get(text) ?? { count: 0, at: [] };
    use.count += 1;
    if (use.at.length < 3 && !use.at.includes(at)) use.at.push(at);
    section.set(text, use);
    return use;
  };
  let games = 0;

  for (const { label, head, traces } of runs) {
    for (const { i, moves: played } of traces) {
      games += 1;
      const me: PlayerId = seating(i).seat;
      const foe = seating(i).other;
      let state = createInitialState(head.seed + i, optionsFor(gameDecks(head.deck, head.opp, i)));
      // Energy given to a Pokemon that hasn't attacked or used an Ability since.
      let waiting: { id: string; use: Use }[] = [];
      const active = (pokemon: PokemonInPlay | null | undefined) => {
        for (const { use } of waiting.filter((w) => w.id === pokemon?.instanceId))
          use.used = (use.used ?? 0) + 1;
        waiting = waiting.filter((w) => w.id !== pokemon?.instanceId);
      };
      // The move whose effect is being played out, through its searches and choices.
      let open: { source: string; before: GameState; move: number; listed: boolean } | null = null;

      const finish = () => {
        if (!open) return;
        const { source, before, move, listed } = open;
        open = null;
        const at = `${label} ${i}:${move}`;
        const did: string[] = [];
        const was = inPlayOf(before, me);
        for (const pokemon of inPlayOf(state, me)) {
          const old = was.find((p) => p.instanceId === pokemon.instanceId);
          for (const card of added(old?.energyCards ?? [], pokemon.energyCards)) {
            const text = `${source}: ${card} -> ${pokemon.card.name}${withEnergy(old)}`;
            const use = note(energy, text, at);
            waiting.push({ id: pokemon.instanceId, use });
            did.push(`${card} onto ${pokemon.card.name}`);
          }
          if (old && old.damageCounters > pokemon.damageCounters)
            did.push(`healed ${old.card.name}`);
          if (!old && !before.players[me].hand.includes(pokemon.card.id))
            did.push(`benched ${pokemon.card.name}`);
        }
        const mine = state.players[me];
        const had = before.players[me];
        // (Not Trainers played: `source` itself goes to the discard pile too.)
        const gone = added(had.discard, mine.discard);
        const own = gone.indexOf(source);
        if (own >= 0) gone.splice(own, 1);
        // Nor what left play: a Knocked Out Pokemon, its Energy, the Energy an attack discards.
        const cardsOf = (state: GameState) =>
          inPlayOf(state, me).flatMap((p) => [p.card.id, ...p.energyCards, ...p.tools]);
        for (const card of added(cardsOf(state), cardsOf(before))) {
          const lost = gone.indexOf(card);
          if (lost >= 0) gone.splice(lost, 1);
        }
        for (const card of gone.filter((c) => had.hand.map(nameOf).includes(c)))
          note(discards, `${card}, by ${source}`, at);
        if (listed) {
          const drew = added(had.hand, mine.hand);
          if (drew.length > 2) did.push(`${drew.length} new cards in hand`);
          else for (const card of drew) did.push(`took ${card}`);
          if (had.active && mine.active && had.active.instanceId !== mine.active.instanceId)
            did.push(`${had.active.card.name} -> ${mine.active.card.name} Active`);
          const theirs = before.players[foe].active;
          const front = state.players[foe].active;
          if (theirs && front && theirs.instanceId !== front.instanceId)
            did.push(`their ${front.card.name} Active`);
          for (const target of inPlayOf(state, foe)) {
            const old = inPlayOf(before, foe).find((p) => p.instanceId === target.instanceId);
            if (old && target.damageCounters > old.damageCounters)
              did.push(
                `${(target.damageCounters - old.damageCounters) * 10} on their ${target.card.name}`,
              );
          }
          if (state.players[foe].hand.length !== before.players[foe].hand.length)
            did.push('changed their hand');
          if (state.stadium !== before.stadium) did.push('Stadium in play');
          for (const text of did.length ? new Set(did) : ['(no change seen: check it)'])
            note(effects, `${source}: ${text}`, at);
        }
      };

      for (const [m, action] of played.entries()) {
        const mine = action.player === me && state.phase !== 'setup';
        const desc = describeMove(state, action);
        const at = `${label} ${i}:${m}`;
        const side = state.players[me];
        const slot = (t: 'active' | number) => (t === 'active' ? side.active : side.bench[t]);
        if (settled(state)) {
          finish();
          if (mine) {
            const start = (source: string, listed: boolean) => {
              open = { source, before: state, move: m, listed };
            };
            if (action.type === 'AttachEnergy') start('hand', false);
            else if (action.type === 'AttachTool')
              note(effects, `${desc.card}: onto ${desc.to}`, at);
            else if (action.type === 'UseTrainer') start(desc.card!, true);
            else if (action.type === 'UseAbilityFromHand') start(desc.card!, true);
            else if (action.type === 'UseStadium') start(`${nameOf(state.stadium!)} (used)`, true);
            else if (action.type === 'PlayBasicToBench' || action.type === 'Evolve')
              start(desc.card!, false);
            else if (action.type === 'UseAbility') {
              const pokemon = slot(action.target);
              active(pokemon);
              start(pokemon?.card.abilities?.[action.abilityIndex]?.name ?? 'Ability', true);
            } else if (action.type === 'Retreat')
              note(
                moves,
                `retreat ${side.active?.card.name}${withEnergy(side.active ?? undefined)} -> ${desc.to}`,
                at,
              );
            else if (action.type === 'Promote') note(moves, `promote ${desc.to}`, at);
            else if (action.type === 'Attack') {
              active(
                action.benchSource === undefined ? side.active : side.bench[action.benchSource],
              );
              note(moves, `attack ${desc.attack} on ${state.players[foe].active?.card.name}`, at);
              start(desc.attack!, false);
            }
          }
        } else if (
          mine &&
          action.type === 'ResolveConfirm' &&
          action.yes &&
          !state.pendingConfirm?.attack
        )
          // An Ability used as its Pokemon was played (Last-Ditch Catch).
          open = { source: state.pendingConfirm!.source, before: state, move: m, listed: true };
        const next = applyAction(state, action);
        if (next === state)
          throw new Error(
            `${at} (${actionText(state, action)}) is rejected: the engine has changed`,
          );
        state = next;
        // (Measured as soon as it is over: the opponent's reply is not part of it.)
        if (open && settled(state)) finish();
      }
    }
  }

  const out = [`# Card uses: ${runs[0].head.deck}, ${games} games`, ''];
  for (const [title, section] of Object.entries(sections)) {
    out.push(`## ${title}`, '', '| Times | What | Game:move |', '|---|---|---|');
    // By source, then the most common first: the rare uses end each block.
    const rows = [...section].map(([text, use]) => ({
      text,
      use,
      group: text.split(/: |, by /)[0],
    }));
    const total = new Map<string, number>();
    for (const { group, use } of rows) total.set(group, (total.get(group) ?? 0) + use.count);
    rows.sort(
      (a, b) =>
        total.get(b.group)! - total.get(a.group)! ||
        a.group.localeCompare(b.group) ||
        b.use.count - a.use.count,
    );
    for (const { text, use } of rows) {
      const later = section === energy ? ` (used later: ${use.used ?? 0})` : '';
      out.push(`| ${use.count} | ${text}${later} | ${use.at.join(', ')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}
