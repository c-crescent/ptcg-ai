// Browser smoke test: starts the dev server, then plays the first turns of a game between two of the
// opponent decks in headless Chromium, once normally and once with the bot worker's script blocked
// (the bot must then carry on from the main thread). The player's side is driven through the dev hook
// (window.__ptcg) with the bot's own choices, so clicking and dragging are not tested.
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
  ];
  if (results.includes(false)) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
