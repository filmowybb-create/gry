/* Półka gier – dane lokalne (localStorage) i łączenie zmian z innych urządzeń */
'use strict';

const Store = (() => {
  const KEY = 'gry-state';
  const DEF = {
    clientId: '842853255553-pocp3184gghftlifk37u9gahcnjf92f6.apps.googleusercontent.com', // ten sam co w Zadaniach
    googleOn: false,
    googleEmail: '',
  };
  let state = {
    games: {},                                   // id → gra (usunięte: {deleted:true, updated})
    steam: { workerUrl: '', token: '', updated: 0 }, // synchronizowane między urządzeniami
    lists: {},                                   // id → {name, updated} (usunięte: {deleted:true, updated})
    plan: { updated: 0 },                        // ustawienia planu grania (synchronizowane)
    settings: { ...DEF },                        // tylko to urządzenie
    local: { driveFileId: '', lastSync: 0, dirty: false },
  };
  const listeners = new Set();

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (s) {
        state.games = s.games || {};
        state.steam = { ...state.steam, ...(s.steam || {}) };
        state.lists = s.lists || {};
        state.plan = { ...state.plan, ...(s.plan || {}) };
        state.settings = { ...DEF, ...(s.settings || {}) };
        state.local = { ...state.local, ...(s.local || {}) };
      }
    } catch (e) { console.warn('Nie udało się odczytać danych', e); }
  }
  function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn(e); } }
  const emit = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  const changed = () => { state.local.dirty = true; saveLocal(); emit(); };

  const newId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function put(id, g) { state.games[id] = { ...g, updated: Date.now() }; changed(); return id; }
  function putMany(entries) { const t = Date.now(); for (const [id, g] of entries) state.games[id] = { ...g, updated: t }; changed(); }
  // keep=true: gra usunięta przez użytkownika – zapamiętujemy, jak ją rozpoznać, żeby importy jej nie dodawały ponownie
  const ignOf = g => g && !g.deleted ? { title: g.title, platform: g.platform, platforms: g.platforms, ggIds: [...new Set([g.ggId, ...(g.ggIds || [])].filter(Boolean).map(String))], steamAppId: g.steamAppId ? String(g.steamAppId) : undefined } : undefined;
  const tomb = (g, t, keep) => keep && ignOf(g) ? { deleted: true, updated: t, ign: ignOf(g) } : { deleted: true, updated: t };
  function removeMany(ids, keep) { const t = Date.now(); for (const id of ids) if (state.games[id]) state.games[id] = tomb(state.games[id], t, keep); changed(); }
  function remove(id, keep) { if (!state.games[id]) return; state.games[id] = tomb(state.games[id], Date.now(), keep); changed(); }
  const ignored = () => Object.entries(state.games).filter(([, g]) => g && g.deleted && g.ign && g.ign.title).map(([id, g]) => [id, g.ign]);
  // gry odrzucone przy imporcie (nigdy nie były na półce) – zapamiętujemy je jak usunięte, żeby kolejne importy ich nie proponowały
  function ignoreNew(list) { const t = Date.now(); list.forEach((ig, i) => { if (ig && ig.title) state.games['ign' + t.toString(36) + i + Math.random().toString(36).slice(2, 6)] = { deleted: true, updated: t, ign: { platforms: [], ggIds: [], ...ig } }; }); changed(); }
  function unignore(ids) { const t = Date.now(); for (const id of ids) if (state.games[id] && state.games[id].deleted) state.games[id] = { deleted: true, updated: t }; changed(); }
  function setSettings(o) { state.settings = { ...state.settings, ...o }; saveLocal(); emit(); }
  function setPlan(o) { state.plan = { ...o, updated: Date.now() }; changed(); }
  function setSteam(o) { state.steam = { ...state.steam, ...o, updated: Date.now() }; changed(); }

  // Dawne statusy → nowe (dane zapisane przed zmianą listy statusów)
  const OLD = { done: 'completed', dropped: 'abandoned', wishlist: 'backlog', played: 'backlog', notplayed: 'backlog' };
  const fix = g => (g && OLD[g.status] ? { ...g, status: OLD[g.status] } : g);
  const list = () => Object.entries(state.games).filter(([, g]) => g && !g.deleted && g.title).map(([id, g]) => [id, fix(g)]);
  const get = id => { const g = state.games[id]; return g && !g.deleted ? fix(g) : null; };

  const exportData = () => ({ v: 1, games: state.games, steam: state.steam, lists: state.lists, plan: state.plan });
  // listy gier
  const lists = () => Object.entries(state.lists).filter(([, l]) => l && !l.deleted && l.name).sort((a, b) => a[1].name.localeCompare(b[1].name, 'pl'));
  function putList(id, name) { state.lists[id] = { name, updated: Date.now() }; changed(); return id; }
  function removeList(id) { state.lists[id] = { deleted: true, updated: Date.now() }; changed(); }

  /** Łączy dane z Dysku: dla każdej gry wygrywa nowsza wersja. */
  function merge(remote) {
    if (!remote || typeof remote !== 'object') return;
    let any = false;
    for (const [id, rg] of Object.entries(remote.games || {})) {
      const lg = state.games[id];
      if (!lg || (rg.updated || 0) > (lg.updated || 0)) { state.games[id] = rg; any = true; }
    }
    if (remote.steam && (remote.steam.updated || 0) > (state.steam.updated || 0)) { state.steam = remote.steam; any = true; }
    if (remote.plan && (remote.plan.updated || 0) > (state.plan.updated || 0)) { state.plan = remote.plan; any = true; }
    for (const [id, rl] of Object.entries(remote.lists || {})) {
      const ll = state.lists[id];
      if (!ll || (rl.updated || 0) > (ll.updated || 0)) { state.lists[id] = rl; any = true; }
    }
    saveLocal();
    if (any) emit();
  }
  function differsFrom(remote) {
    const a = state.games, b = (remote && remote.games) || {};
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return true;
    if (ka.some(k => !b[k] || (b[k].updated || 0) !== (a[k].updated || 0))) return true;
    const la = state.lists, lb = (remote && remote.lists) || {};
    if (Object.keys(la).length !== Object.keys(lb).length || Object.keys(la).some(k => !lb[k] || (lb[k].updated || 0) !== (la[k].updated || 0))) return true;
    if ((remote.plan && remote.plan.updated || 0) !== (state.plan.updated || 0)) return true;
    return (remote.steam && remote.steam.updated || 0) !== (state.steam.updated || 0);
  }

  load();
  return {
    get state() { return state; }, get settings() { return state.settings; }, get local() { return state.local; }, get steam() { return state.steam; }, get plan() { return state.plan; },
    newId, put, putMany, remove, removeMany, ignored, unignore, ignoreNew, get, list, lists, putList, removeList, setSettings, setSteam, setPlan, saveLocal, exportData, merge, differsFrom,
    on: f => listeners.add(f),
  };
})();
