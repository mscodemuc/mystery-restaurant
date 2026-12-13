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
      Online.ready = true; setTimeout(() => Online.afterStart && Online.afterStart(), 0);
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

  /* ---------- Stufe 3: echte Clubs, Club-Chat, Club-Einladungen ----------
     Online gibt es nur echte Clubs. Max. 10 Spieler, Gründer oben, alle Mitglieder dürfen einladen. */
  const rpc = async (fn, args) => { const r = await api('rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) }); if (!r.ok) { const j = await r.json().catch(() => ({})); const e = new Error(j.message || ('rpc ' + r.status)); throw e; } return r.status === 204 ? null : r.json().catch(() => null); };
  const H = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const myName = () => safeName((Save.data.name || '').trim()) || 'Spieler';
  const clubErr = e => /club_voll/.test(e.message) ? 'Der Club ist leider voll (10 Spieler).' : /club_weg/.test(e.message) ? 'Diesen Club gibt es nicht mehr.' : /schon_drin/.test(e.message) ? 'Der Spieler ist schon in deinem Club.' : 'Das hat nicht geklappt. Versuch es gleich nochmal.';
  const C = { club: null, members: [], list: [], view: 'home', emoji: '⭐', msgs: [], lastId: 0, found: [], loaded: false, poll: 0 };
  const setLocalClub = club => {
    const d = Save.data, cur = d.club && d.club.online ? d.club.online : null;
    if (club) { if (cur !== club.id || d.club.name !== club.name || d.club.emoji !== club.emoji) { d.club = { online: club.id, name: club.name, emoji: club.emoji }; Save.save(); } }
    else if (d.club !== null) { d.club = null; Save.save(); }
    if (MR.renderClubBtn) MR.renderClubBtn();
  };
  async function loadMyClub() {
    const r = await api('club_members?select=club_id,clubs(id,name,emoji,owner)&user_id=eq.' + Online.user);
    if (!r.ok) throw new Error('club ' + r.status);
    const row = (await r.json())[0]; C.club = row && row.clubs ? row.clubs : null;
    if (C.club) {
      const m = await api('club_members?select=user_id,joined_at,profiles(name,trophies,avatar,mk,fav)&club_id=eq.' + C.club.id + '&order=joined_at.asc');
      C.members = m.ok ? (await m.json()).map(x => ({ ...toRow({ id: x.user_id, ...(x.profiles || {}) }), me: x.user_id === Online.user, owner: x.user_id === C.club.owner })) : [];
    } else C.members = [];
    setLocalClub(C.club); C.loaded = true;
  }
  async function loadClubList() {
    const [a, b] = await Promise.all([api('clubs?select=id,name,emoji&order=created_at.desc&limit=60'), api('club_members?select=club_id,profiles(trophies)&limit=1000')]);
    if (!a.ok || !b.ok) throw new Error('list');
    const clubs = await a.json(), mem = await b.json(), cnt = {}, sum = {};
    mem.forEach(x => { cnt[x.club_id] = (cnt[x.club_id] || 0) + 1; sum[x.club_id] = (sum[x.club_id] || 0) + ((x.profiles && x.profiles.trophies) | 0); });
    C.list = clubs.map(k => ({ ...k, n: cnt[k.id] || 0, tr: sum[k.id] || 0 })).sort((x, y) => y.tr - x.tr);
  }
  async function loadChat(fresh) {
    if (!C.club) return;
    if (fresh) { C.msgs = []; C.lastId = 0; }
    const q = C.lastId ? '&id=gt.' + C.lastId + '&order=id.asc&limit=50' : '&order=id.desc&limit=40';
    const r = await api('club_messages?select=id,user_id,name,body,sticker&club_id=eq.' + C.club.id + q);
    if (!r.ok) return;
    let rows = await r.json(); if (!C.lastId) rows.reverse();
    if (rows.length) { C.msgs = C.msgs.concat(rows).slice(-60); C.lastId = rows[rows.length - 1].id; return true; }
  }
  const clubOn = () => { const el = document.getElementById('club'); return el && el.classList.contains('on'); };
  function draw() {
    const body = document.getElementById('clubBody'); if (!body) return;
    const c = C.club, max = MR.CLUB_MAX || 10, v = C.view, sum = C.members.reduce((a, m) => a + m.tr, 0);
    const mem = C.members.slice().sort((a, b) => b.owner - a.owner || b.tr - a.tr);
    let h = (c ? `<div class="clubHead"><span class="ce">${H(c.emoji)}</span><div><h3>${H(c.name)}</h3><p>👥 ${mem.length}/${max} · 🏆 ${sum.toLocaleString('de-DE')}</p></div></div>`
      : `<div class="clubHead"><span class="ce">🛡️</span><div><h3>Du bist in keinem Club</h3><p>Tritt einem Club bei oder gründe deinen eigenen.</p></div></div>`)
      + `<div class="clubActs"><button class="btn" id="clubNew">➕ Club gründen</button><button class="btn sec" id="clubList">🔎 ${c ? 'Anderen Clubs beitreten' : 'Clubs ansehen'}</button>${c ? '<button class="btn sec" id="clubChatBtn">💬 Chat</button><button class="btn sec" id="clubInv">📨 Spieler einladen</button><button class="btn sec" id="clubLeave">🚪 Club verlassen</button>' : ''}</div>`;
    h += `<div class="clubForm${v === 'new' ? ' on' : ''}"><b>Wie soll dein Club heißen?</b><input id="clubName" maxlength="22" placeholder="z. B. Bester Club ever" autocomplete="off"><div class="clubEm">${(MR.CLUB_EMOJI || ['⭐']).map(e => `<button data-e="${e}" class="${e === C.emoji ? 'on' : ''}">${e}</button>`).join('')}</div><div class="clubActs"><button class="btn" id="clubMake">Gründen</button></div></div>`;
    if (v === 'list') h += C.list.length ? C.list.map((k, i) => `<div class="clubRow"><span class="ce2">${H(k.emoji)}</span><span class="cn">${H(k.name)}</span><span>👥 ${k.n}/${max}</span><span>🏆 ${k.tr.toLocaleString('de-DE')}</span>${c && c.id === k.id ? '<b>Dein Club</b>' : k.n >= max ? '<b style="opacity:.7">Voll</b>' : `<button class="btn" data-join="${i}">Beitreten</button>`}</div>`).join('') : '<p class="clubNote">Es gibt noch keine Clubs. Gründe den ersten!</p>';
    else if (v === 'chat' && c) h += `<div class="clubChat" id="clubChatLog">${C.msgs.length ? C.msgs.map(m => `<div class="cm${m.user_id === Online.user ? ' me' : ''}${m.sticker ? ' stk' : ''}"><b>${H(m.name)}</b>${m.sticker && MR.STK && MR.STK[m.sticker] ? `<canvas class="stkCv" data-stk="${H(m.sticker)}"></canvas>` : `<span>${H(m.body)}</span>`}</div>`).join('') : '<p class="clubNote">Noch keine Nachrichten. Schreib etwas!</p>'}</div><div class="clubSend"><input id="clubMsg" maxlength="140" placeholder="Nachricht an deinen Club …" autocomplete="off"><button class="btn sec" id="clubStkBtn" title="Sticker">😀</button><button class="btn" id="clubSendBtn">Senden</button></div><div class="stkPanel" id="stkPanel">${(MR.STICKERS || []).map(k => `<button class="stkPick" data-pick="${k.id}" aria-label="Sticker ${H(k.txt)}"><canvas data-stk="${k.id}"></canvas></button>`).join('')}</div>`;
    else if (v === 'invite' && c) h += `<p class="clubNote">${mem.length >= max ? 'Dein Club ist voll (' + max + ' Spieler).' : 'Wen möchtest du einladen? Such nach dem Spielernamen.'}</p>` + (mem.length >= max ? '' : `<div class="clubSend"><input id="clubFind" maxlength="16" placeholder="Name von deinem Freund" autocomplete="off"><button class="btn" id="clubFindGo">Suchen</button></div>` + C.found.map((r, i) => `<div class="clubRow"><span class="cn">${H(r.name)}</span><span>🏆 ${r.tr.toLocaleString('de-DE')}</span>${C.members.some(m => m.id === r.id) ? '<b>Im Club</b>' : `<button class="btn" data-inv="${i}">Einladen</button>`}</div>`).join(''));
    else h += c ? `<p class="clubNote">Mitglieder:</p>` + mem.map(m => `<div class="clubRow${m.me ? ' me' : ''}"><canvas></canvas><span class="cn">${H(m.me ? myName() + ' (Du)' : m.name || 'Spieler')}${m.owner ? ' · 👑 Gründer' : ''}</span><span>🏆 ${m.tr.toLocaleString('de-DE')}</span></div>`).join('') : '';
    h += `<p class="clubNote">In einem Club können höchstens ${max} Spieler sein. Hier sind nur echte Spieler.</p>`;
    body.innerHTML = h;
    const $c = id => document.getElementById(id), go = view => { C.view = view; refresh(); };
    if (v === 'home' && c) { const rows = body.querySelectorAll('.clubRow'); mem.forEach((m, k) => { if (MR.drawAvatar) MR.drawAvatar(rows[k].querySelector('canvas'), m.me ? Save.data.avatar : m.ch); rows[k].style.cursor = 'pointer'; rows[k].onclick = () => m.me ? MR.show('profile') : MR.openWorldProf(m); }); }
    $c('clubNew').onclick = () => { C.view = v === 'new' ? 'home' : 'new'; draw(); if (C.view === 'new') $c('clubName').focus(); };
    $c('clubList').onclick = () => go(v === 'list' && c ? 'home' : 'list');
    for (const b of body.querySelectorAll('.clubEm button')) b.onclick = () => { C.emoji = b.dataset.e; for (const x of body.querySelectorAll('.clubEm button')) x.classList.toggle('on', x === b); };
    $c('clubMake').onclick = async () => {
      const n = $c('clubName').value.trim().replace(/\s+/g, ' ').slice(0, 22);
      if (!n) { MR.toast('Gib deinem Club zuerst einen Namen.'); return; } if (MR.isRude && MR.isRude(n)) { MR.toast(MR.RUDE_MSG); return; }
      try { await rpc('create_club', { p_name: n, p_emoji: C.emoji }); MR.toast('Club „' + n + '“ gegründet! 🎉'); go('home'); } catch (e) { MR.toast(clubErr(e)); }
    };
    for (const b of body.querySelectorAll('[data-join]')) b.onclick = async () => { const k = C.list[+b.dataset.join]; try { await rpc('join_club', { p_club: k.id }); MR.toast('Du bist jetzt im Club „' + k.name + '“!'); go('home'); } catch (e) { MR.toast(clubErr(e)); go('list'); } };
    if ($c('clubLeave')) $c('clubLeave').onclick = async () => { const n = c.name; try { await rpc('leave_club'); MR.toast('Du hast den Club „' + n + '“ verlassen.'); go('list'); } catch (e) { MR.toast(clubErr(e)); } };
    if ($c('clubChatBtn')) $c('clubChatBtn').onclick = () => go(v === 'chat' ? 'home' : 'chat');
    if ($c('clubInv')) $c('clubInv').onclick = () => { C.found = []; go(v === 'invite' ? 'home' : 'invite'); };
    if (v === 'invite' && $c('clubFindGo')) {
      const find = async () => { const n = $c('clubFind').value.replace(/\s+/g, ' ').trim(); if (!n) return; if (MR.isRude && MR.isRude(n)) { MR.toast(MR.RUDE_MSG); return; } try { C.found = await Online.search(n.slice(0, 16)); if (!C.found.length) MR.toast('Keinen Spieler „' + n + '“ gefunden.'); draw(); $c('clubFind').value = n; } catch (e) { MR.toast('Keine Verbindung.'); } };
      $c('clubFindGo').onclick = find; $c('clubFind').onkeydown = e => { if (e.key === 'Enter') find(); };
      for (const b of body.querySelectorAll('[data-inv]')) b.onclick = async () => { const r = C.found[+b.dataset.inv]; try { await rpc('invite_to_club', { p_user: r.id }); b.outerHTML = '<b>Eingeladen ✓</b>'; MR.toast(r.name + ' wurde eingeladen!'); } catch (e) { MR.toast(clubErr(e)); } };
    }
    if (v === 'chat' && c) {
      const log = $c('clubChatLog'); requestAnimationFrame(() => { if (MR.drawStickersIn) MR.drawStickersIn(document.getElementById('club')); log.scrollTop = log.scrollHeight; }); log.scrollTop = log.scrollHeight;
      const post = async (body, sticker) => { try { const r = await api('club_messages', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ club_id: c.id, user_id: Online.user, name: myName(), body: body || '', sticker: sticker || null }) }); if (!r.ok) throw new Error(); await loadChat(); draw(); const i = $c('clubMsg'); if (i && !sticker) i.focus(); } catch (e) { MR.toast('Nachricht nicht gesendet. Keine Verbindung?'); } };
      $c('clubStkBtn').onclick = () => { $c('stkPanel').classList.toggle('on'); if (MR.drawStickersIn) MR.drawStickersIn($c('stkPanel')); };
      $c('stkPanel').onclick = e => { const b = e.target.closest('[data-pick]'); if (b) post('', b.dataset.pick); };
      const send = () => { const t = $c('clubMsg').value.trim().slice(0, 140); if (!t) return; if (MR.isRude && MR.isRude(t)) { MR.toast(MR.RUDE_MSG); return; } $c('clubMsg').value = ''; post(t); };
      $c('clubSendBtn').onclick = send; $c('clubMsg').onkeydown = e => { if (e.key === 'Enter') send(); };
    }
  }
  async function refresh() {
    try { await loadMyClub(); if (C.view === 'list' || !C.club) { if (!C.club && C.view !== 'new') C.view = 'list'; await loadClubList(); } if (C.view === 'chat') await loadChat(true); } catch (e) { MR.toast('Keine Verbindung zum Club. Versuch es gleich nochmal.'); }
    if (clubOn()) draw();
  }
  Online.renderClub = () => {
    if (!Online.ready) return false;
    if (!clubOn()) return true;
    if (!C.loaded) { const b = document.getElementById('clubBody'); if (b) b.innerHTML = '<p class="clubNote">Lade Club …</p>'; }
    else draw();
    refresh();
    clearInterval(C.poll); C.poll = setInterval(async () => {
      if (!clubOn()) { clearInterval(C.poll); return; }
      if (C.view === 'chat' && C.club && !document.hidden) { const typing = document.activeElement && document.activeElement.id === 'clubMsg' ? document.activeElement.value : null; if (await loadChat().catch(() => false)) { draw(); if (typing !== null) { const i = document.getElementById('clubMsg'); i.value = typing; i.focus(); } } }
    }, 4000);
    return true;
  };

  // Einladungen in einen Club: alle 20 Sekunden in der Lobby nachsehen
  const inv = { cur: null, seen: new Set() };
  const invOk = document.getElementById('invOk'), invNo = document.getElementById('invNo'), invBox = document.getElementById('invMsg');
  async function checkInvites() {
    if (!Online.ready || document.hidden || !invBox || invBox.classList.contains('on') || MR.screen !== 'menu') return;
    const r = await api('invites?select=id,club_id,from_name,clubs(name,emoji),from:profiles!invites_from_user_fkey(avatar)&to_user=eq.' + Online.user + '&order=created_at.desc&limit=5');
    if (!r.ok) return;
    const row = (await r.json()).find(x => !inv.seen.has(x.id) && x.clubs); if (!row) return;
    inv.cur = row; inv.seen.add(row.id);
    document.getElementById('invName').textContent = safeName(row.from_name) || 'Ein Spieler';
    document.getElementById('invSub').textContent = 'In den Club „' + row.clubs.name + '“ ' + row.clubs.emoji;
    invBox.classList.add('on');
    requestAnimationFrame(() => { if (MR.drawAvatar) MR.drawAvatar(document.getElementById('invAv'), (row.from && row.from.avatar) || 'paolini'); });
  }
  if (invOk && invNo && invBox) {
    const ok0 = invOk.onclick, no0 = invNo.onclick;
    invOk.onclick = async ev => { if (!inv.cur) return ok0 && ok0.call(invOk, ev); const row = inv.cur; inv.cur = null; invBox.classList.remove('on');
      try { await rpc('join_club', { p_club: row.club_id }); MR.toast('Du bist jetzt im Club „' + row.clubs.name + '“! 🎉'); C.view = 'home'; await loadMyClub(); } catch (e) { MR.toast(clubErr(e)); } };
    invNo.onclick = async ev => { if (!inv.cur) return no0 && no0.call(invNo, ev); const row = inv.cur; inv.cur = null; invBox.classList.remove('on');
      api('invites?id=eq.' + row.id, { method: 'DELETE' }).catch(() => {}); };
    setInterval(() => checkInvites().catch(() => {}), 20000);
  }
  Online.afterStart = () => { loadMyClub().catch(() => {}); setTimeout(() => checkInvites().catch(() => {}), 5000); };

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
