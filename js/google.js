/* Półka gier – logowanie Google (Google Identity Services) i synchronizacja przez ukryty folder aplikacji na Dysku */
'use strict';

const G = (() => {
  const SCOPES = 'https://www.googleapis.com/auth/drive.appdata';
  const FILE_NAME = 'gry-data.json';
  const TOKEN_KEY = 'gry-token';

  let tokenClient = null, gisLoaded = null, pending = null, token = null;
  try { token = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null'); } catch (_) { }

  class NeedAuth extends Error { constructor() { super('Wymagane ponowne połączenie z Google'); this.needAuth = true; } }

  function loadGis() {
    if (gisLoaded) return gisLoaded;
    gisLoaded = new Promise((res, rej) => {
      if (self.google && google.accounts) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { gisLoaded = null; rej(new Error('Nie udało się wczytać logowania Google (brak internetu?)')); };
      document.head.appendChild(s);
    });
    return gisLoaded;
  }

  async function init() {
    const id = Store.settings.clientId;
    if (!id) throw new Error('Najpierw wpisz Client ID w ustawieniach.');
    await loadGis();
    if (tokenClient && tokenClient._id === id) return;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: id, scope: SCOPES,
      callback: resp => {
        const p = pending; pending = null;
        if (resp.error) return p && p.rej(new Error(resp.error_description || resp.error));
        token = { access: resp.access_token, exp: Date.now() + (resp.expires_in - 60) * 1000 };
        localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
        p && p.res(token.access);
      },
      error_callback: err => { const p = pending; pending = null; p && p.rej(new Error(err.message || err.type || 'Logowanie przerwane')); },
    });
    tokenClient._id = id;
  }

  const hasValidToken = () => !!(token && token.exp > Date.now());
  const expiresIn = () => (token ? Math.max(0, token.exp - Date.now()) : 0);

  /** Zwraca token. Bez interactive nie otwiera okna – rzuca NeedAuth. */
  async function getToken(interactive = false, force = false) {
    if (!force && hasValidToken()) return token.access;
    if (!interactive) throw new NeedAuth();
    await init();
    if (pending) pending.rej(new Error('Przerwane przez nowe logowanie'));
    return new Promise((res, rej) => {
      pending = { res, rej };
      const opts = { prompt: Store.settings.googleOn ? '' : 'consent' };
      if (Store.settings.googleEmail) opts.login_hint = Store.settings.googleEmail;
      tokenClient.requestAccessToken(opts);
    });
  }

  function signOut() {
    if (token && self.google && google.accounts) { try { google.accounts.oauth2.revoke(token.access, () => { }); } catch (_) { } }
    token = null; localStorage.removeItem(TOKEN_KEY);
  }

  async function api(url, opts = {}) {
    const t = await getToken(false);
    const r = await fetch(url, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
    if (r.status === 401) { token = null; localStorage.removeItem(TOKEN_KEY); throw new NeedAuth(); }
    if (!r.ok) {
      let msg = r.status + '';
      try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (_) { }
      const e = new Error('Google: ' + msg); e.status = r.status; throw e;
    }
    if (r.status === 204) return null;
    const ct = r.headers.get('content-type') || '';
    return ct.includes('json') ? r.json() : r.text();
  }

  async function findFile() {
    const q = encodeURIComponent(`name='${FILE_NAME}'`);
    const r = await api(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)`);
    return (r.files && r.files[0]) || null;
  }
  async function download(id) {
    const txt = await api(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
    if (typeof txt === 'object') return txt;
    try { return JSON.parse(txt); } catch (_) { return null; }
  }
  async function upload(data, id) {
    const body = JSON.stringify(data);
    if (id) return api(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', body, headers: { 'Content-Type': 'application/json' } });
    const b = 'gry' + Math.random().toString(36).slice(2);
    const meta = { name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' };
    const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
    return api('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', body: multipart, headers: { 'Content-Type': 'multipart/related; boundary=' + b } });
  }

  let syncing = null;
  /** Pobiera dane z Dysku, łączy z lokalnymi i wysyła wynik z powrotem. */
  function syncData() {
    if (syncing) return syncing;
    syncing = (async () => {
      const L = Store.local;
      let id = L.driveFileId, remote = null;
      if (id) remote = await download(id).catch(e => { if (e.status === 404) { id = ''; return null; } throw e; });
      if (!id) { const f = await findFile(); if (f) { id = f.id; remote = await download(id); } }
      if (remote) Store.merge(remote);
      if (!remote || !id || Store.differsFrom(remote)) {
        const r = await upload(Store.exportData(), id);
        if (!id && r && r.id) id = r.id;
      }
      L.driveFileId = id; L.lastSync = Date.now(); L.dirty = false;
      Store.saveLocal();
    })().finally(() => { syncing = null; });
    return syncing;
  }

  /** Adres e-mail konta (podpowiedź przy odnawianiu sesji). */
  async function whoami() {
    const r = await api('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)');
    return r && r.user && r.user.emailAddress || '';
  }

  const preload = () => (Store.settings.clientId ? init().catch(() => { }) : Promise.resolve());

  return { preload, getToken, hasValidToken, expiresIn, signOut, syncData, whoami, NeedAuth };
})();
