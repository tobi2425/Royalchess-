// RoyalChess-Server: Auslieferung der App, Konten, Matchmaking, autoritative Partien, Elo, Stockfish-Anti-Cheat
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');
const C = require('./chess.js');

/* ---- Einstellungen Anti-Cheat (bei Bedarf anpassen) ---- */
const AC = { minMoves: 15, match: 0.80, acpl: 10, strikes: 2, movetime: 120 };

const FILES = { '/': 'index.html', '/index.html': 'index.html', '/style.css': 'style.css', '/app.js': 'app.js', '/chess.js': 'chess.js',
  '/sw.js': 'sw.js', '/manifest.json': 'manifest.json', '/icon-192.png': 'icon-192.png', '/icon-512.png': 'icon-512.png', '/apple-touch-icon.png': 'apple-touch-icon.png' };
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/manifest+json', '.png': 'image/png' };
const DBF = path.join(process.env.DATA_DIR || __dirname, 'data.json');
let DB = { users: {}, reports: [] };
try { DB = JSON.parse(fs.readFileSync(DBF)); } catch {}
const saveDB = () => fs.writeFile(DBF, JSON.stringify(DB), () => {});
const send = (ws, o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');

const srv = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/top') {
    const top = Object.values(DB.users).filter(u => u.games > 0 && !u.suspended).sort((a, b) => b.elo - a.elo).slice(0, 10).map(u => ({ name: u.name, elo: u.elo, games: u.games }));
    res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(top));
  }
  const f = FILES[url];
  if (!f) { res.writeHead(404); return res.end('Nicht gefunden'); }
  fs.readFile(path.join(__dirname, f), (e, d) => {
    if (e) { res.writeHead(500); return res.end('Fehler'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] }); res.end(d);
  });
});

/* ---- Stockfish (UCI über ein installiertes „stockfish“-Programm) ---- */
let sf = null, sfBuf = '', sfCb = null;
function sfStart() {
  try {
    sf = spawn(process.env.STOCKFISH || 'stockfish');
    sf.on('error', () => { sf = null; console.log('Stockfish nicht gefunden – Anti-Cheat-Analyse ist deaktiviert.'); });
    sf.stdin.on('error', () => {});
    sf.stdout.on('data', d => { sfBuf += d; let i; while ((i = sfBuf.indexOf('\n')) >= 0) { const l = sfBuf.slice(0, i).trim(); sfBuf = sfBuf.slice(i + 1); if (sfCb) sfCb(l); } });
    sf.stdin.write('uci\nsetoption name Threads value 1\nisready\n');
  } catch { sf = null; }
}
const sqn = n => 'abcdefgh'[n & 7] + (8 - (n >> 3));
const uci = m => sqn(m.f) + sqn(m.t) + (m.p || '');
const evalPos = mv => new Promise(res => {
  let sc = 0; const to = setTimeout(() => { sfCb = null; res({ sc: 0, best: '' }); }, 5000);
  sfCb = l => {
    const m = l.match(/score (cp|mate) (-?\d+)/);
    if (m && l.includes(' pv ')) sc = m[1] === 'cp' ? +m[2] : (+m[2] > 0 ? 1000 : -1000);
    if (l.startsWith('bestmove')) { clearTimeout(to); sfCb = null; res({ sc: Math.max(-1000, Math.min(1000, sc)), best: l.split(' ')[1] }); }
  };
  sf.stdin.write(`position startpos moves ${mv.join(' ')}\ngo movetime ${AC.movetime}\n`);
});
let chain = Promise.resolve();
const analyze = g => (chain = chain.then(() => doAnalyze(g)).catch(() => {}));
async function doAnalyze(g) {
  if (!sf || g.mv.length < 24) return;
  const mv = g.mv.slice(0, 100).map(uci), S = [];
  for (let i = 0; i < mv.length; i++) S.push(await evalPos(mv.slice(0, i)));
  for (const col of ['w', 'b']) {
    let n = 0, hit = 0, loss = 0;
    for (let i = 6; i < S.length - 1; i++) {
      if ((i % 2 ? 'b' : 'w') !== col || Math.abs(S[i].sc) > 600) continue; // Eröffnung und entschiedene Stellungen ausgenommen
      n++; if (mv[i] === S[i].best) hit++;
      loss += Math.min(300, Math.max(0, S[i].sc + S[i + 1].sc));
    }
    if (n >= AC.minMoves && hit / n >= AC.match && loss / n <= AC.acpl) {
      const u = g.p[col].user;
      u.flags = (u.flags || 0) + 1;
      const info = { user: u.name, date: new Date().toISOString(), moves: n, match: Math.round(hit / n * 100), acpl: Math.round(loss / n) };
      DB.reports.push(info); if (u.flags >= AC.strikes) u.suspended = true;
      console.log('ANTI-CHEAT', info, u.suspended ? '→ Konto gesperrt' : ''); saveDB();
    }
  }
}

/* ---- Partien ---- */
const wss = new WebSocketServer({ server: srv, maxPayload: 2048 });
const queue = new Map();

function finish(g, txt, w) {
  if (g.over) return; g.over = 1; clearTimeout(g.to);
  const U = g.p.w.user, V = g.p.b.user, sw = w === 'w' ? 1 : w === 'b' ? 0 : .5;
  const ea = 1 / (1 + 10 ** ((V.elo - U.elo) / 400)), K = u => (u.games < 30 ? 32 : 16);
  const dU = Math.round(K(U) * (sw - ea)), dV = Math.round(K(V) * ((1 - sw) - (1 - ea)));
  U.elo = Math.max(100, U.elo + dU); V.elo = Math.max(100, V.elo + dV); U.games++; V.games++;
  if (w === 'w') { U.w++; V.l++; } else if (w === 'b') { V.w++; U.l++; } else { U.d++; V.d++; }
  send(g.p.w, { t: 'end', txt, w, elo: U.elo, delta: dU }); send(g.p.b, { t: 'end', txt, w, elo: V.elo, delta: dV });
  saveDB(); analyze(g);
}
const setClock = g => { clearTimeout(g.to); if (g.time && !g.over) g.to = setTimeout(() => finish(g, 'Zeit abgelaufen', g.s.t === 'w' ? 'b' : 'w'), g.t[g.s.t] * 1000 + 300); };
function pair(a, b) { // a wartete zuerst, seine Bedenkzeit gilt
  const aw = Math.random() < .5, s = C.fen(C.START);
  const g = { s, mv: [], keys: [C.key(s)], p: { w: aw ? a : b, b: aw ? b : a }, time: a.time, t: { w: a.time, b: a.time }, lt: Date.now(), over: 0 };
  a.g = b.g = g;
  send(a, { t: 'start', color: aw ? 'w' : 'b', opp: b.user.name, elo: b.user.elo, time: a.time });
  send(b, { t: 'start', color: aw ? 'b' : 'w', opp: a.user.name, elo: a.user.elo, time: a.time });
  setClock(g);
}
function leave(ws) {
  if (queue.get(ws.key) === ws) queue.delete(ws.key);
  const g = ws.g; if (g && !g.over) finish(g, 'Gegner hat die Partie verlassen', ws === g.p.w ? 'b' : 'w');
  ws.g = null;
}
function onMove(ws, mm) {
  const g = ws.g; if (!g || g.over || !mm) return;
  const col = ws === g.p.w ? 'w' : 'b'; if (g.s.t !== col) return;
  const now = Date.now();
  if (g.time) { g.t[col] -= (now - g.lt) / 1000; if (g.t[col] <= 0) return finish(g, 'Zeit abgelaufen', col === 'w' ? 'b' : 'w'); }
  g.lt = now;
  const x = C.legal(g.s).find(q => q.f === mm.f && q.t === mm.t && q.p === mm.p);
  if (!x) return send(ws, { t: 'err', m: 'Ungültiger Zug.' });
  g.mv.push(x); g.s = C.make(g.s, x);
  send(col === 'w' ? g.p.b : g.p.w, { t: 'move', m: x });
  const k = C.key(g.s); g.keys.push(k);
  if (!C.legal(g.s).length) return finish(g, C.inChk(g.s) ? 'Schachmatt' : 'Patt – Remis', C.inChk(g.s) ? col : 0);
  if (g.s.hm >= 100) return finish(g, 'Remis (50-Züge-Regel)', 0);
  if (g.keys.filter(y => y === k).length >= 3) return finish(g, 'Remis (Stellungswiederholung)', 0);
  if (C.insuff(g.s.b)) return finish(g, 'Remis (zu wenig Material)', 0);
  setClock(g);
}

/* ---- Konten ---- */
const NAME = /^[\wÄÖÜäöüß.-]{3,16}$/;
function loggedIn(ws, u) { u.tok = crypto.randomBytes(16).toString('hex'); ws.user = u; saveDB(); send(ws, { t: 'authok', name: u.name, elo: u.elo, tok: u.tok }); }

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'auth') {
      const n = String(m.name || '').trim(), pw = String(m.pw || ''), k = n.toLowerCase();
      if (!NAME.test(n) || pw.length < 6) return send(ws, { t: 'err', m: 'Name: 3–16 Zeichen (Buchstaben/Ziffern), Passwort: mindestens 6 Zeichen.' });
      let u = DB.users[k];
      if (m.reg) {
        if (u) return send(ws, { t: 'err', m: 'Dieser Name ist schon vergeben.' });
        const salt = crypto.randomBytes(16).toString('hex');
        u = DB.users[k] = { name: n, salt, hash: hash(pw, salt), elo: 1200, games: 0, w: 0, l: 0, d: 0, flags: 0 };
      } else if (!u || !crypto.timingSafeEqual(Buffer.from(hash(pw, u.salt)), Buffer.from(u.hash))) return send(ws, { t: 'err', m: 'Name oder Passwort falsch.' });
      loggedIn(ws, u);
    } else if (m.t === 'resume') {
      const u = Object.values(DB.users).find(x => x.tok && x.tok === m.tok);
      if (u) { ws.user = u; send(ws, { t: 'authok', name: u.name, elo: u.elo, tok: u.tok }); }
      else send(ws, { t: 'err', m: 'Sitzung abgelaufen – bitte neu anmelden.', bad: 1 });
    } else if (m.t === 'logout') { leave(ws); ws.user = null; }
    else if (m.t === 'find') {
      if (!ws.user) return send(ws, { t: 'err', m: 'Bitte zuerst anmelden.', bad: 1 });
      if (ws.user.suspended) return send(ws, { t: 'err', m: 'Dein Konto ist wegen des Anti-Cheat-Systems zur Überprüfung gesperrt.' });
      leave(ws);
      const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      ws.time = [0, 60, 180, 300, 600].includes(+m.time) ? +m.time : 0;
      ws.key = code ? 'r:' + code : 'q:' + ws.time;
      const w = queue.get(ws.key);
      if (w && w !== ws && w.user !== ws.user && w.readyState === 1) { queue.delete(ws.key); pair(w, ws); }
      else queue.set(ws.key, ws);
    } else if (m.t === 'cancel') leave(ws);
    else if (m.t === 'move') onMove(ws, m.m);
    else if (m.t === 'resign' && ws.g && !ws.g.over) finish(ws.g, 'Aufgabe', ws === ws.g.p.w ? 'b' : 'w');
  });
  ws.on('close', () => leave(ws));
});

sfStart();
const PORT = process.env.PORT || 3000;
srv.listen(PORT, () => console.log('RoyalChess läuft auf http://localhost:' + PORT));
