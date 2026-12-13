/* Mystery Restaurant – Online-Modus, Stufe 1: automatisches Konto + Spielstand online.
   Läuft neben dem Spiel. Ohne Internet spielt man ganz normal weiter, gespeichert wird dann wieder,
   sobald die Verbindung da ist. Das Spiel gibt über window.MR nur Save, toast und totalTrophies heraus. */
(() => {
  'use strict';
  const URL_ = 'https://slowxwgoegxiirsovkhq.supabase.co';
  const KEY = 'sb_publishable_OWmOXlWdaAZNpT0CX97YlQ_CvuGn7v3'; // öffentlicher Schlüssel, darf ins Spiel
  const AUTH_KEY = 'mysteryRestaurant.auth.v1';      // Anmeldung (Token)
  const LOCAL_T = 'mysteryRestaurant.localT';        // wann der Spielstand zuletzt auf diesem Gerät geändert wurde
  const SYNC_T = 'mysteryRestaurant.syncT';          // Stand, der zuletzt online angekommen ist
  const SAVE_KEY = 'mysteryRestaurant.save.v1';
  const MR = window.MR;
  if (!MR || !MR.Save || !window.fetch) return;
  const { Save } = MR;

  const Online = window.MROnline = { user: null, ready: false, status: 'aus' };
  const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const setStatus = s => { Online.status = s; const el = document.getElementById('onlineState'); if (el) el.textContent = s === 'ok' ? '☁️' : s === 'sync' ? '☁️…' : ''; };

  /* ---------- Anmeldung (automatisch, ohne E-Mail) ---------- */
  let auth = null; try { auth = JSON.parse(lsGet(AUTH_KEY)); } catch (e) {}
  const keepAuth = j => { auth = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600), user: j.user && j.user.id }; lsSet(AUTH_KEY, JSON.stringify(auth)); Online.user = auth.user; };
  async function authCall(path, body) {
    const r = await fetch(URL_ + '/auth/v1/' + path, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) { const err = new Error(j.msg || j.error_description || ('auth ' + r.status)); err.status = r.status; throw err; }
    keepAuth(j); return j;
  }
  let signing = null;
  async function token() {
    const now = Math.floor(Date.now() / 1000);
    if (auth && auth.access_token && auth.expires_at - 60 > now) { Online.user = auth.user; return auth.access_token; }
    if (!signing) signing = (async () => {
      if (auth && auth.refresh_token) {
        try { await authCall('token?grant_type=refresh_token', { refresh_token: auth.refresh_token }); return; }
        catch (e) { if (!e.status || e.status >= 500) throw e; } // ohne Netz: alte Anmeldung behalten
      }
      await authCall('signup', {}); // neues anonymes Konto
    })().finally(() => { signing = null; });
    await signing; return auth.access_token;
  }
  async function api(path, opts = {}) {
    const t = await token();
    const r = await fetch(URL_ + '/rest/v1/' + path, { ...opts, headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
    if (r.status === 401) { auth.expires_at = 0; }
    return r;
  }

  /* ---------- Spielstand ---------- */
  const profileRow = () => { const d = Save.data; return { id: Online.user, avatar: String(d.avatar || 'paolini').slice(0, 40), trophies: Math.max(0, Math.floor(MR.totalTrophies ? MR.totalTrophies() : 0)), mk: Math.min(999, Math.max(0, Math.floor(MR.masterCount ? MR.masterCount() : 0))), fav: String(d.fav || d.selected || 'paolini').slice(0, 40), updated_at: new Date().toISOString() }; };
  let nameSynced = null;
  async function pushProfile() {
    const row = profileRow(), nm = (Save.data.name || '').trim();
    const withName = nm && nm !== nameSynced ? { ...row, name: nm } : row;
    let r = await api('profiles?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(withName) });
    if (r.status === 409 && withName !== row) { // Name ist schon vergeben: ohne Name speichern
      r = await api('profiles?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) });
    } else if (r.ok && withName !== row) nameSynced = nm;
    return r.ok;
  }
  async function pushSave() {
    const t = Number(lsGet(LOCAL_T)) || Date.now();
    const r = await api('saves?on_conflict=user_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: Online.user, data: Save.data, version: 1, updated_at: new Date(t).toISOString() }) });
    if (!r.ok) throw new Error('save ' + r.status);
    lsSet(SYNC_T, String(t));
    await pushProfile().catch(() => {});
  }
  let timer = 0, busy = false, again = false;
  async function flush() {
    clearTimeout(timer); timer = 0;
    if (!Online.ready) return;
    if (busy) { again = true; return; }
    busy = true; setStatus('sync');
    try { await pushSave(); setStatus('ok'); } catch (e) { setStatus('aus'); timer = setTimeout(flush, 30000); }
    busy = false; if (again) { again = false; flush(); }
  }
  // Jedes Speichern im Spiel merkt sich die Zeit und lädt nach kurzer Pause hoch
  const origSave = Save.save.bind(Save);
  Save.save = function () { origSave(); lsSet(LOCAL_T, String(Date.now())); if (Online.ready && !timer) timer = setTimeout(flush, 4000); };
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) flush(); });

  /* ---------- Start: anmelden, Online-Stand holen ---------- */
  async function start() {
    try {
      await token();
      const r = await api('saves?select=data,updated_at&user_id=eq.' + Online.user);
      if (!r.ok) throw new Error('load ' + r.status);
      const rows = await r.json(), row = rows[0];
      const localT = Number(lsGet(LOCAL_T)) || 0, remoteT = row ? Date.parse(row.updated_at) : 0;
      if (row && remoteT > localT && row.data && Array.isArray(row.data.owned)) {
        // Online ist neuer (z. B. anderes Gerät oder Spiel neu installiert): übernehmen und neu laden
        let tries = 0; try { tries = Number(sessionStorage.getItem('mr.pull')) || 0; } catch (e) {}
        if (tries < 2) {
          try { sessionStorage.setItem('mr.pull', String(tries + 1)); } catch (e) {}
          lsSet(SAVE_KEY, JSON.stringify(row.data)); lsSet(LOCAL_T, String(remoteT)); lsSet(SYNC_T, String(remoteT));
          location.reload(); return;
        }
      }
      try { sessionStorage.removeItem('mr.pull'); } catch (e) {}
      Online.ready = true;
      if (!row) { if (!lsGet(LOCAL_T)) lsSet(LOCAL_T, String(Date.now())); await flush(); }
      else if (localT > remoteT) await flush();
      else { nameSynced = null; await pushProfile().catch(() => {}); setStatus('ok'); }
    } catch (e) {
      setStatus('aus'); setTimeout(start, 60000); // kein Internet oder Server schläft: später nochmal
    }
  }

  /* ---------- Namen sind einmalig ---------- */
  Online.nameFree = async name => {
    if (!Online.ready) return true; // ohne Verbindung nicht prüfen
    const esc = name.replace(/[\\%_]/g, c => '\\' + c);
    const r = await api('profiles?select=id&name=ilike.' + encodeURIComponent(esc) + '&id=neq.' + Online.user + '&limit=1');
    if (!r.ok) return true;
    return (await r.json()).length === 0;
  };
  const okBtn = document.getElementById('profNameOk'), nameIn = document.getElementById('profNameIn');
  if (okBtn && nameIn && okBtn.onclick) {
    const orig = okBtn.onclick; let checking = false;
    okBtn.onclick = async ev => {
      if (nameIn.readOnly || checking) return;
      const v = nameIn.value.replace(/\s+/g, ' ').trim().slice(0, 16);
      if (v && v.toLowerCase() !== (Save.data.name || '').toLowerCase()) {
        checking = true;
        let free = true; try { free = await Online.nameFree(v); } catch (e) {}
        checking = false;
        if (!free) { MR.toast('Den Namen „' + v + '“ gibt es schon. Such dir einen anderen aus!'); return; }
      }
      return orig.call(okBtn, ev);
    };
  }

  /* ---------- Stufe 2: echte Spieler in Weltrangliste und Spielersuche ----------
     Bis Stufe 5 stehen die Computer-Köche weiter mit in der Liste (Michi: Bots füllen auf, bis genug echte Spieler da sind). */
  const safeName = n => String(n || '').replace(/[<>&"'`]/g, '').slice(0, 16);
  const toRow = p => ({ name: safeName(p.name), tr: p.trophies | 0, mk: p.mk | 0, ch: p.avatar || 'paolini', fav: p.fav || null, real: true, id: p.id, i: 0 });
  let worldCache = [], worldAt = 0;
  Online.worldRows = () => worldCache.filter(r => r.id !== Online.user && r.name);
  Online.loadWorld = async () => {
    if (!Online.ready) return false;
    const r = await api('profiles?select=id,name,avatar,trophies,mk,fav&name=not.is.null&order=trophies.desc&limit=100');
    if (!r.ok) return false;
    worldCache = (await r.json()).map(toRow); worldAt = Date.now(); return true;
  };
  // Beim Öffnen der Weltrangliste frische Liste holen und neu zeichnen
  const worldEl = document.getElementById('world');
  if (worldEl && MR.renderWorld) new MutationObserver(() => {
    if (!worldEl.classList.contains('on') || Date.now() - worldAt < 20000) return;
    worldAt = Date.now(); Online.loadWorld().then(ok => { if (ok && worldEl.classList.contains('on')) MR.renderWorld(); }).catch(() => {});
  }).observe(worldEl, { attributes: true, attributeFilter: ['class'] });
  Online.search = async name => {
    const esc = name.replace(/[\\%_]/g, c => '\\' + c);
    const r = await api('profiles?select=id,name,avatar,trophies,mk,fav&name=ilike.*' + encodeURIComponent(esc) + '*&id=neq.' + Online.user + '&order=trophies.desc&limit=8');
    if (!r.ok) throw new Error('search ' + r.status);
    return (await r.json()).map(toRow);
  };
  const fpGo = document.getElementById('fpGo'), fpName = document.getElementById('fpName'), fpRes = document.getElementById('fpRes');
  if (fpGo && fpName && fpRes && fpGo.onclick) {
    const orig = fpGo.onclick;
    fpGo.onclick = async ev => {
      const n = fpName.value.replace(/\s+/g, ' ').trim();
      if (!n || !Online.ready || (MR.isRude && MR.isRude(n))) return orig.call(fpGo, ev);
      fpRes.textContent = '🔎 Suche nach „' + n + '“ …';
      let list; try { list = await Online.search(n.slice(0, 16)); } catch (e) { fpRes.textContent = 'Keine Verbindung. Versuch es gleich nochmal.'; return; }
      if (!list.length) { fpRes.textContent = 'Keinen Spieler „' + n + '“ gefunden. Schau, ob der Name richtig geschrieben ist.'; return; }
      fpRes.textContent = '';
      list.forEach(row => { const b = document.createElement('button'); b.className = 'btn sec'; b.style.cssText = 'display:block;width:100%;margin:6px 0;text-align:left'; b.textContent = row.name + '  ·  🏆 ' + row.tr.toLocaleString('de-DE'); b.onclick = () => MR.openWorldProf(row); fpRes.appendChild(b); });
    };
  }

  /* ---------- Konto-Code (Konto auf ein anderes Gerät mitnehmen, Michi) ----------
     Das Spiel erzeugt einen Code wie KOCH-7F3K-92QX-M4TP. Supabase braucht intern E-Mail + Passwort:
     E-Mail = erste 6 Zeichen @ MAIL_DOM, Passwort = alle 12 Zeichen. Es wird nie eine Mail verschickt
     (dafür ist in Supabase „Confirm email“ ausgeschaltet). */
  const MAIL_DOM = 'spieler.mystery-restaurant.app', CODE_KEY = 'mysteryRestaurant.accCode';
  const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0/O, 1/I/L
  const newCode = () => { const a = new Uint32Array(12); crypto.getRandomValues(a); return [...a].map(n => ABC[n % ABC.length]).join(''); };
  const pretty = c => 'KOCH-' + c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8, 12);
  const clean = txt => { let t = String(txt).toUpperCase().replace(/[^0-9A-Z]/g, ''); if (t.startsWith('KOCH') && t.length === 16) t = t.slice(4); return t; };
  const mailOf = c => c.slice(0, 6).toLowerCase() + '@' + MAIL_DOM;
  async function authPut(body) {
    const t = await token();
    const r = await fetch(URL_ + '/auth/v1/user', { method: 'PUT', headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.msg || ('user ' + r.status)); e.code = j.error_code; throw e; } return j;
  }
  Online.code = () => { const c = lsGet(CODE_KEY); return c ? pretty(c) : ''; };
  Online.makeCode = async () => {
    if (!Online.ready) throw new Error('offline');
    for (let k = 0; k < 4; k++) {
      const c = newCode();
      try { await authPut({ email: mailOf(c) }); } catch (e) { if (e.code === 'email_exists') continue; throw e; }
      await authPut({ password: c });
      lsSet(CODE_KEY, c); return pretty(c);
    }
    throw new Error('code');
  };
  Online.login = async txt => {
    const c = clean(txt); if (c.length !== 12) return 'form';
    const lr = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: mailOf(c), password: c }) });
    const j = await lr.json().catch(() => ({}));
    if (!lr.ok || !j.access_token) return lr.status >= 500 ? 'net' : 'wrong';
    keepAuth(j); lsSet(CODE_KEY, c);
    const sr = await api('saves?select=data,updated_at&user_id=eq.' + Online.user);
    const row = sr.ok ? (await sr.json())[0] : null;
    if (row && row.data) { const t = Date.parse(row.updated_at) || Date.now(); lsSet(SAVE_KEY, JSON.stringify(row.data)); lsSet(LOCAL_T, String(t)); lsSet(SYNC_T, String(t)); }
    location.reload(); return 'ok';
  };
  // Fenster im Profil
  const acc = document.createElement('div'); acc.id = 'accP'; acc.className = 'screen overlay';
  acc.innerHTML = '<div class="box" style="max-width:520px;display:flex;flex-direction:column;gap:10px"><h2>🔑 Konto-Code</h2>'
    + '<p class="spTxt" id="accInfo"></p>'
    + '<div id="accCode" style="font:900 26px Nunito,sans-serif;letter-spacing:2px;text-align:center;padding:8px;border-radius:12px;background:rgba(0,0,0,.3);user-select:all"></div>'
    + '<div class="spRow"><button class="btn" id="accMake">✨ Code erstellen</button><button class="btn sec" id="accCopy">📋 Kopieren</button></div>'
    + '<p class="spTxt" style="margin-top:6px"><b>Auf einem anderen Gerät gespielt?</b> Gib hier deinen Konto-Code ein. Der Spielstand auf diesem Gerät wird dann durch den von deinem Konto ersetzt.</p>'
    + '<div class="fpRow"><input id="accIn" maxlength="24" placeholder="KOCH-XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn" id="accLogin">Anmelden</button></div>'
    + '<p class="spTxt" id="accRes" style="font-weight:900"></p><button class="btn sec" id="accClose">Zurück</button></div>';
  document.body.appendChild(acc);
  const $a = id => document.getElementById(id), res = t => { $a('accRes').textContent = t; };
  const fillAcc = () => {
    const c = Online.code();
    $a('accInfo').textContent = !Online.ready ? 'Gerade keine Verbindung zum Internet. Versuch es gleich nochmal.'
      : c ? 'Das ist dein Konto-Code. Schreib ihn auf und verrate ihn niemandem! Damit holst du deinen Fortschritt auf jedes Gerät.'
      : 'Erstelle deinen Konto-Code. Damit holst du deinen Fortschritt auf jedes andere Gerät, auch wenn dein Handy mal weg ist.';
    $a('accCode').textContent = c; $a('accCode').style.display = c ? '' : 'none';
    $a('accMake').style.display = Online.ready && !c ? '' : 'none'; $a('accCopy').style.display = c ? '' : 'none'; res('');
  };
  $a('accClose').onclick = () => acc.classList.remove('on');
  $a('accMake').onclick = async () => {
    res('Einen Moment …');
    try { await flush(); await Online.makeCode(); fillAcc(); res('✓ Fertig! Schreib den Code jetzt auf.'); }
    catch (e) { res('Das hat nicht geklappt. Versuch es gleich nochmal.'); }
  };
  $a('accCopy').onclick = () => { const c = Online.code(); const ok = () => res('✓ Code kopiert!');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(c).then(ok, () => res('Markier den Code und kopier ihn.')); else res('Markier den Code und kopier ihn.'); };
  $a('accLogin').onclick = async () => {
    const v = $a('accIn').value; if (!v.trim()) { res('Gib zuerst deinen Konto-Code ein.'); return; }
    res('Einen Moment …');
    try { const r = await Online.login(v); if (r === 'form') res('Der Code hat 12 Zeichen nach „KOCH“. Schau nochmal nach.'); else if (r === 'wrong') res('Diesen Konto-Code gibt es nicht. Schau nochmal genau nach.'); else if (r === 'net') res('Keine Verbindung. Versuch es gleich nochmal.'); }
    catch (e) { res('Keine Verbindung. Versuch es gleich nochmal.'); }
  };
  const saveBtn = $a('saveCodeBtn');
  if (saveBtn) { const b = document.createElement('button'); b.className = 'btn saveBtn'; b.id = 'accBtn'; b.textContent = '🔑 Konto-Code'; b.onclick = () => { fillAcc(); acc.classList.add('on'); }; saveBtn.after(b); }

  // kleines Wolken-Zeichen hinter der Versionsnummer in der Lobby: Fortschritt ist online gesichert
  const mark = document.createElement('span'); mark.id = 'onlineState'; mark.style.marginLeft = '6px';
  const ver = [...document.querySelectorAll('span')].find(e => /^Version \d+$/.test(e.textContent));
  if (ver) ver.appendChild(mark);
  start();
})();
