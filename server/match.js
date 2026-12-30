// Ein Online-Match: der Server rechnet mit der echten Spiel-Logik, die Handys schicken nur Joystick und Schüsse.
// Leere Plätze spielen Bots (Michi: Bots füllen auf, bis genug echte Spieler da sind).
'use strict';
const core = require('./core');

const TICK = 1 / 30, SNAP_EVERY = 2; // 30 Rechenschritte pro Sekunde, 15 Bilder pro Sekunde an die Handys
const LISTS = ['proj', 'puddles', 'tornados', 'rings', 'lobs', 'minis', 'powers', 'fx', 'floats', 'feed'];
const VALS = ['time', 'zoneR', 'over', 'intro', 'ko', 'hunt', 'shake', 'warned'];
const num = v => Math.round(v * 100) / 100;

class Match {
  // members: [{ uid, name, char, skin }], members[0] ist der Gruppenleiter
  constructor(members, mode, onEnd) {
    this.g = core.load(); this.members = members; this.onEnd = onEnd; this.n = 0; this.endT = 0; this.sockets = new Map();
    const S = this.g.Save.data, lead = members[0], mates = members.slice(1);
    S.selected = lead.char; S.owned = [...new Set(members.map(m => m.char))]; S.name = lead.name;
    S.sdSize = Math.max(2, Math.min(3, members.length)); S.sdMates = mates.map(m => m.char); S.sdMateNames = mates.map(m => m.name);
    S.skins = {}; S.ownedSkins = [];
    this.g.startMatch({ mode: mode || 'showdown' });
    const G = this.g.G, team = G.player.team;
    const humans = team ? G.fighters.filter(f => f.team === team).slice(0, members.length) : [G.player];
    humans.forEach((f, i) => { const m = members[i]; Object.assign(f, { uid: m.uid, name: m.name, isPlayer: true, ai: null, skin: m.skin || null, netMove: [0, 0] }); });
    G.humans = humans; this.humans = humans;
    this.timer = setInterval(() => this.tick(), TICK * 1000);
  }
  fighterOf(uid) { return this.humans.find(f => f.uid === uid); }
  input(uid, m) {
    const f = this.fighterOf(uid), G = this.g.G; if (!f || !G) return;
    if (m.t === 'move' && Array.isArray(m.m)) { let [x, y] = m.m.map(Number); if (!isFinite(x) || !isFinite(y)) return; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; } f.netMove = [x, y]; }
    else if (G.intro > 0 || G.over) return;
    else if (m.t === 'shoot' && isFinite(m.ang)) this.g.shoot(f, Number(m.ang));
    else if (m.t === 'super' && isFinite(m.ang)) this.g.useSuper(f, Number(m.ang), isFinite(m.d) ? Math.max(0, Number(m.d)) : 9999);
  }
  tick() {
    const G = this.g.G; if (!G) return this.stop();
    if (G.intro > 0) G.intro -= TICK; else this.g.update(TICK);
    if (G.shake > 0) G.shake = Math.max(0, G.shake - TICK); // auf dem Server gibt es kein Zeichnen, das das Wackeln abklingen lässt
    if (G.over) { this.endT += TICK; if (this.endT > 4) { this.broadcast(); return this.stop(); } }
    if (++this.n % SNAP_EVERY === 0) this.broadcast();
  }
  snapshot(full) {
    const G = this.g.G, idx = new Map(G.fighters.map((f, i) => [f, i]));
    const rep = (k, v) => {
      if (k === 'ai' || k === 'netMove') return undefined;
      if (typeof v === 'number') return Number.isInteger(v) ? v : num(v);
      if (v && typeof v === 'object' && idx.has(v)) return { __f: idx.get(v) };
      return v;
    };
    const s = { t: 'snap', fighters: G.fighters.map(f => ({ ...f, ch: f.ch.id })) };
    for (const k of LISTS) s[k] = G[k];
    for (const k of VALS) s[k] = G[k];
    if (full || G.obs.length !== this.obsN) { s.obs = G.obs; this.obsN = G.obs.length; }
    if (full) { s.mode = G.mode; s.sdTeams = G.sdTeams; s.maze = G.maze; s.chaos = G.chaos; s.bushes = G.bushes; }
    return JSON.stringify(s, rep);
  }
  broadcast() { const msg = this.snapshot(false); for (const ws of this.sockets.values()) if (ws.readyState === 1) ws.send(msg); }
  join(uid, ws) { this.sockets.set(uid, ws); const me = this.humans.findIndex(f => f.uid === uid); const full = JSON.parse(this.snapshot(true)); ws.send(JSON.stringify({ t: 'start', me: this.g.G.fighters.indexOf(this.humans[me]), snap: full })); }
  leave(uid) { this.sockets.delete(uid); const f = this.fighterOf(uid); if (f) f.netMove = [0, 0]; if (!this.sockets.size) this.stop(); }
  stop() { if (this.stopped) return; this.stopped = true; clearInterval(this.timer); if (this.onEnd) this.onEnd(this); }
}
module.exports = { Match };
