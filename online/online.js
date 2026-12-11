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
  const profileRow = () => { const d = Save.data; return { id: Online.user, avatar: String(d.avatar || 'paolini').slice(0, 40), trophies: Math.max(0, Math.floor(MR.totalTrophies ? MR.totalTrophies() : 0)), updated_at: new Date().toISOString() }; };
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

  // kleines Wolken-Zeichen hinter der Versionsnummer in der Lobby: Fortschritt ist online gesichert
  const mark = document.createElement('span'); mark.id = 'onlineState'; mark.style.marginLeft = '6px';
  const ver = [...document.querySelectorAll('span')].find(e => /^Version \d+$/.test(e.textContent));
  if (ver) ver.appendChild(mark);
  start();
})();
