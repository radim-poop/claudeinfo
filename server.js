import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Node 20.6+ umí načíst .env bez další závislosti.
try {
  process.loadEnvFile?.(path.join(path.dirname(fileURLToPath(import.meta.url)), '.env'));
} catch {
  /* .env je volitelný */
}

const { generateQuestions } = await import('./lib/generator.js');
const { THEMES, DIRECTIONS, randomThemes } = await import('./lib/themes.js');
const { shuffledLetters, sanitizeLetters, CELL_COUNT } = await import('./lib/letters.js');

const GAME_CODE = process.env.GAME_CODE?.trim();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public');
const PORT = Number(process.env.PORT ?? 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Požadavek je příliš velký.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(new Error('Tělo požadavku není platný JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';

  const target = path.join(PUBLIC, rel);
  // Ochrana proti path traversal – vše musí zůstat uvnitř public/.
  if (!target.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end('Zakázáno');
    return;
  }
  fs.readFile(target, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Nenalezeno');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

function validateRequest(body) {
  const themes = Array.isArray(body.themes)
    ? body.themes.map((t) => String(t).slice(0, 60)).filter(Boolean).slice(0, 8)
    : [];
  if (!themes.length) throw new Error('Vyberte alespoň jedno téma.');
  const difficulty = Math.min(10, Math.max(1, Math.round(Number(body.difficulty) || 5)));
  const direction = String(body.direction ?? 'Vyvážený mix').slice(0, 120);
  const note = String(body.note ?? '').slice(0, 400).trim();
  return { themes, letters: sanitizeLetters(body.letters), difficulty, direction, note };
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/api/config') {
      sendJson(res, 200, {
        themes: THEMES,
        directions: DIRECTIONS,
        hasApiKey: Boolean(process.env.ANTHROPIC_API_KEY),
        requiresCode: Boolean(GAME_CODE),
        cellCount: CELL_COUNT,
      });
      return;
    }

    if (req.method === 'GET' && req.url === '/api/board') {
      sendJson(res, 200, { letters: shuffledLetters() });
      return;
    }

    if (req.method === 'GET' && req.url === '/api/random-themes') {
      sendJson(res, 200, { themes: randomThemes(4) });
      return;
    }

    if (req.method === 'POST' && req.url === '/api/questions') {
      const body = await readBody(req);
      if (GAME_CODE && String(body.code ?? '').trim() !== GAME_CODE) {
        sendJson(res, 401, { error: 'Neplatný herní kód.' });
        return;
      }
      const params = validateRequest(body);
      const started = Date.now();
      const result = await generateQuestions(params);
      console.log(
        `[questions] source=${result.source} písmen=${params.letters.length} ` +
          `obtížnost=${params.difficulty} za ${((Date.now() - started) / 1000).toFixed(1)} s`,
      );
      sendJson(res, 200, {
        source: result.source,
        reason: result.reason ?? null,
        questions: result.questions,
        letters: params.letters,
      });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: 'Nepodporovaná metoda.' });
  } catch (err) {
    console.error('[server]', err);
    sendJson(res, 400, { error: err.message ?? 'Neznámá chyba.' });
  }
});

server.listen(PORT, () => {
  const mode = process.env.ANTHROPIC_API_KEY
    ? 'otázky generuje Claude'
    : 'bez ANTHROPIC_API_KEY – hraje se ze zabudované banky otázek';
  console.log(`\n  AZ pyramida běží na http://localhost:${PORT}`);
  console.log(`  (${mode})\n`);
});
