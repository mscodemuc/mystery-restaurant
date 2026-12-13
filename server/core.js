// Spiel-Kern für den Server: liest die Spiel-Logik direkt aus index.html (Daten, Speicherstand, Match),
// damit Server und Spiel immer dieselben Regeln haben. Grafik, Musik und Menü werden durch leere Platzhalter ersetzt.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

function sliceGame(html) {
  const mark = n => { const i = html.search(new RegExp('/\\* =+\\s*\\n\\s*' + n + '\\)')); if (i < 0) throw new Error('Abschnitt ' + n + ' fehlt'); return i; };
  return { data: html.slice(mark(1), mark(3)), match: html.slice(mark(4), mark(5)) };
}

const STUBS = {
  __noop: 'const __noop = () => {};',
  __el: "const __el = () => ({ classList: { add: __noop, remove: __noop, toggle: __noop, contains: () => false }, style: {}, dataset: {}, textContent: '', innerHTML: '', value: '', getContext: () => null, addEventListener: __noop, appendChild: __noop, remove: __noop, querySelector: () => null, querySelectorAll: () => [] });",
  $: 'const $ = __el;',
  document: 'const document = { getElementById: __el, querySelector: __el, querySelectorAll: () => [], createElement: __el, addEventListener: __noop, body: __el(), hidden: false };',
  localStorage: 'const localStorage = { getItem: () => null, setItem: __noop, removeItem: __noop };',
  location: "const location = { reload: __noop, search: '', hostname: 'server' };",
  navigator: 'const navigator = {};', window: 'const window = {};',
  __deep: 'const __deep = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : __deep, apply: () => __deep, set: () => true });',
  Music: 'const Music = __deep;', Art: 'const Art = __deep;',
  Input: "const Input = new Proxy({ move: () => [0, 0], touch: false }, { get: (o, k) => k in o ? o[k] : __noop });",
  screenOn: 'let screenOn = null;', show: 'const show = __noop;', toast: 'const toast = __noop;', renderMenu: 'const renderMenu = __noop;',
  TAU: 'const TAU = Math.PI * 2;', cardBadge: 'const cardBadge = () => 0;',
  renderClubBtn: 'const renderClubBtn = __noop;', fetch: 'const fetch = () => new Promise(() => {});', Image: 'const Image = function () {};', Audio: 'const Audio = function () { return __deep; };', drawAvatar: 'const drawAvatar = __noop;', Perf: 'const Perf = { check: __noop };',
};
const declared = code => new Set([...code.matchAll(/(?:function|const|let|class|var)\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
const stubsFor = code => { const d = declared(code); return Object.entries(STUBS).filter(([k]) => !d.has(k)).map(([, v]) => v).join('\n'); };

let cached = null;
function load(htmlPath) {
  if (cached && !htmlPath) return cached.script.runInContext(vm.createContext(cached.globals()), { filename: 'game-core.js' });
  const html = fs.readFileSync(htmlPath || path.join(__dirname, '..', 'index.html'), 'utf8');
  const { data, match } = sliceGame(html);
  const code = '(() => { "use strict";' + stubsFor(data + match) + '\n' + (process.env.CORE_EXTRA || '') + '\n' + data + '\n' + match + '\n return { CHARS, CHAR, Save, startMatch, update, shoot, useSuper, get G() { return G; } }; })()';
  const globals = () => ({ console, Math, Date, JSON, Object, Array, Set, Map, Number, String, Boolean, Symbol, Error, setTimeout, clearTimeout, Proxy, Reflect, Promise, Uint32Array, Float32Array, isFinite, parseInt, parseFloat, structuredClone, performance });
  const script = new vm.Script(code, { filename: 'game-core.js' });
  if (!htmlPath) cached = { script, globals };
  return script.runInContext(vm.createContext(globals()));
}
module.exports = { load, sliceGame };

if (require.main === module) {
  const g = load();
  g.startMatch({ mode: process.argv[2] || 'showdown' });
  let t = 0; const dt = 1 / 30;
  while (t < 240 && !g.G.over) { g.update(dt); t += dt; }
  console.log('Modus', g.G.mode, '· Kämpfer', g.G.fighters.length, '· nach', t.toFixed(1), 's · lebend', g.G.fighters.filter(f => f.alive).length, '· vorbei', !!g.G.over);
}
