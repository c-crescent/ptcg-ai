// Phone-size screenshots (Galaxy S26: 360x780 CSS px, portrait and landscape) of the menu and a board a few
// turns in, for checking the mobile layout. Run: npm run shots:mobile   Output: .smoke/mobile/
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const OUT = path.join(process.cwd(), '.smoke/mobile');
const server = await createServer({ server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
for (const [name, vp] of [
  ['portrait', { width: 360, height: 780 }],
  ['landscape', { width: 780, height: 360 }],
]) {
  const ctx = await browser.newContext({
    viewport: vp,
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto('http://localhost:5199/');
  await page.waitForFunction(() => window.__ptcg);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}-menu.png` });
  // A fresh game first (empty benches), then a few turns in.
  await page.evaluate(async () => {
    const { OPPONENT_DECKS } = await import('/src/opponents/index.ts');
    const store = window.__ptcg.store;
    store.getState().setAnimations(false);
    store.getState().startBattle(OPPONENT_DECKS[2].cards, OPPONENT_DECKS[3].cards);
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}-start.png` });
  await page.evaluate(async () => {
    const { OPPONENT_DECKS } = await import('/src/opponents/index.ts');
    const { chooseAction, chooseSetupAction, actingPlayer } = await import('/src/ai/bot.ts');
    const store = window.__ptcg.store;
    store.getState().setAnimations(false);
    store.getState().startBattle(OPPONENT_DECKS[2].cards, OPPONENT_DECKS[3].cards);
    const end = Date.now() + 20000;
    while (Date.now() < end) {
      const { state, busy, dispatch } = store.getState();
      if (
        state.turnNumber > 5 &&
        !busy &&
        actingPlayer(state) === 'player' &&
        state.phase !== 'setup'
      )
        break;
      let a = null;
      if (state.phase === 'setup') a = chooseSetupAction(state, 'player');
      else if (!busy && actingPlayer(state) === 'player') a = chooseAction(state, 'player');
      if (a) dispatch(a);
      await new Promise((r) => setTimeout(r, 30));
    }
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}-board.png` });
  // The details popup of your Active Pokémon (attacks, Abilities, retreat).
  await page.locator('[data-active-spot="player"]').tap();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}-popup.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // A deck search (like Ultra Ball): the card picker.
  await page.evaluate(() => {
    const store = window.__ptcg.store;
    const state = structuredClone(store.getState().state);
    state.pendingSearch = {
      player: 'player',
      source: 'Ultra Ball',
      scope: { kind: 'all' },
      filter: {},
      min: 0,
      max: 1,
      destination: 'hand',
      rest: 'shuffle',
    };
    store.setState({ state });
  });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${name}-search.png` });
  const dims = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
  }));
  console.log(name, JSON.stringify(dims));
  await ctx.close();
}
await browser.close();
await server.close();
