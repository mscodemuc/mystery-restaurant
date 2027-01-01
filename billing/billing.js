/* Mystery Restaurant – Bezahlen mit Google Play (nur in der Play-Store-App).
   Läuft neben dem Spiel, genau wie online/online.js. Im normalen Browser passiert hier nichts:
   die Euro-Knöpfe zeigen dann weiter "Kaufen mit Euro kommt bald!".
   In der Play-Store-App (TWA mit playBilling) gibt es window.getDigitalGoodsService. Dann fangen
   wir die Klicks auf die Euro-Knöpfe ab und öffnen den Google-Play-Kaufdialog.

   Ablauf eines Kaufs: Kaufdialog -> Sache im Spielstand freischalten -> speichern ->
   Kauf als erledigt merken -> consume() (das bestätigt den Kauf bei Google, sonst erstattet
   Google ihn nach 3 Tagen) -> complete('success').
   Alle Produkte sind "verbrauchbar": was man besitzt, steht im Spielstand (und damit über den
   Konto-Code auch online), nicht bei Google. Darum braucht es keinen eigenen Server.
   Bricht die App mitten im Kauf ab, holt listPurchases() den Kauf beim nächsten Start nach.

   Ein/aus: Schalter BEZAHLEN_AN unten. Produktnummern (SKUs) müssen genau so in der Play Console angelegt
   sein, siehe billing/produkte.md. */
(() => {
  'use strict';
  /* ===== SCHALTER (Michi): false = Bezahlen aus, alle Euro-Knöpfe zeigen weiter "kommt bald".
     Auf true stellen, sobald die App im Play Store freigeschaltet ist und die Produkte in der
     Play Console angelegt sind. Im normalen Browser passiert so oder so nichts. ===== */
  const BEZAHLEN_AN = false;
  const PLAY = 'https://play.google.com/billing';
  const DONE_KEY = 'mysteryRestaurant.iapDone.v1';   // Kauf-Tokens, die schon freigeschaltet wurden
  const PASS_SEASON = 's2';   /* Season 2 = Suppi Edition ab 1.1.2027 */                          // neue Season = neue SKUs pass_s2 / passplus_s2
  const MR = window.MR;
  if (!BEZAHLEN_AN || !MR || !MR.Save || !('getDigitalGoodsService' in window) || !window.PaymentRequest) return;
  const { Save, toast } = MR;
  const $ = id => document.getElementById(id);
  const Billing = window.MRBilling = { ready: false, prices: {} };

  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  let done = []; try { done = JSON.parse(lsGet(DONE_KEY)) || []; } catch (e) {}
  const markDone = t => { if (!done.includes(t)) { done.push(t); if (done.length > 300) done = done.slice(-300); lsSet(DONE_KEY, JSON.stringify(done)); } };

  /* ---------- Welche SKU gehört zu welchem Knopf ---------- */
  function skuFor(el) {
    if (el.dataset.sku) return el.dataset.sku;                       // Euro-Knopf im Shop (Skin/Charakter)
    if (el.id === 'resBuy') return 'gewuerze_500';
    if (el.id === 'passBuy') return 'pass_' + PASS_SEASON;
    if (el.id === 'passPlus') return 'passplus_' + PASS_SEASON;
    const card = el.closest('.dealCard'), cv = card && card.querySelector('canvas[data-c]');
    if (cv && el.classList.contains('limBuy') && cv.dataset.s) return 'angebot_skin_' + cv.dataset.s;
    if (cv && el.matches('#dealRow button[data-i]')) return 'angebot_char_' + cv.dataset.c;
    return null;
  }
  const BUY_SEL = '#euroBtn[data-sku], #resBuy, #passBuy, #passPlus, .limBuy, #dealRow button[data-i]';

  /* ---------- Was ein Kauf freischaltet ---------- */
  function parse(sku) {
    let m;
    if ((m = /^(?:angebot_)?skin_(\w+)$/.exec(sku))) return { kind: 'skin', id: m[1] };
    if ((m = /^(?:angebot_)?char_(\w+)$/.exec(sku))) return { kind: 'char', id: m[1] };
    if (sku === 'gewuerze_500') return { kind: 'spices', n: 500 };
    if ((m = /^(pass|passplus)_\w+$/.exec(sku))) return { kind: m[1] };
    return null;
  }
  const skinOf = id => (MR.SKIN || {})[id], charOf = id => MR.CHAR[id];
  const name = p => p.kind === 'skin' ? (skinOf(p.id) || {}).name : p.kind === 'char' ? (charOf(p.id) || {}).name : p.kind === 'spices' ? '500 Gewürze' : p.kind === 'pass' ? 'Mystery Pass' : 'Mystery Pass Plus';

  function allPassClaimed() { const D = Save.data; for (let i = 1; i <= MR.PASS_TIERS; i++) if (!D.pass.includes(i)) return false; return true; }
  /* Gibt null zurück, wenn man es kaufen darf, sonst den Grund */
  function blocked(p) {
    const D = Save.data;
    if (!p) return 'Das gibt es leider noch nicht zu kaufen.';
    if (p.kind === 'skin') { const k = skinOf(p.id); if (!k) return 'Diesen Skin gibt es nicht.'; if (D.ownedSkins.includes(k.id)) return `Du hast ${k.name} schon!`; if (!D.owned.includes(k.char)) return `Schalte zuerst ${charOf(k.char).name} frei!`; }
    if (p.kind === 'char') { const c = charOf(p.id); if (!c) return 'Diesen Charakter gibt es nicht.'; if (D.owned.includes(c.id)) return `Du hast ${c.name} schon!`; }
    if (p.kind === 'pass' && allPassClaimed()) return 'Du hast schon alle Pass-Belohnungen!';
    if (false && p.kind === 'passplus') return 'Du hast schon alles aus dem Pass Plus!';
    return null;
  }
  function grant(p) {
    const D = Save.data;
    if (p.kind === 'skin') { const k = skinOf(p.id); if (k && !D.ownedSkins.includes(k.id)) D.ownedSkins.push(k.id); if (k) D.skins[k.char] = k.id; }
    else if (p.kind === 'char') { if (!D.owned.includes(p.id)) D.owned.push(p.id); D.selected = p.id; }
    else if (p.kind === 'spices') D.spices += p.n;
    else if (p.kind === 'pass' || p.kind === 'passplus') {
      for (let i = 1; i <= MR.PASS_TIERS; i++) if (!D.pass.includes(i)) { const r = MR.passReward(i); D.pass.push(i); if (r.coins) D.coins += r.coins; if (r.spices) D.spices += r.spices; if (r.skin && !D.ownedSkins.includes(r.skin)) D.ownedSkins.push(r.skin); if (r.ldrop) D.lDrops = (D.lDrops || 0) + r.ldrop; }
      if (!D.owned.includes('suppi')) D.owned.push('suppi'); /* Season 2: Pass und Pass Plus geben Suppi */
      if (p.kind === 'passplus' && !D.ownedSkins.includes('wuetendmedium')) D.ownedSkins.push('wuetendmedium'); /* Season 2: Skin Wütender Medium */
      if (p.kind === 'passplus') { D.coins += 10000; D.spices += 500; } /* Michi 1.1.2027: Pass Plus gibt zusätzlich 10000 Münzen und 500 Gewürze */
    }
    Save.save();
  }
  function refresh() {
    const s = MR.screen;
    try { if (s === 'shop' && MR.renderShop) MR.renderShop(); if (s === 'pass' && MR.renderPass) MR.renderPass(false); if (s === 'res') { const e = $('spiceValR'); if (e) e.textContent = Save.data.spices; } if (MR.renderMenu) MR.renderMenu(); } catch (e) {}
  }

  /* ---------- Google Play ---------- */
  let service = null;
  async function finish(token, sku) {
    const p = parse(sku);
    if (!done.includes(token)) { if (p) grant(p); markDone(token); }
    try { await service.consume(token); } catch (e) { console.warn('[Billing] consume', e); } // bestätigt den Kauf; beim nächsten Start nochmal, falls es hier scheitert
    return p;
  }
  async function buy(sku) {
    const p = parse(sku), why = blocked(p);
    if (why) { toast(why); return; }
    const req = new PaymentRequest([{ supportedMethods: PLAY, data: { sku } }],
      { total: { label: 'Gesamt', amount: { currency: 'EUR', value: '0' } } }); // Preis kommt von Google Play, total wird ignoriert
    let res;
    try { res = await req.show(); } catch (e) { if (e && e.name !== 'AbortError') toast('Kauf hat nicht geklappt. Versuch es nochmal.'); return; }
    try {
      const token = res.details && res.details.purchaseToken;
      if (!token) throw new Error('kein purchaseToken');
      await finish(token, sku);
      await res.complete('success');
      toast(`🎉 ${name(p)} gekauft! Danke!`); refresh();
    } catch (e) { console.warn('[Billing] buy', e); try { await res.complete('fail'); } catch (_) {} toast('Kauf noch nicht fertig. Er wird beim nächsten Start nachgeholt.'); }
  }
  async function restore() { // offene Käufe (z. B. App mitten im Kauf zu) nachholen
    let list = []; try { list = await service.listPurchases(); } catch (e) { return; }
    let n = 0;
    for (const it of list) { const had = done.includes(it.purchaseToken); const p = await finish(it.purchaseToken, it.itemId); if (!had && p) { n++; toast(`🎁 ${name(p)} freigeschaltet!`); } }
    if (n) refresh();
  }
  async function loadPrices() { // echte Preise aus der Play Console (für Anzeige / Kontrolle)
    const skus = ['gewuerze_500', 'pass_' + PASS_SEASON, 'passplus_' + PASS_SEASON];
    for (const k of Object.values(MR.SKIN || {})) if (k.euro) skus.push('skin_' + k.id);
    document.querySelectorAll('.limCard canvas[data-s]').forEach(cv => skus.push('angebot_skin_' + cv.dataset.s));
    for (const c of Object.values(MR.CHAR)) if (c.euro) skus.push('char_' + c.id);
    for (const d of MR.DEALS || []) skus.push('angebot_char_' + d.char);
    try {
      const det = await service.getDetails([...new Set(skus)]);
      for (const d of det) Billing.prices[d.itemId] = new Intl.NumberFormat(navigator.language || 'de-DE', { style: 'currency', currency: d.price.currency }).format(d.price.value);
      const missing = skus.filter(s => !Billing.prices[s]); if (missing.length) console.warn('[Billing] fehlen in der Play Console:', missing.join(', '));
    } catch (e) { console.warn('[Billing] getDetails', e); }
  }

  document.addEventListener('click', e => {
    if (!Billing.ready) return;
    const el = e.target.closest(BUY_SEL); if (!el) return;
    const sku = skuFor(el); if (!sku) return;
    e.preventDefault(); e.stopImmediatePropagation(); // statt "kommt bald" den echten Kauf
    buy(sku);
  }, true);

  (async () => {
    try { service = await window.getDigitalGoodsService(PLAY); } catch (e) { return; } // nicht aus dem Play Store installiert
    if (!service) return;
    Billing.ready = true; Billing.buy = buy;
    restore(); loadPrices();
  })();
})();
