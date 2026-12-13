// Verdigris Wardens — static design data: terrain, unit classes, missions.
// The clockwork garden is rusting from the roots up. Five wardens hold the
// glasshouses against the mites, husks and sawbots that gnaw the great oak.

export const COLS = 12;
export const ROWS = 9;

// Terrain legend (one char per tile in mission maps).
// cost: movement points to enter (Infinity = impassable for ground units).
// cover: hit-chance penalty for attackers shooting a unit standing here.
// high:  hit/damage bonus for a unit attacking from here.
export const TERRAIN = {
  '.': { name: 'Moss lawn', cost: 1, cover: 0, high: 0, blurb: 'Open ground. No bonus.' },
  'f': { name: 'Fern bed', cost: 1, cover: 20, high: 0, blurb: 'Cover: attackers suffer -20% to hit you.' },
  'H': { name: 'Brass terrace', cost: 2, cover: 0, high: 1, blurb: 'High ground: +15% to hit, +1 damage. Costs 2 to climb.' },
  '~': { name: 'Irrigation channel', cost: Infinity, cover: 0, high: 0, blurb: 'Water. Only the winged Zephyr can cross.' },
  '#': { name: 'Hedge wall', cost: Infinity, cover: 0, high: 0, blurb: 'Impassable. Blocks ranged line of sight.' },
  '+': { name: 'Sunwell', cost: 1, cover: 0, high: 0, heal: 5, blurb: 'Restores 5 HP at the start of your activation.' },
  'm': { name: 'Oil slick', cost: 2, cover: 0, high: 0, blurb: 'Slippery leaked oil. Costs 2 movement to cross.' },
  'r': { name: 'Root tangle', cost: 2, cover: 10, high: 0, blurb: 'Gnarled roots: costs 2, light cover (-10% to be hit).' },
  '=': { name: 'Brass bridge', cost: 1, cover: 0, high: 0, blurb: 'A riveted bridge over the channel. Exposed — no cover.' },
};

// Player classes. range is [min, max] in Manhattan tiles.
export const CLASSES = {
  warden: {
    title: 'Warden', glyph: 'W', color: '#2e8f86', trim: '#ffd166',
    hp: 38, move: 4, atk: 12, def: 4, spd: 5, range: [1, 1], hit: 88,
    weapon: 'Pruning blade',
    ability: { id: 'shieldwall', name: 'Shieldwall', target: 'self',
      text: 'You and adjacent allies gain a 8-point shield until your next turn.' },
    blurb: 'Armoured gardener-knight. Holds the line so others can work.',
  },
  lancer: {
    title: 'Lancer', glyph: 'L', color: '#e07a3f', trim: '#ffe8c9',
    hp: 30, move: 5, atk: 11, def: 2, spd: 7, range: [1, 2], hit: 86,
    weapon: 'Hedge spear',
    ability: { id: 'skewer', name: 'Skewer', target: 'enemy', range: [1, 2],
      text: 'Strike an enemy and the foe directly behind it for full damage.' },
    blurb: 'Reach 2 spear. Pokes over the Warden, skewers lines of mites.',
  },
  arbalist: {
    title: 'Arbalist', glyph: 'A', color: '#7c5cbf', trim: '#e6dcff',
    hp: 26, move: 4, atk: 11, def: 1, spd: 6, range: [2, 4], hit: 84,
    weapon: 'Seed arbalest',
    ability: { id: 'pin', name: 'Pinning Bolt', target: 'enemy', range: [2, 4],
      text: 'A bolt through the foot: damage, and the target is rooted (no move).' },
    blurb: 'Long range, dead zone up close. Loves a brass terrace.',
  },
  tinker: {
    title: 'Tinker', glyph: 'T', color: '#c9a227', trim: '#fff3c4',
    hp: 28, move: 4, atk: 8, def: 2, spd: 6, range: [1, 3], hit: 85,
    weapon: 'Spark wrench',
    ability: { id: 'mend', name: 'Mend', target: 'ally', range: [0, 3],
      text: 'Restore 12 HP to an ally and clear poison and root.' },
    blurb: 'Keeps wardens wound and oiled. The squad\u2019s second health bar.',
  },
  zephyr: {
    title: 'Zephyr', glyph: 'Z', color: '#3f9fd8', trim: '#dff4ff',
    hp: 26, move: 6, atk: 10, def: 1, spd: 9, range: [1, 1], hit: 90, fly: true,
    weapon: 'Gust fan',
    ability: { id: 'gust', name: 'Gust', target: 'enemy', range: [1, 1],
      text: 'Blast an enemy back 2 tiles. Slamming into a wall or unit deals +5.' },
    blurb: 'Winged scout. Flies over channels, shoves foes off terraces.',
  },
};

// Enemy kinds.
export const FOES = {
  mite: {
    title: 'Rust Mite', glyph: 'm', color: '#b84a39', trim: '#ffb59d',
    hp: 20, move: 5, atk: 9, def: 1, spd: 8, range: [1, 1], hit: 84,
    weapon: 'Gnawing jaws', blurb: 'Fast, fragile, always hungry for brass.',
  },
  husk: {
    title: 'Bramble Husk', glyph: 'h', color: '#5d7a35', trim: '#d8e6a3',
    hp: 38, move: 3, atk: 11, def: 4, spd: 3, range: [1, 1], hit: 82,
    weapon: 'Thorn maul', blurb: 'A walking hedge with opinions. Very hard to shift.',
  },
  slinger: {
    title: 'Spore Slinger', glyph: 's', color: '#9c4a8f', trim: '#f3c6ec',
    hp: 22, move: 4, atk: 9, def: 1, spd: 6, range: [2, 3], hit: 83,
    weapon: 'Spore pods', poison: true,
    blurb: 'Lobs poison spores from behind the ferns.',
  },
  sawbot: {
    title: 'Sawbot', glyph: 'x', color: '#8a8f98', trim: '#ffd166',
    hp: 28, move: 5, atk: 12, def: 2, spd: 7, range: [1, 1], hit: 85,
    weapon: 'Circular saw', blurb: 'A runaway pruning machine. Charges the softest target.',
  },
  matriarch: {
    title: 'Rust Matriarch', glyph: 'M', color: '#7e2a4e', trim: '#ffb3cd',
    hp: 56, move: 3, atk: 13, def: 3, spd: 5, range: [1, 2], hit: 86,
    weapon: 'Brood spines', boss: true,
    blurb: 'Mother of every mite in the garden. Bursts spores over a whole bed.',
  },
};

const squad = [
  { cls: 'warden', name: 'Bram' },
  { cls: 'lancer', name: 'Odile' },
  { cls: 'arbalist', name: 'Fenwick' },
  { cls: 'tinker', name: 'Pell' },
  { cls: 'zephyr', name: 'Sora' },
];

export const MISSIONS = [
  {
    name: 'Mission 1 · Dawn Conservatory',
    objective: 'Defeat every rust-creature in the conservatory.',
    intro: 'Dawn light, broken glass, and something gnawing the irrigation pipes.',
    map: [
      '............',
      '.ff....##...',
      '.ff..HH.....',
      '.....HH..f..',
      '..r......ff.',
      '..r..++.....',
      '.....++..m..',
      '.f.......mm.',
      '............',
    ],
    squadAt: [[1, 7], [2, 8], [0, 8], [1, 8], [3, 7]],
    squad,
    foes: [
      { kind: 'mite', at: [9, 2] }, { kind: 'mite', at: [10, 5] },
      { kind: 'slinger', at: [10, 1] }, { kind: 'husk', at: [8, 6] },
      { kind: 'mite', at: [7, 3] },
    ],
  },
  {
    name: 'Mission 2 · Flooded Orangery',
    objective: 'Cross the channels and clear the orangery.',
    intro: 'The sluice burst in the night. Only Sora can fly the channels dry.',
    map: [
      '.....~~.....',
      '.ff..~~..ff.',
      '.....==.....',
      '..H..~~..H..',
      '..H..~~..H..',
      '.....~~..r..',
      '.mm..==..rr.',
      '.mm..~~.....',
      '.....~~..+..',
    ],
    squadAt: [[1, 7], [2, 8], [0, 6], [1, 8], [3, 6]],
    squad,
    foes: [
      { kind: 'mite', at: [8, 2] }, { kind: 'sawbot', at: [9, 5] },
      { kind: 'slinger', at: [11, 1] }, { kind: 'slinger', at: [7, 7] },
      { kind: 'husk', at: [10, 4] }, { kind: 'mite', at: [7, 3] },
      { kind: 'sawbot', at: [11, 7] },
    ],
  },
  {
    name: 'Mission 3 · Heart of the Clockwork Oak',
    objective: 'Destroy the Rust Matriarch.',
    intro: 'Every pipe in the garden leads here. So does every mite.',
    map: [
      '....####....',
      '.f........f.',
      '.f..HHHH..f.',
      '....HHHH....',
      '..r......r..',
      '..r..++..r..',
      '.....++.....',
      '.ff......ff.',
      '............',
    ],
    squadAt: [[4, 8], [5, 8], [3, 8], [6, 8], [7, 7]],
    squad,
    foes: [
      { kind: 'matriarch', at: [6, 2] }, { kind: 'husk', at: [4, 3] },
      { kind: 'slinger', at: [2, 1] },
      { kind: 'slinger', at: [10, 1] }, { kind: 'mite', at: [3, 5] },
      { kind: 'mite', at: [9, 5] }, { kind: 'sawbot', at: [6, 5] },
    ],
  },
];

// Between-mission upgrades: pick one, it lasts the campaign.
export const UPGRADES = [
  { id: 'plating', name: 'Verdigris Plating', text: 'Every warden gains +6 max HP and +1 defence.' },
  { id: 'springs', name: 'Overwound Springs', text: 'Every warden gains +1 movement.' },
  { id: 'edges', name: 'Freshly Honed Edges', text: 'Every warden gains +2 attack.' },
];
