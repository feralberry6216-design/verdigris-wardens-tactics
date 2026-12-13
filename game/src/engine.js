// Verdigris Wardens — pure tactics engine (no DOM): battle state, movement
// ranges, hit/damage forecasts, combat resolution, abilities and enemy AI.
// main.js animates the events this module returns; test.mjs simulates with it.

import { COLS, ROWS, TERRAIN, CLASSES, FOES, MISSIONS } from './data.js';

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Deterministic RNG carried inside the battle so replays and ?shot= scenes
// are stable. mulberry32 stepped by hand.
export function nextRand(battle) {
  battle.rng = (battle.rng + 0x6d2b79f5) >>> 0;
  let t = battle.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

let uid = 1;
function makeUnit(side, kind, name, at, upgrades) {
  const base = side === 'player' ? CLASSES[kind] : FOES[kind];
  const u = {
    id: uid++, side, kind, name, title: base.title,
    x: at[0], y: at[1], face: side === 'player' ? 1 : -1,
    hp: base.hp, maxHp: base.hp, move: base.move, atk: base.atk,
    def: base.def, spd: base.spd, range: base.range, hit: base.hit,
    fly: !!base.fly, boss: !!base.boss, poisoner: !!base.poison,
    alive: true, acted: false, shield: 0,
    status: { poison: 0, root: 0 },
    init: base.spd * 10 + (side === 'player' ? 3 : 0),
  };
  if (side === 'player' && upgrades) {
    if (upgrades.includes('plating')) { u.maxHp += 6; u.hp += 6; u.def += 1; }
    if (upgrades.includes('springs')) u.move += 1;
    if (upgrades.includes('edges')) u.atk += 2;
  }
  return u;
}

export function createBattle(missionIndex, seed = 1, upgrades = []) {
  const m = MISSIONS[missionIndex];
  const units = [];
  m.squad.forEach((s, i) => units.push(makeUnit('player', s.cls, s.name, m.squadAt[i], upgrades)));
  m.foes.forEach((f) => {
    const base = FOES[f.kind];
    units.push(makeUnit('enemy', f.kind, base.title, f.at, null));
  });
  // Name duplicate foes A/B/C so the log and turn strip stay readable.
  const seen = {};
  for (const u of units) {
    if (u.side !== 'enemy' || u.boss) continue;
    seen[u.kind] = (seen[u.kind] || 0) + 1;
    u.name = u.title + ' ' + 'ABCDEFGH'[seen[u.kind] - 1];
  }
  const battle = {
    missionIndex, mission: m, map: m.map, units,
    round: 1, order: [], turnIdx: 0, rng: seed >>> 0 || 1,
    log: [], over: null, kills: 0, damageDealt: 0,
  };
  battle.order = computeOrder(battle);
  return battle;
}

export function computeOrder(battle) {
  return battle.units.filter((u) => u.alive)
    .sort((a, b) => b.init - a.init || a.id - b.id)
    .map((u) => u.id);
}

export const unitById = (battle, id) => battle.units.find((u) => u.id === id);
export const tileAt = (battle, x, y) =>
  x < 0 || y < 0 || x >= COLS || y >= ROWS ? '#' : battle.map[y][x];
export const terrainAt = (battle, x, y) => TERRAIN[tileAt(battle, x, y)];
export const unitAt = (battle, x, y) =>
  battle.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const activeUnit = (battle) => unitById(battle, battle.order[battle.turnIdx]) || null;

// Dijkstra over terrain costs. Allies may be passed through but not stopped
// on; enemies block. Rooted units cannot move. Returns Map key -> node.
export function reachable(battle, unit, budget = unit.move) {
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  const best = new Map([[key(unit.x, unit.y), start]]);
  if (unit.status.root > 0) return best;
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      const occ = unitAt(battle, x, y);
      if (occ && occ.side !== unit.side) continue;
      const t = terrainAt(battle, x, y);
      const step = unit.fly ? 1 : t.cost;
      if (!isFinite(step)) continue;
      if (unit.fly && tileAt(battle, x, y) === '#') continue;
      const cost = cur.cost + step;
      if (cost > budget) continue;
      const prev = best.get(key(x, y));
      if (prev && prev.cost <= cost) continue;
      const node = { x, y, cost, path: [...cur.path, { x, y }] };
      best.set(key(x, y), node);
      queue.push(node);
    }
  }
  // Cannot end on an ally.
  for (const [k, n] of [...best]) {
    const occ = unitAt(battle, n.x, n.y);
    if (occ && occ.id !== unit.id) best.delete(k);
  }
  return best;
}

// Ranged line of sight: hedge walls block, units and ferns do not.
export function hasLineOfSight(battle, from, to) {
  let x = from.x, y = from.y;
  const dx = Math.abs(to.x - x), dy = Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1, sy = y < to.y ? 1 : -1;
  let err = dx - dy, guard = 0;
  while ((x !== to.x || y !== to.y) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === to.x && y === to.y) break;
    if (tileAt(battle, x, y) === '#') return false;
  }
  return true;
}

export function inRange(unit, from, target, range = unit.range) {
  const d = dist(from, target);
  return d >= range[0] && d <= range[1];
}

export function canAttackFrom(battle, unit, from, target, range = unit.range) {
  if (!target.alive || target.side === unit.side) return false;
  if (!inRange(unit, from, target, range)) return false;
  if (range[1] > 1 && dist(from, target) > 1 && !hasLineOfSight(battle, from, target)) return false;
  return true;
}

// Every tile a unit could strike from a given square (for the red overlay).
export function attackFootprint(battle, unit, from) {
  const tiles = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const d = Math.abs(x - from.x) + Math.abs(y - from.y);
    if (d >= unit.range[0] && d <= unit.range[1]) tiles.push({ x, y });
  }
  return tiles;
}

// The forecast panel's numbers, with every modifier named so a miss or a
// fat hit is never a mystery.
export function forecast(battle, attacker, defender, from = attacker, opts = {}) {
  const mods = [];
  let hit = attacker.hit;
  let dmg = Math.max(1, attacker.atk - defender.def);
  const atkTerrain = terrainAt(battle, from.x, from.y);
  const defTerrain = terrainAt(battle, defender.x, defender.y);
  if (atkTerrain.high) { hit += 15; dmg += 1; mods.push({ label: 'High ground', hit: 15, dmg: 1 }); }
  if (defTerrain.cover) { hit -= defTerrain.cover; mods.push({ label: defTerrain.name + ' cover', hit: -defTerrain.cover, dmg: 0 }); }
  if (defTerrain.high && !atkTerrain.high) { hit -= 10; mods.push({ label: 'Shooting uphill', hit: -10, dmg: 0 }); }
  // Flanking: another ally of the attacker is already on the defender.
  const flank = battle.units.some((u) => u.alive && u.id !== attacker.id &&
    u.side === attacker.side && dist(u, defender) === 1);
  if (flank && dist(from, defender) === 1) { hit += 15; dmg += 2; mods.push({ label: 'Flanking', hit: 15, dmg: 2 }); }
  if (defender.status.root > 0) { hit += 10; mods.push({ label: 'Target rooted', hit: 10, dmg: 0 }); }
  if (opts.ability) mods.push({ label: opts.ability, hit: 0, dmg: 0 });
  hit = clamp(hit, 30, 98);
  const crit = 10;
  const counter = !opts.noCounter && defender.alive &&
    canAttackFrom(battle, defender, defender, { ...attacker, x: from.x, y: from.y });
  const counterDmg = counter ? Math.max(1, Math.round((defender.atk - attacker.def) * 0.7)) : 0;
  return {
    hit, dmg, crit, critDmg: Math.round(dmg * 1.5), mods,
    killChance: dmg >= defender.hp + defender.shield ? hit : 0,
    counter: counter ? { dmg: counterDmg, hit: clamp(defender.hit - 10, 30, 95) } : null,
    expected: (hit / 100) * dmg * (1 + crit / 200),
  };
}

function hurt(battle, unit, amount, events, source) {
  let left = amount;
  if (unit.shield > 0) {
    const absorbed = Math.min(unit.shield, left);
    unit.shield -= absorbed; left -= absorbed;
    if (absorbed) events.push({ type: 'shield', unit: unit.id, amount: absorbed });
  }
  unit.hp -= left;
  events.push({ type: 'damage', unit: unit.id, amount, hpLeft: Math.max(0, unit.hp), source });
  if (source && source.side === 'player') battle.damageDealt += amount;
  if (unit.hp <= 0 && unit.alive) {
    unit.alive = false; unit.hp = 0;
    if (unit.side === 'enemy') battle.kills++;
    events.push({ type: 'death', unit: unit.id });
    battle.log.push(unit.name + ' is scrapped.');
  }
}

// Resolve one attack (or damaging ability). Returns animation/log events.
export function resolveAttack(battle, attacker, defender, opts = {}) {
  const events = [];
  const fc = forecast(battle, attacker, defender, attacker, opts);
  attacker.face = defender.x >= attacker.x ? 1 : -1;
  events.push({ type: 'strike', from: attacker.id, to: defender.id, ranged: dist(attacker, defender) > 1 });
  const roll = nextRand(battle) * 100;
  if (roll > fc.hit) {
    events.push({ type: 'miss', unit: defender.id });
    battle.log.push(attacker.name + ' misses ' + defender.name + ' (' + fc.hit + '% to hit).');
  } else {
    const crit = nextRand(battle) * 100 < fc.crit;
    const dmg = crit ? fc.critDmg : fc.dmg;
    if (crit) events.push({ type: 'crit', unit: defender.id });
    hurt(battle, defender, dmg, events, attacker);
    battle.log.push(attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
    if (attacker.poisoner && defender.alive) {
      defender.status.poison = 2;
      events.push({ type: 'status', unit: defender.id, status: 'poison' });
      battle.log.push(defender.name + ' is poisoned by spores.');
    }
    if (opts.pin && defender.alive) {
      defender.status.root = 1;
      events.push({ type: 'status', unit: defender.id, status: 'root' });
      battle.log.push(defender.name + ' is pinned fast.');
    }
  }
  // Counterattack if the defender survives and can reach back.
  if (defender.alive && fc.counter && !opts.noCounter) {
    events.push({ type: 'strike', from: defender.id, to: attacker.id, ranged: dist(defender, attacker) > 1, counter: true });
    if (nextRand(battle) * 100 <= fc.counter.hit) {
      hurt(battle, attacker, fc.counter.dmg, events, defender);
      battle.log.push(defender.name + ' counters for ' + fc.counter.dmg + '.');
    } else {
      events.push({ type: 'miss', unit: attacker.id });
      battle.log.push(defender.name + '\u2019s counter whiffs.');
    }
  }
  checkEnd(battle);
  return events;
}

// Class abilities. target is a unit (or null for self abilities).
export function resolveAbility(battle, unit, target) {
  const events = [];
  const ability = CLASSES[unit.kind]?.ability;
  if (!ability) return events;
  if (ability.id === 'shieldwall') {
    for (const u of battle.units) {
      if (u.alive && u.side === unit.side && dist(u, unit) <= 1) {
        u.shield = Math.max(u.shield, 8);
        events.push({ type: 'status', unit: u.id, status: 'shield' });
      }
    }
    battle.log.push(unit.name + ' raises a Shieldwall.');
  } else if (ability.id === 'mend' && target) {
    const healed = Math.min(12, target.maxHp - target.hp);
    target.hp += healed;
    target.status.poison = 0; target.status.root = 0;
    events.push({ type: 'heal', unit: target.id, amount: healed });
    battle.log.push(unit.name + ' mends ' + target.name + ' (+' + healed + ' HP).');
  } else if (ability.id === 'pin' && target) {
    events.push(...resolveAttack(battle, unit, target, { pin: true, ability: 'Pinning Bolt', noCounter: true }));
  } else if (ability.id === 'skewer' && target) {
    events.push(...resolveAttack(battle, unit, target, { ability: 'Skewer', noCounter: true }));
    const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
    const behind = unitAt(battle, target.x + dx, target.y + dy);
    if (behind && behind.side !== unit.side) {
      events.push({ type: 'strike', from: unit.id, to: behind.id, ranged: true });
      hurt(battle, behind, Math.max(1, unit.atk - behind.def), events, unit);
      battle.log.push('The spear carries through into ' + behind.name + '!');
    }
  } else if (ability.id === 'gust' && target) {
    events.push(...resolveAttack(battle, unit, target, { ability: 'Gust', noCounter: true }));
    if (target.alive) {
      const dx = Math.sign(target.x - unit.x), dy = Math.sign(target.y - unit.y);
      let steps = 0, slammed = false;
      while (steps < 2) {
        const nx = target.x + dx, ny = target.y + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS ||
            tileAt(battle, nx, ny) === '#' || unitAt(battle, nx, ny)) { slammed = true; break; }
        if (!target.fly && !isFinite(terrainAt(battle, nx, ny).cost)) { slammed = true; break; }
        target.x = nx; target.y = ny; steps++;
      }
      events.push({ type: 'push', unit: target.id, x: target.x, y: target.y });
      if (slammed) {
        hurt(battle, target, 5, events, unit);
        battle.log.push(target.name + ' slams into an obstacle (+5).');
      }
    }
  }
  checkEnd(battle);
  return events;
}

// Matriarch special: spore burst over every warden within 2 tiles.
export function sporeBurst(battle, boss) {
  const events = [{ type: 'burst', unit: boss.id }];
  for (const u of battle.units) {
    if (u.alive && u.side === 'player' && dist(u, boss) <= 2) {
      hurt(battle, u, 7, events, boss);
      if (u.alive) { u.status.poison = 2; events.push({ type: 'status', unit: u.id, status: 'poison' }); }
    }
  }
  battle.log.push('The Matriarch bursts spores over the beds!');
  checkEnd(battle);
  return events;
}

export function checkEnd(battle) {
  if (battle.over) return battle.over;
  const foes = battle.units.some((u) => u.alive && u.side === 'enemy');
  const squad = battle.units.some((u) => u.alive && u.side === 'player');
  if (!foes) battle.over = 'victory';
  else if (!squad) battle.over = 'defeat';
  return battle.over;
}

// Start-of-activation upkeep: poison ticks, sunwell heals, root counts down
// after it has cost a move. Returns events.
export function startActivation(battle, unit) {
  const events = [];
  if (unit.status.poison > 0) {
    unit.status.poison--;
    hurt(battle, unit, 3, events, null);
    battle.log.push(unit.name + ' takes 3 poison damage.');
  }
  const t = terrainAt(battle, unit.x, unit.y);
  if (unit.alive && t.heal && unit.hp < unit.maxHp) {
    const healed = Math.min(t.heal, unit.maxHp - unit.hp);
    unit.hp += healed;
    events.push({ type: 'heal', unit: unit.id, amount: healed });
    battle.log.push(unit.name + ' basks in the sunwell (+' + healed + ').');
  }
  checkEnd(battle);
  return events;
}

export function endActivation(battle, unit) {
  unit.acted = true;
  if (unit.status.root > 0) unit.status.root--;
  battle.turnIdx++;
  while (battle.turnIdx < battle.order.length) {
    const next = unitById(battle, battle.order[battle.turnIdx]);
    if (next && next.alive) return next;
    battle.turnIdx++;
  }
  battle.round++;
  for (const u of battle.units) u.acted = false;
  battle.order = computeOrder(battle);
  battle.turnIdx = 0;
  battle.log.push('— Round ' + battle.round + ' —');
  return activeUnit(battle);
}

// ---- Enemy / auto-play AI -------------------------------------------------
// Utility scoring over every reachable square x every legal target: expected
// damage, kill bonus, focus on the wounded, cover/high-ground value, and a
// penalty for ending inside several wardens' threat. Also used by test.mjs
// to auto-play the squad and prove missions are winnable.
export function aiChoose(battle, unit) {
  const reach = reachable(battle, unit);
  const foes = battle.units.filter((u) => u.alive && u.side !== unit.side);
  const allies = battle.units.filter((u) => u.alive && u.side === unit.side);
  let best = null;

  const threatAt = (pos) => {
    let threat = 0;
    for (const f of foes) {
      const reachTiles = f.move + f.range[1];
      if (dist(f, pos) <= reachTiles) threat += Math.max(1, f.atk - unit.def) * 0.35;
    }
    return threat;
  };

  for (const node of reach.values()) {
    const pos = { x: node.x, y: node.y };
    const t = terrainAt(battle, node.x, node.y);
    let ground = (t.cover ? 2.2 : 0) + (t.high ? 2.6 : 0) + (t.heal && unit.hp < unit.maxHp - 4 ? 3 : 0);
    ground -= threatAt(pos) * (unit.hp < unit.maxHp * 0.4 ? 0.55 : 0.22);
    // Drift toward the nearest foe when nothing is in range yet.
    const nearest = Math.min(...foes.map((f) => dist(pos, f)));
    let score = ground - nearest * 1.15 - node.cost * 0.05;
    let action = { kind: 'wait' };

    for (const f of foes) {
      if (!canAttackFrom(battle, unit, pos, f)) continue;
      const fc = forecast(battle, unit, f, pos);
      let s = ground + fc.expected * 2.1;
      if (fc.dmg >= f.hp + f.shield) s += 26;                 // secure the kill
      s += (1 - f.hp / f.maxHp) * 7;                            // focus the wounded
      if (f.kind === 'tinker') s += 5;                          // kill the healer
      if (f.kind === 'arbalist') s += 2.5;
      if (fc.counter) s -= fc.counter.dmg * (fc.counter.hit / 100) * 0.8;
      if (unit.poisoner && f.status.poison === 0) s += 3;
      if (s > score) { score = s; action = { kind: 'attack', targetId: f.id }; }
    }

    // Class-ability plays for the auto-played squad (and any clever foe).
    const ability = CLASSES[unit.kind]?.ability;
    if (ability?.id === 'mend') {
      for (const a of allies) {
        if (a.hp > a.maxHp - 7 || dist(pos, a) > 3) continue;
        const s = ground + Math.min(12, a.maxHp - a.hp) * 1.7 + (a.hp < a.maxHp * 0.35 ? 9 : 0);
        if (s > score) { score = s; action = { kind: 'ability', targetId: a.id }; }
      }
    }
    if (ability?.id === 'shieldwall') {
      const near = allies.filter((a) => dist(pos, a) <= 1).length;
      const s = ground + near * 4 - nearest * 0.4;
      if (near >= 3 && s > score) { score = s; action = { kind: 'ability', targetId: unit.id }; }
    }
    if (ability?.id === 'pin' || ability?.id === 'gust' || ability?.id === 'skewer') {
      for (const f of foes) {
        if (!canAttackFrom(battle, unit, pos, f, ability.range)) continue;
        const fc = forecast(battle, unit, f, pos, { noCounter: true });
        let s = ground + fc.expected * 2.1 + 4;
        if (fc.dmg >= f.hp + f.shield) s += 26;
        if (s > score) { score = s; action = { kind: 'ability', targetId: f.id }; }
      }
    }
    if (!best || score > best.score) best = { score, dest: pos, path: node.path, action };
  }

  // The Matriarch prefers a spore burst when two wardens crowd her.
  if (unit.boss) {
    const crowded = foes.filter((f) => dist(f, unit) <= 2).length;
    if (crowded >= 2) return { dest: { x: unit.x, y: unit.y }, path: [{ x: unit.x, y: unit.y }], action: { kind: 'burst' } };
  }
  return best;
}

// Apply an aiChoose plan in one go (used by tests; main.js animates instead).
export function aiApply(battle, unit) {
  const plan = aiChoose(battle, unit);
  if (!plan) return [];
  unit.x = plan.dest.x; unit.y = plan.dest.y;
  const events = [];
  if (plan.action.kind === 'attack') {
    events.push(...resolveAttack(battle, unit, unitById(battle, plan.action.targetId)));
  } else if (plan.action.kind === 'ability') {
    events.push(...resolveAbility(battle, unit, unitById(battle, plan.action.targetId)));
  } else if (plan.action.kind === 'burst') {
    events.push(...sporeBurst(battle, unit));
  }
  return events;
}
