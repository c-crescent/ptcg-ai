// Browser smoke test: starts the dev server, then plays the first turns of a game between two of the
// opponent decks in headless Chromium, once normally and once with the bot worker's script blocked
// (the bot must then carry on from the main thread). The player's side is driven through the dev hook
// (window.__ptcg) with the bot's own choices, so clicking and dragging are not tested there. Last, one prompt is
// answered with real clicks and animations on (Energy Switch), and the page is reloaded in the middle of a battle and of a
// tournament game, which are then resumed.
//
// Run: npm run smoke        (first time on a machine: npx playwright install chromium)
// Screenshots go to .smoke/
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const OUT_DIR = path.join(process.cwd(), '.smoke');
const LAST_TURN = 8;
const FALLBACK_MESSAGE = 'The bot worker failed';

async function play(browser, url, { name, blockWorker }) {
  // The service worker is blocked so that every request goes through Playwright.
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    serviceWorkers: 'block',
  });
  const pageErrors = [];
  const consoleErrors = [];
  let blocked = 0;
  try {
    if (blockWorker) {
      await context.route(/bot\.worker.*worker_file/, (route) => {
        blocked += 1;
        return route.abort();
      });
    }
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      // Failed downloads (card images when offline) are not the app's errors.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        consoleErrors.push(message.text());
      }
    });
    await page.goto(url);
    await page.waitForFunction(() => window.__ptcg);
    await page.screenshot({ path: path.join(OUT_DIR, `${name}-menu.png`) });

    const result = await page.evaluate(async (lastTurn) => {
      // Served by the dev server, so these are the same modules the app runs.
      const { OPPONENT_DECKS } = await import('/src/opponents/index.ts');
      const { chooseAction, chooseSetupAction, actingPlayer } = await import('/src/ai/bot.ts');
      const store = window.__ptcg.store;
      store.getState().setAnimations(false);
      store.getState().startBattle(OPPONENT_DECKS[2].cards, OPPONENT_DECKS[3].cards);

      const deadline = Date.now() + 30_000;
      const finished = () => {
        const { state, busy } = store.getState();
        return state.phase === 'game-over' || (state.turnNumber > lastTurn && !busy);
      };
      while (!finished() && Date.now() < deadline) {
        const { state, busy, dispatch } = store.getState();
        let action = null;
        if (state.phase === 'setup') action = chooseSetupAction(state, 'player');
        else if (!busy && actingPlayer(state) === 'player') action = chooseAction(state, 'player');
        if (action) dispatch(action);
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      const { state } = store.getState();
      return { finished: finished(), turn: state.turnNumber, phase: state.phase };
    }, LAST_TURN);

    await page.screenshot({ path: path.join(OUT_DIR, `${name}-board.png`) });

    const problems = pageErrors.map((error) => `page error: ${error}`);
    if (!result.finished) {
      problems.push(`the game stalled on turn ${result.turn} (${result.phase})`);
    }
    const unexpected = consoleErrors.filter(
      (text) => !(blockWorker && text.startsWith(FALLBACK_MESSAGE)),
    );
    problems.push(...[...new Set(unexpected)].map((text) => `console error: ${text}`));
    if (blockWorker && blocked === 0) problems.push('the worker script was never blocked');

    const note = blockWorker ? `, ${blocked} worker requests blocked` : '';
    console.log(`${problems.length ? 'FAIL' : 'ok'}  ${name}: turn ${result.turn}${note}`);
    for (const problem of problems) console.log(`      ${problem}`);
    return problems.length === 0;
  } finally {
    await context.close();
  }
}

/**
 * With animations on: a Pokemon holding 2 of the same Energy retreats in, then Energy Switch asks for an Energy and is
 * answered with real clicks. (The stack of Energy spreads out for the choice; that must not count as new cards sliding
 * in, or the prompt waits for its own animation for ever.)
 */
async function energySwitch(browser, url) {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.__ptcg);
    await page.evaluate(async () => {
      const { applyAction, createInitialState } = await import('/src/engine/actions.ts');
      const { runBotSetup } = await import('/src/ai/bot.ts');
      const { CARD_LIST } = await import('/src/cards/data.ts');
      const card = (name) => CARD_LIST.find((c) => c.name === name);
      const mon = (name, count) => ({
        instanceId: `smoke-${name}`,
        card: card(name),
        damageCounters: 0,
        energyCards: Array(count).fill(card('Darkness Energy').id),
        evolvedFrom: [],
        status: [],
        turnPlayed: 0,
        tools: [],
      });
      let state = createInitialState(11);
      const player = state.setup.coinWinner;
      state = applyAction(state, { type: 'ChooseFirst', player, first: 'player' });
      state = structuredClone(runBotSetup(runBotSetup(state, 'player'), 'bot'));
      state.players.player.active = mon('Munkidori', 1);
      state.players.player.bench = [mon('Brute Bonnet', 2), mon('Toxel', 0)];
      state.players.player.hand = [card('Energy Switch').id];
      const { store } = window.__ptcg;
      store.getState().setAnimations(true);
      store.setState({ state, view: 'board', busy: false });
    });
    await page.waitForTimeout(3000);
    const dispatch = (action) =>
      page.evaluate((a) => window.__ptcg.store.getState().dispatch(a), action);
    await dispatch({ type: 'Retreat', player: 'player', benchIndex: 0 });
    await page.waitForTimeout(2500);
    const hand = await page.evaluate(
      () => window.__ptcg.store.getState().state.players.player.hand,
    );
    await dispatch({ type: 'UseTrainer', player: 'player', cardId: hand[0] });
    // The part of a card that sticks out from under its Pokemon: its left edge. First an Energy, then a Pokemon.
    for (const prompt of ['Choose a basic Energy', 'Choose another of your']) {
      await page.getByText(prompt).waitFor({ timeout: 8000 });
      await page
        .locator('.outline-dashed')
        .first()
        .click({ position: { x: 5, y: 60 } });
    }
    const energy = await page.evaluate(() => {
      const { active, bench } = window.__ptcg.store.getState().state.players.player;
      return [active, ...bench].map((pokemon) => pokemon.energyCards.length).join(' ');
    });
    const ok = energy.startsWith('1 ');
    console.log(`${ok ? 'ok' : 'FAIL'}  energy-switch: Energy per Pokemon ${energy}`);
    return ok;
  } catch (error) {
    console.log(`FAIL  energy-switch: ${error.message.split('\n')[0]}`);
    return false;
  } finally {
    await context.close();
  }
}

/**
 * The page is reloaded in the middle of the bot's turn, during a battle and during a tournament game: Resume puts the
 * same position back, and the bot plays on.
 */
async function resume(browser, url, { name, tournament }) {
  const context = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => window.__ptcg);
    await page.evaluate(async (inTournament) => {
      const { OPPONENT_DECKS } = await import('/src/opponents/index.ts');
      const { chooseAction, chooseSetupAction, actingPlayer } = await import('/src/ai/bot.ts');
      const { useTournamentStore } = await import('/src/tournament/tournamentStore.ts');
      const { store } = window.__ptcg;
      const [mine, theirs] = [OPPONENT_DECKS[2], OPPONENT_DECKS[3]];
      if (inTournament) {
        useTournamentStore.getState().start(mine, OPPONENT_DECKS.slice(0, 9));
        useTournamentStore.getState().playNext();
      } else store.getState().startBattle(mine.cards, theirs.cards, theirs.name, mine.name);
      // Animations are on, so the bot pauses between its actions and the reload lands inside its turn.
      const deadline = Date.now() + 60_000;
      const botTurn = () => {
        const { state } = store.getState();
        return state.turnNumber > 1 && state.phase === 'main' && state.turn === 'bot';
      };
      while (!botTurn() && Date.now() < deadline) {
        const { state, busy, dispatch } = store.getState();
        if (state.phase === 'setup') dispatch(chooseSetupAction(state, 'player'));
        else if (!busy && actingPlayer(state) === 'player') dispatch(chooseAction(state, 'player'));
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      if (!botTurn()) throw new Error("the bot's turn never came");
      addEventListener('pagehide', () => {
        sessionStorage.setItem('left', JSON.stringify(store.getState().state));
      });
    }, tournament);
    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForFunction(() => window.__ptcg);
    await page.getByRole('button', { name: 'Resume' }).waitFor({ timeout: 5000 });
    await page.screenshot({ path: path.join(OUT_DIR, `${name}-offer.png`) });
    await page.getByRole('button', { name: 'Resume' }).click();
    const same = await page.evaluate(
      () => JSON.stringify(window.__ptcg.store.getState().state) === sessionStorage.getItem('left'),
    );
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(OUT_DIR, `${name}-board.png`) });
    if (!same) throw new Error('the resumed position is not the one left');
    await page.waitForFunction(
      () => {
        const { state, busy } = window.__ptcg.store.getState();
        return !busy && (state.phase === 'game-over' || state.turn === 'player' || state.phase !== 'main');
      },
      undefined,
      { timeout: 60_000 },
    );
    console.log(`ok  ${name}: resumed on the bot's turn, which it finished`);
    return true;
  } catch (error) {
    console.log(`FAIL  ${name}: ${error.message.split('\n')[0]}`);
    return false;
  } finally {
    await context.close();
  }
}

await mkdir(OUT_DIR, { recursive: true });
const server = await createServer({ logLevel: 'error' });
let browser;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch();
  const results = [
    await play(browser, url, { name: 'normal', blockWorker: false }),
    await play(browser, url, { name: 'blocked-worker', blockWorker: true }),
    await energySwitch(browser, url),
    await resume(browser, url, { name: 'resume-battle', tournament: false }),
    await resume(browser, url, { name: 'resume-tournament', tournament: true }),
  ];
  if (results.includes(false)) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
