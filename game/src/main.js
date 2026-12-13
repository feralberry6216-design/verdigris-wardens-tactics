// Verdigris Wardens — game flow: campaign, activations, mouse/keyboard
// input, animation of engine events, enemy turns and ?shot= scenes.

import { COLS, ROWS, CLASSES, MISSIONS } from './data.js';
import {
  createBattle, activeUnit, unitById, unitAt, tileAt, reachable, forecast,
  canAttackFrom, attackFootprint, resolveAttack, resolveAbility, sporeBurst,
  startActivation, endActivation, aiChoose, checkEnd, dist, key,
} from './engine.js';
import { drawBoard, TILE } from './render.js';
import {
  renderObjective, renderTurnStrip, renderUnitCard, renderForecast, hideForecast,
  renderActions, renderTerrain, renderLog, showBanner, showTitle, showHelp,
  showUpgrade, showEnd, hideOverlay,
} from './ui.js';
import { ensureAudio, startMusic, setMuted, isMuted, sfx } from './audio.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 7);

const G = {
  screen: 'title', // title | battle | upgrade | end
  missionIndex: 0,
  upgrades: [],
  battle: null,
  mode: 'move', // move | attack | ability
  spent: 0, dashBonus: 0, actionUsed: false,
  undoFrom: null,
  hover: null, cursor: null, inspectId: null,
  pendingTargetId: null, pendingKind: null, // 'attack' | 'ability'
  busy: false, gen: 0, lastRound: 1, counted: false,
  stats: { missions: 0, rounds: 0, kills: 0, damage: 0 },
  fx: { floaters: [], particles: [], projectiles: [] },
  animPos: new Map(), flash: new Map(),
  helpReturn: null,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => (SHOT ? 1400 : performance.now());
const active = () => (G.battle ? activeUnit(G.battle) : null);
const isPlayerTurn = () => G.screen === 'battle' && active()?.side === 'player' && !G.busy;
const moveBudget = () => active().move + G.dashBonus;

function logLine(text) { G.battle.log.push(text); }

// ---- derived board state -----------------------------------------------------

function currentReach() {
  const u = active();
  if (!u || u.side !== 'player' || G.screen !== 'battle' || G.busy) return null;
  if (G.spent >= moveBudget()) return null;
  return reachable(G.battle, u, moveBudget() - G.spent);
}

function attackTargets() {
  const u = active();
  if (!u || G.actionUsed) return [];
  return G.battle.units.filter((f) => canAttackFrom(G.battle, u, u, f));
}

function abilityTargets() {
  const u = active();
  if (!u || G.actionUsed) return [];
  const ability = CLASSES[u.kind]?.ability;
  if (!ability) return [];
  if (ability.target === 'self') return [u];
  if (ability.target === 'ally') {
    return G.battle.units.filter((a) => a.alive && a.side === 'player' &&
      dist(u, a) <= ability.range[1] && (a.hp < a.maxHp || a.status.poison || a.status.root));
  }
  return G.battle.units.filter((f) => canAttackFrom(G.battle, u, u, f, ability.range));
}

function currentTargets() {
  if (!isPlayerTurn() || G.actionUsed) return new Set();
  const list = G.mode === 'ability' ? abilityTargets() : attackTargets();
  return new Set(list.map((u) => u.id));
}

function currentFootprint() {
  const u = active();
  if (!u || u.side !== 'player' || G.screen !== 'battle' || G.actionUsed || G.busy) return null;
  if (G.mode === 'ability') {
    const ability = CLASSES[u.kind]?.ability;
    if (!ability || ability.target === 'self') return null;
    return attackFootprint(G.battle, { ...u, range: ability.range }, u);
  }
  return attackFootprint(G.battle, u, u);
}

function hoverPath() {
  const reach = currentReach();
  if (!reach || !G.hover) return null;
  const node = reach.get(key(G.hover.x, G.hover.y));
  return node && node.cost > 0 ? node.path : null;
}

// ---- UI refresh ---------------------------------------------------------------

function refreshUI() {
  const battle = G.battle, u = active();
  if (!battle || !u) return;
  renderObjective(battle);
  renderTurnStrip(battle, u.id);
  const inspect = G.inspectId ? unitById(battle, G.inspectId) : null;
  renderUnitCard(inspect && inspect.alive ? inspect : u, { active: !inspect || inspect.id === u.id });
  const focusTile = G.hover || G.cursor || { x: u.x, y: u.y };
  renderTerrain(tileAt(battle, focusTile.x, focusTile.y), unitAt(battle, focusTile.x, focusTile.y));
  renderLog(battle);
  refreshForecast();
  refreshActions();
  document.getElementById('status').textContent =
    battle.mission.name + '. ' + u.name + ' to act. Round ' + battle.round + '.';
}

function refreshForecast() {
  const u = active();
  const target = G.pendingTargetId ? unitById(G.battle, G.pendingTargetId) : null;
  if (!u || !target || !target.alive) { hideForecast(); return; }
  if (G.pendingKind === 'ability') {
    const ability = CLASSES[u.kind].ability;
    renderForecast(u, target, forecast(G.battle, u, target, u, { noCounter: true, ability: ability.name }), ability.name);
  } else {
    renderForecast(u, target, forecast(G.battle, u, target));
  }
}

function refreshActions() {
  const u = active();
  if (G.screen !== 'battle' || !u) {
    renderActions([], 'Begin the campaign to take command of the wardens.', () => {});
    return;
  }
  if (u.side === 'enemy' || G.busy) {
    renderActions([], u.side === 'enemy' ? '⚙ ' + u.name + ' is acting…' : '…', () => {});
    return;
  }
  const ability = CLASSES[u.kind].ability;
  const atk = attackTargets();
  const abTargets = abilityTargets();
  const left = moveBudget() - G.spent;
  renderActions([
    {
      id: 'attack',
      label: G.pendingKind === 'attack' ? '➶ Strike!' : '➶ Attack',
      sub: G.actionUsed ? 'action spent' : atk.length ? atk.length + ' foe' + (atk.length > 1 ? 's' : '') + ' in range · key 1' : 'no foe in range',
      disabled: G.actionUsed || (!atk.length && G.pendingKind !== 'attack'),
      armed: G.mode === 'attack' || G.pendingKind === 'attack',
    },
    {
      id: 'ability',
      label: '✦ ' + ability.name,
      sub: G.actionUsed ? 'action spent' : ability.target === 'self' ? 'key 2 · instant' : abTargets.length + ' target' + (abTargets.length === 1 ? '' : 's') + ' · key 2',
      disabled: G.actionUsed || (ability.target !== 'self' && !abTargets.length),
      armed: G.mode === 'ability',
    },
    {
      id: 'dash', label: '» Dash', sub: '+3 move, uses action',
      disabled: G.actionUsed || u.status.root > 0,
    },
    {
      id: 'undo', label: '↩ Undo move', sub: 'key U',
      disabled: !G.undoFrom || G.actionUsed,
    },
    {
      id: 'wait', label: G.actionUsed ? '✓ End turn' : '⏳ Wait',
      sub: 'key Space', disabled: false,
    },
  ], G.mode === 'ability'
      ? 'Choose a ' + ability.name + ' target · ' + Math.max(0, left) + ' move left'
      : null,
  onActionButton);
}

// ---- campaign / mission flow ---------------------------------------------------

function startCampaign() {
  ensureAudio(); startMusic();
  G.upgrades = [];
  G.stats = { missions: 0, rounds: 0, kills: 0, damage: 0 };
  startMission(0);
}

function startMission(index) {
  G.gen++;
  G.missionIndex = index;
  G.battle = createBattle(index, SEED + index * 101 + G.stats.rounds, G.upgrades);
  G.screen = 'battle';
  G.counted = false;
  G.lastRound = 1;
  G.pendingTargetId = null; G.inspectId = null; G.cursor = null;
  hideOverlay();
  logLine('— Round 1 —');
  logLine(G.battle.mission.intro);
  showBanner(MISSIONS[index].name.split('·')[1]?.trim() || MISSIONS[index].name, false, 1500);
  refreshUI();
  beginActivation();
}

function missionEnded() {
  const battle = G.battle;
  if (!G.counted) {
    G.counted = true;
    G.stats.rounds += battle.round;
    G.stats.kills += battle.kills;
    G.stats.damage += battle.damageDealt;
    if (battle.over === 'victory') G.stats.missions++;
  }
  G.screen = 'end';
  G.pendingTargetId = null;
  refreshUI();
  if (battle.over === 'victory' && G.missionIndex < MISSIONS.length - 1) {
    G.screen = 'upgrade';
    sfx.victory();
    showUpgrade(MISSIONS[G.missionIndex].name, (upgradeId) => {
      G.upgrades.push(upgradeId);
      startMission(G.missionIndex + 1);
    });
  } else if (battle.over === 'victory') {
    sfx.victory();
    const aliveFrac = battle.units.filter((u) => u.side === 'player' && u.alive).length / 5;
    const stars = G.stats.rounds <= 16 && aliveFrac === 1 ? 3 : G.stats.rounds <= 24 ? 2 : 1;
    showEnd(true, { ...G.stats, stars }, startCampaign, toTitle);
  } else {
    sfx.defeat();
    showEnd(false, { ...G.stats, stars: 0 }, () => startMission(G.missionIndex), toTitle);
  }
}

function toTitle() {
  G.gen++;
  G.screen = 'title';
  G.missionIndex = 0;
  G.upgrades = [];
  G.battle = createBattle(0, SEED, []);
  G.battle.log.push('— Round 1 —', G.battle.mission.intro);
  G.pendingTargetId = null;
  showTitle(startCampaign, () => { G.helpReturn = 'title'; showHelp(closeHelp); });
  refreshUI();
}

function closeHelp() {
  if (G.helpReturn === 'title' || G.screen === 'title') {
    showTitle(startCampaign, () => { G.helpReturn = 'title'; showHelp(closeHelp); });
  } else hideOverlay();
  G.helpReturn = null;
}

// ---- activation flow -------------------------------------------------------------

async function beginActivation() {
  const gen = G.gen;
  const battle = G.battle;
  if (checkEnd(battle)) { missionEnded(); return; }
  const u = active();
  if (!u) return;
  if (battle.round > G.lastRound) {
    G.lastRound = battle.round;
    showBanner('Round ' + battle.round, false, 1100);
  }
  G.mode = 'move'; G.spent = 0; G.dashBonus = 0; G.actionUsed = false;
  G.undoFrom = null; G.pendingTargetId = null; G.pendingKind = null; G.inspectId = null;
  u.shield = 0; // shields last until the owner's next activation
  const upkeep = startActivation(battle, u);
  refreshUI();
  if (upkeep.length) {
    G.busy = true; refreshUI();
    await animateEvents(upkeep, gen);
    G.busy = false;
    if (gen !== G.gen) return;
    if (checkEnd(battle)) { missionEnded(); return; }
    if (!u.alive) { endTurn(); return; }
  }
  if (u.side === 'player') {
    sfx.turn();
    refreshUI();
  } else {
    refreshUI();
    enemyTurn(u, gen);
  }
}

async function enemyTurn(u, gen) {
  G.busy = true;
  refreshUI();
  sfx.enemyTurn();
  await sleep(520);
  if (gen !== G.gen || !u.alive) { G.busy = false; return; }
  const plan = aiChoose(G.battle, u);
  if (plan && plan.path.length > 1) {
    await animatePath(u, plan.path, gen);
    u.x = plan.dest.x; u.y = plan.dest.y;
  }
  if (gen !== G.gen) { G.busy = false; return; }
  let events = [];
  if (plan?.action.kind === 'attack') {
    const target = unitById(G.battle, plan.action.targetId);
    if (target?.alive) events = resolveAttack(G.battle, u, target);
  } else if (plan?.action.kind === 'burst') {
    events = sporeBurst(G.battle, u);
  } else {
    logLine(u.name + ' scuttles into position.');
  }
  refreshUI();
  await animateEvents(events, gen);
  G.busy = false;
  if (gen !== G.gen) return;
  if (checkEnd(G.battle)) { missionEnded(); return; }
  endTurn();
}

function endTurn() {
  const u = active();
  if (!u) return;
  G.pendingTargetId = null; G.pendingKind = null; G.mode = 'move';
  endActivation(G.battle, u);
  refreshUI();
  beginActivation();
}

async function maybeAutoEnd() {
  const u = active();
  if (!u || u.side !== 'player' || G.busy) return;
  const reach = currentReach();
  const canStillMove = reach && [...reach.values()].some((n) => n.cost > 0);
  if (G.actionUsed && !canStillMove) {
    G.busy = true; refreshUI();
    await sleep(420);
    G.busy = false;
    if (G.screen === 'battle' && active() === u) endTurn();
  }
}

// ---- player actions ----------------------------------------------------------------

async function doMove(node) {
  const u = active(), gen = G.gen;
  if (!G.undoFrom) G.undoFrom = { x: u.x, y: u.y };
  G.busy = true; G.pendingTargetId = null; G.pendingKind = null;
  refreshUI();
  sfx.move();
  await animatePath(u, node.path, gen);
  u.x = node.x; u.y = node.y;
  G.spent += node.cost;
  G.busy = false;
  if (gen !== G.gen) return;
  refreshUI();
  maybeAutoEnd();
}

async function doStrike(kind) {
  const u = active(), gen = G.gen;
  const target = unitById(G.battle, G.pendingTargetId);
  if (!target) return;
  G.pendingTargetId = null; G.pendingKind = null; G.mode = 'move';
  G.actionUsed = true; G.busy = true;
  refreshUI();
  const events = kind === 'ability'
    ? resolveAbility(G.battle, u, target)
    : resolveAttack(G.battle, u, target);
  refreshUI();
  await animateEvents(events, gen);
  G.busy = false;
  if (gen !== G.gen) return;
  refreshUI();
  if (checkEnd(G.battle)) { missionEnded(); return; }
  maybeAutoEnd();
}

async function doInstantAbility(target) {
  const u = active(), gen = G.gen;
  G.actionUsed = true; G.busy = true; G.mode = 'move';
  G.pendingTargetId = null; G.pendingKind = null;
  refreshUI();
  const events = resolveAbility(G.battle, u, target);
  refreshUI();
  await animateEvents(events, gen);
  G.busy = false;
  if (gen !== G.gen) return;
  refreshUI();
  if (checkEnd(G.battle)) { missionEnded(); return; }
  maybeAutoEnd();
}

function onActionButton(id) {
  if (!isPlayerTurn()) return;
  ensureAudio(); startMusic();
  const u = active();
  if (id === 'attack') {
    if (G.pendingKind === 'attack') { doStrike('attack'); return; }
    G.mode = 'attack'; G.pendingKind = null; G.pendingTargetId = null;
    const targets = attackTargets();
    if (targets.length) { G.pendingTargetId = targets[0].id; G.pendingKind = 'attack'; }
    sfx.select(); refreshUI();
  } else if (id === 'ability') {
    const ability = CLASSES[u.kind].ability;
    if (G.pendingKind === 'ability') { doStrike('ability'); return; }
    if (ability.target === 'self') { doInstantAbility(u); return; }
    G.mode = G.mode === 'ability' ? 'move' : 'ability';
    G.pendingTargetId = null; G.pendingKind = null;
    sfx.select(); refreshUI();
  } else if (id === 'dash') {
    G.actionUsed = true; G.dashBonus += 3; G.mode = 'move';
    G.pendingTargetId = null; G.pendingKind = null;
    logLine(u.name + ' dashes (+3 move).');
    sfx.move(); refreshUI(); maybeAutoEnd();
  } else if (id === 'undo') {
    if (G.undoFrom && !G.actionUsed) {
      u.x = G.undoFrom.x; u.y = G.undoFrom.y;
      G.spent = 0; G.undoFrom = null;
      G.pendingTargetId = null; G.pendingKind = null; G.mode = 'move';
      sfx.select(); refreshUI();
    }
  } else if (id === 'wait') {
    if (!G.actionUsed) logLine(u.name + ' waits, watching the beds.');
    endTurn();
  }
}

// ---- tile interaction ------------------------------------------------------------------

function clickTile(x, y) {
  if (!isPlayerTurn()) return;
  ensureAudio(); startMusic();
  const u = active();
  const occupant = unitAt(G.battle, x, y);

  // Confirm a pending strike by clicking the target again.
  if (occupant && G.pendingTargetId === occupant.id) {
    doStrike(G.pendingKind);
    return;
  }
  // Ability targeting.
  if (G.mode === 'ability' && occupant && abilityTargets().some((t) => t.id === occupant.id)) {
    const ability = CLASSES[u.kind].ability;
    if (ability.target === 'ally') { doInstantAbility(occupant); return; }
    G.pendingTargetId = occupant.id; G.pendingKind = 'ability';
    sfx.select(); refreshUI(); return;
  }
  // Attack targeting.
  if (occupant && occupant.side === 'enemy' && attackTargets().some((t) => t.id === occupant.id)) {
    G.mode = 'attack';
    G.pendingTargetId = occupant.id; G.pendingKind = 'attack';
    G.inspectId = occupant.id;
    sfx.select(); refreshUI(); return;
  }
  // Movement.
  const reach = currentReach();
  const node = reach?.get(key(x, y));
  if (node && node.cost > 0) { doMove(node); return; }
  // Otherwise inspect whatever is there / cancel pending.
  G.inspectId = occupant ? occupant.id : null;
  if (G.pendingTargetId) { G.pendingTargetId = null; G.pendingKind = null; G.mode = 'move'; }
  refreshUI();
}

function tileFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / rect.width * COLS);
  const y = Math.floor((e.clientY - rect.top) / rect.height * ROWS);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

canvas.addEventListener('click', (e) => {
  const t = tileFromEvent(e);
  if (t) { G.cursor = null; clickTile(t.x, t.y); }
});
canvas.addEventListener('mousemove', (e) => {
  const t = tileFromEvent(e);
  if (!t || (G.hover && G.hover.x === t.x && G.hover.y === t.y)) return;
  G.hover = t;
  const occupant = unitAt(G.battle, t.x, t.y);
  G.inspectId = occupant && occupant.id !== active()?.id ? occupant.id : null;
  const u = active();
  const inspect = G.inspectId ? unitById(G.battle, G.inspectId) : null;
  renderUnitCard(inspect && inspect.alive ? inspect : u, { active: !inspect });
  renderTerrain(tileAt(G.battle, t.x, t.y), occupant);
});
canvas.addEventListener('mouseleave', () => { G.hover = null; G.inspectId = null; refreshUI(); });

document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'm') { toggleSound(); return; }
  if (k === 'h') {
    if (G.screen === 'battle') { G.helpReturn = 'battle'; showHelp(closeHelp); }
    return;
  }
  if (!isPlayerTurn()) {
    if (k === 'enter' && G.screen === 'title') startCampaign();
    return;
  }
  const u = active();
  if (k.startsWith('arrow') || ['w', 'a', 's', 'd'].includes(k)) {
    e.preventDefault();
    if (!G.cursor) G.cursor = { x: u.x, y: u.y };
    if (k === 'arrowleft' || k === 'a') G.cursor.x = Math.max(0, G.cursor.x - 1);
    if (k === 'arrowright' || k === 'd') G.cursor.x = Math.min(COLS - 1, G.cursor.x + 1);
    if (k === 'arrowup' || k === 'w') G.cursor.y = Math.max(0, G.cursor.y - 1);
    if (k === 'arrowdown' || k === 's') G.cursor.y = Math.min(ROWS - 1, G.cursor.y + 1);
    G.hover = { ...G.cursor };
    const occupant = unitAt(G.battle, G.cursor.x, G.cursor.y);
    G.inspectId = occupant && occupant.id !== u.id ? occupant.id : null;
    refreshUI();
  } else if (k === 'enter') {
    e.preventDefault();
    if (G.pendingTargetId) doStrike(G.pendingKind);
    else if (G.cursor) clickTile(G.cursor.x, G.cursor.y);
  } else if (k === 'escape') {
    G.pendingTargetId = null; G.pendingKind = null; G.mode = 'move'; G.cursor = null;
    refreshUI();
  } else if (k === '1') onActionButton('attack');
  else if (k === '2') onActionButton('ability');
  else if (k === ' ') { e.preventDefault(); onActionButton('wait'); }
  else if (k === 'u') onActionButton('undo');
  else if (k === 'tab') {
    e.preventDefault();
    const list = G.mode === 'ability' ? abilityTargets() : attackTargets();
    if (!list.length) return;
    const idx = list.findIndex((t) => t.id === G.pendingTargetId);
    const next = list[(idx + 1) % list.length];
    G.pendingTargetId = next.id;
    G.pendingKind = G.mode === 'ability' ? 'ability' : 'attack';
    if (G.mode !== 'ability') G.mode = 'attack';
    G.cursor = { x: next.x, y: next.y };
    refreshUI();
  }
});

function toggleSound() {
  ensureAudio();
  const off = setMuted(!isMuted());
  document.getElementById('btn-sound').classList.toggle('off', off);
  if (!off) startMusic();
}
document.getElementById('btn-sound').addEventListener('click', toggleSound);
document.getElementById('btn-help').addEventListener('click', () => {
  G.helpReturn = G.screen === 'title' ? 'title' : 'battle';
  showHelp(closeHelp);
});
document.getElementById('btn-restart').addEventListener('click', () => {
  if (G.screen === 'battle' || G.screen === 'end' || G.screen === 'upgrade') startMission(G.missionIndex);
});

// ---- animation ---------------------------------------------------------------------------

function tileCenter(x, y) { return { x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 + 3 }; }

function floater(unit, text, color, big = false) {
  const c = tileCenter(unit.x, unit.y);
  G.fx.floaters.push({ x: c.x, y: c.y - 34, text, color, big, t0: now() });
}

function burstParticles(unit, colors, count = 16, spread = 1) {
  const c = tileCenter(unit.x, unit.y);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.4 + Math.random() * 0.9) * spread;
    G.fx.particles.push({
      x: c.x, y: c.y - 8, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.7,
      size: 3 + Math.random() * 4.5, rot: Math.random() * 6,
      color: colors[i % colors.length], t0: now(), dur: 750 + Math.random() * 450,
    });
  }
}

async function animatePath(unit, path, gen) {
  const points = path.map((p) => tileCenter(p.x, p.y));
  const perTile = 105;
  for (let i = 1; i < points.length; i++) {
    const from = points[i - 1], to = points[i];
    unit.face = to.x >= from.x ? 1 : -1;
    const t0 = performance.now();
    sfx.step();
    await new Promise((resolve) => {
      const tick = () => {
        if (gen !== G.gen) { resolve(); return; }
        const t = Math.min(1, (performance.now() - t0) / perTile);
        G.animPos.set(unit.id, {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * (unit.fly ? 13 : 4),
        });
        if (t < 1) requestAnimationFrame(tick); else resolve();
      };
      tick();
    });
  }
  G.animPos.delete(unit.id);
}

async function animateEvents(events, gen) {
  for (const ev of events) {
    if (gen !== G.gen) return;
    const unit = ev.unit ? unitById(G.battle, ev.unit) : null;
    if (ev.type === 'strike') {
      const from = unitById(G.battle, ev.from), to = unitById(G.battle, ev.to);
      if (!from || !to) continue;
      from.face = to.x >= from.x ? 1 : -1;
      if (ev.ranged) {
        sfx.shoot();
        const a = tileCenter(from.x, from.y), b = tileCenter(to.x, to.y);
        G.fx.projectiles.push({
          x0: a.x, y0: a.y - 16, x1: b.x, y1: b.y - 12,
          color: from.side === 'player' ? '#ffe08a' : '#b8e986',
          t0: now(), dur: 360,
        });
        await sleep(380);
      } else {
        sfx.swing();
        const c = tileCenter(from.x, from.y);
        const dx = Math.sign(to.x - from.x) * 17, dy = Math.sign(to.y - from.y) * 12;
        G.animPos.set(from.id, { x: c.x + dx, y: c.y + dy });
        await sleep(170);
        G.animPos.delete(from.id);
        await sleep(90);
      }
    } else if (ev.type === 'damage' && unit) {
      G.flash.set(unit.id, now() + 240);
      floater(unit, '-' + ev.amount, unit.side === 'player' ? '#ff8a75' : '#ffffff', ev.amount >= 12);
      burstParticles(unit, ['#e4572e', '#ffd166', '#f7f0dc'], 9, 0.8);
      sfx.hit();
      refreshUI();
      await sleep(300);
    } else if (ev.type === 'crit' && unit) {
      floater(unit, 'CRITICAL!', '#ffd166', true);
      sfx.crit();
      await sleep(220);
    } else if (ev.type === 'miss' && unit) {
      floater(unit, 'MISS', '#cfe3ff');
      sfx.miss();
      await sleep(280);
    } else if (ev.type === 'heal' && unit) {
      floater(unit, '+' + ev.amount + ' HP', '#7bf0a0');
      burstParticles(unit, ['#7bf0a0', '#fff3c4', '#a8e063'], 12, 0.7);
      sfx.heal();
      refreshUI();
      await sleep(340);
    } else if (ev.type === 'shield' && unit) {
      floater(unit, '⛨ ' + ev.amount, '#7dd3fc');
      await sleep(200);
    } else if (ev.type === 'status' && unit) {
      const label = { poison: '☠ POISONED', root: '⚓ ROOTED', shield: '⛨ SHIELDED' }[ev.status];
      floater(unit, label, ev.status === 'shield' ? '#7dd3fc' : '#ffb59d');
      if (ev.status === 'shield') sfx.shield();
      refreshUI();
      await sleep(280);
    } else if (ev.type === 'death' && unit) {
      floater(unit, 'SCRAPPED', '#ffd166', true);
      burstParticles(unit, unit.side === 'player'
        ? ['#f2a7c3', '#ffd166', '#ffffff'] : ['#b84a39', '#8a8f98', '#ffd166'], 24, 1.25);
      sfx.death();
      refreshUI();
      await sleep(460);
    } else if (ev.type === 'push' && unit) {
      floater(unit, 'GUSTED!', '#aee3ff');
      sfx.gust();
      refreshUI();
      await sleep(320);
    } else if (ev.type === 'burst' && unit) {
      burstParticles(unit, ['#b8e986', '#9c4a8f', '#f3c6ec'], 34, 1.7);
      sfx.gust();
      await sleep(420);
    }
  }
}

// ---- ?shot= scenes: deterministic staged battles for screenshots --------------------------

function place(battle, name, x, y, hp) {
  const u = battle.units.find((v) => v.name === name);
  if (!u) return null;
  u.x = x; u.y = y;
  if (hp) u.hp = hp;
  return u;
}

function stageShot(name) {
  G.screen = 'battle';
  if (name === 'title') {
    G.battle = createBattle(0, SEED, []);
    G.battle.log.push('— Round 1 —', G.battle.mission.intro);
    G.screen = 'title';
    showTitle(startCampaign, () => showHelp(closeHelp));
    refreshUI();
    return;
  }
  if (name === 'cover') {
    G.battle = createBattle(0, SEED, []);
    const b = G.battle;
    place(b, 'Bram', 5, 4, 29).status.poison = 1;
    place(b, 'Odile', 6, 5, 24).shield = 8;
    place(b, 'Fenwick', 6, 3, 26);
    place(b, 'Pell', 4, 5, 28);
    place(b, 'Sora', 7, 4, 19);
    place(b, 'Rust Mite A', 9, 3, 14);
    place(b, 'Rust Mite B', 10, 5, 20);
    place(b, 'Spore Slinger A', 10, 1, 17);
    place(b, 'Bramble Husk A', 8, 6, 31);
    place(b, 'Rust Mite C', 8, 1, 20);
    const orderNames = ['Fenwick', 'Rust Mite A', 'Sora', 'Bramble Husk A', 'Bram',
      'Spore Slinger A', 'Odile', 'Rust Mite B', 'Pell', 'Rust Mite C'];
    b.order = orderNames.map((n) => b.units.find((u) => u.name === n).id);
    b.turnIdx = 0; b.round = 3;
    b.log = ['— Round 3 —', 'Bram hits Rust Mite A for 9.', 'Spore Slinger A poisons Bram.',
      'Odile raises a Shieldwall.', 'Fenwick takes the brass terrace.'];
    G.mode = 'attack';
    G.pendingTargetId = b.units.find((u) => u.name === 'Rust Mite A').id;
    G.pendingKind = 'attack';
    G.hover = { x: 9, y: 3 };
  } else if (name === 'ability') {
    G.missionIndex = 1;
    G.battle = createBattle(1, SEED, ['springs']);
    const b = G.battle;
    place(b, 'Bram', 4, 4, 33);
    place(b, 'Odile', 4, 5, 26);
    place(b, 'Fenwick', 2, 3, 26);
    place(b, 'Pell', 3, 6, 28);
    place(b, 'Sora', 6, 4, 21);
    place(b, 'Sawbot A', 7, 4, 20);
    place(b, 'Bramble Husk A', 9, 4, 38);
    place(b, 'Rust Mite A', 8, 2, 15);
    place(b, 'Spore Slinger A', 10, 1, 22);
    const first = b.units.find((u) => u.name === 'Sora');
    b.order = [first.id, ...b.order.filter((id) => id !== first.id)];
    b.turnIdx = 0; b.round = 2;
    b.log = ['— Round 2 —', 'Fenwick pins Rust Mite A fast.', 'Sora rides the channel wind.',
      'The Sawbot revs at the water\u2019s edge.'];
    G.mode = 'ability';
    G.pendingTargetId = b.units.find((u) => u.name === 'Sawbot A').id;
    G.pendingKind = 'ability';
    G.hover = { x: 7, y: 4 };
  } else if (name === 'boss') {
    G.missionIndex = 2;
    G.battle = createBattle(2, SEED, ['plating', 'edges']);
    const b = G.battle;
    place(b, 'Bram', 5, 4, 27).shield = 8;
    place(b, 'Odile', 6, 4, 30);
    place(b, 'Fenwick', 5, 6, 24);
    place(b, 'Pell', 6, 6, 31);
    place(b, 'Sora', 7, 4, 18);
    place(b, 'Rust Matriarch', 6, 2, 47);
    place(b, 'Sawbot A', 6, 5, 16);
    const first = b.units.find((u) => u.name === 'Odile');
    b.order = [first.id, ...b.order.filter((id) => id !== first.id)];
    b.turnIdx = 0; b.round = 4;
    b.log = ['— Round 4 —', 'The Matriarch bursts spores over the beds!',
      'Pell mends Sora (+12 HP).', 'Odile levels her hedge spear.'];
    G.mode = 'attack';
    G.pendingTargetId = b.units.find((u) => u.boss).id;
    G.pendingKind = 'attack';
    G.hover = { x: 6, y: 2 };
  } else {
    G.battle = createBattle(0, SEED, []);
    G.battle.log.push('— Round 1 —', G.battle.mission.intro);
  }
  G.spent = 0; G.dashBonus = 0; G.actionUsed = false; G.busy = false;
  refreshUI();
}

// ---- render loop & boot ---------------------------------------------------------------------

function frame() {
  const t = now();
  G.fx.floaters = G.fx.floaters.filter((f) => t - f.t0 < 1150);
  G.fx.particles = G.fx.particles.filter((p) => t - p.t0 < p.dur);
  G.fx.projectiles = G.fx.projectiles.filter((p) => t - p.t0 < p.dur + 60);
  if (G.battle) {
    drawBoard(ctx, {
      battle: G.battle, time: t,
      reach: currentReach(), footprint: currentFootprint(),
      targets: currentTargets(), hover: G.hover, cursor: G.cursor,
      path: hoverPath(), activeId: active()?.id,
      pendingTargetId: G.pendingTargetId,
      fx: G.fx, animPos: G.animPos, flash: G.flash, dimActed: true,
    });
  }
  requestAnimationFrame(frame);
}

if (SHOT) stageShot(SHOT);
else toTitle();
requestAnimationFrame(frame);
