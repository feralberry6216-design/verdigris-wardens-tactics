// Verdigris Wardens — screenshot maker.
// Serves game/ locally, renders each ?shot= scene in headless Chromium at
// 1280x800, and converts the captures to JPEGs in screenshots/.
// Real browser renders of the game's own code; nothing is composited.
// Usage: node take-shots.mjs

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import shots from './shots.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const PORT = 8931;

function findInPlaywrightCache(pattern) {
  const cache = join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cache)) return null;
  for (const dir of readdirSync(cache).sort().reverse()) {
    const base = join(cache, dir);
    const walk = (d, depth) => {
      if (depth > 3) return null;
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (pattern.test(name) && statSync(p).isFile()) return p;
        if (statSync(p).isDirectory()) {
          const found = walk(p, depth + 1);
          if (found) return found;
        }
      }
      return null;
    };
    const found = walk(base, 0);
    if (found) return found;
  }
  return null;
}

const chrome = process.env.CHROME ||
  findInPlaywrightCache(/^chrome$/) ||
  findInPlaywrightCache(/^chrome-headless-shell$/) ||
  'chromium';
const ffmpeg = process.env.FFMPEG ||
  (existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null) ||
  findInPlaywrightCache(/^ffmpeg.*$/) || 'ffmpeg';
console.log('chromium:', chrome);
console.log('ffmpeg:', ffmpeg);

const server = spawn(process.execPath, [join(here, 'serve.ts'), '--port', String(PORT)], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('server did not start')), 8000);
  server.stdout.on('data', (d) => {
    if (String(d).includes('localhost')) { clearTimeout(timer); resolve(); }
  });
});

mkdirSync(join(here, 'screenshots'), { recursive: true });
try {
  for (const shot of shots) {
    const png = join(tmpdir(), 'verdigris-' + shot.name.replace(/\.jpg$/, '.png'));
    const url = 'http://127.0.0.1:' + PORT + '/' + shot.query;
    const run = spawnSync(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      '--window-size=1280,800', '--force-device-scale-factor=1',
      '--virtual-time-budget=5000', '--run-all-compositor-stages-before-draw',
      '--screenshot=' + png, url,
    ], { encoding: 'utf8', timeout: 60000 });
    if (run.status !== 0 || !existsSync(png)) {
      console.error(run.stdout, run.stderr);
      throw new Error('chromium failed for ' + shot.name);
    }
    const out = join(here, 'screenshots', shot.name);
    const conv = spawnSync(ffmpeg, ['-y', '-i', png, '-q:v', '5', out], { encoding: 'utf8' });
    if (conv.status !== 0) throw new Error('ffmpeg failed for ' + shot.name + ': ' + conv.stderr);
    console.log(shot.name, statSync(out).size, 'bytes');
  }
} finally {
  server.kill();
}
console.log('done');
