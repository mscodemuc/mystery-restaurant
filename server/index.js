// Mystery Restaurant – Spielserver (Stufe 4, Teil 1: Grundgerüst).
// - GET /health: zeigt, dass der Server läuft und die Spiel-Logik aus index.html geladen ist.
// - WebSocket /ws: Spieler melden sich mit ihrem Supabase-Token an und treffen sich in einer "Party"
//   (Lobby für Duo/Trio). Die Matches selbst kommen im nächsten Teil.
'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');
const core = require('./core');
const { Match } = require('./match');

const PORT = Number(process.env.PORT) || 8080;
const SUPABASE_URL = process.env.SUPABASE_URL || 'https://slowxwgoegxiirsovkhq.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY || 'sb_publishable_OWmOXlWdaAZNpT0CX97YlQ_CvuGn7v3'; // öffentlicher Schlüssel
const ALLOWED_ORIGINS = ['https://mscodemuc.github.io', 'http://localhost:8765'];
const MAX_PARTY = 3;
const users = new Map(); // userId -> Verbindung (für Einladungen)
const matches = new Set();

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
    res.end(JSON.stringify({ ok: !gameErr, game: game ? { chars: game.CHARS.length } : null, error: gameErr, parties: parties.size, matches: matches.size, online: users.size }));
    return;
  }
  res.writeHead(404); res.end();
});
const MAX_MATCHES = 25; // mehr schafft der kleine Server nicht
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024,
  verifyClient: ({ origin }) => !origin || ALLOWED_ORIGINS.includes(origin) });

wss.on('connection', ws => {
  const c = { ws, user: null, party: null, name: 'Spieler', char: 'paolini', tokens: 80, last: Date.now(), invAt: 0, hello: false };
  ws.on('message', async raw => {
    // Schutz gegen Nachrichten-Flut: höchstens ~40 pro Sekunde, sonst Verbindung trennen
    const now = Date.now(); c.tokens = Math.min(80, c.tokens + (now - c.last) * 0.04); c.last = now;
    if (--c.tokens < 0) { ws.close(); return; }
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (!c.user) {
      if (m.t !== 'hello' || c.hello) return;
      c.hello = true;
      const id = await whoIs(m.token); c.hello = false;
      if (!id) { send(ws, { t: 'error', e: 'login' }); ws.close(); return; }
      c.user = id; c.name = clean(m.name, 16) || 'Spieler'; c.char = clean(m.char, 40) || 'paolini'; c.skin = clean(m.skin, 40) || null; ws.c = c;
      const old = users.get(id); if (old && old.ws !== ws) old.ws.close(); users.set(id, c);
      send(ws, { t: 'welcome', id }); return;
    }
    if (m.t === 'create') { leaveParty(c); const p = { code: newCode(), members: new Map() }; parties.set(p.code, p); p.members.set(c.user, { ws, name: c.name, char: c.char, skin: c.skin }); c.party = p.code; broadcast(p); }
    else if (m.t === 'join') {
      const p = parties.get(clean(m.code, 8).toUpperCase());
      if (!p) { send(ws, { t: 'error', e: 'party_weg' }); return; }
      if (p.members.size >= MAX_PARTY && !p.members.has(c.user)) { send(ws, { t: 'error', e: 'party_voll' }); return; }
      leaveParty(c); p.members.set(c.user, { ws, name: c.name, char: c.char, skin: c.skin }); c.party = p.code; broadcast(p);
    }
    else if (m.t === 'invite') {
      if (now - c.invAt < 3000) return; c.invAt = now;
      // Freund in die eigene Gruppe einladen (Gruppe wird bei Bedarf angelegt)
      const to = users.get(String(m.to || ''));
      if (!to || to === c) { send(ws, { t: 'error', e: 'offline' }); return; }
      let p = parties.get(c.party);
      if (!p) { p = { code: newCode(), members: new Map() }; parties.set(p.code, p); p.members.set(c.user, { ws, name: c.name, char: c.char, skin: c.skin }); c.party = p.code; broadcast(p); }
      if (p.members.size >= MAX_PARTY) { send(ws, { t: 'error', e: 'party_voll' }); return; }
      send(to.ws, { t: 'invited', code: p.code, from: { id: c.user, name: c.name, char: c.char } }); send(ws, { t: 'invite_ok' });
    }
    else if (m.t === 'start') {
      const p = parties.get(c.party);
      if (!p || [...p.members.keys()][0] !== c.user || p.members.size < 2 || p.match) return;
      if (matches.size >= MAX_MATCHES) { send(ws, { t: 'error', e: 'voll' }); return; }
      const list = [...p.members.entries()].map(([uid, x]) => ({ uid, name: x.name, char: x.char, skin: x.skin }));
      const mt = new Match(list, 'showdown', mm => { matches.delete(mm); if (p.match === mm) p.match = null; for (const x of p.members.values()) { if (x.ws.c) x.ws.c.match = null; send(x.ws, { t: 'end' }); } });
      p.match = mt; matches.add(mt);
      for (const [uid, x] of p.members) { if (x.ws.c) x.ws.c.match = mt; mt.join(uid, x.ws); }
    }
    else if (c.match && (m.t === 'move' || m.t === 'shoot' || m.t === 'super')) c.match.input(c.user, m);
    else if (m.t === 'quit' && c.match) { c.match.leave(c.user); c.match = null; }
    else if (m.t === 'leave') { leaveParty(c); send(ws, { t: 'party', code: null, members: [] }); }
    else if (m.t === 'char') { c.char = clean(m.char, 40) || c.char; c.skin = clean(m.skin, 40) || null; if (m.name) c.name = clean(m.name, 16) || c.name; const p = parties.get(c.party); if (p && p.members.has(c.user)) { Object.assign(p.members.get(c.user), { char: c.char, skin: c.skin, name: c.name }); broadcast(p); } }
    else if (m.t === 'ping') send(ws, { t: 'pong', at: m.at });
  });
  ws.on('close', () => { if (c.match) c.match.leave(c.user); leaveParty(c); if (users.get(c.user) === c) users.delete(c.user); });
});

// Verbindungen, die nicht mehr antworten, aufräumen
setInterval(() => { for (const ws of wss.clients) { if (ws.dead) { ws.terminate(); continue; } ws.dead = true; ws.ping(); } }, 30000);
wss.on('connection', ws => ws.on('pong', () => { ws.dead = false; }));

server.listen(PORT, () => console.log('Mystery Restaurant Spielserver auf Port', PORT, gameErr ? '(Spiel-Logik FEHLT: ' + gameErr + ')' : '(Spiel-Logik geladen)'));
module.exports = { server, parties };
