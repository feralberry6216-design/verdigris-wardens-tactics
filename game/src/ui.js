// Verdigris Wardens — DOM chrome around the board: turn-order strip, unit
// card, attack forecast, action buttons, terrain readout, battle log and
// the title / help / upgrade / end screens. main.js owns game state.

import { CLASSES, FOES, TERRAIN, UPGRADES } from './data.js';
import { drawUnitGlyph } from './render.js';

const $ = (id) => document.getElementById(id);

export function portraitCanvas(unit, size = 96) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  drawUnitGlyph(ctx, { ...unit, face: 1 }, size / 2, size / 2 + 6, size * 0.92, 900);
  return c;
}

export function renderObjective(battle) {
  const foes = battle.units.filter((u) => u.alive && u.side === 'enemy').length;
  const boss = battle.units.find((u) => u.boss && u.alive);
  $('mission-line').textContent = battle.mission.name;
  $('objective').innerHTML =
    battle.mission.objective +
    ' <span class="foes-left">· ' + foes + (foes === 1 ? ' foe' : ' foes') + ' left' +
    (boss ? ' · Matriarch ' + boss.hp + '/' + boss.maxHp + ' HP' : '') + '</span>';
}

export function renderTurnStrip(battle, activeId) {
  const strip = $('turnstrip');
  strip.innerHTML = '';
  $('round-label').textContent = 'Round ' + battle.round;
  const ids = battle.order.slice(battle.turnIdx);
  ids.forEach((id, i) => {
    const u = battle.units.find((v) => v.id === id);
    if (!u || !u.alive) return;
    if (i > 0) {
      const arrow = document.createElement('span');
      arrow.className = 'chip-arrow'; arrow.textContent = '›';
      strip.appendChild(arrow);
    }
    const chip = document.createElement('div');
    chip.className = 'chip' + (u.side === 'enemy' ? ' enemy' : '') + (id === activeId ? ' active' : '');
    chip.title = u.name + ' — ' + u.title + ' · ' + u.hp + '/' + u.maxHp + ' HP';
    chip.appendChild(portraitCanvas(u, 60));
    const label = document.createElement('span');
    label.textContent = u.side === 'player' ? u.name : u.title.replace('Rust ', '').replace('Bramble ', '').replace('Spore ', '');
    const hp = document.createElement('span');
    hp.className = 'chip-hp'; hp.textContent = u.hp + '♥';
    chip.append(label, hp);
    strip.appendChild(chip);
  });
  // A peek at who opens next round.
  const nextFirst = [...battle.units].filter((u) => u.alive)
    .sort((a, b) => b.init - a.init)[0];
  if (nextFirst && ids.length > 1) {
    const arrow = document.createElement('span');
    arrow.className = 'chip-arrow'; arrow.textContent = '↻';
    arrow.title = 'Next round opens with ' + nextFirst.name;
    strip.appendChild(arrow);
  }
}

export function renderUnitCard(unit, opts = {}) {
  const el = $('unit-card');
  const spec = unit.side === 'player' ? CLASSES[unit.kind] : FOES[unit.kind];
  el.className = 'panel' + (unit.side === 'enemy' ? ' enemy' : '');
  el.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'uc-head';
  head.appendChild(portraitCanvas(unit));
  const titles = document.createElement('div');
  const statusBits = [];
  if (unit.status.poison > 0) statusBits.push('<span class="bad">☠ Poisoned (' + unit.status.poison + ')</span>');
  if (unit.status.root > 0) statusBits.push('<span class="bad">⚓ Rooted — cannot move</span>');
  if (unit.shield > 0) statusBits.push('<span class="good">⛨ Shield ' + unit.shield + '</span>');
  if (unit.fly) statusBits.push('<span class="good">🪽 Flying</span>');
  titles.innerHTML =
    '<div class="uc-name">' + unit.name + (opts.active ? ' <span style="color:#b98a2f;font-size:14px">● acting</span>' : '') + '</div>' +
    '<div class="uc-title">' + unit.title + ' · ' + spec.weapon + '</div>' +
    '<div class="uc-blurb">' + spec.blurb + '</div>';
  head.appendChild(titles);
  el.appendChild(head);

  const hpbar = document.createElement('div');
  hpbar.className = 'hpbar';
  hpbar.innerHTML = '<i style="width:' + Math.max(0, unit.hp / unit.maxHp * 100) + '%"></i>' +
    '<span>' + unit.hp + ' / ' + unit.maxHp + ' HP' + (unit.shield ? '  (+' + unit.shield + ' shield)' : '') + '</span>';
  el.appendChild(hpbar);

  const stats = document.createElement('div');
  stats.className = 'stat-grid';
  const rangeText = unit.range[0] === unit.range[1] ? String(unit.range[0]) : unit.range[0] + '–' + unit.range[1];
  for (const [value, label] of [
    [unit.move, 'Move'], [rangeText, 'Range'], [unit.atk, 'Attack'], [unit.def, 'Defence'],
  ]) {
    const d = document.createElement('div');
    d.className = 'stat';
    d.innerHTML = '<b>' + value + '</b><span>' + label + '</span>';
    stats.appendChild(d);
  }
  el.appendChild(stats);

  if (spec.ability) {
    const ab = document.createElement('div');
    ab.className = 'ability-line';
    ab.innerHTML = '✦ <b>' + spec.ability.name + '</b> — ' + spec.ability.text;
    el.appendChild(ab);
  }
  if (statusBits.length) {
    const st = document.createElement('div');
    st.className = 'status-line';
    st.innerHTML = statusBits.join(' &nbsp;·&nbsp; ');
    el.appendChild(st);
  }
}

export function renderForecast(attacker, defender, fc, abilityName = null) {
  const el = $('forecast');
  el.hidden = false;
  el.innerHTML = '';
  const h = document.createElement('h2');
  h.textContent = abilityName ? 'Ability forecast · ' + abilityName : 'Attack forecast';
  el.appendChild(h);
  const vs = document.createElement('div');
  vs.className = 'fc-vs';
  vs.appendChild(portraitCanvas(attacker, 80));
  const names = document.createElement('span');
  names.innerHTML = attacker.name + ' <span class="fc-arrow">➶</span> ' + defender.name +
    '<br><small style="font-weight:600;color:#96703c">' + defender.hp + '/' + defender.maxHp + ' HP' +
    (defender.shield ? ' + ' + defender.shield + ' shield' : '') + '</small>';
  vs.appendChild(names);
  const foePic = portraitCanvas(defender, 80);
  foePic.className = 'foe';
  vs.appendChild(foePic);
  el.appendChild(vs);

  const nums = document.createElement('div');
  nums.className = 'fc-numbers';
  const cells = [
    [fc.hit + '%', 'To hit', ''],
    [String(fc.dmg), 'Damage', ''],
    [fc.critDmg + ' · ' + fc.crit + '%', 'Critical', ''],
  ];
  if (fc.killChance) cells.push([fc.killChance + '%', 'Kill chance', 'kill']);
  for (const [value, label, cls] of cells) {
    const d = document.createElement('div');
    d.className = 'fc-num ' + cls;
    d.innerHTML = '<b>' + value + '</b><span>' + label + '</span>';
    nums.appendChild(d);
  }
  el.appendChild(nums);

  if (fc.mods.length) {
    const ul = document.createElement('ul');
    for (const m of fc.mods) {
      const li = document.createElement('li');
      const bits = [];
      if (m.hit) bits.push((m.hit > 0 ? '+' : '') + m.hit + '% hit');
      if (m.dmg) bits.push((m.dmg > 0 ? '+' : '') + m.dmg + ' dmg');
      li.innerHTML = '<span>' + m.label + '</span><span class="' +
        (m.hit + m.dmg >= 0 ? 'plus' : 'minus') + '">' + (bits.join(' · ') || '—') + '</span>';
      ul.appendChild(li);
    }
    el.appendChild(ul);
  }
  if (fc.counter) {
    const c = document.createElement('div');
    c.className = 'fc-counter';
    c.textContent = '⚠ ' + defender.name + ' will counter: ' + fc.counter.dmg +
      ' damage at ' + fc.counter.hit + '% if it survives.';
    el.appendChild(c);
  } else {
    const c = document.createElement('div');
    c.className = 'fc-counter';
    c.style.color = '#2f7d4f';
    c.textContent = '✓ No counterattack — out of its reach.';
    el.appendChild(c);
  }
  // No confirm line here: the hint bar under the board carries it, and the
  // panel space belongs to the numbers.
}

export function hideForecast() { $('forecast').hidden = true; }

// buttons: [{id,label,sub,disabled,armed}] plus an optional note line.
export function renderActions(buttons, note, onClick) {
  const el = $('actions');
  el.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'act-btn' + (b.armed ? ' armed' : '');
    btn.disabled = !!b.disabled;
    btn.innerHTML = b.label + (b.sub ? '<small>' + b.sub + '</small>' : '');
    btn.addEventListener('click', () => onClick(b.id));
    el.appendChild(btn);
  }
  if (note) {
    const n = document.createElement('div');
    n.className = 'act-note'; n.textContent = note;
    el.appendChild(n);
  }
}

export function renderTerrain(ch, occupant = null) {
  const t = TERRAIN[ch];
  const el = $('terrain-info');
  const tag = t.cover ? 'COVER −' + t.cover + '%'
    : t.high ? 'HIGH GROUND'
    : t.heal ? 'HEALS +' + t.heal
    : !isFinite(t.cost) ? 'IMPASSABLE'
    : t.cost > 1 ? 'COSTS ' + t.cost : 'OPEN';
  el.innerHTML = '<span class="t-tag">' + tag + '</span><b>' + t.name + '</b>' +
    (occupant ? ' — ' + occupant.name + ' (' + occupant.title + ')' : '') +
    '<br>' + t.blurb;
}

export function renderLog(battle) {
  const el = $('log');
  el.innerHTML = '';
  for (const line of battle.log.slice(-40)) {
    const li = document.createElement('li');
    li.textContent = line;
    if (line.startsWith('—')) li.className = 'round';
    el.appendChild(li);
  }
  el.scrollTop = el.scrollHeight;
}

export function showBanner(text, enemy = false, ms = 1300) {
  const b = $('banner');
  b.textContent = text;
  b.className = enemy ? 'enemy' : '';
  b.hidden = false;
  clearTimeout(showBanner.timer);
  showBanner.timer = setTimeout(() => { b.hidden = true; }, ms);
}

// ---- Overlay screens ---------------------------------------------------------

function overlayCard(html) {
  const ov = $('overlay');
  ov.innerHTML = '<div class="card">' + html + '</div>';
  ov.hidden = false;
  return ov.querySelector('.card');
}
export function hideOverlay() { $('overlay').hidden = true; }

export function showTitle(onStart, onHelp) {
  const card = overlayCard(
    '<div style="font-size:40px;color:#ffd166">❦</div>' +
    '<h2>Verdigris Wardens</h2>' +
    '<p class="sub">The clockwork garden is rusting from the roots up.<br>' +
    'Five wardens. Three glasshouses. One very large mite.</p>' +
    '<div class="squad-row"></div>' +
    '<p>Out-think the rust: claim the <b>brass terraces</b>, hide in the <b>ferns</b>, ' +
    'flank for bonus damage, and check every <b>forecast</b> before you strike.</p>' +
    '<button class="big-btn" id="ov-start" type="button">▶ &nbsp;Begin the campaign</button>' +
    '<div><button class="big-btn" id="ov-help" type="button" ' +
    'style="background:rgba(255,255,255,0.12);color:#f7f0dc;border-color:rgba(255,255,255,0.4);font-size:15px;padding:9px 22px">How to play</button></div>');
  const row = card.querySelector('.squad-row');
  const roster = [
    ['warden', 'Bram', 'Warden · shield'], ['lancer', 'Odile', 'Lancer · reach 2'],
    ['arbalist', 'Fenwick', 'Arbalist · range 4'], ['tinker', 'Pell', 'Tinker · mends'],
    ['zephyr', 'Sora', 'Zephyr · flies'],
  ];
  for (const [kind, name, role] of roster) {
    const fig = document.createElement('figure');
    fig.appendChild(portraitCanvas({ side: 'player', kind, id: kind.length, face: 1 }, 168));
    const cap = document.createElement('figcaption');
    cap.innerHTML = name + '<span class="role">' + role + '</span>';
    fig.appendChild(cap);
    row.appendChild(fig);
  }
  card.querySelector('#ov-start').addEventListener('click', onStart);
  card.querySelector('#ov-help').addEventListener('click', onHelp);
}

export function showHelp(onClose) {
  const card = overlayCard(
    '<h2 style="font-size:34px">How to play</h2>' +
    '<p>Units act one at a time in <b>initiative order</b> (the strip up top). ' +
    'On a warden\u2019s turn they may <b>move</b> and take <b>one action</b>, in either order.</p>' +
    '<div class="help-grid">' +
    '<div><b>Blue squares</b> — where you can move; the number is the movement cost.</div>' +
    '<div><b>Red squares</b> — your attack footprint from where you stand.</div>' +
    '<div><b>Click a ringed foe</b> — see the forecast: hit %, damage, every modifier named, and the counterattack.</div>' +
    '<div><b>Click again / Enter</b> — strike. <b>Esc</b> cancels.</div>' +
    '<div><b>Fern beds</b> give cover (−20% to be hit). <b>Brass terraces</b> are high ground (+15%, +1 dmg).</div>' +
    '<div><b>Flanking</b>: strike a foe an ally already touches for +15% and +2 damage.</div>' +
    '<div><b>Sunwells</b> heal 5. <b>Oil &amp; roots</b> cost 2. <b>Channels</b> need wings. <b>Hedges</b> block shots.</div>' +
    '<div><b>Abilities</b> (key 2): Shieldwall, Skewer, Pinning Bolt, Mend, Gust.</div>' +
    '<div><b>Dash</b> trades your action for +3 move. <b>U</b> undoes a move before you act.</div>' +
    '<div><b>Keyboard</b>: arrows + Enter, 1 attack, 2 ability, Space wait, Tab cycles targets, M mute.</div>' +
    '</div>' +
    '<p class="sub">Clear all three glasshouses. Between missions, pick one upgrade for the whole squad.</p>' +
    '<button class="big-btn" id="ov-close" type="button">Back to the garden</button>');
  card.querySelector('#ov-close').addEventListener('click', onClose);
}

export function showUpgrade(missionName, onPick) {
  const card = overlayCard(
    '<div class="stars">★★★</div>' +
    '<h2 style="font-size:36px">Glasshouse cleared!</h2>' +
    '<p>' + missionName + ' is safe — for now. The tinker offers one improvement ' +
    'before the next door creaks open:</p>' +
    '<div class="choices"></div>');
  const wrap = card.querySelector('.choices');
  for (const up of UPGRADES) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'choice-btn';
    btn.innerHTML = '✦ ' + up.name + '<small>' + up.text + '</small>';
    btn.addEventListener('click', () => onPick(up.id));
    wrap.appendChild(btn);
  }
}

export function showEnd(victory, stats, onAgain, onTitle) {
  const stars = victory ? '★'.repeat(stats.stars) + '☆'.repeat(3 - stats.stars) : '';
  const card = overlayCard(
    (victory ? '<div class="stars">' + stars + '</div>' : '<div style="font-size:40px">🥀</div>') +
    '<h2 style="font-size:40px">' + (victory ? 'The garden blooms again' : 'The rust takes the garden') + '</h2>' +
    '<p class="sub">' + (victory
      ? 'The Matriarch is scrap, the pipes run clear, and somewhere a gear turns the right way.'
      : 'Every warden is down. The mites inherit the glasshouses — this time.') + '</p>' +
    '<div class="stats">' +
    '<div><b>' + stats.missions + '</b><span>Missions won</span></div>' +
    '<div><b>' + stats.rounds + '</b><span>Rounds</span></div>' +
    '<div><b>' + stats.kills + '</b><span>Foes scrapped</span></div>' +
    '<div><b>' + stats.damage + '</b><span>Damage dealt</span></div>' +
    '</div>' +
    '<button class="big-btn" id="ov-again" type="button">' +
    (victory ? '▶ &nbsp;Play the campaign again' : '↺ &nbsp;Retry the mission') + '</button>' +
    '<div><button class="big-btn" id="ov-title" type="button" ' +
    'style="background:rgba(255,255,255,0.12);color:#f7f0dc;border-color:rgba(255,255,255,0.4);font-size:15px;padding:9px 22px">Title screen</button></div>');
  card.querySelector('#ov-again').addEventListener('click', onAgain);
  card.querySelector('#ov-title').addEventListener('click', onTitle);
}
