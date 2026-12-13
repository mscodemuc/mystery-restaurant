// Mystery Restaurant – Spielserver (Stufe 4, Teil 1: Grundgerüst).
// - GET /health: zeigt, dass der Server läuft und die Spiel-Logik aus index.html geladen ist.
// - WebSocket /ws: Spieler melden sich mit ihrem Supabase-Token an und treffen sich in einer "Party"
//   (Lobby für Duo/Trio). Die Matches selbst kommen im nächsten Teil.
'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');
const core = require('./core');

const PORT = Number(process.env.PORT) || 8080;
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://slowxwgoegxiirsovkhq.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_OWmOXlWdaAZNpT0CX97YlQ_CvuGn7v3'; // öffentlicher Schlüssel
const ALLOWED_ORIGINS = ['https://mscodemuc.github.io', 'http://localhost:8765'];
const MAX_PARTY = 3;

let game = null, gameErr = null;
try { game = core.load(); } catch (e) { gameErr = e.message; console.error('Spiel-Logik nicht geladen:', e); }

/* ---------- Anmeldung prüfen: das Token muss bei Supabase gültig sein ---------- */
async function whoIs(token) {
  if (!token || typeof token !== 'string' || token.length > 4000) return null;
  try {
    const r = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + token } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? u.id : null;
  } catch (e) { return null; }
}

/* ---------- Partys (Lobby mit bis zu 3 Spielern) ---------- */
const parties = new Map(); // code -> { code, members: Map(userId -> {ws, name, char}) }
const CODE_ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () => { let c; do { c = Array.from({ length: 5 }, () => CODE_ABC[Math.floor(Math.random() * CODE_ABC.length)]).join(''); } while (parties.has(c)); return c; };
const clean = (v, n) => String(v || '').replace(/[<>&"'`]/g, '').slice(0, n);
const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
function partyState(p) { return { t: 'party', code: p.code, members: [...p.members.entries()].map(([id, m]) => ({ id, name: m.name, char: m.char })) }; }
function broadcast(p) { const s = partyState(p); for (const m of p.members.values()) send(m.ws, s); }
function leaveParty(c) {
  if (!c.party) return; const p = parties.get(c.party); c.party = null; if (!p) return;
  p.members.delete(c.user); if (!p.members.size) parties.delete(p.code); else broadcast(p);
}

/* ---------- Server ---------- */
const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(gameErr ? 500 : 200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: !gameErr, game: game ? { chars: game.CHARS.length } : null, error: gameErr, parties: parties.size }));
    return;
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024,
  verifyClient: ({ origin }) => !origin || ALLOWED_ORIGINS.includes(origin) });

wss.on('connection', ws => {
  const c = { user: null, party: null, name: 'Spieler', char: 'paolini' };
  ws.on('message', async raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!c.user) {
      if (m.t !== 'hello') return;
      const id = await whoIs(m.token);
      if (!id) { send(ws, { t: 'error', e: 'login' }); ws.close(); return; }
      c.user = id; c.name = clean(m.name, 16) || 'Spieler'; c.char = clean(m.char, 40) || 'paolini';
      send(ws, { t: 'welcome', id }); return;
    }
    if (m.t === 'create') { leaveParty(c); const p = { code: newCode(), members: new Map() }; parties.set(p.code, p); p.members.set(c.user, { ws, name: c.name, char: c.char }); c.party = p.code; broadcast(p); }
    else if (m.t === 'join') {
      const p = parties.get(clean(m.code, 8).toUpperCase());
      if (!p) { send(ws, { t: 'error', e: 'party_weg' }); return; }
      if (p.members.size >= MAX_PARTY && !p.members.has(c.user)) { send(ws, { t: 'error', e: 'party_voll' }); return; }
      leaveParty(c); p.members.set(c.user, { ws, name: c.name, char: c.char }); c.party = p.code; broadcast(p);
    }
    else if (m.t === 'leave') { leaveParty(c); send(ws, { t: 'party', code: null, members: [] }); }
    else if (m.t === 'char') { c.char = clean(m.char, 40) || c.char; const p = parties.get(c.party); if (p && p.members.has(c.user)) { p.members.get(c.user).char = c.char; broadcast(p); } }
    else if (m.t === 'ping') send(ws, { t: 'pong', at: m.at });
  });
  ws.on('close', () => leaveParty(c));
});

// Verbindungen, die nicht mehr antworten, aufräumen
setInterval(() => { for (const ws of wss.clients) { if (ws.dead) { ws.terminate(); continue; } ws.dead = true; ws.ping(); } }, 30000);
wss.on('connection', ws => ws.on('pong', () => { ws.dead = false; }));

server.listen(PORT, () => console.log('Mystery Restaurant Spielserver auf Port', PORT, gameErr ? '(Spiel-Logik FEHLT: ' + gameErr + ')' : '(Spiel-Logik geladen)'));
module.exports = { server, parties };
