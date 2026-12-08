// Serveur d'analyse pour l'app : Stockfish natif, plusieurs moteurs en parallèle.
// Aucune dépendance : `node server.mjs`. Réglages par variables d'environnement :
//   PORT (8080), STOCKFISH (chemin du binaire, défaut « stockfish »),
//   ENGINES (nombre de moteurs, défaut = nombre de cœurs), HASH (Mo par moteur, 64),
//   ALLOWED_ORIGINS (origines autorisées, séparées par des virgules ; « * » = toutes),
//   MAX_NODES (plafond par position, 20 000 000), MAX_POSITIONS (par requête, 400).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cpus } from 'node:os';

const env = process.env;
const PORT = Number(env.PORT ?? 8080);
const BIN = env.STOCKFISH ?? 'stockfish';
const ENGINES = Math.max(1, Number(env.ENGINES ?? cpus().length));
const HASH = Number(env.HASH ?? 64);
const MAX_NODES = Number(env.MAX_NODES ?? 20_000_000);
const MAX_POSITIONS = Number(env.MAX_POSITIONS ?? 400);
const ORIGINS = (env.ALLOWED_ORIGINS ?? '*').split(',').map(s => s.trim()).filter(Boolean);
/** Requêtes simultanées par adresse IP (évite qu'un seul client monopolise la machine). */
const PER_IP = 2;

// ───────────── Moteurs ─────────────

class Engine {
  constructor() {
    this.proc = spawn(BIN, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.buf = '';
    this.listeners = new Set();
    this.busy = false;
    this.name = 'Stockfish';
    this.proc.stdout.on('data', d => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        for (const l of [...this.listeners]) l(line);
      }
    });
    this.proc.on('exit', code => {
      console.error(`moteur arrêté (code ${code})`);
      this.dead = true;
    });
  }
  send(cmd) {
    this.proc.stdin.write(cmd + '\n');
  }
  waitFor(pred) {
    return new Promise(resolve => {
      const l = line => {
        if (pred(line)) {
          this.listeners.delete(l);
          resolve(line);
        }
      };
      this.listeners.add(l);
    });
  }
  async init() {
    const idLine = this.waitFor(l => l.startsWith('id name'));
    const ok = this.waitFor(l => l === 'uciok');
    this.send('uci');
    this.name = (await idLine).slice(8);
    await ok;
    this.send('setoption name Threads value 1');
    this.send(`setoption name Hash value ${HASH}`);
    const ready = this.waitFor(l => l === 'readyok');
    this.send('isready');
    await ready;
  }
  /** Analyse une position ; scores renvoyés du point de vue du camp au trait. */
  async analyse(fen, nodes, multipv) {
    const lines = {};
    const onInfo = line => {
      if (!line.startsWith('info ') || !line.includes(' score ') || line.includes('bound')) return;
      const t = line.split(' ');
      const mp = Number(t[t.indexOf('multipv') + 1] || 1);
      const s = t.indexOf('score');
      const pv = t.indexOf('pv');
      lines[mp] = {
        score: { type: t[s + 1], value: Number(t[s + 2]) },
        depth: Number(t[t.indexOf('depth') + 1]),
        pv: pv >= 0 ? t.slice(pv + 1) : [],
      };
    };
    this.listeners.add(onInfo);
    // Table de hachage vidée : même position, même budget → même résultat.
    this.send('ucinewgame');
    this.send(`setoption name MultiPV value ${multipv}`);
    this.send(`position fen ${fen}`);
    const done = this.waitFor(l => l.startsWith('bestmove'));
    this.send(`go nodes ${nodes}`);
    await done;
    this.listeners.delete(onInfo);
    return lines;
  }
}

const engines = [];
const queue = [];

async function startEngines() {
  for (let i = 0; i < ENGINES; i++) {
    const e = new Engine();
    await e.init();
    engines.push(e);
  }
  console.log(`${engines.length} × ${engines[0].name} prêts sur le port ${PORT}`);
}

function pump() {
  for (const e of engines) {
    if (e.busy || e.dead || !queue.length) continue;
    const job = queue.shift();
    if (job.cancelled()) {
      job.resolve(null);
      continue;
    }
    e.busy = true;
    e.analyse(job.fen, job.nodes, job.multipv)
      .then(job.resolve, () => job.resolve(null))
      .finally(() => {
        e.busy = false;
        pump();
      });
  }
}

function enqueue(fen, nodes, multipv, cancelled) {
  return new Promise(resolve => {
    queue.push({ fen, nodes, multipv, cancelled, resolve });
    pump();
  });
}

// ───────────── HTTP ─────────────

const FEN_RE = /^[1-8pnbrqkPNBRQK/]{15,90} [wb] (?:-|[KQkq]{1,4}) (?:-|[a-h][36]) \d{1,3} \d{1,4}$/;
const active = new Map();

function cors(req, res) {
  const origin = req.headers.origin;
  if (ORIGINS.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (origin && ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  // L'app est isolée (COEP) : la réponse doit autoriser l'usage cross-origin.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

function readBody(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) {
        reject(new Error('requête trop grande'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  const url = new URL(req.url, 'http://x');

  if (req.method === 'GET' && url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, engine: engines[0]?.name ?? null, engines: engines.length, queue: queue.length }));
  }

  if (req.method !== 'POST' || url.pathname !== '/analyse') return res.writeHead(404).end();

  const ip = (req.headers['x-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? '').trim();
  if ((active.get(ip) ?? 0) >= PER_IP) return res.writeHead(429).end('trop de requêtes simultanées');

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return res.writeHead(400).end('JSON invalide');
  }
  const fens = Array.isArray(body.fens) ? body.fens : [];
  const nodes = Math.min(MAX_NODES, Math.max(10_000, Number(body.nodes) || 1_000_000));
  const multipv = Math.min(3, Math.max(1, Number(body.multipv) || 1));
  if (!fens.length || fens.length > MAX_POSITIONS || !fens.every(f => typeof f === 'string' && FEN_RE.test(f)))
    return res.writeHead(400).end('positions invalides');

  active.set(ip, (active.get(ip) ?? 0) + 1);
  let closed = false;
  res.on('close', () => (closed = true));
  // Réponse en flux : une ligne JSON par position dès qu'elle est prête.
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  try {
    await Promise.all(
      fens.map((fen, i) =>
        enqueue(fen, nodes, multipv, () => closed).then(lines => {
          if (closed || !lines?.[1]) return;
          res.write(
            JSON.stringify({ i, fen, score: lines[1].score, depth: lines[1].depth, pv: lines[1].pv.slice(0, 16), second: lines[2]?.score ?? null }) + '\n',
          );
        }),
      ),
    );
  } finally {
    const n = (active.get(ip) ?? 1) - 1;
    if (n > 0) active.set(ip, n);
    else active.delete(ip);
    res.end();
  }
});

startEngines()
  .then(() => server.listen(PORT))
  .catch(e => {
    console.error('Impossible de démarrer Stockfish :', e.message);
    process.exit(1);
  });
