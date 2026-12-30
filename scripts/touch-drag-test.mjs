// Checks touch drag and drop on a phone-size screen: a hand card is dragged onto the Active Pokémon with real
// touch events (through the DevTools protocol). Run: node scripts/touch-drag-test.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5197 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 360, height: 780 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  serviceWorkers: 'block',
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5197/');
await page.waitForFunction(() => window.__ptcg);
// Get to the player's main phase with an Energy card in hand.
await page.evaluate(async () => {
  const { OPPONENT_DECKS } = await import('/src/opponents/index.ts');
  const { chooseAction, chooseSetupAction, actingPlayer } = await import('/src/ai/bot.ts');
  const { CARD_DB } = await import('/src/cards/data.ts');
  const store = window.__ptcg.store;
  store.getState().setAnimations(false);
  store.getState().startBattle(OPPONENT_DECKS[2].cards, OPPONENT_DECKS[3].cards);
  const end = Date.now() + 30000;
  const hasEnergy = (s) =>
    s.players.player.hand.some((id) => CARD_DB[id].supertype === 'Energy') &&
    s.players.player.active;
  while (Date.now() < end) {
    const { state, busy, dispatch } = store.getState();
    if (state.phase === 'main' && state.turn === 'player' && !busy && hasEnergy(state)) break;
    let a = null;
    if (state.phase === 'setup') a = chooseSetupAction(state, 'player');
    else if (!busy && actingPlayer(state) === 'player') {
      a = chooseAction(state, 'player');
      // Do not spend the Energy: end the turn instead of attaching.
      if (a && a.type === 'AttachEnergy') a = { type: 'EndTurn', player: 'player' };
    }
    if (a) dispatch(a);
    await new Promise((r) => setTimeout(r, 30));
  }
});
await page.waitForTimeout(800);
const count = () =>
  page.evaluate(() => {
    const p = window.__ptcg.store.getState().state.players.player;
    return { energy: p.active?.energyCards.length, hand: p.hand.length };
  });
const before = await count();
// The hand is a carousel, so the card may be off the screen: scroll it to the middle, then say where it is.
const handCardCentre = async (cardId) => {
  const card = page.locator(`[data-hand-mode] [data-card="${cardId}"]`).first();
  await card.evaluate((el) => el.scrollIntoView({ inline: 'center', block: 'nearest' }));
  await page.waitForTimeout(400);
  return card.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
};
const energyId = await page.evaluate(() =>
  [...document.querySelectorAll('[data-hand-mode] [data-card]')]
    .find((el) => /Energy/.test(el.getAttribute('data-name') || ''))
    .getAttribute('data-card'),
);
const from = await handCardCentre(energyId);
const to = await page.evaluate(() => {
  const r = document.querySelector('[data-active-spot="player"]').getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
const cdp = await ctx.newCDPSession(page);
const touch = (type, x, y) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
  });
const LIFT = 56;
await touch('touchStart', from.x, from.y);
const steps = 12;
for (let i = 1; i <= steps; i += 1) {
  await touch(
    'touchMove',
    from.x + ((to.x - from.x) * i) / steps,
    from.y + ((to.y + LIFT - from.y) * i) / steps,
  );
  await page.waitForTimeout(20);
}
await page.screenshot({ path: '.smoke/mobile/touch-drag.png' });
await touch('touchEnd', to.x, to.y + LIFT);
await page.waitForTimeout(500);
const after = await count();
// Second drag: an Item or Supporter dropped in the middle of the board (the play zone) plays it.
const trainer = await page.evaluate(async () => {
  const { CARD_DB } = await import('/src/cards/data.ts');
  const { trainerUnavailableReason } = await import('/src/engine/actions.ts');
  const st = window.__ptcg.store.getState().state;
  const hand = st.players.player.hand;
  return hand.find((id) => {
    if (trainerUnavailableReason(st, 'player', id) !== null) return false;
    const c = CARD_DB[id];
    return (
      c.supertype === 'Trainer' &&
      ((c.subtypes ?? []).includes('Item') || (c.subtypes ?? []).includes('Supporter'))
    );
  });
});
let playedOk = true;
if (trainer) {
  const seqOf = () =>
    page.evaluate(() => window.__ptcg.store.getState().state.lastPlayed?.seq ?? 0);
  const seqBefore = await seqOf();
  const from2 = await handCardCentre(trainer);
  const mid = { x: 180, y: 330 };
  await touch('touchStart', from2.x, from2.y);
  for (let i = 1; i <= steps; i += 1) {
    await touch(
      'touchMove',
      from2.x + ((mid.x - from2.x) * i) / steps,
      from2.y + ((mid.y + LIFT - from2.y) * i) / steps,
    );
    await page.waitForTimeout(20);
  }
  await page.screenshot({ path: '.smoke/mobile/touch-drag-trainer.png' });
  await touch('touchEnd', mid.x, mid.y + LIFT);
  await page.waitForTimeout(800);
  const seqAfter = await seqOf();
  const dbg = await page.evaluate(() => {
    const st = window.__ptcg.store.getState().state;
    return {
      lp: st.lastPlayed,
      pend: !!st.pendingChoice || !!st.pendingSearch,
      hand: st.players.player.hand.length,
      disc: st.players.player.discard.length,
    };
  });
  console.log(JSON.stringify(dbg), seqBefore, seqAfter);
  playedOk = seqAfter > seqBefore;
  console.log('trainer', trainer, 'played:', playedOk);
} else console.log('no Item/Supporter in hand: skipped');
console.log('before', before, 'after', after, 'errors', errors);
const ok = after.energy === before.energy + 1 && after.hand === before.hand - 1 && playedOk;
console.log(ok ? 'PASS: the Energy was attached by touch drag' : 'FAIL');
await browser.close();
await server.close();
process.exit(ok ? 0 : 1);
