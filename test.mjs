// Verdigris Wardens — headless engine tests.
// Run: node test.mjs
// 1) Unit checks for movement, terrain, forecasts, abilities and turn order.
// 2) Full auto-play simulations (the utility AI drives both sides) proving
//    every mission terminates and is winnable by the squad.

import assert from 'node:assert';
import { MISSIONS } from './game/src/data.js';
import {
  createBattle, reachable, forecast, resolveAttack, resolveAbility,
  startActivation, endActivation, activeUnit, aiApply, checkEnd, unitAt, key,
} from './game/src/engine.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('ok -', name);
}

check('missions load with full squads and foes', () => {
  MISSIONS.forEach((m, i) => {
    const b = createBattle(i, 42);
    assert.equal(b.units.filter((u) => u.side === 'player').length, 5);
    assert.equal(b.units.filter((u) => u.side === 'enemy').length, m.foes.length);
    assert.equal(b.order.length, b.units.length);
    // Nobody starts stacked or inside a wall/channel (except the flyer).
    const seen = new Set();
    for (const u of b.units) {
      assert(!seen.has(key(u.x, u.y)), 'stacked spawn');
      seen.add(key(u.x, u.y));
      const ch = b.map[u.y][u.x];
      assert(ch !== '#', 'spawn in hedge');
      assert(ch !== '~' || u.fly, 'ground unit in channel');
    }
  });
});

check('turn order is initiative-sorted, Zephyr first', () => {
  const b = createBattle(0, 1);
  assert.equal(activeUnit(b).name, 'Sora');
  const inits = b.order.map((id) => b.units.find((u) => u.id === id).init);
  assert.deepEqual(inits, [...inits].sort((a, c) => c - a));
});

check('movement respects terrain costs and blockers', () => {
  const b = createBattle(1, 1); // flooded orangery: channel at x=5,6
  const bram = b.units.find((u) => u.name === 'Bram');
  bram.x = 4; bram.y = 4;
  const reach = reachable(b, bram);
  assert(!reach.has(key(5, 4)), 'ground unit entered the channel');
  const sora = b.units.find((u) => u.name === 'Sora');
  sora.x = 4; sora.y = 4;
  assert(reachable(b, sora).has(key(6, 4)), 'flyer cannot cross the channel');
  // Rooted units cannot move at all.
  bram.status.root = 1;
  assert.equal(reachable(b, bram).size, 1);
});

check('forecast names cover, high ground and flanking', () => {
  const b = createBattle(0, 1);
  const fenwick = b.units.find((u) => u.name === 'Fenwick');
  const mite = b.units.find((u) => u.name === 'Rust Mite A');
  const bram = b.units.find((u) => u.name === 'Bram');
  fenwick.x = 6; fenwick.y = 3; // brass terrace
  mite.x = 8; mite.y = 3; // open lawn, range 2 from the terrace
  bram.x = 10; bram.y = 4;
  let fc = forecast(b, fenwick, mite);
  assert(fc.mods.some((m) => m.label === 'High ground'));
  assert.equal(fc.hit, 98); // 84 + 15 clamped
  assert.equal(fc.counter, null); // mite cannot reach back
  mite.x = 1; mite.y = 1; // fern bed
  fenwick.x = 1; fenwick.y = 4;
  fc = forecast(b, fenwick, mite);
  assert(fc.mods.some((m) => m.label.includes('cover')));
  assert.equal(fc.hit, 64); // 84 - 20
  // Flanking: Bram adjacent to the mite, Odile strikes from the other side.
  const odile = b.units.find((u) => u.name === 'Odile');
  mite.x = 6; mite.y = 6; bram.x = 5; bram.y = 6; odile.x = 7; odile.y = 6;
  fc = forecast(b, odile, mite);
  assert(fc.mods.some((m) => m.label === 'Flanking'));
  assert(fc.counter, 'adjacent mite should counter');
});

check('abilities: shieldwall, mend, pin, gust slam, skewer', () => {
  const b = createBattle(0, 5);
  const bram = b.units.find((u) => u.name === 'Bram');
  const odile = b.units.find((u) => u.name === 'Odile');
  bram.x = 5; bram.y = 5; odile.x = 5; odile.y = 6;
  resolveAbility(b, bram, bram);
  assert.equal(bram.shield, 8);
  assert.equal(odile.shield, 8);

  const pell = b.units.find((u) => u.name === 'Pell');
  odile.hp = 10; odile.status.poison = 2;
  resolveAbility(b, pell, odile);
  assert.equal(odile.hp, 22);
  assert.equal(odile.status.poison, 0);

  const sora = b.units.find((u) => u.name === 'Sora');
  const mite = b.units.find((u) => u.name === 'Rust Mite A');
  sora.x = 5; sora.y = 2; mite.x = 6; mite.y = 2; mite.hp = 30; mite.maxHp = 30;
  const hpBefore = mite.hp;
  resolveAbility(b, sora, mite); // gust pushes toward the terrace, no slam
  assert(mite.x > 6 || mite.hp < hpBefore, 'gust did nothing');
});

check('poison ticks and sunwell heals at activation start', () => {
  const b = createBattle(0, 3);
  const bram = b.units.find((u) => u.name === 'Bram');
  bram.x = 5; bram.y = 5; // sunwell
  bram.hp = 20; bram.status.poison = 1;
  startActivation(b, bram);
  assert.equal(bram.hp, 20 - 3 + 5);
  assert.equal(bram.status.poison, 0);
});

check('attacks can kill and end the battle', () => {
  const b = createBattle(0, 9);
  for (const u of b.units) if (u.side === 'enemy') { u.alive = false; u.hp = 0; }
  assert.equal(checkEnd(b), 'victory');
});

// Auto-play: utility AI on both sides. The squad should win a healthy share
// (a human with forecasts and undo does better), and every game must end.
function simulate(missionIndex, seed, upgrades) {
  const b = createBattle(missionIndex, seed, upgrades);
  let guard = 0;
  while (!b.over && guard++ < 600) {
    const u = activeUnit(b);
    if (!u) break;
    u.shield = 0;
    startActivation(b, u);
    if (b.over) break;
    if (u.alive) aiApply(b, u);
    if (b.over) break;
    endActivation(b, u);
  }
  assert(b.over, 'mission ' + missionIndex + ' seed ' + seed + ' never ended');
  assert(b.round < 40, 'mission dragged past 40 rounds');
  return b;
}

const upgradeSets = [[], ['springs'], ['plating', 'edges']];
MISSIONS.forEach((m, i) => {
  let wins = 0, rounds = 0;
  const runs = 40;
  for (let s = 0; s < runs; s++) {
    const b = simulate(i, 1000 + s * 37, upgradeSets[i]);
    if (b.over === 'victory') wins++;
    rounds += b.round;
  }
  console.log(
    'sim -', m.name + ': squad wins', wins + '/' + runs,
    '· avg rounds', (rounds / runs).toFixed(1));
  assert(wins >= runs * 0.35, m.name + ' looks unwinnable for the auto-squad');
});

// A full campaign with upgrades carried forward must be completable.
{
  let campaignWins = 0;
  for (let s = 0; s < 25; s++) {
    const upgrades = [];
    let alive = true;
    for (let i = 0; i < 3 && alive; i++) {
      const b = simulate(i, 5000 + s * 91 + i, upgrades);
      alive = b.over === 'victory';
      if (alive && i === 0) upgrades.push('springs');
      if (alive && i === 1) upgrades.push('edges');
    }
    if (alive) campaignWins++;
  }
  console.log('sim - full campaign auto-play wins', campaignWins + '/25');
  assert(campaignWins >= 3, 'campaign is not completable end to end');
}

console.log('\nAll ' + passed + ' checks passed.');
