// Kurzer Test: Server starten, zwei Spieler melden sich an, Party erstellen und beitreten.
'use strict';
process.env.PORT = '18080';
const WebSocket = require('ws');
const { server } = require('./index');
const URL_ = 'https://slowxwgoegxiirsovkhq.supabase.co', KEY = 'sb_publishable_OWmOXlWdaAZNpT0CX97YlQ_CvuGn7v3';
const anon = async () => (await (await fetch(URL_ + '/auth/v1/signup', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' })).json()).access_token;
const client = (token, name) => new Promise(res => { const ws = new WebSocket('ws://localhost:18080/ws'); const q = []; let w = null;
  ws.on('message', d => { const m = JSON.parse(d); if (w) { const f = w; w = null; f(m); } else q.push(m); });
  ws.next = () => new Promise(r => q.length ? r(q.shift()) : (w = r)); ws.on('open', () => { ws.send(JSON.stringify({ t: 'hello', token, name, char: 'rey' })); res(ws); }); });
(async () => {
  const h = await (await fetch('http://localhost:18080/health')).json(); console.log('health', h);
  const bad = await client('kaputt', 'X'); console.log('falsches Token ->', (await bad.next()).e);
  const a = await client(await anon(), 'Anna'), b = await client(await anon(), 'Ben');
  console.log('A', (await a.next()).t, 'B', (await b.next()).t);
  a.send(JSON.stringify({ t: 'create' })); const pa = await a.next(); console.log('Party', pa.code, pa.members.length);
  b.send(JSON.stringify({ t: 'join', code: pa.code.toLowerCase() })); const pb = await b.next(); await a.next(); console.log('nach Beitritt', pb.members.map(m => m.name));
  b.close(); const pa2 = await a.next(); console.log('nach Verlassen', pa2.members.map(m => m.name));
  if (!h.ok || pb.members.length !== 2 || pa2.members.length !== 1) { console.log('FEHLER'); process.exit(1); }
  console.log('OK'); a.close(); server.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
