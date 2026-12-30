/* Półka gier – interfejs */
'use strict';
{
const ST = { backlog: 'Backlog', playing: 'Playing', ongoing: 'Ongoing', completed: 'Completed', maxed: 'Maxed', shelved: 'Shelved', retired: 'Retired', abandoned: 'Abandoned', wish: 'Wishlist' };
const ST_HINT = { backlog: 'czeka na zagranie', playing: 'gram teraz', ongoing: 'gra bez końca, wracam od czasu do czasu', completed: 'ukończony główny wątek', maxed: '100%, wszystko zrobione', shelved: 'odłożona, wrócę do niej', retired: 'gra bez końca, z którą skończyłem', abandoned: 'porzucona, nie wrócę', wish: 'chcę kupić – jeszcze jej nie mam' };
const FINISHED = ['completed', 'maxed'];            // liczą się jako ukończone
const ENDED = ['completed', 'maxed', 'retired', 'abandoned']; // dostają datę zakończenia
const PF = { 'PC': '--pc', 'Xbox Series X': '--xbox', 'Nintendo Switch 2': '--switch', 'GeForce Now': '--gfn', 'Inna': '--inna' };
const STORES = ['Steam', 'GOG', 'Epic', 'Amazon', 'Microsoft Store', 'Nintendo eShop', 'Ubisoft Connect', 'EA App', 'Battle.net', 'itch.io', 'PlayStation Store'];
const FORMATS = ['Cyfrowa', 'Pudełkowa', 'Rodzina Steam', 'Subskrypcja', 'Chmura'];
const MON = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
const DEFAULT_SORT = 'pri'; // domyślne sortowanie półki: priorytet najpierw
const PAGE = 120;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const pd = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const days = (a, b) => { const x = pd(a), y = pd(b) || pd(today()); return x ? Math.max(0, Math.round((y - x) / 864e5)) : null; };
const fmt = s => { const d = pd(s); return d ? d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear() : ''; };
const col = p => 'var(' + (PF[p] || '--inna') + ')';
const COVER_OK = /^https:\/\/((img\.gg\.deals|media\.rawg\.io|images\.gog(-statics)?\.com|[\w-]+\.epicgames\.com|cdn\d\.unrealengine\.com|store-images\.s-microsoft\.com|images-eds(-ssl)?\.xboxlive\.com)\/|[\w.-]+\.steamstatic\.com\/)/;
const STEAM_IMG = /^https:\/\/[\w.-]+\.steamstatic\.com\//;
// okładka: zapisany obrazek ze Steam (nowe gry mają adres z hashem) → stary adres Steam → inne źródła; brakujące dociągamy przez Workera
const cover = g => {
  const own = g.cover && COVER_OK.test(g.cover) ? g.cover : '';
  const a = g.steamAppId && !(own && STEAM_IMG.test(own)) ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${encodeURIComponent(g.steamAppId)}/header.jpg` : '';
  const src = a || own; if (!src) return '';
  return `<img loading="lazy" alt="" src="${esc(src)}"${a && own ? ` data-alt="${esc(own)}"` : ''}${g.steamAppId ? ` data-sid="${esc(g.steamAppId)}"` : ''} onerror="coverErr(this)">`;
};
const coverQ = new Set(), coverTried = new Set();
let coverT = 0;
window.coverErr = coverErr;
function coverErr(img) {
  const alt = img.dataset.alt; if (alt) { img.removeAttribute('data-alt'); img.src = alt; return; }
  const sid = img.dataset.sid; img.remove();
  if (!sid || coverTried.has(sid) || !Store.steam.workerUrl) return;
  coverTried.add(sid); coverQ.add(sid);
  clearTimeout(coverT); coverT = setTimeout(coverFetch, 600);
}
async function coverFetch() {
  const ids = [...coverQ].slice(0, 40); ids.forEach(x => coverQ.delete(x));
  if (!ids.length) return;
  try {
    const r = await wk('steamimg=' + ids.join(','));
    const got = (r.ok && r.j.items) || {};
    const upd = Store.list().filter(([, g]) => g.steamAppId && got[g.steamAppId] && g.cover !== got[g.steamAppId]).map(([id, g]) => [id, { ...g, cover: got[g.steamAppId] }]);
    if (upd.length) Store.putMany(upd);
  } catch (_) { }
  if (coverQ.size) coverT = setTimeout(coverFetch, 600);
}
const infoLine = g => {
  const sc = g.scores || {}, h = g.hltb || {}, parts = [];
  if (sc.meta) parts.push(`<span title="Metascore">MC ${esc(sc.meta)}</span>`);
  if (sc.oc) parts.push(`<span title="OpenCritic">OC ${esc(sc.oc)}</span>`);
  if (h.main) parts.push(`<span title="HowLongToBeat: główny wątek">HLTB ${esc(h.main)} h</span>`);
  if (g.lastPlayed) parts.push(`<span>grane ${fmt(g.lastPlayed)}</span>`);
  return parts.length ? `<div class="meta">${parts.join('')}</div>` : '';
};
const storesOf = g => Array.isArray(g.stores) ? g.stores : g.steamAppId && g.format !== 'Rodzina Steam' ? ['Steam'] : [];
const plural = n => n === 1 ? 'grę' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'gry' : 'gier';
const norm = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[™®©]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// klucz tytułu do dopasowań: bez dopisków platformy i bez „The” na początku
const tkey = t => norm(ggClean(t)).replace(/^the /, '');
const stLabel = (s, text) => `<span class="st" style="--sc:var(--s-${esc(s)})">${esc(text || ST[s] || s)}</span>`;
const initials = t => String(t || '?').replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const thumb = g => `<span class="ph">${esc(initials(g.title))}</span>${cover(g)}`;
const relOf = g => (g.rawg || {}).released || '';
const genresOf = g => ((g.rawg || {}).genres || []);
// ocena krytyków: Metascore, potem OpenCritic, potem Metacritic z RAWG
// ceny z GG.deals (dla gier z wishlisty)
const zl = v => v == null || v === '' ? '' : Number(v).toFixed(2).replace('.', ',') + ' zł';
const priceOf = g => {
  const p = g.price; if (!p) return null;
  const r = p.retail != null ? +p.retail : null, k = p.keys != null ? +p.keys : null;
  const best = [r, k].filter(v => v != null && !isNaN(v)), cur = best.length ? Math.min(...best) : null;
  const hist = [p.histRetail, p.histKeys].filter(v => v != null && !isNaN(+v)).map(Number), low = hist.length ? Math.min(...hist) : null;
  return { r, k, cur, low, atLow: cur != null && low != null && cur <= low * 1.03, url: p.url };
};
const priceLine = g => { const p = priceOf(g); if (!p || p.cur == null) return ''; return `<span class="pr${p.atLow ? ' low' : ''}" title="${esc(['Sklepy: ' + (zl(p.r) || '–'), 'Keyshopy: ' + (zl(p.k) || '–'), 'Najniżej w historii: ' + (zl(p.low) || '–')].join(' · '))}">${p.atLow ? '🔥 ' : ''}${esc(zl(p.cur))}</span>`; };
// data ostatniej zmiany na obecny status: wpis z dziennika, a bez niego data zakończenia / rozpoczęcia
const statusDate = g => { const l = (g.log || []).filter(x => x && x.s === g.status && x.d).map(x => x.d).sort().pop(); return l || (ENDED.includes(g.status) ? g.finished : (g.status === 'playing' || g.status === 'ongoing') ? g.started : '') || ''; };
const criticOf = g => { const s = g.scores || {}, r = g.rawg || {}; return s.meta ? { v: +s.meta, l: 'MC ' + s.meta } : s.oc ? { v: +s.oc, l: 'OC ' + s.oc } : r.metacritic ? { v: +r.metacritic, l: 'MC ' + r.metacritic } : { v: null, l: '' }; };
const gTags = g => ((g.rawg || {}).tags || []);
// tagi RAWG bez ogólników (osiągnięcia, kontroler itp.) – do szukania podobnych gier
const TAG_SKIP = new Set(['singleplayer', 'multiplayer', 'steam-achievements', 'full-controller-support', 'steam-cloud', 'steam-trading-cards', 'partial-controller-support', 'steam-leaderboards', 'controller', 'achievements', 'cloud-saves', 'in-app-purchases', 'stats', 'steam-workshop', 'remote-play', 'remote-play-together', 'remote-play-on-tv', 'exclusive', 'true-exclusive', 'console-exclusive', 'steamvr-collectibles', 'great-soundtrack', 'includes-level-editor', 'captions-available', 'commentary-available', 'steam-turn-notifications', 'online-multiplayer', 'cross-platform-multiplayer', 'family-sharing', 'valve-anti-cheat-enabled', 'tracked-controller-support', 'controller-support', 'vr', 'ea-origin', 'xbox-live', 'playstation-trophies', 'nintendo-switch-online', 'free-to-play', 'early-access', 'mod', 'demo', 'dlc', 'soundtrack', 'software', 'utilities', 'online', 'lan', 'mmo', 'local-multiplayer', 'split-screen-pvp', 'online-pvp', 'pvp', 'pve', 'online-pve', 'local-pvp', 'shared-split-screen-pvp', 'shared-split-screen']);
const tagsOf = m => ((m && m.tags) || []).filter(t => t && (!t.language || t.language === 'eng') && !TAG_SKIP.has(t.slug)).slice(0, 14).map(t => t.slug);
const platsOf = g => [g.platform, ...((g.platforms || []).filter(p => p && p !== g.platform))];
const pfText = g => platsOf(g).map(p => PF_SHORT[p] || p).join(' + ');
const PF_SHORT = { 'PC': 'PC', 'Xbox Series X': 'Xbox', 'Nintendo Switch 2': 'Switch 2', 'GeForce Now': 'GFN', 'Inna': 'Inna' };

let fInc = new Set(), fExc = new Set(), fTags = new Set(), shown = PAGE, lastDel = null, tTimer, undoFn = null;
let curView = 'polka', selecting = false, curList = []; let curDesc = '';
const jOn = new Set(['start', 'end', 'change']); let jSt = '', sMonth = null;
const selected = new Set();
let viewMode = 'grid';
try { viewMode = localStorage.getItem('gry-view') || 'grid'; } catch (_) { }

/* ---------- komunikaty ---------- */
function toast(m, undo) {
  $('tMsg').textContent = m;
  undoFn = typeof undo === 'function' ? undo : undo ? () => { if (lastDel) { Store.put(lastDel[0], lastDel[1]); lastDel = null; } } : null;
  $('tUndo').style.display = undoFn ? '' : 'none';
  $('toast').classList.add('on'); clearTimeout(tTimer);
  tTimer = setTimeout(() => $('toast').classList.remove('on'), 7000);
}
$('tUndo').onclick = () => { if (undoFn) undoFn(); undoFn = null; $('toast').classList.remove('on'); };

/* Zapis jednej gry; zmiana statusu trafia do dziennika. */
function saveGame(id, n, old, msg) {
  const changed = old ? old.status !== n.status : n.status !== 'backlog';
  if (changed) {
    const log = [...((old && old.log) || [])].map(e => ({ ...e }));
    const last = log[log.length - 1], from = old ? old.status : '';
    if (last && last.d === today() && last.from && last.from === n.status) log.pop();       // kliknięcie i powrót tego samego dnia – bez śladu
    else if (last && last.d === today() && last.from !== undefined) last.s = n.status;       // kilka zmian jednego dnia – zostaje ostatnia
    else log.push({ d: (n.status === 'playing' && n.started) || (ENDED.includes(n.status) && n.finished) || today(), s: n.status, from });
    n.log = log.slice(-40);
    if (!n.log.length) delete n.log;
  }
  Store.put(id, n);
  if (old && changed) toast(msg || `${n.title}: ${ST[old.status] || old.status} → ${ST[n.status] || n.status}`, () => Store.put(id, old));
  else if (msg) toast(msg);
}

/* ---------- Play Next: kolejka kilku następnych gier ---------- */
const NEXT_SOFT = 5;
const queue = () => Store.list().filter(([, g]) => g.next).sort((a, b) => a[1].next - b[1].next);
function renumber(ids) { Store.putMany(ids.map((id, i) => [id, { ...Store.get(id), next: i + 1 }])); }
function addNext(ids) {
  const q = queue().map(([id]) => id), add = ids.filter(id => !q.includes(id));
  if (!add.length) return 0;
  renumber([...q, ...add]);
  const n = q.length + add.length;
  toast(n > NEXT_SOFT ? `W kolejce Play Next jest już ${n} gier – może warto ją skrócić?` : `Dodano do Play Next (${n} w kolejce)`);
  return add.length;
}
function removeNext(id) {
  const q = queue().map(([x]) => x).filter(x => x !== id);
  const g = Store.get(id); if (g) { const n = { ...g }; delete n.next; Store.put(id, n); }
  if (q.length) renumber(q);
}
function moveNext(id, dir) {
  const q = queue().map(([x]) => x), i = q.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= q.length) return;
  [q[i], q[j]] = [q[j], q[i]]; renumber(q);
}


/* ---------- dane jednej gry z GG.deals (zakładka na stronie gry otwiera aplikację z #gg1=…) ---------- */
function applyGgGame(d) {
  const det = d.details || {};
  const patch = g => ({ ...g, ggSlug: g.ggSlug || d.slug,
    scores: { ...(g.scores || {}), meta: det.meta ?? (g.scores || {}).meta ?? null, metaUser: det.metaUser ?? (g.scores || {}).metaUser ?? null, oc: det.oc ?? (g.scores || {}).oc ?? null, steam: det.steam || (g.scores || {}).steam || '' },
    hltb: det.hltb && (det.hltb.main || det.hltb.extra || det.hltb.comp) ? det.hltb : g.hltb });
  const sum = [det.hltb && det.hltb.main ? 'HLTB ' + det.hltb.main + ' h' : '', det.meta ? 'MC ' + det.meta : '', det.oc ? 'OC ' + det.oc : ''].filter(Boolean).join(', ') || 'brak ocen i HLTB na GG.deals';
  const all = Store.list();
  let hit = all.find(([, g]) => g.ggSlug === d.slug);
  if (!hit) { const k = tkey((d.title || '')); hit = all.find(([, g]) => tkey((g.title)) === k); }
  if (hit) {
    const [id, g] = hit;
    Store.put(id, patch(g));
    toast(`Zaktualizowano „${g.title}”: ${sum}`, () => Store.put(id, g));
    return;
  }
  // nie ma na półce – wybór gry albo dodanie nowej
  openDlg(`<h2>Dane z GG.deals</h2><p>Nie znalazłem „${esc(d.title)}” na półce (${esc(sum)}).</p>
    <div class="ladd"><input id="ggPick" type="search" placeholder="Wskaż grę z półki – wpisz tytuł…" autocomplete="off"><div class="sug" id="ggPickSug" hidden></div></div>
    <div class="dbtn"><button id="ggpX">Anuluj</button><button class="pri" id="ggpAdd">Dodaj jako nową grę</button></div>`);
  $('ggpX').onclick = closeDlg;
  $('ggpAdd').onclick = () => { const id = Store.newId(); Store.put(id, patch({ title: d.title, platform: 'PC', format: 'Cyfrowa', status: 'backlog', added: today(), source: 'gg.deals' })); closeDlg(); gameForm(id); };
  $('ggPick').oninput = () => {
    const q = norm($('ggPick').value), sug = $('ggPickSug');
    if (q.length < 2) { sug.hidden = true; return; }
    const hits = all.filter(([, g]) => norm(g.title).includes(q)).slice(0, 8);
    sug.hidden = false;
    sug.innerHTML = hits.map(([id, g]) => `<button type="button" class="sg" data-ggp="${esc(id)}"><span class="sgi">${cover(g)}</span><span class="sgt"><b>${esc(g.title)}</b><small>${esc(pfText(g))}</small></span></button>`).join('') || '<p class="mut">Brak takiej gry.</p>';
  };
  $('ggPickSug').onclick = e => { const b = e.target.closest('[data-ggp]'); if (!b) return; const id = b.dataset.ggp, g = Store.get(id); Store.put(id, patch(g)); closeDlg(); toast(`Zaktualizowano „${g.title}”: ${sum}`, () => Store.put(id, g)); };
}
function checkIncoming() {
  const h = location.hash;
  if (!h.startsWith('#gg1=')) return false;
  history.replaceState(null, '', location.pathname + location.search + '#polka');
  try { const d = JSON.parse(decodeURIComponent(h.slice(5))); if (d && d.source === 'gg.deals-game') applyGgGame(d); } catch (e) { toast('Nie udało się odczytać danych z GG.deals'); }
  return true;
}

/* ---------- nawigacja ---------- */
const VIEWS = ['tablica', 'polka', 'listy', 'dziennik', 'plan', 'statystyki', 'rok', 'porzadki', 'top'];
let curListId = null;
const stHidden = new Set();
try { JSON.parse(localStorage.getItem('gry-sthidden') || '[]').forEach(x => stHidden.add(x)); } catch (_) { }
function route() {
  checkIncoming();
  const v = (location.hash || '#tablica').slice(1);
  curView = VIEWS.includes(v) ? v : 'tablica';
  for (const k of VIEWS) $('v-' + k).hidden = k !== curView;
  document.querySelectorAll('#nav a').forEach(a => a.setAttribute('aria-current', a.dataset.v === curView ? 'page' : 'false'));
  if (curView !== 'polka' && selecting) setSelecting(false);
  if (curView !== 'polka') { $('kol').classList.remove('open'); document.body.classList.remove('kopen'); }
  render();
}
window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
function render() {
  if (curView === 'dziennik') renderJournal();
  else if (curView === 'statystyki') renderStats();
  else if (curView === 'listy') renderLists();
  else if (curView === 'plan') renderPlan();
  else if (curView === 'tablica') renderBoard();
  else if (curView === 'rok') renderWrap();
  else if (curView === 'porzadki') renderClean();
  else if (curView === 'top') renderTop();
  else renderShelf();
}

/* ---------- półka ---------- */
function renderShelf() {
  const all = Store.list();
  const qn = queue();

  const isPrio = g => g.status === 'backlog' && !!g.priority;
  const counts = { all: all.filter(([, g]) => g.status !== 'wish').length, next: qn.length, prio: all.filter(([, g]) => isPrio(g)).length }; for (const k in ST) counts[k] = all.filter(([, g]) => g.status === k).length;
  // statusy: klik = pokaż (łączone „lub”), drugi klik = ukryj, trzeci = wyłącz
  const fName = { all: 'Wszystkie', next: 'Play Next', prio: '★ Priorytet', ...ST };
  const noF = !fInc.size && !fExc.size;
  $('tabs').innerHTML = [['all', 'Wszystkie'], ['next', 'Play Next'], ['prio', '★ Priorytet w backlogu'], ...Object.entries(ST)].map(([k, l]) => {
    const st = k === 'all' ? (noF ? 'on' : '') : fInc.has(k) ? 'on' : fExc.has(k) ? 'ex' : '';
    return `<button aria-pressed="${st === 'on'}" class="${st === 'ex' ? 'ex' : ''}" data-f="${k}" title="${k === 'all' ? 'Wyczyść filtr statusu' : 'Klik: pokaż · drugi klik: ukryj · trzeci: wyłącz'}">${st === 'ex' ? '− ' : ''}${l}<span class="n">${counts[k]}</span></button>`;
  }).join('');
  $('tHint').hidden = true;
  const pts = Store.settings.priceTs;
  $('wishNote').hidden = !counts.wish;
  $('wishNote').innerHTML = counts.wish ? `Wishlista nie liczy się do „Wszystkie”. Ceny: GG.deals${pts ? ', ' + fmt(new Date(pts).toISOString().slice(0, 10)) : ''} · <button type="button" class="linkb" id="prRef">${Store.steam.ggKey ? 'odśwież ceny' : 'dodaj klucz API'}</button>` : '';
  $('tHint').innerHTML = noF ? '' : [fInc.size ? `Pokazuję: <b>${[...fInc].map(k => esc(fName[k])).join(' + ')}</b>` : 'Pokazuję: <b>wszystkie</b>', fExc.size ? `bez: <b>${[...fExc].map(k => esc(fName[k])).join(', ')}</b>` : ''].filter(Boolean).join(' · ') + ' <span class="mut">— kliknij status ponownie, by go ukryć lub wyłączyć</span>';
  const hasF = (g, k) => k === 'next' ? !!g.next : k === 'prio' ? isPrio(g) : g.status === k;
  const stOk = g => (fInc.size ? [...fInc].some(k => hasF(g, k)) : g.status !== 'wish') && ![...fExc].some(k => hasF(g, k));

  const q = norm($('q').value), pf = $('pf').value, sf = $('sf').value, so = $('sort').value, gf = $('genre').value, ff = $('fmt').value;
  const num = id => { const v = $(id).value.trim(); return v === '' ? null : Number(v); };
  const hMin = num('hMin'), hMax = num('hMax'), mcMin = num('mcMin'), myMin = num('myMin'), played = $('played').value, lastP = $('lastP').value, need = $('needData').checked;
  const lpDays = g => g.lastPlayed ? (Date.now() - Date.parse(g.lastPlayed)) / 864e5 : null;
  const critic = g => criticOf(g).v;
  // gry bez danych odpadają z filtra zakresu, chyba że zaznaczono „Pokaż też gry bez danych”
  const inRange = (v, lo, hi) => v == null ? need : (lo == null || v >= lo) && (hi == null || v <= hi);
  const advOk = g => (hMin == null && hMax == null || inRange((g.hltb || {}).main ?? null, hMin, hMax))
    && (mcMin == null || inRange(critic(g), mcMin, null))
    && (myMin == null || inRange(Number(g.rating) || null, myMin, null))
    && (!played || (played === '0' ? !(g.hours > 0) : g.hours > 0))
    && (!lastP || (lastP === 'none' ? !g.lastPlayed : lastP === 'old' ? lpDays(g) > 365 : lpDays(g) != null && lpDays(g) <= +lastP));
  const nAdv = [hMin != null || hMax != null, mcMin != null, myMin != null, !!played, !!lastP, fTags.size > 0].filter(Boolean).length;
  // tagi: lista do podpowiedzi, najczęstsze jako szybkie przyciski, wybrane jako chipy (gra musi mieć wszystkie)
  const tc = {}; all.forEach(([, g]) => gTags(g).forEach(t => tc[t] = (tc[t] || 0) + 1));
  const tagsSorted = Object.entries(tc).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  $('tagList').innerHTML = tagsSorted.map(([t, n]) => `<option value="${esc(pretty(t))}">${n} ${plural(n)}</option>`).join('');
  $('tagSel').innerHTML = [...fTags].map(t => `<button type="button" aria-pressed="true" data-tagx="${esc(t)}" title="Usuń tag z filtra">${esc(pretty(t))} ✕</button>`).join('');
  $('tagTop').innerHTML = tagsSorted.filter(([t]) => !fTags.has(t)).slice(0, 12).map(([t, n]) => `<button type="button" data-tag="${esc(t)}">${esc(pretty(t))} <span class="mut">${n}</span></button>`).join('');
  const withT = all.filter(([, g]) => gTags(g).length).length, canT = all.filter(([, g]) => !gTags(g).length && !(g.rawg || {}).none).length;
  $('tagNote').innerHTML = !all.length ? '' : withT === 0 ? 'Gry nie mają jeszcze tagów. <button type="button" class="linkb" id="tagFetch">Pobierz tagi z RAWG</button>' : canT ? `Tagi ma ${withT} z ${all.length} gier. <button type="button" class="linkb" id="tagFetch">Uzupełnij (${canT})</button>` : '';
  $('advBtn').textContent = nAdv ? `Więcej filtrów (${nAdv})` : 'Więcej filtrów';
  const hKey = `${hMin ?? 0}-${hMax ?? ''}`;
  document.querySelectorAll('[data-hq]').forEach(b => b.setAttribute('aria-pressed', String((hMin != null || hMax != null) && b.dataset.hq === hKey)));
  document.querySelectorAll('[data-mq]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.mq === mcMin)));
  const fc = {}; all.forEach(([, g]) => { const f = g.format || 'bez formatu'; fc[f] = (fc[f] || 0) + 1; });
  $('fmt').innerHTML = '<option value="">Wszystkie formaty</option>' + [...FORMATS.filter(f => fc[f]), ...Object.keys(fc).filter(f => !FORMATS.includes(f)).sort()].map(f => `<option value="${esc(f)}" ${f === ff ? 'selected' : ''}>${esc(f)} (${fc[f]})</option>`).join('');
  const gc = {}; all.forEach(([, g]) => genresOf(g).forEach(x => gc[x] = (gc[x] || 0) + 1));
  $('genre').innerHTML = '<option value="">Wszystkie gatunki</option>' + Object.entries(gc).sort((a, b) => a[0].localeCompare(b[0], 'pl')).map(([x, n]) => `<option value="${esc(x)}" ${x === gf ? 'selected' : ''}>${esc(x)} (${n})</option>`).join('');

  const stores = [...new Set(all.flatMap(([, g]) => storesOf(g)))].sort();
  $('sf').innerHTML = '<option value="">Wszystkie sklepy</option>' + stores.map(s => `<option ${s === sf ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const list = all.filter(([, g]) => stOk(g) && (!pf || platsOf(g).includes(pf)) && (!sf || storesOf(g).includes(sf)) && (!gf || genresOf(g).includes(gf)) && advOk(g) && (!fTags.size || [...fTags].every(t => gTags(g).includes(t))) && (!ff || (g.format || 'bez formatu') === ff) && (!q || norm(g.title + ' ' + (g.notes || '') + ' ' + (g.familyOwner || '') + ' ' + ((g.rawg || {}).genres || []).join(' ') + ' ' + gTags(g).map(pretty).join(' ')).includes(q)));
  const by = {
    upd: (a, b) => (b.updated || 0) - (a.updated || 0), title: (a, b) => a.title.localeCompare(b.title, 'pl'),
    pri: (a, b) => (!!b.priority - !!a.priority) || a.title.localeCompare(b.title, 'pl'), hours: (a, b) => (b.hours || 0) - (a.hours || 0),
    start: (a, b) => (b.started || '').localeCompare(a.started || ''), fin: (a, b) => (b.finished || '').localeCompare(a.finished || ''),
    meta: (a, b) => (criticOf(b).v || 0) - (criticOf(a).v || 0),
    hltb: (a, b) => ((a.hltb || {}).main || 1e9) - ((b.hltb || {}).main || 1e9),
    relNew: (a, b) => (relOf(a) ? 0 : 1) - (relOf(b) ? 0 : 1) || relOf(b).localeCompare(relOf(a)),
    relOld: (a, b) => (relOf(a) ? 0 : 1) - (relOf(b) ? 0 : 1) || relOf(a).localeCompare(relOf(b)),
    mine: (a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0) || ((b.scores || {}).meta || 0) - ((a.scores || {}).meta || 0),
    last: (a, b) => (b.lastPlayed || '').localeCompare(a.lastPlayed || ''),
    price: (a, b) => ((priceOf(a) || {}).cur ?? 1e9) - ((priceOf(b) || {}).cur ?? 1e9),
  }[so];
  list.sort((a, b) => fInc.size === 1 && fInc.has('next') && !fExc.size ? a[1].next - b[1].next : by(a[1], b[1]));
  curList = list.map(([id]) => id);
  const nameOf = { next: 'Play Next', prio: '★ Priorytet', ...ST };
  curDesc = [fInc.size ? [...fInc].map(k => nameOf[k]).join(' + ') : '', fExc.size ? 'bez ' + [...fExc].map(k => nameOf[k]).join(', ') : '', pf, sf, gf, ff, $('q').value.trim() && '„' + $('q').value.trim() + '”', fTags.size ? 'tagi: ' + [...fTags].map(pretty).join(' + ') : '', nAdv - (fTags.size ? 1 : 0) > 0 ? 'filtry zaawansowane: ' + (nAdv - (fTags.size ? 1 : 0)) : ''].filter(Boolean).join(' · ');
  const nf = [pf, sf, gf, ff].filter(Boolean).length + nAdv + (so !== DEFAULT_SORT ? 1 : 0);
  $('fBtn').textContent = nf ? `Filtry (${nf})` : 'Filtry';
  $('kDone').textContent = `Pokaż ${list.length} ${plural(list.length).replace('grę', 'grę')}`;
  // aktywne filtry jako chipy z ✕ nad listą
  const SN = { next: 'Play Next', prio: '★ Priorytet w backlogu', ...ST }, chip = (k, l) => `<button type="button" data-kc="${esc(k)}" title="Usuń ten filtr">${esc(l)} ✕</button>`;
  const ch = [...[...fInc].map(k => chip('inc:' + k, SN[k] || k)), ...[...fExc].map(k => chip('exc:' + k, 'bez ' + SN[k])),
    pf && chip('sel:pf', pf), sf && chip('sel:sf', sf), gf && chip('sel:genre', gf), ff && chip('sel:fmt', ff), $('q').value.trim() && chip('q', '„' + $('q').value.trim() + '”'),
    (hMin != null || hMax != null) && chip('h', `HLTB ${hMin ?? 0}–${hMax ?? '∞'} h`), mcMin != null && chip('mc', `krytycy ${mcMin}+`), myMin != null && chip('my', `moja ocena ${myMin}+`),
    played && chip('pl', played === '1' ? 'już grane' : 'jeszcze nie grane'), lastP && chip('lp', lastP === 'none' ? 'bez daty ostatniej gry' : 'grane ' + $('lastP').selectedOptions[0].text), ...[...fTags].map(t => chip('tag:' + t, '#' + pretty(t)))].filter(Boolean);
  $('kChips').innerHTML = ch.length ? ch.join('') + (ch.length > 1 ? '<button type="button" class="clr" data-kc="all">Wyczyść wszystko</button>' : '') : '';
  $('count').textContent = list.length === all.length ? `${all.length} ${plural(all.length).replace('grę', 'gra')} na półce` : `${list.length} z ${all.length}`;
  $('vGrid').setAttribute('aria-pressed', viewMode === 'grid'); $('vList').setAttribute('aria-pressed', viewMode === 'list');
  $('grid').className = (viewMode === 'list' ? 'list' : 'grid') + (selecting ? ' selecting' : '');
  const page = list.slice(0, shown);
  $('grid').innerHTML = !list.length ? `<div class="empty">${all.length ? '' : '<img class="hero" src="icons/logo-640.jpg" alt="Półka gier" width="240" height="240"><br>'}${all.length ? 'Brak gier dla tych filtrów.' : 'Półka jest pusta. Dodaj grę przyciskiem „+ Dodaj grę” albo kliknij „Import”.'}</div>`
    : viewMode === 'list' ? page.map(([id, g]) => {
      const sc = g.scores || {}, h = g.hltb || {};
      return `<div class="row${selected.has(id) ? ' sel' : ''}" tabindex="0" data-open="${esc(id)}" style="--c:${col(g.platform)}">
        ${selecting ? '<span class="tick"></span>' : ''}<div class="cv">${thumb(g)}</div>
        <b>${g.next ? `<span class="qb" title="Play Next">▶${g.next}</span> ` : ''}${g.priority ? '<span class="star">★</span> ' : ''}${esc(g.title)}</b><span class="sty">${stLabel(g.status)}${statusDate(g) ? `<span class="yr2" title="Status od ${esc(fmt(statusDate(g)))}">${esc(statusDate(g).slice(0, 4))}</span>` : ''}</span>
        <span class="m hide-s">${esc(pfText(g))}${storesOf(g).length ? ' · ' + esc(storesOf(g).join(', ')) : ''}</span>
        <span class="m num hide-s" title="Czas gry">${g.hours ? esc(g.hours) + ' h' : ''}</span>
        <span class="m num hide-s" title="HowLongToBeat">${h.main ? 'HLTB ' + esc(h.main) : ''}</span>
        <span class="m num hide-s" title="Ocena krytyków">${g.status === 'wish' && priceOf(g) ? priceLine(g) : esc(criticOf(g).l)}</span></div>`;
    }).join('')
    : page.map(([id, g]) => {
      const sc = g.scores || {};
      return `<div class="box${selected.has(id) ? ' sel' : ''}" tabindex="0" data-open="${esc(id)}" style="--c:${col(g.platform)}">
        <div class="cv">${thumb(g)}<span class="tick"></span></div>
        <h4>${g.next ? `<span class="qb" title="Play Next">▶${g.next}</span> ` : ''}${g.priority ? '<span class="star">★</span> ' : ''}${esc(g.title)}</h4>
        <div class="sub">${stLabel(g.status)}<span>${esc(pfText(g))}</span>${g.hours ? `<span>${esc(g.hours)} h</span>` : ''}${(g.hltb || {}).main ? `<span>HLTB ${esc(g.hltb.main)} h</span>` : ''}${g.status === 'wish' ? priceLine(g) : ''}${criticOf(g).l ? `<span>${esc(criticOf(g).l)}</span>` : ''}${g.rating ? `<span>★ ${esc(g.rating)}</span>` : ''}${/^rel/.test($('sort').value) && relOf(g) ? `<span>${esc(relOf(g).slice(0, 4))}</span>` : ''}</div></div>`;
    }).join('');
  $('more').innerHTML = list.length > shown ? `<button id="moreBtn">Pokaż więcej (${list.length - shown})</button>` : '';
  updateSelBar();
}


/* ---------- listy gier ---------- */
function newList(name) {
  name = String(name || '').trim().slice(0, 60);
  if (!name) return null;
  const ex = Store.lists().find(([, l]) => l.name.toLowerCase() === name.toLowerCase());
  return ex ? ex[0] : Store.putList('l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name);
}
function addToList(lid, ids) {
  Store.putMany(ids.filter(id => Store.get(id)).map(id => { const g = Store.get(id); return [id, { ...g, lists: [...new Set([...(g.lists || []), lid])] }]; }));
}
function listDialog() {
  const lid = curListId, l = Store.lists().find(([id]) => id === lid);
  if (!l) return;
  const n = Store.list().filter(([, g]) => (g.lists || []).includes(lid)).length;
  openDlg(`<h2>Lista „${esc(l[1].name)}”</h2>
    <div class="f"><label class="w">Nazwa<input id="lName" type="text" maxlength="60" value="${esc(l[1].name)}"></label></div>
    <p class="mut" style="font-size:13px">Na liście: ${n} ${plural(n).replace('grę', 'gra')}. Usunięcie listy nie usuwa gier z półki.</p>
    <div class="dbtn"><button id="lDel">Usuń listę</button><span><button id="lX">Anuluj</button><button class="pri" id="lSave">Zapisz</button></span></div>`);
  $('lX').onclick = closeDlg;
  $('lSave').onclick = () => { const v = $('lName').value.trim(); if (v) Store.putList(lid, v); closeDlg(); };
  $('lDel').onclick = () => {
    const b = $('lDel');
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Na pewno usunąć listę?'; return; }
    const prev = Store.list().filter(([, g]) => (g.lists || []).includes(lid));
    Store.putMany(prev.map(([id, g]) => [id, { ...g, lists: g.lists.filter(x => x !== lid) }]));
    Store.removeList(lid); curListId = null; closeDlg();
    toast(`Usunięto listę „${l[1].name}”`, () => { Store.putList(lid, l[1].name); Store.putMany(prev); });
  };
}

/* ---------- zaznaczanie i masowa zmiana ---------- */
function setSelecting(on) {
  selecting = on; if (!on) selected.clear();
  $('selBtn').setAttribute('aria-pressed', on); $('selBtn').textContent = on ? 'Zaznaczanie…' : 'Zaznacz';
  $('selbar').hidden = !on;
  document.body.classList.toggle('selmode', on);
  render();
}
function updateSelBar() {
  $('selDel').textContent = 'Usuń'; $('selDel').dataset.armed = '';
  $('selN').textContent = selected.size + (matchMedia('(max-width:640px)').matches ? ' zazn.' : ' zaznaczonych');
  $('selMerge').disabled = selected.size < 2;
  $('selSt').disabled = $('selDel').disabled = $('selNext').disabled = $('selList').disabled = !selected.size;
  $('selList').innerHTML = '<option value="">Do listy…</option>' + Store.lists().map(([id, l]) => `<option value="${esc(id)}">${esc(l.name)}</option>`).join('') + '<option value="__new">+ Nowa lista…</option>';
}
function toggleSel(id, el) {
  if (selected.has(id)) selected.delete(id); else selected.add(id);
  if (el) el.classList.toggle('sel', selected.has(id));
  updateSelBar();
}
$('selSt').innerHTML = '<option value="">Zmień status na…</option>' + Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('');
$('selSt').onchange = e => {
  const s = e.target.value; e.target.value = '';
  if (!s || !selected.size) return;
  const ids = [...selected], prev = ids.map(id => [id, Store.get(id)]);
  Store.putMany(ids.map(id => { const g = { ...Store.get(id), status: s }; if (s === 'playing' && !g.started) g.started = today(); return [id, g]; }));
  selected.clear(); render();
  toast(`Zmieniono status ${ids.length} ${plural(ids.length)} na ${ST[s]}`, () => Store.putMany(prev));
};
/* ---------- Top 100 krytyków (Metacritic przez RAWG, OpenCritic przez Workera) ---------- */
let topSrc = 'mc', topF = 'all', upPf = '', upSort = 'date';
const TOPN = { mc: 'Metacritic', oc: 'OpenCritic', rawg: 'RAWG', up: 'Nadchodzące premiery' };
async function refreshTop(src) {
  const btn = $('topRef'); if (btn) { btn.disabled = true; btn.textContent = 'Pobieram…'; }
  try {
    let items = [];
    if (src === 'mc' && Store.steam.workerUrl) {
      // prawdziwa lista z metacritic.com przez Workera; gdy się nie uda – dane Metacritic z RAWG
      try {
        const r = await fetch(`${Store.steam.workerUrl}/?mctop=1`, { headers: { 'X-Token': Store.steam.token || '' } });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.items && j.items.length) items = j.items.map(x => ({ name: x.name, score: x.score, year: ((x.date || '').match(/\d{4}/) || [''])[0], mcSlug: x.slug, via: 'mc' }));
      } catch (_) { }
    }
    if (src === 'mc') {
      if (!items.length) {
      const key = Store.steam.rawgKey; if (!key) throw new Error('potrzebny klucz RAWG (Import → Oceny z RAWG)');
      toast('Worker nie odczytał Metacritic (stary kod?) – używam danych Metacritic z RAWG');
      for (let p = 1; p <= 3 && items.length < 100; p++) {
        const j = await rawgGet(`games?ordering=-metacritic&metacritic=1,100&page_size=40&page=${p}`, key);
        (j.results || []).forEach(m => { if (m.metacritic && !items.some(x => x.rid === m.id)) items.push({ name: m.name, score: m.metacritic, year: (m.released || '').slice(0, 4), rid: m.id, slug: m.slug, img: m.background_image || '', genres: (m.genres || []).map(x => x.name), plats: (m.parent_platforms || []).map(x => x.platform.name) }); });
      }
      }
    } else if (src === 'up') {
      // najbardziej wyczekiwane premiery na najbliższe 12 miesięcy (RAWG: daty + liczba osób, które dodały grę)
      const key = Store.steam.rawgKey; if (!key) throw new Error('potrzebny klucz RAWG (Import → Oceny z RAWG)');
      const d0 = new Date(Date.now() + 864e5).toISOString().slice(0, 10), d1 = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
      for (let p = 1; p <= 4; p++) {
        const j = await rawgGet(`games?dates=${d0},${d1}&ordering=-added&page_size=40&page=${p}`, key);
        (j.results || []).forEach(m => { if (!items.some(x => x.rid === m.id)) items.push({ name: m.name, date: m.released || '', tba: !!m.tba, added: m.added || 0, rid: m.id, slug: m.slug, img: m.background_image || '', genres: (m.genres || []).map(x => x.name), plats: (m.parent_platforms || []).map(x => x.platform.name) }); });
        if (!j.next) break;
      }
    } else if (src === 'rawg') {
      // RAWG nie udostępnia w API swojej listy „All time top”, więc liczymy ją tak samo jak serwis: popularne gry (najczęściej dodawane) z najwyższą oceną graczy
      const key = Store.steam.rawgKey; if (!key) throw new Error('potrzebny klucz RAWG (Import → Oceny z RAWG)');
      const pool = [];
      for (let p = 1; p <= 25; p++) {
        const j = await rawgGet(`games?ordering=-added&page_size=40&page=${p}`, key);
        (j.results || []).forEach(m => { if (m.rating && m.ratings_count >= 300) pool.push(m); });
        if (!j.next) break;
      }
      const seen = new Set();
      items = pool.filter(m => !seen.has(m.id) && seen.add(m.id)).sort((a, b) => b.rating - a.rating || b.ratings_count - a.ratings_count).slice(0, 250)
        .map(m => ({ name: m.name, score: m.rating.toFixed(2), year: (m.released || '').slice(0, 4), rid: m.id, slug: m.slug, img: m.background_image || '', genres: (m.genres || []).map(x => x.name), plats: (m.parent_platforms || []).map(x => x.platform.name) }));
    } else {
      const W = Store.steam; if (!W.workerUrl) throw new Error('potrzebny Worker (Import → Steam)');
      let r; try { r = await fetch(`${W.workerUrl}/?octop=1`, { headers: { 'X-Token': W.token || '' } }); } catch (_) { throw new Error('Worker ma stary kod – wklej nowy z worker/steam-worker.js'); }
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.items) throw new Error((j && j.error) || 'Worker: błąd ' + r.status + ' (czy ma nowy kod?)');
      items = j.items.filter(x => x.score != null).map(x => ({ name: x.name, score: Math.round(x.score), year: ((x.date || '').match(/\d{4}/) || [''])[0] || (x.ts ? new Date(x.ts * 1000).getFullYear() : ''), oid: x.id, url: x.id ? `https://opencritic.com/game/${x.id}/${x.slug || '-'}` : '', plats: (x.plats || '').split(',').map(t => t.trim()).filter(Boolean), genres: (x.genres || '').split(',').map(t => t.trim()).filter(Boolean) }));
    }
    items = items.slice(0, src === 'rawg' ? 250 : src === 'up' ? 160 : 100);
    if (!items.length) throw new Error('pusta lista');
    Store.setSteam({ ['top_' + src]: { ts: Date.now(), items } });
    toast(`Top ${items.length}: ${TOPN[src]} odświeżone`);
  } catch (e) { toast('Nie udało się pobrać listy: ' + e.message); renderTop(); }
}
function renderTop() {
  const T = Store.steam['top_' + topSrc], out = $('topOut');
  document.querySelectorAll('[data-tsrc]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tsrc === topSrc)));
  const head = `<div class="ttools"><div class="seg2" role="group" aria-label="Źródło">${[['mc', 'Metacritic 100'], ['oc', 'OpenCritic 100'], ['rawg', 'RAWG 250'], ['up', 'Nadchodzące']].map(([k, l]) => `<button type="button" data-tsrc="${k}" aria-pressed="${topSrc === k}">${l}</button>`).join('')}</div>
    <span class="mut tts">${T ? 'Lista z ' + fmt(new Date(T.ts).toISOString().slice(0, 10)) : 'Lista jeszcze nie pobrana'}</span><button type="button" class="pri" id="topRef">${T ? 'Odśwież' : 'Pobierz listę'}</button></div>`;
  const DESC = { mc: 'Metacritic: lista „Best Games of All Time” z metacritic.com, pobiera ją Twój Worker (potrzebny nowy kod Workera); bez niego – dane Metacritic z RAWG.', oc: 'OpenCritic: lista „Best Games of All Time”; pobiera ją Twój Worker (potrzebny nowy kod Workera).', up: 'Nadchodzące: najbardziej wyczekiwane premiery na najbliższe 12 miesięcy według RAWG (ile osób dodało grę do swoich list); potrzebny klucz RAWG.', rawg: 'RAWG: 250 popularnych gier z najwyższą oceną graczy RAWG (z 1000 najczęściej dodawanych, min. 300 ocen; potrzebny klucz RAWG, pobieranie trwa kilkanaście sekund).' };
  if (!T) { out.innerHTML = head + `<div class="empty">Kliknij „Pobierz listę”. ${DESC[topSrc]}</div>`; return; }
  if (topSrc === 'up') return renderUpcoming(T, head, out);
  const all = Store.list(), idx = titleIndex(all), byRawg = new Map(all.filter(([, g]) => (g.rawg || {}).id).map(([id, g]) => [g.rawg.id, id]));
  const rows = T.items.map((x, i) => { const c = (x.rid && byRawg.get(x.rid)) || matchTitle(idx, x.name, null) || ((idx.get(tkey((x.name))) || [])[0] || [])[0] || null; return { x, i, id: c, g: c ? Store.get(c) : null }; });
  const own = rows.filter(r => r.g && r.g.status !== 'wish'), fin = own.filter(r => FINISHED.includes(r.g.status)), bl = own.filter(r => r.g.status === 'backlog'), wl = rows.filter(r => r.g && r.g.status === 'wish');
  const F = { all: r => true, own: r => r.g && r.g.status !== 'wish', miss: r => !r.g || r.g.status === 'wish', done: r => r.g && FINISHED.includes(r.g.status), bl: r => r.g && r.g.status === 'backlog' };
  const chips = [['all', 'Wszystkie', rows.length], ['own', 'Mam', own.length], ['done', 'Ukończone', fin.length], ['bl', 'W backlogu', bl.length], ['miss', 'Nie mam', rows.length - own.length]];
  out.innerHTML = head + `<div class="tsum"><div><b>${own.length}</b><span>z ${rows.length} masz</span></div><div><b>${fin.length}</b><span>ukończone</span></div><div><b>${bl.length}</b><span>w backlogu</span></div><div><b>${wl.length}</b><span>na wishliście</span></div>
      <div class="tbar" role="img" aria-label="Ukończone ${fin.length}, posiadane ${own.length} z ${rows.length}"><i style="width:${fin.length / rows.length * 100}%;background:var(--s-completed)"></i><i style="width:${(own.length - fin.length) / rows.length * 100}%;background:var(--s-backlog)"></i></div></div>
    <div class="tch">${chips.map(([k, l, n]) => `<button type="button" data-tf="${k}" aria-pressed="${topF === k}">${l} <span class="mut">${n}</span></button>`).join('')}</div>
    <ol class="tlist">${rows.filter(F[topF]).map(r => `<li class="${r.g && r.g.status !== 'wish' ? 'own' : ''}"><span class="tr">${r.i + 1}</span><span class="tsc">${esc(r.x.score)}</span>
      <span class="tt"${r.id ? ` data-open="${esc(r.id)}" role="button" tabindex="0"` : ''}><b>${esc(r.x.name)}</b><small>${esc([r.x.year, (r.x.plats || []).slice(0, 4).join(', ')].filter(Boolean).join(' · '))}</small></span>
      <span class="tst">${r.g ? stLabel(r.g.status) + (r.g.rating ? ` <span class="mut">★ ${esc(r.g.rating)}</span>` : '') : `<button type="button" class="ghost" data-twish="${r.i}">+ Wishlist</button>`}</span></li>`).join('')}</ol>
    <p class="mut tfoot">${{ mc: T && T.items[0] && T.items[0].via === 'mc' ? 'Lista „Best Games of All Time” z <a href="https://www.metacritic.com" target="_blank" rel="noopener">Metacritic</a>.' : 'Oceny Metacritic według danych <a href="https://rawg.io" target="_blank" rel="noopener">RAWG</a> – mogą różnić się od strony Metacritic; zaktualizuj Workera, żeby pobierać prawdziwą listę.', oc: 'Oceny: <a href="https://opencritic.com" target="_blank" rel="noopener">OpenCritic</a>.', rawg: 'Oceny graczy <a href="https://rawg.io" target="_blank" rel="noopener">RAWG</a> (0–5).' }[topSrc]} Dopasowanie do kolekcji po tytule – gdy gra się nie dopasowała, sprawdź pisownię tytułu na półce.</p>`;
}
function renderUpcoming(T, head, out) {
  const all = Store.list(), idx = titleIndex(all), byRawg = new Map(all.filter(([, g]) => (g.rawg || {}).id).map(([id, g]) => [g.rawg.id, id]));
  const PFX = { '': ['Wszystkie platformy', () => true], pc: ['PC', p => p.includes('PC')], xbox: ['Xbox', p => p.includes('Xbox')], nin: ['Nintendo', p => p.includes('Nintendo')], ps: ['PlayStation', p => p.includes('PlayStation')] };
  const rows = T.items.map((x, i) => { const c = (x.rid && byRawg.get(x.rid)) || ((idx.get(tkey((x.name))) || [])[0] || [])[0] || null; return { x: { ...x, i }, i, id: c, g: c ? Store.get(c) : null }; })
    .filter(r => PFX[upPf][1](r.x.plats || []));
  const td = today();
  rows.sort((a, b) => upSort === 'pop' ? b.x.added - a.x.added : (a.x.date || '9999').localeCompare(b.x.date || '9999') || b.x.added - a.x.added);
  const wl = rows.filter(r => r.g && r.g.status === 'wish').length;
  let html = head + `<div class="tch">${Object.entries(PFX).map(([k, [l]]) => `<button type="button" data-upf="${k}" aria-pressed="${upPf === k}">${l}</button>`).join('')}
    <span style="flex:1"></span><button type="button" data-ups="date" aria-pressed="${upSort === 'date'}">Wg daty</button><button type="button" data-ups="pop" aria-pressed="${upSort === 'pop'}">Najbardziej wyczekiwane</button></div>
    <p class="mut" style="font-size:13px;margin:0 0 10px">${rows.length} ${plural(rows.length)} w ciągu roku${wl ? ` · ${wl} na Twojej wishliście` : ''}. Daty premier bywają przesuwane – odświeżaj listę co jakiś czas.</p>`;
  let curM = '';
  html += '<ol class="tlist">';
  for (const r of rows) {
    const m = (r.x.date || '').slice(0, 7);
    if (upSort === 'date' && m !== curM) { curM = m; html += `<li class="umon">${m ? MONN[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4) : 'bez daty'}</li>`; }
    const dd = r.x.date ? Math.round((Date.parse(r.x.date) - Date.parse(td)) / 864e5) : null;
    html += `<li class="${r.g ? 'own' : ''}"><span class="tr">${r.x.date ? esc(r.x.date.slice(8, 10)) : '–'}</span><span class="uimg">${r.x.img ? `<img alt="" loading="lazy" src="${esc(rawgImg(r.x.img))}">` : ''}</span>
      <span class="tt"${r.id ? ` data-open="${esc(r.id)}" role="button" tabindex="0"` : ''}><b>${esc(r.x.name)}</b><small>${esc([r.x.date ? fmt(r.x.date) + (dd != null && dd >= 0 ? ` · za ${dd} ${dd === 1 ? 'dzień' : 'dni'}` : '') : '', (r.x.plats || []).join(', '), (r.x.genres || []).slice(0, 2).join(', ')].filter(Boolean).join(' · '))}</small></span>
      <span class="tst">${r.g ? stLabel(r.g.status) : `<button type="button" class="ghost" data-twish="${r.x.i ?? r.i}">+ Wishlist</button>`}</span></li>`;
  }
  html += `</ol><p class="mut tfoot">Premiery i popularność: <a href="https://rawg.io" target="_blank" rel="noopener">RAWG</a>.</p>`;
  out.innerHTML = html;
}
$('topOut').addEventListener('click', e => {
  const uf = e.target.closest('[data-upf]'); if (uf) { upPf = uf.dataset.upf; renderTop(); return; }
  const us = e.target.closest('[data-ups]'); if (us) { upSort = us.dataset.ups; renderTop(); return; }
  const s2 = e.target.closest('[data-tsrc]'); if (s2) { topSrc = s2.dataset.tsrc; renderTop(); return; }
  const f = e.target.closest('[data-tf]'); if (f) { topF = f.dataset.tf; renderTop(); return; }
  if (e.target.id === 'topRef') { refreshTop(topSrc); return; }
  const w = e.target.closest('[data-twish]');
  if (w) { e.stopPropagation(); const x = Store.steam['top_' + topSrc].items[+w.dataset.twish]; addWish({ name: x.name, id: x.rid, slug: x.slug, background_image: x.img, released: x.date || '', metacritic: topSrc === 'mc' ? x.score : null, oc: topSrc === 'oc' ? x.score : null, id: x.rid || undefined, genres: (x.genres || []).map(n => ({ name: n })) }); }
});

/* ---------- Porządki w backlogu ---------- */
const JUNK = /\b(demo|playtest|beta|test server|public test|soundtrack|ost|dlc|season pass|expansion pass|benchmark|dedicated server|sdk|editor|trial|prologue)\b/i;
const EDITION = /\b(digital|deluxe|complete|definitive|ultimate|gold|premium|enhanced|anniversary|goty|game of the year|director s cut|directors cut|standard|special|collectors?|legendary|royal|remastered|classic)\b|\b(edition|wydanie)\b|\b(19|20)\d\d\b/g;
const edKey = t => tkey((t)).replace(EDITION, ' ').replace(/\s+/g, ' ').trim();
const cleanShown = {}, cleanDone = { n: 0 };
function cleanGroups() {
  const all = Store.list().filter(([, g]) => g.status !== 'wish'), old = Date.now() - 2 * 365 * 864e5;
  const open = g => !g.cleanOk && !ENDED.includes(g.status);
  const lp = g => Date.parse(g.lastPlayed || '') || (g.hours > 0 ? Date.parse(g.started || '') : NaN);
  const junk = all.filter(([, g]) => open(g) && JUNK.test(g.title));
  const forgot = all.filter(([, g]) => open(g) && ['backlog', 'shelved', 'playing'].includes(g.status) && (Number(g.hours) > 0 || g.lastPlayed) && lp(g) < old && !JUNK.test(g.title))
    .sort((a, b) => lp(a[1]) - lp(b[1]));
  const weak = all.filter(([, g]) => open(g) && g.status === 'backlog' && criticOf(g).v != null && criticOf(g).v < 65 && !JUNK.test(g.title)).sort((a, b) => criticOf(a[1]).v - criticOf(b[1]).v);
  const m = new Map(); all.forEach(x => { if (x[1].cleanDup) return; const k = edKey(x[1].title); if (k.length > 2) (m.get(k) || m.set(k, []).get(k)).push(x); });
  const dups = [...m.values()].filter(l => l.length > 1).sort((a, b) => a[0][1].title.localeCompare(b[0][1].title, 'pl'));
  return { junk, dups, forgot, weak };
}
function renderClean() {
  const G = cleanGroups(), total = G.junk.length + G.dups.length + G.forgot.length + G.weak.length;
  const row = (k, [id, g], extra) => `<div class="crow" data-cid="${esc(id)}"><div class="cv2" data-open="${esc(id)}">${thumb(g)}</div>
    <div class="ct" data-open="${esc(id)}"><b>${esc(g.title)}</b><small>${stLabel(g.status)} <span>${esc(pfText(g))}</span>${extra ? ' · ' + esc(extra) : ''}</small></div>
    <div class="ca"><button type="button" data-cact="abandoned">Abandoned</button><button type="button" data-cact="retired">Retired</button><button type="button" data-cact="del">Usuń</button><button type="button" class="ghost" data-cact="keep" title="Zostaw – nie pokazuj więcej w porządkach">Zostaw</button></div></div>`;
  const sec = (k, title, desc, items, rowFn, bulk) => {
    const lim = cleanShown[k] || 15;
    return `<section class="csec"><h2>${title} <span class="n">${items.length}</span></h2><p class="mut">${desc}</p>
      ${items.length ? items.slice(0, lim).map(rowFn).join('') + (items.length > lim ? `<button type="button" class="linkb" data-cmore="${k}">Pokaż kolejne (${items.length - lim})</button>` : '') + (bulk && items.length > 1 ? `<div class="cbulk">${bulk}</div>` : '') : '<p class="cok">✓ Nic do przejrzenia</p>'}</section>`;
  };
  const ago = g => { const t = Date.parse(g.lastPlayed || '') || Date.parse(g.started || ''); return t ? 'grane ' + fmt(new Date(t).toISOString().slice(0, 10)) : ''; };
  $('cleanOut').innerHTML = `<div class="csum"><div><b>${total}</b><span>do przejrzenia</span></div><div><b>${cleanDone.n}</b><span>przejrzane teraz</span></div><p class="mut">„Zostaw” ukrywa grę z porządków na stałe. Abandoned i Retired dostają dzisiejszą datę zakończenia (widać to w dzienniku), a „Usuń” zapamiętuje grę, żeby import jej nie przywrócił. Każdą zmianę można cofnąć z dymku na dole.</p></div>
    ${sec('junk', 'Dema, testy, DLC i soundtracki', 'Wpisy, które zwykle nie są osobną grą do ogrania.', G.junk, x => row('junk', x, (x[1].hours ? x[1].hours + ' h' : '')), '<button type="button" data-cbulk="junk:del">Usuń wszystkie z tej grupy</button>')}
    ${sec('dups', 'Ta sama gra w różnych wydaniach', 'Tytuły różniące się tylko dopiskiem, np. „Digital Edition”, „GOTY”, rok wydania. Połącz je w jeden rekord albo oznacz jako różne gry.', G.dups, l => `<div class="cdup" data-dkey="${esc(l.map(x => x[0]).join(','))}"><div class="cdl">${l.map(([id, g]) => `<span data-open="${esc(id)}"><b>${esc(g.title)}</b> <small>${esc(pfText(g))} · ${esc(ST[g.status] || g.status)}${g.hours ? ' · ' + esc(g.hours) + ' h' : ''}</small></span>`).join('')}</div>
      <div class="ca"><button type="button" class="pri" data-dact="merge">Połącz</button><button type="button" class="ghost" data-dact="diff">To różne gry</button></div></div>`)}
    ${sec('forgot', 'Zaczęte i zapomniane', 'Gry z backlogu lub odłożone, w które grałeś, ale nie od ponad 2 lat. Wrócisz do nich, czy zamknąć temat?', G.forgot, x => row('forgot', x, [x[1].hours ? x[1].hours + ' h' : '', ago(x[1])].filter(Boolean).join(' · ')), '<button type="button" data-cbulk="forgot:abandoned">Wszystkie: Abandoned</button>')}
    ${sec('weak', 'Słabo oceniane w backlogu', 'Ocena krytyków poniżej 65. Może szkoda na nie czasu?', G.weak, x => row('weak', x, criticOf(x[1]).l))}`;
}
(() => {
  const act = (id, a) => {
    const old = Store.get(id); if (!old) return;
    cleanDone.n++;
    if (a === 'del') { Store.remove(id, true); toast(`Usunięto „${old.title}”`, () => Store.put(id, old)); }
    else if (a === 'keep') { Store.put(id, { ...old, cleanOk: true }); toast(`„${old.title}” zostaje`, () => Store.put(id, old)); }
    else { const n = { ...old, status: a, finished: old.finished || today() }; delete n.next; saveGame(id, n, old, `„${old.title}”: ${ST[a]}`); }
  };
  $('cleanOut').addEventListener('click', e => {
    const b = e.target.closest('[data-cact]'); if (b) { e.stopPropagation(); act(b.closest('[data-cid]').dataset.cid, b.dataset.cact); return; }
    const d = e.target.closest('[data-dact]');
    if (d) {
      e.stopPropagation(); const ids = d.closest('[data-dkey]').dataset.dkey.split(','); cleanDone.n++;
      if (d.dataset.dact === 'merge') { const l = ids.map(x => [x, Store.get(x)]).filter(x => x[1]); mergeInto(pickMain(l), ids); }
      else { const prev = ids.map(x => [x, Store.get(x)]); Store.putMany(prev.map(([x, g]) => [x, { ...g, cleanDup: true, noMergeAsk: true }])); toast('Oznaczono jako różne gry', () => Store.putMany(prev)); }
      return;
    }
    const m = e.target.closest('[data-cmore]'); if (m) { cleanShown[m.dataset.cmore] = (cleanShown[m.dataset.cmore] || 15) + 30; renderClean(); return; }
    const k = e.target.closest('[data-cbulk]');
    if (k) {
      const [grp, a] = k.dataset.cbulk.split(':'), items = cleanGroups()[grp];
      if (!confirm(`${a === 'del' ? 'Usunąć' : 'Oznaczyć jako ' + ST[a]} ${items.length} ${plural(items.length)}?`)) return;
      const prev = items.map(([x, g]) => [x, g]); cleanDone.n += items.length;
      if (a === 'del') Store.removeMany(items.map(([x]) => x), true);
      else Store.putMany(items.map(([x, g]) => { const n = { ...g, status: a, finished: g.finished || today(), log: [...(g.log || []), { d: today(), s: a, from: g.status }] }; delete n.next; return [x, n]; }));
      toast(`Gotowe: ${items.length} ${plural(items.length)}`, () => Store.putMany(prev));
    }
  });
})();

/* ---------- Rok w grach (podsumowanie roku) ---------- */
function renderWrap() {
  const all = Store.list().filter(([, g]) => g.status !== 'wish');
  const years = [...new Set(all.map(([, g]) => (g.finished || '').slice(0, 4)).filter(Boolean).concat(today().slice(0, 4)))].sort().reverse();
  const Y = yearOptions($('wYear'), years, false), P = String(+Y - 1);
  const inY = d => (d || '').startsWith(Y);
  const done = all.filter(([, g]) => FINISHED.includes(g.status) && inY(g.finished)).sort((a, b) => a[1].finished.localeCompare(b[1].finished));
  const doneP = all.filter(([, g]) => FINISHED.includes(g.status) && (g.finished || '').startsWith(P)).length;
  const dropped = all.filter(([, g]) => (g.status === 'abandoned' || g.status === 'retired') && inY(g.finished));
  const started = all.filter(([, g]) => inY(g.started));
  const hrs = Math.round(done.reduce((a, [, g]) => a + (Number(g.hours) || 0), 0));
  const rated = done.filter(([, g]) => g.rating), avg = rated.length ? (rated.reduce((a, [, g]) => a + +g.rating, 0) / rated.length).toFixed(1).replace('.', ',') : null;
  const out = $('wrapOut');
  if (!done.length && !started.length) { out.innerHTML = `<div class="wsec"><h1 class="wh">${Y} w grach</h1><p class="mut">W tym roku nie ma jeszcze ukończonych ani rozpoczętych gier z datami. Daty uzupełniają się przy zmianie statusu.</p></div>`; return; }
  const per = Array(12).fill(0); done.forEach(([, g]) => per[+g.finished.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...per), recM = per.indexOf(Math.max(...per));
  const len = g => Number(g.hours) || (g.hltb || {}).main || null;
  const byLen = done.filter(([, g]) => len(g)).sort((a, b) => len(b[1]) - len(a[1]));
  const top = done.slice().sort((a, b) => (Number(b[1].rating) || 0) - (Number(a[1].rating) || 0) || (criticOf(b[1]).v || 0) - (criticOf(a[1]).v || 0)).slice(0, 5);
  const cnt = arr => { const m = {}; arr.forEach(x => m[x] = (m[x] || 0) + 1); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const pfs = cnt(done.map(([, g]) => g.platform || 'Inna')), gens = cnt(done.flatMap(([, g]) => genresOf(g))).slice(0, 6);
  const dur = done.filter(([, g]) => g.started && g.started <= g.finished).map(x => [x, days(x[1].started, x[1].finished)]);
  const fast = dur.slice().sort((a, b) => a[1] - b[1])[0], slow = dur.slice().sort((a, b) => b[1] - a[1])[0];
  const gcard = ([id, g], sub) => `<div class="wg" role="button" tabindex="0" data-open="${esc(id)}"><span class="wc">${thumb(g)}</span><span><b>${esc(g.title)}</b><small>${esc(sub)}</small></span></div>`;
  const bars = (rows, total) => rows.map(([k, n]) => `<div class="wb"><span>${esc(PF_SHORT[k] || k)}</span><i style="width:${Math.max(4, Math.round(n / total * 100))}%"></i><b>${n}</b></div>`).join('');
  const delta = done.length - doneP;
  out.innerHTML = `
    <section class="wsec whero"><p class="wk">Podsumowanie</p><h1 class="wh">${Y} w grach</h1>
      <div class="wbig"><div><b>${done.length}</b><span>${done.length === 1 ? 'ukończona gra' : 'ukończonych gier'}</span></div><div><b>${hrs}</b><span>godzin w ukończonych</span></div><div><b>${started.length}</b><span>rozpoczętych</span></div>${avg ? `<div><b>${avg}</b><span>średnia Twoich ocen</span></div>` : ''}</div>
      ${doneP ? `<p class="wnote">${delta > 0 ? `O ${delta} więcej niż w ${P} 🎉` : delta < 0 ? `O ${-delta} mniej niż w ${P}` : `Tyle samo co w ${P}`} (${doneP}).</p>` : ''}</section>
    ${done.length ? `<section class="wsec"><h2>Pierwsza i ostatnia</h2><div class="wgrid2">${gcard(done[0], 'pierwsza ukończona · ' + fmt(done[0][1].finished))}${done.length > 1 ? gcard(done[done.length - 1], 'ostatnia ukończona · ' + fmt(done[done.length - 1][1].finished)) : ''}</div></section>` : ''}
    ${top.length ? `<section class="wsec"><h2>Twoje najlepsze</h2><ol class="wtop5">${top.map(([id, g], i) => `<li>${gcard([id, g], [g.rating ? '★ ' + g.rating + '/10' : '', criticOf(g).l, pfText(g)].filter(Boolean).join(' · '))}</li>`).join('')}</ol></section>` : ''}
    ${done.length ? `<section class="wsec"><h2>Miesiące</h2><div class="wmon">${per.map((n, i) => `<div class="${i === recM && n ? 'rec' : ''}"><i style="height:${6 + Math.round(n / mx * 110)}px"></i><b>${n || ''}</b><span>${MON[i]}</span></div>`).join('')}</div>
      ${Math.max(...per) ? `<p class="wnote">Rekordowy miesiąc: <b>${MONN[recM]}</b> – ${per[recM]} ${per[recM] === 1 ? 'ukończona gra' : 'ukończone gry'}.</p>` : ''}</section>` : ''}
    ${byLen.length ? `<section class="wsec"><h2>Najdłuższa i najkrótsza</h2><div class="wgrid2">${gcard(byLen[0], 'najdłuższa · ' + len(byLen[0][1]) + ' h')}${byLen.length > 1 ? gcard(byLen[byLen.length - 1], 'najkrótsza · ' + len(byLen[byLen.length - 1][1]) + ' h') : ''}</div>
      ${fast && slow && fast !== slow ? `<p class="wnote">Najszybciej: <b>${esc(fast[0][1].title)}</b> w ${fast[1] || 1} ${fast[1] === 1 ? 'dzień' : 'dni'}. Najdłużej od startu do końca: <b>${esc(slow[0][1].title)}</b> – ${slow[1]} dni.</p>` : ''}</section>` : ''}
    ${pfs.length ? `<section class="wsec"><h2>Platformy</h2><div class="wbars">${bars(pfs, done.length)}</div></section>` : ''}
    ${gens.length ? `<section class="wsec"><h2>Gatunki</h2><div class="wbars">${bars(gens, done.length)}</div></section>` : ''}
    <section class="wsec"><h2>Bilans</h2><div class="wbig sm"><div><b>${started.length}</b><span>rozpoczętych</span></div><div><b>${done.length}</b><span>ukończonych</span></div><div><b>${dropped.length}</b><span>porzuconych lub zamkniętych</span></div><div><b>${all.filter(([, g]) => g.status === 'backlog').length}</b><span>czeka w backlogu</span></div></div></section>
    <p class="mut wfoot">Półka gier · ${esc(fmt(today()))}</p>`;
}
$('wPrint').onclick = () => window.print();

/* ---------- Ceny z GG.deals (wishlist) ---------- */
// Steam App ID z RAWG, gdy gra go nie ma (ceny GG.deals szukamy po Steam App ID)
async function steamIdFromRawg(g) {
  const key = Store.steam.rawgKey, rid = (g.rawg || {}).id;
  if (key && rid) {
    try { const j = await rawgGet(`games/${rid}/stores`, key); const st = (j.results || []).find(x => x.store_id === 1 && /\/app\/(\d+)/.test(x.url || '')); if (st) return Number(st.url.match(/\/app\/(\d+)/)[1]); } catch (_) { }
  }
  // wyszukiwarka sklepu Steam przez Workera (nowszy kod Workera)
  const W = Store.steam;
  if (W.workerUrl) {
    try {
      const r = await fetch(`${W.workerUrl}/?steamsearch=${encodeURIComponent(ggClean(g.title))}`, { headers: { 'X-Token': W.token || '' } });
      const j = r.ok ? await r.json() : null, want = tkey((g.title));
      const hit = j && (j.items || []).find(x => tkey((x.name)) === want);
      if (hit) return Number(hit.id);
    } catch (_) { }
  }
  return null;
}
async function ggPrices(ids) {
  const key = Store.steam.ggKey, qs = `ids=${ids.join(',')}&region=pl`;
  if (!key) throw new Error('brak klucza API GG.deals (Ustawienia → Ceny z GG.deals)');
  let j = null;
  try {
    const r = await fetch(`https://api.gg.deals/v1/prices/by-steam-app-id/?${qs}&key=${encodeURIComponent(key)}`);
    j = await r.json().catch(() => null);
    if (!r.ok && !(j && j.data)) throw new Error((j && (j.data && j.data.message || j.message)) || 'GG.deals: błąd ' + r.status);
  } catch (e) {
    // przeglądarka może nie mieć dostępu (CORS) – wtedy przez Workera
    const W = Store.steam;
    if (j || !W.workerUrl) throw e instanceof TypeError ? new Error('GG.deals nie pozwala pytać z przeglądarki – zaktualizuj Workera (README → Ceny z GG.deals)') : e;
    let r;
    try { r = await fetch(`${W.workerUrl}/?gg=${ids.join(',')}`, { headers: { 'X-Token': W.token || '', 'X-GG-Key': key } }); }
    catch (_) { throw new Error('GG.deals nie pozwala pytać bezpośrednio z przeglądarki, a Worker ma jeszcze stary kod. Wklej w Cloudflare nowy kod Workera (README → Ceny z GG.deals)'); }
    j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.error) || 'Worker: błąd ' + r.status + ' (czy Worker ma nowy kod z README?)');
  }
  return (j && j.data) || {};
}
let priceBusy = false;
async function refreshPrices(quiet) {
  if (priceBusy) return; priceBusy = true;
  try {
    let wl = Store.list().filter(([, g]) => g.status === 'wish');
    if (!wl.length) { if (!quiet) toast('Wishlista jest pusta'); return; }
    // brakujące Steam App ID uzupełniamy z RAWG
    for (const [id, g] of wl.filter(([, g]) => !g.steamAppId && (quiet ? !g.steamTried : true)).slice(0, 40)) { const a = await steamIdFromRawg(g); Store.put(id, a ? { ...Store.get(id), steamAppId: a } : { ...Store.get(id), steamTried: Date.now() }); }
    wl = Store.list().filter(([, g]) => g.status === 'wish');
    const withId = wl.filter(([, g]) => g.steamAppId), out = [];
    for (let i = 0; i < withId.length; i += 100) {
      const chunk = withId.slice(i, i + 100), data = await ggPrices(chunk.map(([, g]) => g.steamAppId));
      for (const [id] of chunk) {
        const g = Store.get(id), d = data[String(g.steamAppId)], p = d && d.prices;
        out.push([id, { ...g, price: p ? { retail: p.currentRetail, keys: p.currentKeyshops, histRetail: p.historicalRetail, histKeys: p.historicalKeyshops, cur: p.currency, url: d.url, ts: Date.now() } : { none: true, ts: Date.now() } }]);
      }
    }
    if (out.length) Store.putMany(out);
    Store.setSettings({ priceTs: Date.now() });
    const low = out.filter(([, g]) => (priceOf(g) || {}).atLow).length, noId = wl.length - withId.length;
    if (!quiet || low) toast(`Ceny: ${out.length} ${plural(out.length)}${low ? ` · 🔥 ${low} w najniższej cenie w historii` : ''}${noId && !quiet ? ` · ${noId} bez Steam App ID` : ''}`);
  } catch (e) { if (!quiet) toast('Nie udało się pobrać cen: ' + e.message); }
  finally { priceBusy = false; }
}
function ggKeySetup(after) {
  openDlg(`<h2>Ceny z GG.deals</h2>
    <p>Aplikacja pokazuje przy grach z wishlisty aktualną najniższą cenę (sklepy i keyshopy, w zł) oraz najniższą cenę w historii. Potrzebny jest darmowy klucz API GG.deals – do użytku prywatnego:</p>
    <ol style="margin:8px 0 0;padding-left:20px;font-size:14px">
      <li>Zaloguj się na <a href="https://gg.deals" target="_blank" rel="noopener">gg.deals</a>, otwórz Ustawienia konta i zakładkę API, wygeneruj klucz.</li>
      <li>Wklej go poniżej. Zapisze się na Twoim Dysku.</li></ol>
    <p class="mut" style="font-size:13px">Ceny pobierane są po Steam App ID, więc działają dla gier dostępnych na Steamie. Dane: <a href="https://gg.deals" target="_blank" rel="noopener">GG.deals</a>.</p>
    <div class="f" style="margin-top:12px"><label class="w">Klucz API GG.deals<input id="ggKey" type="text" autocomplete="off" value="${esc(Store.steam.ggKey || '')}"></label></div>
    <div class="dbtn"><button id="ggkX">Anuluj</button><button class="pri" id="ggkSave">Zapisz</button></div>`);
  $('ggkX').onclick = () => after ? after() : closeDlg();
  $('ggkSave').onclick = () => { const k = $('ggKey').value.trim(); if (k.length < 10) { toast('To nie wygląda na klucz API'); return; } Store.setSteam({ ggKey: k }); toast('Klucz GG.deals zapisany'); after ? after() : closeDlg(); refreshPrices(); };
}
// nowa gra na wishliście (np. z „Podobnych gier”)
function addWish(m) {
  const all = Store.list(), idx = titleIndex(all), c = idx.get(tkey((m.name)));
  if (c && c.length) { toast(`„${m.name}” już jest w kolekcji`); return null; }
  const id = Store.newId();
  Store.put(id, { title: m.name, platform: 'PC', status: 'wish', added: today(), cover: m.background_image || '', ...(m.oc ? { scores: { oc: m.oc } } : {}), ...(m.id ? { rawg: { id: m.id, slug: m.slug, genres: (m.genres || []).map(x => x.name), tags: tagsOf(m), metacritic: m.metacritic || null, released: m.released || '', ts: Date.now() } } : {}) });
  toast(`„${m.name}” na wishliście`, () => Store.remove(id));
  if (Store.steam.ggKey) setTimeout(() => refreshPrices(true), 300);
  return id;
}

/* ---------- Podobne gry ---------- */
const simCache = new Map();
const rawgGet = async (path, key) => {
  const r = await fetch(`https://api.rawg.io/api/${path}${path.includes('?') ? '&' : '?'}key=${encodeURIComponent(key)}`);
  if (r.status === 401 || r.status === 403) throw new Error('RAWG odrzucił klucz API');
  if (r.status === 429) throw new Error('wykorzystano limit zapytań RAWG');
  if (!r.ok) throw new Error('RAWG: błąd ' + r.status);
  return r.json();
};
const rawgImg = u => u && /^https:\/\/media\.rawg\.io\//.test(u) ? u.replace('/media/', '/media/crop/600/400/') : '';
const pretty = t => t.replace(/-/g, ' ');
// podobieństwo: wspólne tagi (najważniejsze), wspólne gatunki, ta sama seria
function simScore(aT, aG, bT, bG) {
  const ti = aT.filter(t => bT.includes(t)), gi = aG.filter(t => bG.includes(t));
  const tS = aT.length && bT.length ? ti.length / Math.sqrt(aT.length * bT.length) : 0;
  const gS = aG.length && bG.length ? gi.length / Math.max(aG.length, bG.length) : 0;
  return { s: (aT.length && bT.length ? 2 * tS + gS : gS * 1.2), ti, gi };
}
async function similarDlg(id) {
  const g = Store.get(id); if (!g) return;
  const key = Store.steam.rawgKey;
  openDlg(`<h2>Podobne do: ${esc(g.title)}</h2>
    <div id="simBody"><p class="mut">Szukam podobnych gier…</p></div>
    <div class="dbtn"><button type="button" id="simBack">← Wróć do gry</button><button class="pri" type="button" id="simX">Zamknij</button></div>`, 'simd');
  $('simBack').onclick = () => gameView(id); $('simX').onclick = closeDlg;
  const body = $('simBody');
  let src = { tags: (g.rawg || {}).tags || [], genres: genresOf(g).map(x => x.toLowerCase()), series: new Set(), cands: [], err: '' };
  if (key) {
    try {
      if (simCache.has(id)) src = simCache.get(id);
      else {
        let rid = (g.rawg || {}).id;
        if (!rid) { const j = await rawgGet(`games?search=${encodeURIComponent(ggClean(g.title))}&page_size=8`, key); const m = rawgPick(g.title, j.results, g.platform); rid = m && m.id; }
        if (!rid) throw new Error('nie znalazłem tej gry w RAWG – użyj „Dopasuj w RAWG”');
        const d = await rawgGet(`games/${rid}`, key);
        src.tags = tagsOf(d); src.genres = (d.genres || []).map(x => x.name.toLowerCase());
        // zapamiętaj tagi przy grze (bez ruszania statusów i dziennika)
        const cur = Store.get(id); Store.put(id, { ...cur, rawg: { ...(cur.rawg || {}), id: rid, slug: d.slug, genres: (d.genres || []).map(x => x.name), tags: src.tags, metacritic: (cur.rawg || {}).metacritic || d.metacritic || null, released: (cur.rawg || {}).released || d.released || '', ts: (cur.rawg || {}).ts || Date.now() } });
        const gs = (d.genres || []).map(x => x.slug).slice(0, 2).join(','), t3 = src.tags.slice(0, 3);
        const qs = [`games/${rid}/game-series?page_size=12`, ...t3.map(t => `games?tags=${t}${gs ? '&genres=' + gs : ''}&ordering=-added&page_size=40`), t3.length >= 2 ? `games?tags=${t3.slice(0, 2).join(',')}&ordering=-rating&page_size=40` : ''].filter(Boolean);
        const res = await Promise.all(qs.map(q => rawgGet(q, key).catch(() => ({ results: [] }))));
        (res[0].results || []).forEach(m => src.series.add(m.id));
        const seen = new Map();
        res.flatMap(r => r.results || []).forEach(m => { if (m && m.id !== rid && !seen.has(m.id)) seen.set(m.id, m); });
        src.cands = [...seen.values()];
        simCache.set(id, src);
      }
    } catch (e) { src.err = e.message; }
  }
  if (!$('simBody')) return;
  const all = Store.list().filter(([x]) => x !== id), idx = titleIndex(all), me = tkey((g.title));
  const ownedBy = m => { const c = idx.get(tkey((m.name))); return c && c.length ? c[0][0] : null; };
  // 1) z kolekcji
  const rawgBoost = new Map();
  for (const m of src.cands) { const o = ownedBy(m); if (o) rawgBoost.set(o, src.series.has(m.id) ? 'z tej samej serii' : 'polecana przez RAWG'); }
  const owned = all.filter(([, x]) => tkey((x.title)) !== me).map(([oid, x]) => {
    const r = simScore(src.tags, src.genres, (x.rawg || {}).tags || [], genresOf(x).map(v => v.toLowerCase()));
    const b = rawgBoost.get(oid); return { oid, x, ...r, s: r.s + (b ? (b.startsWith('z tej') ? 1.5 : 0.8) : 0), b };
  }).filter(o => o.s > 0.25).sort((a, b) => b.s - a.s || (qualOf(b.x) || 0) - (qualOf(a.x) || 0));
  // 2) warte kupienia
  const fresh = src.cands.filter(m => !ownedBy(m) && !(m.name || '').match(/\b(demo|soundtrack|dlc|season pass|playtest)\b/i)).map(m => {
    const mT = tagsOf(m), mG = (m.genres || []).map(x => x.name.toLowerCase()), r = simScore(src.tags, src.genres, mT, mG);
    const q = m.metacritic ? (m.metacritic - 60) / 35 : m.rating ? (m.rating * 20 - 60) / 35 : 0.2, pop = Math.min(1, Math.log10((m.added || 1) + 1) / 5);
    const ser = src.series.has(m.id);
    return { m, ...r, ser, s: r.s + 0.6 * Math.max(0, Math.min(1, q)) + 0.3 * pop + (ser ? 1.2 : 0) };
  }).sort((a, b) => b.s - a.s);
  const noTags = all.filter(([, x]) => (x.rawg || {}).id && !(x.rawg || {}).tags).length;
  const why = (ti, gi, extra) => (extra ? `<span class="why">${esc(extra)}</span>` : '') + ti.slice(0, 4).map(t => `<span class="why">${esc(pretty(t))}</span>`).join('') + (ti.length ? '' : gi.slice(0, 2).map(t => `<span class="why">${esc(t)}</span>`).join(''));
  const srcTags = src.tags.length ? `<p class="sm mut tagl">Tagi tej gry: ${src.tags.map(t => `<button type="button" class="why" data-ftag="${esc(t)}" title="Pokaż na półce gry z tym tagiem">${esc(pretty(t))}</button>`).join('')}</p>` : '';
  const ownedRow = o => `<div class="srow" data-open="${esc(o.oid)}" tabindex="0"><div class="cv">${thumb(o.x)}</div><div class="st2"><b>${esc(o.x.title)}</b><div class="pm">${stLabel(o.x.status)}<span>${esc(pfText(o.x))}</span>${o.x.rating ? `<span>★ ${esc(o.x.rating)}/10</span>` : ''}${why(o.ti, o.gi, o.b)}</div></div></div>`;
  const newRow = c => { const m = c.m, img = rawgImg(m.background_image);
    return `<div class="srow"><div class="cv">${img ? `<img alt="" loading="lazy" src="${esc(img)}">` : `<span class="ph">${esc(initials(m.name))}</span>`}</div><div class="st2"><b>${esc(m.name)}</b>
      <div class="pm"><span>${esc((m.released || '').slice(0, 4))}</span>${m.metacritic ? `<span>MC ${esc(m.metacritic)}</span>` : m.rating ? `<span>RAWG ${esc(m.rating)}/5</span>` : ''}${why(c.ti, c.gi, c.ser ? 'z tej samej serii' : '')}</div></div>
      <div class="sb"><button type="button" class="ghost" data-wish="${esc(m.id)}">+ Wishlist</button><a class="btn ghost" target="_blank" rel="noopener" href="https://gg.deals/search/?title=${encodeURIComponent(m.name)}">Cena na GG.deals</a><a class="btn ghost" target="_blank" rel="noopener" href="https://rawg.io/games/${esc(m.slug || m.id)}">RAWG</a></div></div>`; };
  let ownN = 3, newN = 3;
  const draw = () => {
    if (!$('simBody')) return;
    body.innerHTML = `${srcTags}<h3 class="sh">Masz w kolekcji</h3>
      ${owned.length ? owned.slice(0, ownN).map(ownedRow).join('') + (owned.length > ownN ? `<button type="button" class="linkb" id="simMoreO">Pokaż więcej (${Math.min(owned.length - ownN, 6)})</button>` : '') : '<p class="mut">Nie znalazłem podobnych gier na półce.</p>'}
      ${noTags > 20 ? `<p class="mut sm">Dopasowanie w kolekcji jest dokładniejsze, gdy gry mają tagi z RAWG – teraz ma je ${all.length - noTags} z ${all.length}. <button type="button" class="linkb" id="simTags">Pobierz tagi dla kolekcji</button></p>` : ''}
      <h3 class="sh">Warto mieć</h3>
      ${!key ? '<p class="mut">Do propozycji spoza kolekcji potrzebny jest klucz RAWG (Import → Oceny z RAWG).</p>'
        : src.err ? `<p class="mut">Nie udało się pobrać propozycji: ${esc(src.err)}.</p>`
        : fresh.length ? fresh.slice(0, newN).map(newRow).join('') + (fresh.length > newN ? `<button type="button" class="linkb" id="simMoreN">Pokaż więcej (${Math.min(fresh.length - newN, 6)})</button>` : '') : '<p class="mut">Brak propozycji – wszystkie podobne gry z RAWG już masz.</p>'}
      <p class="mut sm">Propozycje i tagi: RAWG. Ceny sprawdzisz w GG.deals.</p>`;
    if ($('simMoreO')) $('simMoreO').onclick = () => { ownN += 6; draw(); };
    if ($('simMoreN')) $('simMoreN').onclick = () => { newN += 6; draw(); };
    body.querySelectorAll('[data-wish]').forEach(b => b.onclick = () => { const c = fresh.find(x => String(x.m.id) === b.dataset.wish); if (c && addWish(c.m)) { b.textContent = '✓ Na wishliście'; b.disabled = true; } });
    if ($('simTags')) $('simTags').onclick = () => rawgTags(() => { simCache.delete(id); similarDlg(id); });
  };
  draw();
}
// tagi RAWG dla gier, które mają już dopasowanie (1 zapytanie na grę)
function rawgTags(done) {
  const key = Store.steam.rawgKey;
  const all = Store.list().filter(([, x]) => x.status !== 'wish' || true);
  const withId = all.filter(([, x]) => (x.rawg || {}).id && !(x.rawg || {}).tags).map(([i]) => i);
  const noId = all.filter(([, x]) => !(x.rawg || {}).id && !(x.rawg || {}).none).map(([i]) => i);
  const list = [...withId, ...noId], close = () => (done ? done() : closeDlg());
  if (!key) { openDlg(`<h2>Tagi z RAWG</h2><p>Potrzebny jest klucz RAWG (Import → Oceny z RAWG).</p><div class="dbtn"><span></span><button id="tgX">Zamknij</button></div>`); $('tgX').onclick = close; return; }
  openDlg(`<h2>Tagi z RAWG</h2><p>${list.length ? `Pobiorę tagi dla <b>${list.length}</b> ${plural(list.length)}${noId.length ? ` (w tym ${noId.length} bez dopasowania w RAWG – te najpierw wyszukam po tytule)` : ''}. Potrwa to ok. ${Math.max(1, Math.ceil(list.length / 300))} min; możesz w tym czasie korzystać z aplikacji w innym oknie.` : 'Wszystkie gry, które da się dopasować w RAWG, mają już tagi.'}</p>
    <p id="tgProg" class="mut"></p><div class="dbtn"><button id="tgX">Zamknij</button>${list.length ? '<button class="pri" id="tgGo">Pobierz</button>' : ''}</div>`);
  let running = false, stop = false;
  $('tgX').onclick = () => { if (running) { stop = true; $('tgX').textContent = 'Kończę…'; } else close(); };
  if (!list.length) return;
  $('tgGo').onclick = async () => {
    running = true; $('tgGo').disabled = true; $('tgX').textContent = 'Przerwij';
    const q = list.slice(), batch = []; let n = 0, ok = 0, err = '';
    const prog = () => { const p = $('tgProg'); if (p) p.textContent = `Sprawdzono ${n} z ${list.length}, tagi ma ${ok} ${plural(ok)}…`; };
    const flush = () => { if (batch.length) Store.putMany(batch.splice(0)); };
    const w = async () => {
      while (q.length && !stop && !err) {
        const i = q.shift(), x = Store.get(i);
        try {
          if (x.rawg && x.rawg.id) { const d = await rawgGet(`games/${x.rawg.id}`, key); batch.push([i, { ...x, rawg: { ...x.rawg, tags: tagsOf(d) } }]); ok++; }
          else {
            const j = await rawgGet(`games?search=${encodeURIComponent(ggClean(x.title))}&page_size=8`, key), m = rawgPick(x.title, j.results || [], x.platform);
            batch.push([i, { ...x, rawg: m ? { ...(x.rawg || {}), id: m.id, slug: m.slug, metacritic: m.metacritic || null, rating: m.rating || null, ratings: m.ratings_count || 0, genres: (m.genres || []).map(g => g.name), tags: tagsOf(m), released: m.released || '', ts: Date.now() } : { none: true, ts: Date.now() } }]);
            if (m) ok++;
          }
        } catch (e) { if (/klucz|limit/.test(e.message)) err = e.message; }
        n++; prog(); if (batch.length >= 60) flush();
        await new Promise(r => setTimeout(r, 120));
      }
    };
    await Promise.all([w(), w(), w()]); flush(); running = false;
    const p = $('tgProg'); if (p) p.textContent = err ? `Przerwano: ${err}. Pobrane tagi są zapisane.` : stop ? `Przerwano – zapisano tagi dla ${ok} ${plural(ok)}.` : `Gotowe – tagi ma teraz ${ok} ${plural(ok)} więcej${n - ok ? `; ${n - ok} nie znalazłem w RAWG` : ''}.`;
    if ($('tgX')) $('tgX').textContent = done ? 'Wróć do podobnych' : 'Zamknij';
  };
}

/* ---------- Tablica statusów ---------- */
const BCOLS = [
  { k: 'playing', t: 'Gram', c: 'var(--s-playing)', max: 20 },
  { k: 'next', t: 'Play Next', c: 'var(--s-next)', max: 12 },
  { k: 'prio', t: 'Priorytet w backlogu', c: 'var(--s-maxed)', max: 8 },
  { k: 'done', t: 'Ukończone', c: 'var(--s-completed)', max: 8 },
];
const bPf = new Set();
const MON1 = 'SLMKMCLSWPLG', MONN = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
function renderBoard() {
  const all = Store.list(), Y = today().slice(0, 4), M = +today().slice(5, 7);
  const doneY = all.filter(([, g]) => FINISHED.includes(g.status) && (g.finished || '').startsWith(Y)).sort((a, b) => (b[1].finished || '').localeCompare(a[1].finished || ''));
  const perM = Array(12).fill(0); doneY.forEach(([, g]) => perM[+g.finished.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...perM), hrs = Math.round(doneY.reduce((a, [, g]) => a + (Number(g.hours) || 0), 0));
  const rated = doneY.filter(([, g]) => g.rating), avg = rated.length ? (rated.reduce((a, [, g]) => a + Number(g.rating), 0) / rated.length).toFixed(1).replace('.', ',') : '–';
  const backlog = all.filter(([, g]) => g.status === 'backlog').length;
  $('yrStrip').innerHTML = `<div><div class="lbl2">Rok ${Y}</div><div class="big1">${doneY.length} <small>${doneY.length === 1 ? 'ukończona' : 'ukończone'}</small></div><a class="bmore2" href="#rok">Podsumowanie roku →</a></div>
    <div class="kv"><div><span class="lbl2">Godziny</span><b>${hrs} h</b></div><div><span class="lbl2">Backlog</span><b>${backlog}</b></div><div><span class="lbl2">Średnia ocena</span><b>${avg}</b></div></div>
    <div class="mbar" role="group" aria-label="Ukończone gry w miesiącach ${Y}">${perM.map((n, i) => `<a href="#statystyki" class="${i + 1 === M ? 'cur' : ''} ${n ? 'has' : ''}" title="${MONN[i]}: ${n}"><span style="height:${4 + Math.round(n / mx * 30)}px"></span>${MON1[i]}</a>`).join('')}</div>`;
  // platformy obecne na tablicy
  const pfs = [...new Set(all.flatMap(([, g]) => platsOf(g)))].filter(p => PF[p]);
  $('bPf').innerHTML = pfs.map(p => `<button type="button" data-bpf="${esc(p)}" aria-pressed="${bPf.has(p)}"><i style="color:${col(p)}">●</i>${esc(PF_SHORT[p] || p)}</button>`).join('');
  const q = norm($('bq').value);
  const ok = ([, g]) => (!q || norm(g.title).includes(q)) && (!bPf.size || platsOf(g).some(p => bPf.has(p)));
  const lists = {
    next: queue().filter(ok),
    playing: all.filter(([, g]) => g.status === 'playing').filter(ok).sort((a, b) => (a[1].started || '').localeCompare(b[1].started || '')),
    prio: all.filter(([, g]) => g.status === 'backlog' && g.priority && !g.next).filter(ok).sort((a, b) => (qualOf(b[1]) || 0) - (qualOf(a[1]) || 0) || a[1].title.localeCompare(b[1].title, 'pl')),
    done: doneY.filter(ok),
  };
  const meta = (k, g) => {
    const h = (g.hltb || {}).main, mc = (g.scores || {}).meta || (g.rawg || {}).metacritic;
    if (k === 'next') return [pfText(g), h && h + ' h', mc && 'MC ' + mc].filter(Boolean).join(' · ');
    if (k === 'playing') return [pfText(g), g.hours ? (g.hours + (h ? ' z ' + h : '') + ' h') : h ? 'HLTB ' + h + ' h' : '', g.started && (days(g.started) ? days(g.started) + ' dni' : 'od dziś')].filter(Boolean).join(' · ');
    if (k === 'prio') return [pfText(g), h && h + ' h', mc && 'MC ' + mc].filter(Boolean).join(' · ');
    return [pfText(g), g.rating && '★ ' + g.rating, g.hours && g.hours + ' h', g.finished && fmt(g.finished)].filter(Boolean).join(' · ');
  };
  const qa = (k, id) => k === 'next' ? `<button type="button" class="pri" data-a="start" data-id="${esc(id)}">▶ Zacznij</button><button type="button" data-a="unq" data-id="${esc(id)}" aria-label="Usuń z Play Next" title="Usuń z Play Next">✕</button>`
    : k === 'playing' ? `<button type="button" class="pri" data-a="fin" data-id="${esc(id)}">✓ Ukończona</button><button type="button" data-a="shelve" data-id="${esc(id)}">Odłóż</button>`
    : k === 'prio' ? `<button type="button" data-bnext="${esc(id)}">+ Play Next</button><button type="button" data-bunpri="${esc(id)}" title="Usuń priorytet">☆ Bez priorytetu</button>` : '';
  const card = (k, [id, g], i) => {
    const h = (g.hltb || {}).main, p = k === 'playing' && h && g.hours ? Math.min(100, Math.round(g.hours / h * 100)) : null;
    return `<article class="bcard" draggable="true" data-bid="${esc(id)}" data-from="${k}" data-open="${esc(id)}" style="--c:${col(g.platform)}" tabindex="0" aria-label="${esc(g.title)}">
      <div class="bth">${thumb(g)}</div>
      <div><b>${k === 'next' ? (i + 1) + '. ' : ''}${esc(g.title)}</b><small>${esc(meta(k, g))}</small>${p !== null ? `<div class="pg" role="img" aria-label="${p}% wg HLTB"><i style="width:${p}%"></i></div>` : ''}</div>
      ${qa(k, id) ? `<div class="qa">${qa(k, id)}</div>` : ''}</article>`;
  };
  const more = c => c.k === 'next' ? '' : c.k === 'prio' && lists.prio.length <= c.max ? `<a class="bmore" href="#polka" data-bgo="backlog">Backlog: ${backlog} ${plural(backlog).replace('grę', 'gra')} →</a>`
    : c.k === 'done' ? `<a class="bmore" href="#dziennik">Dziennik →</a>`
    : lists[c.k].length > c.max ? `<a class="bmore" href="#polka" data-bgo="${c.k}">Wszystkie ${lists[c.k].length} →</a>` : '';
  const empty = { next: 'Przeciągnij tu grę albo dodaj ją z Kolekcji przyciskiem Play Next', playing: 'Przeciągnij tu grę, w którą zaczynasz grać', prio: 'Upuść tu grę, żeby oznaczyć ją ★ priorytetem w backlogu', done: 'Upuść tu grę, którą właśnie skończyłeś' };
  $('board').innerHTML = BCOLS.map(c => `<section class="bcol" data-col="${c.k}" aria-label="${esc(c.t)}">
    <h2><span class="sq" style="background:${c.c}"></span>${c.k === 'done' ? c.t + ' ' + Y : c.t}<span class="n">${lists[c.k].length}</span><span class="hn">${c.k === 'next' ? 'kolejka' : c.k === 'done' && doneY[0] ? MONN[+doneY[0][1].finished.slice(5, 7) - 1] : ''}</span></h2>
    ${lists[c.k].length ? lists[c.k].slice(0, c.max).map((x, i) => card(c.k, x, i)).join('') : `<div class="bempty">${empty[c.k]}</div>`}
    ${more(c)}</section>`).join('');
}
// przeciąganie kart między kolumnami (zmiana statusu) i w obrębie Play Next (kolejność)
function boardDrop(id, to, beforeId) {
  const old = Store.get(id); if (!old) return;
  const g = { ...old }, inQ = !!g.next;
  const qIds = () => queue().map(([x]) => x);
  if (to === 'next') {
    if (g.status === 'playing') g.status = 'backlog';
    const ids = qIds().filter(x => x !== id), at = beforeId && ids.includes(beforeId) ? ids.indexOf(beforeId) : ids.length;
    ids.splice(at, 0, id);
    if (g.status !== old.status) saveGame(id, { ...g, next: at + 1 }, old);
    renumber(ids); if (!inQ) toast(`„${g.title}” w Play Next`);
    return;
  }
  if (to === 'playing') { if (g.status === 'playing') return; g.status = 'playing'; if (!g.started || ENDED.includes(old.status)) g.started = today(); g.finished = ''; }
  else if (to === 'prio') { if (g.status === 'backlog' && g.priority && !inQ) return; g.priority = true; if (g.status !== 'backlog') { g.status = 'backlog'; g.finished = ''; } if (!inQ) { Store.put(id, g); toast(`„${g.title}”: ★ priorytet w backlogu`, () => Store.put(id, old)); return; } }
  else if (to === 'done') { if (FINISHED.includes(g.status) && (g.finished || '').startsWith(today().slice(0, 4))) return; g.status = 'completed'; g.finished = today(); if (!g.started) g.started = today(); setTimeout(() => offerMerge(id), 50); }
  delete g.next;
  saveGame(id, g, old, to === 'done' ? 'Gratulacje! „' + g.title + '” ukończona' : undefined);
  if (inQ) { const q = qIds().filter(x => x !== id); if (q.length) renumber(q); }
}
(() => {
  const B = $('board'); let dragId = null;
  B.addEventListener('dragstart', e => { const c = e.target.closest('.bcard'); if (!c) return; dragId = c.dataset.bid; c.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (_) { } });
  B.addEventListener('dragend', () => { dragId = null; B.querySelectorAll('.drag,.over,.dropb').forEach(x => x.classList.remove('drag', 'over', 'dropb')); });
  B.addEventListener('dragover', e => {
    const col2 = e.target.closest('.bcol'); if (!col2 || !dragId) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    B.querySelectorAll('.over,.dropb').forEach(x => x.classList.remove('over', 'dropb')); col2.classList.add('over');
    if (col2.dataset.col === 'next') { const c = e.target.closest('.bcard'); if (c && c.dataset.bid !== dragId) c.classList.add('dropb'); }
  });
  B.addEventListener('drop', e => {
    const col2 = e.target.closest('.bcol'); if (!col2 || !dragId) return;
    e.preventDefault(); const c = e.target.closest('.bcard'), id = dragId; dragId = null;
    boardDrop(id, col2.dataset.col, col2.dataset.col === 'next' && c ? c.dataset.bid : null);
  });
  B.addEventListener('keydown', e => { const c = e.target.closest('.bcard'); if (c && e.key === 'Enter' && e.target === c) gameView(c.dataset.bid); });
  $('bq').addEventListener('input', () => renderBoard());
  $('tonightBtn').onclick = tonightDlg;
  $('v-tablica').addEventListener('click', e => {
    const p = e.target.closest('[data-bpf]'); if (p) { bPf.has(p.dataset.bpf) ? bPf.delete(p.dataset.bpf) : bPf.add(p.dataset.bpf); renderBoard(); return; }
    const an = e.target.closest('[data-bnext]'); if (an) { e.stopPropagation(); addNext([an.dataset.bnext]); return; }
    const up = e.target.closest('[data-bunpri]'); if (up) { e.stopPropagation(); const id = up.dataset.bunpri, o = Store.get(id); Store.put(id, { ...o, priority: false }); toast(`„${o.title}”: bez priorytetu`, () => Store.put(id, o)); return; }
    const go = e.target.closest('[data-bgo]'); if (go) { fInc.clear(); fExc.clear(); fInc.add(go.dataset.bgo === 'done' ? 'completed' : go.dataset.bgo); shown = PAGE; }
  });
})();
setTimeout(() => { if (Store.steam.ggKey && Date.now() - (Store.settings.priceTs || 0) > 12 * 3600e3 && Store.list().some(([, g]) => g.status === 'wish')) refreshPrices(true); }, 4000);
const applyTheme = t => { document.documentElement.dataset.theme = t || 'dark'; };


/* ---------- Co dziś zagrać? – losowanie z sensem ---------- */
const TONIGHT_T = [['', 'Obojętnie'], ['short', 'Godzinka'], ['eve', 'Wieczór'], ['long', 'Dłuższe granie']];
let tnSkip = new Set();
function tonightPool() {
  return Store.list().filter(([, g]) => ['backlog', 'playing', 'shelved'].includes(g.status) && !JUNK.test(g.title));
}
function tonightScore(g, o, recentG) {
  const h = (g.hltb || {}).main || 0, c = criticOf(g).v, why = [];
  let w = 1;
  if (g.status === 'playing') { w += 2.2; why.push('już w to grasz'); }
  if (g.next) { w += 3 - Math.min(2, (g.next - 1) * 0.4); why.push('Play Next #' + g.next); }
  if (g.priority) { w += 2.5; why.push('★ priorytet'); }
  if (c) { w += Math.max(0, (c - 65) / 10); if (c >= 85) why.push(criticOf(g).l); }
  if (g.status === 'shelved') { w *= 0.7; why.push('odłożona – może czas wrócić'); }
  const ageY = g.added ? (Date.now() - Date.parse(g.added)) / 31536e6 : 0;
  if (g.status === 'backlog' && ageY >= 2) { w += Math.min(1.5, ageY * 0.3); why.push('czeka od ' + g.added.slice(0, 4)); }
  // czas na dziś a długość gry
  if (o.t === 'short') { if (g.status === 'playing') w *= 1.3; else if (h && h <= 6) { w *= 1.8; why.unshift(`HLTB ${h} h – na krótkie sesje`); } else if (h > 25) w *= 0.45; }
  if (o.t === 'eve') { if (h && h <= 15) { w *= 1.4; why.unshift(`HLTB ${h} h – kilka wieczorów`); } else if (h > 50) w *= 0.7; }
  if (o.t === 'long') { if (h >= 20) { w *= 1.5; why.unshift(`HLTB ${h} h – coś na dłużej`); } else if (h && h < 6) w *= 0.6; }
  // klimat
  const gen = genresOf(g);
  if (o.mood) { if (gen.includes(o.mood)) { w *= 3; why.unshift('w klimacie: ' + o.mood); } else w *= 0.15; }
  // różnorodność: mniej tego, co ostatnio ukończone/grane
  else if (gen.length && gen.every(x => recentG.has(x))) w *= 0.7;
  return { w: Math.max(0.05, w), why };
}
function tonightPick(o) {
  const all = Store.list(), cut = Date.now() - 60 * 864e5;
  const recentG = new Set(all.filter(([, g]) => FINISHED.includes(g.status) && Date.parse(g.finished || '') > cut).flatMap(([, g]) => genresOf(g)));
  let pool = tonightPool().filter(([id, g]) => !tnSkip.has(id) && (!o.pf || platsOf(g).includes(o.pf)))
    .map(([id, g]) => ({ id, g, ...tonightScore(g, o, recentG) }));
  const out = [];
  while (out.length < 3 && pool.length) {
    const tot = pool.reduce((a, x) => a + x.w, 0); let r = Math.random() * tot, k = 0;
    while (k < pool.length - 1 && (r -= pool[k].w) > 0) k++;
    const p = pool.splice(k, 1)[0]; out.push(p);
    const pg = genresOf(p.g);
    pool = pool.map(x => pg.length && genresOf(x.g).some(y => pg.includes(y)) ? { ...x, w: x.w * 0.5 } : x); // trzy różne propozycje
  }
  return out;
}
function tonightDlg() {
  const S = Store.settings.tonight || {}, o = { t: S.t || '', pf: S.pf || '', mood: S.mood || '' };
  const pool = tonightPool();
  const pfs = [...new Set(pool.flatMap(([, g]) => platsOf(g)).filter(Boolean))].sort();
  const gc = new Map(); pool.forEach(([, g]) => genresOf(g).forEach(x => gc.set(x, (gc.get(x) || 0) + 1)));
  const moods = [...gc].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([x]) => x);
  if (o.pf && !pfs.includes(o.pf)) o.pf = ''; if (o.mood && !moods.includes(o.mood)) o.mood = '';
  tnSkip = new Set();
  const chip = (k, v, l) => `<button type="button" data-tn="${k}" data-v="${esc(v)}" aria-pressed="${o[k] === v}">${esc(l)}</button>`;
  openDlg(`<h2>🎲 Co dziś zagrać?</h2>
    <p class="mut" style="font-size:14px;margin-top:-6px">Trzy propozycje z backlogu, rozpoczętych i odłożonych gier. Losowanie z wagami: Play Next, priorytet, oceny krytyków, czas oczekiwania i to, ile masz dziś czasu.</p>
    <div class="tnf"><span class="mut">Ile masz czasu</span><div class="tch">${TONIGHT_T.map(([v, l]) => chip('t', v, l)).join('')}</div></div>
    ${pfs.length > 1 ? `<div class="tnf"><span class="mut">Platforma</span><div class="tch">${chip('pf', '', 'Każda')}${pfs.map(p => chip('pf', p, p)).join('')}</div></div>` : ''}
    ${moods.length ? `<div class="tnf"><span class="mut">Klimat</span><div class="tch">${chip('mood', '', 'Zaskocz mnie')}${moods.map(m => chip('mood', m, m)).join('')}</div></div>` : ''}
    <div id="tnOut" class="tnout"></div>
    <div class="dbtn"><button type="button" id="tnX">Zamknij</button><button type="button" class="pri" id="tnGo">🎲 Losuj ponownie</button></div>`, 'tnd');
  const draw = () => {
    Store.setSettings({ tonight: { ...o } });
    const picks = tonightPick(o), el = $('tnOut');
    if (!picks.length) { el.innerHTML = `<div class="empty">Brak gier pasujących do tych ustawień${tnSkip.size ? ' (pominięte: ' + tnSkip.size + ')' : ''}.</div>`; return; }
    el.innerHTML = picks.map(p => `<div class="tnc" data-tid="${esc(p.id)}"><div class="tncv">${cover(p.g)}</div><div class="tnb">
      <b role="button" tabindex="0" data-topen="${esc(p.id)}">${p.g.priority ? '<span class="star">★</span> ' : ''}${esc(p.g.title)}</b>
      <small class="mut">${esc([(ST[p.g.status] || p.g.status), pfText(p.g), (p.g.hltb || {}).main ? 'HLTB ' + p.g.hltb.main + ' h' : '', p.g.hours ? 'grane ' + p.g.hours + ' h' : ''].filter(Boolean).join(' · '))}</small>
      ${p.why.length ? `<div class="tnwhy">${p.why.slice(0, 3).map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      <div class="tnact">${p.g.status !== 'playing' ? `<button type="button" class="pri" data-tplay="${esc(p.id)}">Gram dziś</button>` : `<button type="button" class="pri" data-topen="${esc(p.id)}">Otwórz</button>`}${!p.g.next ? `<button type="button" data-tnext="${esc(p.id)}">+ Play Next</button>` : ''}<button type="button" class="ghost" data-tskip="${esc(p.id)}">Nie dziś</button></div>
    </div></div>`).join('');
  };
  $('dlg').addEventListener('click', e => {
    const c = e.target.closest('[data-tn]'); if (c) { o[c.dataset.tn] = c.dataset.v; $('dlg').querySelectorAll(`[data-tn="${c.dataset.tn}"]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === o[c.dataset.tn]))); draw(); return; }
    const pl = e.target.closest('[data-tplay]'); if (pl) { const id = pl.dataset.tplay; closeDlg(); boardDrop(id, 'playing'); return; }
    const nx = e.target.closest('[data-tnext]'); if (nx) { addNext([nx.dataset.tnext]); nx.remove(); return; }
    const sk = e.target.closest('[data-tskip]'); if (sk) { tnSkip.add(sk.dataset.tskip); draw(); return; }
    const op = e.target.closest('[data-topen]'); if (op) { gameView(op.dataset.topen); return; }
  });
  $('tnX').onclick = closeDlg; $('tnGo').onclick = draw;
  draw();
}
/* ---------- Plan grania ---------- */
const PLAN_W = [['pri', '★ Priorytet w backlogu'], ['score', 'Oceny krytyków i graczy'], ['short', 'Krótkie gry najpierw'], ['age', 'Najdłużej czekające'], ['div', 'Różnorodność gatunków'], ['mix', 'Przeplatanie długich i krótkich']];
const PLAN_PRESETS = {
  'Zrównoważony': { pri: 3, score: 2, short: 2, age: 1, div: 2, mix: 1 },
  'Najpierw najlepsze': { pri: 2, score: 3, short: 0, age: 0, div: 1, mix: 0 },
  'Szybko zmniejszyć backlog': { pri: 1, score: 1, short: 3, age: 0, div: 1, mix: 0 },
  'Najstarsze najpierw': { pri: 1, score: 1, short: 0, age: 3, div: 1, mix: 0 },
};
const PLAN_DEF = { hpw: 8, par: 1, shelved: false, maxH: 0, nextFirst: true, unknownH: 10, w: PLAN_PRESETS['Zrównoważony'], skip: [] };
const planCfg = () => { const p = Store.plan || {}; return { ...PLAN_DEF, ...p, w: { ...PLAN_DEF.w, ...(p.w || {}) }, skip: Array.isArray(p.skip) ? p.skip : [] }; };
const setPlan = o => { const c = { ...planCfg(), ...o }; delete c.updated; Store.setPlan(c); };
const clamp01 = v => Math.max(0, Math.min(1, v));
const qualOf = g => { const s = g.scores || {}, r = g.rawg || {}; return Number(s.meta) || Number(s.oc) || Number(r.metacritic) || (r.rating ? Math.round(r.rating * 20) : null) || null; };
const hltbOf = g => { const h = g.hltb || {}; return Number(h.main) || Number(h.extra) || null; };
// ile godzin zostało do końca: HLTB (główny wątek) minus to, co już zagrane; bez HLTB – założona długość
function estLeft(g, unknownH) {
  const base = hltbOf(g), played = Number(g.hours) || 0;
  if (!base) return { h: Math.max(unknownH - played, unknownH * 0.3), guess: true };
  return { h: Math.max(base - played, base * 0.2, 0.5), guess: false };
}
function buildPlan(cfg) {
  const all = Store.list(), skip = new Set(cfg.skip), now = Date.now(), W = cfg.w;
  const playing = all.filter(([, g]) => g.status === 'playing');
  const pool = all.filter(([id, g]) => (g.status === 'backlog' || (cfg.shelved && g.status === 'shelved')) && !skip.has(id));
  const tooLong = cfg.maxH ? pool.filter(([, g]) => hltbOf(g) > cfg.maxH).length : 0;
  const items = pool.filter(([, g]) => !(cfg.maxH && hltbOf(g) > cfg.maxH)).map(([id, g]) => {
    const q = qualOf(g), h = hltbOf(g), addT = Date.parse(g.added || '') || g.updated || now;
    return { id, g, q, h, pri: g.priority ? 1 : 0, fq: q == null ? 0.35 : clamp01((q - 60) / 35), fs: h == null ? 0.4 : clamp01(1 - Math.log(Math.max(h, 1)) / Math.log(80)),
      fa: clamp01((now - addT) / (3 * 365 * 864e5)), ageY: (now - addT) / (365 * 864e5), genres: genresOf(g), long: (h || cfg.unknownH) >= 25 };
  });
  const base = f => W.pri * f.pri + W.score * f.fq + W.short * f.fs + W.age * f.fa;
  const order = [];
  if (cfg.nextFirst) items.filter(f => f.g.next).sort((a, b) => a.g.next - b.g.next).forEach(f => { f.queued = true; order.push(f); });
  let rest = items.filter(f => !f.queued);
  // zachłannie: za każdym razem gra z najlepszym wynikiem, z karą za te same gatunki co ostatnio i premią za przeplatanie długich i krótkich
  while (rest.length) {
    const last = order.slice(-2), rg = last.flatMap(o => o.genres), lastLong = order.length ? order[order.length - 1].long : null;
    let best = null, bs = -Infinity;
    for (const f of rest) {
      let sc = base(f);
      if (W.div && f.genres.length && rg.length) sc -= W.div * 0.6 * f.genres.filter(x => rg.includes(x)).length / f.genres.length;
      if (W.mix && lastLong !== null) sc += W.mix * 0.5 * (lastLong ? (f.long ? -1 : 1) : (f.long ? 0.3 : 0));
      if (sc > bs || (sc === bs && f.g.title.localeCompare(best.g.title, 'pl') < 0)) { bs = sc; best = f; }
    }
    order.push(best); rest = rest.filter(f => f !== best);
  }
  // harmonogram: równoległe „sloty”, każdy dostaje część tygodniowych godzin
  const rate = Math.max(cfg.hpw, 0.5) / 7 / cfg.par, slots = Array(cfg.par).fill(0);
  const iso = d => { const t = new Date(now + d * 864e5); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
  const place = (f, e) => { let i = 0; slots.forEach((v, k) => { if (v < slots[i]) i = k; }); const a = slots[i], b = a + e.h / rate; slots[i] = b; return { start: iso(a), end: iso(b), endD: b }; };
  const out = [];
  for (const [id, g] of playing) { const e = estLeft(g, cfg.unknownH); out.push({ id, g, now: true, est: e, ...place(null, e) }); }
  for (const f of order) { const e = estLeft(f.g, cfg.unknownH); out.push({ ...f, est: e, ...place(f, e) }); }
  return { out, skipped: cfg.skip.filter(id => Store.get(id)), tooLong };
}
function whyOf(f) {
  const w = [];
  if (f.now) w.push('gram teraz'); else if (f.queued) w.push('Play Next #' + f.g.next);
  if (f.pri) w.push('★ priorytet');
  if (f.q >= 85) w.push((f.g.scores || {}).meta ? 'MC ' + f.q : 'ocena ' + f.q);
  if (f.h && f.h <= 8) w.push('krótka');
  if (f.ageY >= 2) w.push('czeka ' + Math.floor(f.ageY) + '+ lata');
  return w.map(x => `<span class="why">${esc(x)}</span>`).join('');
}
let planShown = 40;
function renderPlan() {
  const cfg = planCfg(), F = $('planCfg');
  if (!F.dataset.ready) {
    F.dataset.ready = '1';
    F.innerHTML = `<details id="pDet"><summary>Ustawienia planu</summary><div class="pdi"><h3>Twój czas</h3>
      <div class="two"><label>Godzin w tygodniu<input type="number" id="pHpw" min="1" max="80" step="1"></label>
      <label>Gry naraz<select id="pPar"><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></label></div>
      <h3>Co planować</h3>
      <label>Maksymalna długość gry (HLTB)<select id="pMax"><option value="0">bez limitu</option><option value="10">do 10 h</option><option value="20">do 20 h</option><option value="40">do 40 h</option><option value="60">do 60 h</option><option value="100">do 100 h</option></select></label>
      <label>Gry bez danych HLTB liczę jako<select id="pUnk"><option value="5">5 h</option><option value="10">10 h</option><option value="20">20 h</option><option value="30">30 h</option></select></label>
      <label class="ck"><input type="checkbox" id="pNext"> Gry z Play Next na początku</label>
      <label class="ck"><input type="checkbox" id="pShelf"> Uwzględnij odłożone (Shelved)</label>
      <h3>Co jest ważne</h3>
      <div class="presets">${Object.keys(PLAN_PRESETS).map(k => `<button type="button" class="ghost" data-pp="${esc(k)}">${esc(k)}</button>`).join('')}</div>
      ${PLAN_W.map(([k, l]) => `<label class="w8">${esc(l)}<input type="range" min="0" max="3" step="1" data-pw="${k}" aria-label="${esc(l)}"></label>`).join('')}
      <p class="mut" style="font-size:13px;margin:0">Suwak w lewo = nie ma znaczenia, w prawo = bardzo ważne.</p></div></details>`;
    $('pDet').open = !matchMedia('(max-width:900px)').matches;
    const save = () => setPlan({ hpw: Math.max(1, Math.min(80, Number($('pHpw').value) || 8)), par: +$('pPar').value, maxH: +$('pMax').value, unknownH: +$('pUnk').value, nextFirst: $('pNext').checked, shelved: $('pShelf').checked,
      w: Object.fromEntries([...F.querySelectorAll('[data-pw]')].map(i => [i.dataset.pw, +i.value])) });
    F.addEventListener('change', save);
    F.addEventListener('click', e => { const b = e.target.closest('[data-pp]'); if (b) setPlan({ w: { ...PLAN_PRESETS[b.dataset.pp] } }); });
  }
  const setV = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = String(v); };
  setV('pHpw', cfg.hpw); setV('pPar', cfg.par); setV('pMax', cfg.maxH); setV('pUnk', cfg.unknownH);
  $('pNext').checked = cfg.nextFirst; $('pShelf').checked = cfg.shelved;
  F.querySelectorAll('[data-pw]').forEach(i => { if (document.activeElement !== i) i.value = cfg.w[i.dataset.pw]; });
  F.querySelectorAll('[data-pp]').forEach(b => b.setAttribute('aria-pressed', String(PLAN_W.every(([k]) => PLAN_PRESETS[b.dataset.pp][k] === cfg.w[k]))));

  const { out, skipped, tooLong } = buildPlan(cfg);
  const todo = out.filter(x => !x.now), hrs = Math.round(out.reduce((a, x) => a + x.est.h, 0)), guess = todo.filter(x => x.est.guess).length;
  const end = out.length ? out[out.length - 1] : null, lastEnd = out.reduce((a, x) => Math.max(a, x.endD), 0);
  const span = lastEnd < 60 ? Math.round(lastEnd / 7) + ' tyg.' : lastEnd < 730 ? Math.round(lastEnd / 30.4) + ' mies.' : (lastEnd / 365).toFixed(1).replace('.', ',') + ' lat';
  const endIso = out.reduce((a, x) => x.end > a ? x.end : a, '');
  const kpi = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  let html = `<div class="psum">${kpi(todo.length, 'gier w planie')}${kpi('~' + hrs + ' h', 'do zagrania')}${kpi(cfg.hpw + ' h', 'tygodniowo')}${kpi(endIso ? span : '–', endIso ? 'do ' + fmt(endIso) : 'brak gier')}</div>`;
  const notes = [guess ? `${guess} ${plural(guess)} bez danych HLTB liczę po ${cfg.unknownH} h – uzupełnisz je przez „Dopasuj w RAWG” albo odświeżenie z GG.deals.` : '', tooLong ? `Pominięte przez limit długości: ${tooLong}.` : ''].filter(Boolean);
  if (notes.length) html += `<p class="mut" style="font-size:13px;margin:-4px 0 12px">${esc(notes.join(' '))}</p>`;
  const firstFive = todo.slice(0, 5);
  if (todo.length) html += `<div class="pacts"><button type="button" id="pToNext">Ustaw pierwsze ${firstFive.length} jako Play Next</button></div>`;
  if (!out.length) html += `<div class="empty">Backlog jest pusty${skipped.length ? ' albo wszystkie gry są pominięte' : ''}. Gry ze statusem Backlog pojawią się tutaj.</div>`;
  let curM = '', n = 0;
  for (const x of out.slice(0, planShown)) {
    const m = x.start.slice(0, 7);
    if (m !== curM) { curM = m; const d = pd(x.start + ''); html += `<h3 class="pmon">${['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'][d.getMonth()]} ${d.getFullYear()}</h3>`; }
    if (!x.now) n++;
    const dates = x.start === x.end ? fmt(x.start) : fmt(x.start).replace(/ \d{4}$/, x.start.slice(0, 4) === x.end.slice(0, 4) ? '' : ' ' + x.start.slice(0, 4)) + ' → ' + fmt(x.end);
    html += `<div class="prow${x.now ? ' now' : ''}" style="--c:${col(x.g.platform)}"><span class="pn">${x.now ? '▶' : n}</span><div class="cv">${thumb(x.g)}</div>
      <div class="pt" data-open="${esc(x.id)}" tabindex="0"><b>${esc(x.g.title)}</b><div class="pm"><span>${x.est.guess ? '~' : ''}${Math.round(x.est.h * 10) / 10} h${x.now && x.g.hours ? ' (zostało)' : ''}</span><span>${esc(dates)}</span><span>${esc(pfText(x.g))}</span>${whyOf(x)}</div></div>
      <div class="pb">${x.now ? '' : x.g.next ? '' : `<button type="button" class="ghost" data-pnext="${esc(x.id)}" title="Dodaj do kolejki Play Next">+ Play Next</button>`}${x.now ? '' : `<button type="button" class="ghost" data-pskip="${esc(x.id)}" title="Usuń z planu (gra zostaje na półce)">Pomiń</button>`}</div></div>`;
  }
  if (out.length > planShown) html += `<div class="more"><button type="button" id="pMore">Pokaż kolejne (${out.length - planShown})</button></div>`;
  if (skipped.length) html += `<p class="pskip mut">Pominięte w planie: ${skipped.map(id => `<button type="button" class="linkb" data-punskip="${esc(id)}" title="Przywróć do planu">${esc(Store.get(id).title)}</button>`).join(', ')} · <button type="button" class="linkb" id="pUnskipAll">przywróć wszystkie</button></p>`;
  $('planOut').innerHTML = html;
  if ($('pToNext')) $('pToNext').onclick = () => {
    const ids = firstFive.map(x => x.id), old = queue().filter(([id]) => !ids.includes(id));
    Store.putMany(old.map(([id, g]) => { const c = { ...g }; delete c.next; return [id, c]; }));
    renumber(ids); toast(`Play Next: ${ids.length} ${plural(ids.length)} z planu`);
  };
  if ($('pMore')) $('pMore').onclick = () => { planShown += 40; renderPlan(); };
  if ($('pUnskipAll')) $('pUnskipAll').onclick = () => setPlan({ skip: [] });
  $('planOut').querySelectorAll('[data-pnext]').forEach(b => b.onclick = () => addNext([b.dataset.pnext]));
  $('planOut').querySelectorAll('[data-pskip]').forEach(b => b.onclick = () => { const id = b.dataset.pskip; setPlan({ skip: [...cfg.skip, id] }); toast('Pominięto „' + Store.get(id).title + '” w planie', () => setPlan({ skip: planCfg().skip.filter(x => x !== id) })); });
  $('planOut').querySelectorAll('[data-punskip]').forEach(b => b.onclick = () => setPlan({ skip: cfg.skip.filter(x => x !== b.dataset.punskip) }));
}

// Eksport obecnie wyświetlanej (przefiltrowanej i posortowanej) listy
function exportDlg() {
  const games = curList.map(id => [id, Store.get(id)]).filter(([, g]) => g);
  if (!games.length) { toast('Brak gier do eksportu – zmień filtry'); return; }
  const fmtSel = Store.settings.expFmt || 'xlsx';
  openDlg(`<h2>Eksport listy</h2>
    <p>Zapiszę <b>${games.length}</b> ${plural(games.length)} w kolejności z półki${curDesc ? ` (filtr: ${esc(curDesc)})` : ' (cała półka)'}.</p>
    <div class="expf">
      <label><input type="radio" name="ef" value="xlsx" ${fmtSel === 'xlsx' ? 'checked' : ''}><span><b>Excel (.xlsx)</b><small>Wszystkie dane w kolumnach, z filtrami w nagłówku: status, daty, oceny, godziny, HLTB, sklepy, listy, notatki.</small></span></label>
      <label><input type="radio" name="ef" value="csv" ${fmtSel === 'csv' ? 'checked' : ''}><span><b>CSV</b><small>Te same kolumny jako tekst rozdzielany średnikami – do Arkuszy Google, Numbers lub innych programów.</small></span></label>
      <label><input type="radio" name="ef" value="txt" ${fmtSel === 'txt' ? 'checked' : ''}><span><b>Plik tekstowy (.txt)</b><small>Prosta lista do czytania lub wklejenia, np. „Hades — Completed · PC · 8/10 · 42 h”.</small></span></label>
    </div>
    <div class="dbtn"><button id="exX">Anuluj</button><button class="pri" id="exGo">Pobierz plik</button></div>`);
  $('exX').onclick = closeDlg;
  $('exGo').onclick = () => {
    const f = $('dlg').querySelector('[name=ef]:checked').value;
    Store.setSettings({ expFmt: f });
    const L = Object.fromEntries(Store.lists().map(([id, l]) => [id, l.name]));
    const num = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? '' : Number(v);
    const cols = [
      ['Tytuł', 'text', 36, g => g.title], ['Status', 'text', 12, g => ST[g.status] || g.status], ['Play Next', 'num', 9, g => g.next || ''],
      ['Priorytet', 'text', 9, g => g.priority ? 'tak' : ''], ['Platforma', 'text', 16, g => g.platform || ''],
      ['Inne platformy', 'text', 16, g => platsOf(g).slice(1).join(', ')], ['Format', 'text', 12, g => g.format || ''],
      ['Sklepy', 'text', 20, g => storesOf(g).join(', ')], ['Moja ocena', 'num', 10, g => num(g.rating)],
      ['Rozpoczęta', 'date', 12, g => g.started || ''], ['Zakończona', 'date', 12, g => g.finished || ''],
      ['Godziny', 'num', 9, g => num(g.hours)], ['HLTB główny', 'num', 11, g => num((g.hltb || {}).main)],
      ['HLTB +dodatki', 'num', 12, g => num((g.hltb || {}).extra)], ['HLTB 100%', 'num', 10, g => num((g.hltb || {}).comp)],
      ['Metascore', 'num', 10, g => num((g.scores || {}).meta || (g.rawg || {}).metacritic)], ['Metacritic gracze', 'num', 11, g => num((g.scores || {}).metaUser)],
      ['OpenCritic', 'num', 10, g => num((g.scores || {}).oc)], ['Steam', 'text', 18, g => (g.scores || {}).steam || ''],
      ['RAWG (z 5)', 'num', 10, g => num((g.rawg || {}).rating)], ['Premiera', 'date', 12, g => relOf(g)],
      ['Gatunki', 'text', 24, g => genresOf(g).join(', ')], ['Listy', 'text', 18, g => (g.lists || []).map(id => L[id]).filter(Boolean).join(', ')],
      ['Ostatnio grane', 'date', 13, g => g.lastPlayed || ''], ['Dodana', 'date', 12, g => g.added || ''], ['Notatki', 'text', 40, g => (g.notes || '').replace(/\s*\n\s*/g, ' / ')],
    ];
    const rows = games.map(([, g]) => cols.map(c => c[3](g)));
    const base = 'polka-gier-' + today();
    let blob, name;
    if (f === 'xlsx') { blob = Xlsx.build(cols.map(([name, type, width]) => ({ name, type, width })), rows, 'Gry'); name = base + '.xlsx'; }
    else if (f === 'csv') {
      const q = v => { const t = String(v ?? ''); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const dec = v => typeof v === 'number' ? String(v).replace('.', ',') : v;
      blob = new Blob(['\ufeff' + [cols.map(c => c[0]), ...rows.map(r => r.map(dec))].map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }); name = base + '.csv';
    } else {
      const line = (g, i) => {
        const h = g.hltb || {}, sc = g.scores || {};
        const bits = [ST[g.status] || g.status, pfText(g), g.rating && g.rating + '/10', g.hours && g.hours + ' h', h.main && 'HLTB ' + h.main + ' h', (sc.meta || sc.oc) && (sc.meta ? 'MC ' + sc.meta : 'OC ' + sc.oc),
          g.started && 'start ' + g.started, g.finished && 'koniec ' + g.finished, g.next && 'Play Next #' + g.next].filter(Boolean);
        return `${i + 1}. ${g.priority ? '★ ' : ''}${g.title} — ${bits.join(' · ')}${g.notes ? '\n   ' + g.notes.replace(/\s*\n\s*/g, ' / ') : ''}`;
      };
      const head = `Półka gier – ${games.length} ${plural(games.length)}${curDesc ? ' – ' + curDesc : ''} – ${today()}`;
      blob = new Blob([head + '\n' + '='.repeat(Math.min(head.length, 60)) + '\n\n' + games.map(([, g], i) => line(g, i)).join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }); name = base + '.txt';
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    closeDlg(); toast(`Zapisano ${games.length} ${plural(games.length)} do pliku ${name}`);
  };
}
$('expBtn').onclick = exportDlg;
$('wYear').addEventListener('change', renderWrap);
$('kside').addEventListener('click', e => { if (e.target.id === 'prRef') Store.steam.ggKey ? refreshPrices() : ggKeySetup(); });
$('kChips').addEventListener('click', e => {
  const b = e.target.closest('[data-kc]'); if (!b) return;
  const [k, v] = [b.dataset.kc.split(':')[0], b.dataset.kc.slice(b.dataset.kc.indexOf(':') + 1)];
  const clr = id => { $(id).value = ''; };
  if (k === 'all') { fInc.clear(); fExc.clear(); fTags.clear(); ['pf', 'sf', 'genre', 'fmt', 'q', 'hMin', 'hMax', 'mcMin', 'myMin', 'played', 'lastP', 'tagIn'].forEach(clr); }
  else if (k === 'inc') fInc.delete(v); else if (k === 'exc') fExc.delete(v); else if (k === 'tag') fTags.delete(v);
  else if (k === 'sel') clr(v); else if (k === 'q') clr('q'); else if (k === 'h') { clr('hMin'); clr('hMax'); } else if (k === 'mc') clr('mcMin'); else if (k === 'my') clr('myMin'); else if (k === 'pl') clr('played'); else if (k === 'lp') clr('lastP');
  shown = PAGE; render();
});
// klik w tag (edycja gry, podobne gry) → półka przefiltrowana po tym tagu
document.addEventListener('click', e => {
  const b = e.target.closest('[data-ftag]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  fTags.clear(); fTags.add(b.dataset.ftag); closeDlg();
  if (location.hash && location.hash !== '#polka') location.hash = '#polka';
  shown = PAGE; render();
  toast('Półka: gry z tagiem „' + pretty(b.dataset.ftag) + '”');
}, true);
// wpisany tekst → istniejący tag: dokładny, potem zaczynający się od tekstu, potem zawierający go (najczęstszy wygrywa)
const addTagF = v => {
  const q = norm(v); if (!q) return;
  const tc = {}; Store.list().forEach(([, g]) => gTags(g).forEach(t => tc[t] = (tc[t] || 0) + 1));
  const tags = Object.keys(tc).sort((a, b) => tc[b] - tc[a]), nt = t => norm(pretty(t));
  const t = tags.find(x => nt(x) === q) || tags.find(x => nt(x).startsWith(q)) || tags.find(x => nt(x).split(' ').some(w => w.startsWith(q))) || tags.find(x => nt(x).includes(q));
  if (!t) { toast(`Żadna gra nie ma tagu pasującego do „${String(v).trim()}”`); return; }
  fTags.add(t); $('tagIn').value = ''; shown = PAGE; render();
};
$('tagIn').addEventListener('change', () => addTagF($('tagIn').value));
$('tagIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addTagF($('tagIn').value); } });
$('adv').addEventListener('click', e => {
  const a = e.target.closest('[data-tag]'), x = e.target.closest('[data-tagx]');
  if (a) addTagF(a.dataset.tag);
  else if (x) { fTags.delete(x.dataset.tagx); shown = PAGE; render(); }
  else if (e.target.id === 'tagFetch') rawgTags();
});
// Ręczne łączenie: wybierasz rekord główny (jego tytuł, status i daty zostają), reszta dokłada platformy, sklepy, godziny, osiągnięcia i dziennik
function mergeDlg(ids, mainHint, after) {
  const l = ids.map(x => [x, Store.get(x)]).filter(x => x[1]);
  if (l.length < 2) return;
  const main = mainHint && l.some(([x]) => x === mainHint) ? mainHint : pickMain(l);
  openDlg(`<h2>Połącz w jeden rekord</h2>
    <p class="mut" style="font-size:14px">Wybierz rekord główny – zostaje jego tytuł, status, daty i ocena. Pozostałe dołożą platformy, sklepy, czas gry z każdego źródła, osiągnięcia, notatki i wpisy dziennika, a potem znikną. Można to cofnąć z dymku na dole.</p>
    <div class="imp">${l.map(([x, o]) => `<label class="mgr"><input type="radio" name="mm" value="${esc(x)}" ${x === main ? 'checked' : ''}><span><b>${esc(o.title)}</b><br><span class="mut" style="font-size:13px">${sibLine(o)}</span></span></label>`).join('')}</div>
    <div class="dbtn"><button id="mdX">Anuluj</button><button class="pri" id="mdGo">Połącz ${l.length} ${plural(l.length)}</button></div>`);
  $('mdX').onclick = closeDlg;
  $('mdGo').onclick = () => { const m = $('dlg').querySelector('[name=mm]:checked').value; closeDlg(); mergeInto(m, l.map(([x]) => x)); if (after) after(m); };
}
// wybór drugiej gry z kolekcji do połączenia (z okna edycji)
function mergePick(id) {
  const g = Store.get(id); if (!g) return;
  openDlg(`<h2>Połącz „${esc(g.title)}” z…</h2>
    <div class="f"><label class="w">Szukaj gry w kolekcji<input id="mpQ" type="search" autocomplete="off" value=""></label></div>
    <div class="imp" id="mpL"></div>
    <div class="dbtn"><button id="mpBack">← Wróć do gry</button><span></span></div>`);
  const words = s => tkey(s).split(' ').filter(w => w.length > 2);
  const mine = words(g.title), all = Store.list().filter(([x]) => x !== id);
  const draw = () => {
    const q = norm($('mpQ').value);
    const sc = ([, o]) => { const w = words(o.title); return mine.filter(x => w.includes(x)).length / Math.max(1, Math.max(mine.length, w.length)); };
    const list = (q ? all.filter(([, o]) => norm(o.title).includes(q)) : all.map(x => [x, sc(x)]).filter(([, s]) => s >= 0.34).sort((a, b) => b[1] - a[1]).map(([x]) => x)).slice(0, 12);
    $('mpL').innerHTML = list.length ? list.map(([x, o]) => `<button type="button" class="mpi" data-mp="${esc(x)}"><b>${esc(o.title)}</b><span class="mut">${sibLine(o)}</span></button>`).join('') : `<p class="mut" style="padding:8px">${q ? 'Brak gier pasujących do wyszukiwania.' : 'Nie widzę podobnych tytułów – wpisz fragment nazwy drugiej gry.'}</p>`;
  };
  draw(); $('mpQ').oninput = draw; $('mpQ').focus();
  $('mpBack').onclick = () => gameView(id);
  $('mpL').onclick = e => { const b = e.target.closest('[data-mp]'); if (b) mergeDlg([id, b.dataset.mp], id); };
}
$('selMerge').onclick = () => { if (selected.size < 2) return; const ids = [...selected]; mergeDlg(ids, null, () => { selected.clear(); render(); }); };
$('selDel').onclick = () => {
  if (!selected.size) return;
  const b = $('selDel');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = `Usunąć ${selected.size}?`; return; }
  const ids = [...selected], prev = ids.map(id => [id, Store.get(id)]);
  Store.removeMany(ids, true); selected.clear(); render();
  toast(`Usunięto ${ids.length} ${plural(ids.length)}`, () => Store.putMany(prev));
};
$('selList').onchange = e => {
  let v = e.target.value; e.target.value = '';
  if (!v || !selected.size) return;
  if (v === '__new') { openDlg(`<h2>Nowa lista</h2><div class="f"><label class="w">Nazwa listy<input id="nlName" type="text" maxlength="60" placeholder="np. Kooperacja, Na podróż, Krótkie na wieczór"></label></div>
      <div class="dbtn"><span></span><span><button id="nlX">Anuluj</button><button class="pri" id="nlGo">Utwórz i dodaj</button></span></div>`);
    $('nlX').onclick = closeDlg;
    const go = () => { const id = newList($('nlName').value); if (!id) return; const ids = [...selected]; addToList(id, ids); selected.clear(); closeDlg(); render(); toast(`Dodano ${ids.length} ${plural(ids.length)} do listy`); };
    $('nlGo').onclick = go; $('nlName').onkeydown = ev => { if (ev.key === 'Enter') go(); };
    return; }
  const ids = [...selected], prev = ids.map(id => [id, Store.get(id)]);
  addToList(v, ids); selected.clear(); render();
  toast(`Dodano ${ids.length} ${plural(ids.length)} do listy`, () => Store.putMany(prev));
};
$('selNext').onclick = () => { if (!selected.size) return; const n = addNext([...selected]); if (!n) toast('Zaznaczone gry już są w Play Next'); selected.clear(); render(); };
$('selAll').onclick = () => { curList.forEach(id => selected.add(id)); render(); };
$('selNone').onclick = () => { selected.clear(); render(); };
$('selDone').onclick = () => setSelecting(false);
$('selBtn').onclick = () => setSelecting(!selecting);


/* ---------- widok: listy ---------- */
function newListDialog(after) {
  openDlg(`<h2>Nowa lista</h2><div class="f"><label class="w">Nazwa listy<input id="nlName" type="text" maxlength="60" placeholder="np. Kooperacja, Na podróż, Krótkie na wieczór"></label></div>
    <div class="dbtn"><span></span><span><button id="nlX">Anuluj</button><button class="pri" id="nlGo">Utwórz</button></span></div>`);
  $('nlX').onclick = closeDlg;
  const go = () => { const id = newList($('nlName').value); if (!id) return; closeDlg(); after ? after(id) : (curListId = id, render()); };
  $('nlGo').onclick = go; $('nlName').onkeydown = ev => { if (ev.key === 'Enter') go(); };
}
function renderLists() {
  const all = Store.list(), ls = Store.lists();
  if (curListId && !ls.some(([id]) => id === curListId)) curListId = null;
  const members = lid => all.filter(([, g]) => (g.lists || []).includes(lid));
  if (!curListId) {
    $('listsWrap').innerHTML = `<div class="head"><h2>Listy</h2><button class="pri" id="lNew">+ Nowa lista</button></div>
      <p class="mut lead">Własne zestawy gier, np. do kooperacji, na podróż albo na krótkie wieczory. Gry dodajesz tutaj, w edycji gry albo hurtowo na półce („Zaznacz” → „Do listy…”).</p>
      ${ls.length ? `<div class="lcards">${ls.map(([lid, l]) => {
        const m = members(lid), done = m.filter(([, g]) => FINISHED.includes(g.status)).length;
        const h = Math.round(m.filter(([, g]) => !FINISHED.includes(g.status)).reduce((a, [, g]) => a + ((g.hltb || {}).main || 0), 0));
        return `<button type="button" class="lcard" data-list="${esc(lid)}">
          <span class="coll">${m.slice(0, 4).map(([, g]) => `<span class="cv">${thumb(g)}</span>`).join('') || '<span class="cv"><span class="ph">+</span></span>'}</span>
          <b>${esc(l.name)}</b><small>${m.length} ${plural(m.length).replace('grę', 'gra')}${m.length ? ' · ukończone ' + done : ''}${h ? ' · zostało ok. ' + h + ' h' : ''}</small></button>`;
      }).join('')}</div>` : '<div class="empty">Nie masz jeszcze list. Kliknij „+ Nowa lista”.</div>'}`;
    $('lNew').onclick = () => newListDialog();
    return;
  }
  const l = ls.find(([id]) => id === curListId)[1], m = members(curListId);
  m.sort((a, b) => (FINISHED.includes(a[1].status) - FINISHED.includes(b[1].status)) || (ST_RANK[b[1].status] || 0) - (ST_RANK[a[1].status] || 0) || a[1].title.localeCompare(b[1].title, 'pl'));
  const done = m.filter(([, g]) => FINISHED.includes(g.status)).length;
  const h = Math.round(m.filter(([, g]) => !FINISHED.includes(g.status)).reduce((a, [, g]) => a + ((g.hltb || {}).main || 0), 0));
  $('listsWrap').innerHTML = `<button class="ghost back" id="lBack">← Wszystkie listy</button>
    <div class="head"><h2>${esc(l.name)}</h2><button class="ghost" id="lEdit">Zmień nazwę / usuń</button></div>
    <div class="lprog"><div class="stack"><i style="width:${m.length ? done / m.length * 100 : 0}%;background:var(--s-completed)"></i></div>
      <span class="mut">${m.length} ${plural(m.length).replace('grę', 'gra')} · ukończone ${done}${h ? ' · do przejścia ok. ' + h + ' h wg HLTB' : ''}</span></div>
    <div class="ladd"><input id="lSearch" type="search" placeholder="Dodaj grę z półki – wpisz tytuł…" autocomplete="off"><div class="sug" id="lSug" hidden></div></div>
    ${m.length ? `<div class="llist">${m.map(([id, g]) => `<div class="ev" tabindex="0" data-open="${esc(id)}"><div class="cv">${thumb(g)}</div>
      <div><b>${esc(g.title)}</b><small>${esc(pfText(g))}${g.hours ? ' · ' + esc(g.hours) + ' h' : ''}${(g.hltb || {}).main ? ' · HLTB ' + esc(g.hltb.main) + ' h' : ''}</small></div>
      <span class="what">${stLabel(g.status)}</span><button type="button" class="ghost x" data-unlist="${esc(id)}" aria-label="Usuń z listy" title="Usuń z listy">✕</button></div>`).join('')}</div>`
      : '<div class="empty">Lista jest pusta – dodaj gry wyszukiwarką powyżej albo na półce („Zaznacz” → „Do listy…”).</div>'}`;
  $('lBack').onclick = () => { curListId = null; render(); };
  $('lEdit').onclick = listDialog;
  const inp = $('lSearch'), sug = $('lSug');
  inp.oninput = () => {
    const q = norm(inp.value);
    if (q.length < 2) { sug.hidden = true; return; }
    const hits = all.filter(([, g]) => !(g.lists || []).includes(curListId) && norm(g.title).includes(q)).slice(0, 8);
    sug.hidden = false;
    sug.innerHTML = hits.length ? hits.map(([id, g]) => `<button type="button" class="sg" data-addl="${esc(id)}"><span class="sgi">${cover(g)}</span><span class="sgt"><b>${esc(g.title)}</b><small>${esc(pfText(g))} · ${esc(ST[g.status] || g.status)}</small></span></button>`).join('') : '<p class="mut">Brak takiej gry na półce.</p>';
  };
}

/* ---------- dziennik ---------- */
const EV = {
  start: ['Rozpoczęto', 'playing'], completed: ['Ukończono', 'completed'], maxed: ['Wymaksowano', 'maxed'],
  retired: ['Zakończono', 'retired'], abandoned: ['Porzucono', 'abandoned'], shelved: ['Odłożono', 'shelved'], backlog: ['Do backlogu', 'backlog'],
};
function events() {
  const out = [], seen = new Set();
  const add = (d, id, g, k, src) => { if (!d || !EV[k]) return; const key = id + d + k; if (seen.has(key)) return; seen.add(key); out.push({ d, id, g, k, src }); };
  for (const [id, g] of Store.list()) {
    add(g.started, id, g, 'start', 'started');
    if (g.finished && ENDED.includes(g.status)) add(g.finished, id, g, g.status, 'finished');
    // Daty rozpoczęcia i zakończenia są nadrzędne: ostatni wpis „gram” i ostatnie zakończenie z bieżącym statusem
    // opisują to samo zdarzenie, więc nie pokazujemy ich drugi raz z inną datą.
    const log = g.log || [];
    const lastStart = g.started ? log.map(e => e.s).lastIndexOf('playing') : -1;
    const lastEnd = g.finished && ENDED.includes(g.status) ? log.map(e => e.s).lastIndexOf(g.status) : -1;
    log.forEach((e, i) => { if (i !== lastStart && i !== lastEnd) add(e.d, id, g, e.s === 'playing' ? 'start' : e.s, 'log:' + i); });
  }
  // najnowsze na górze; tego samego dnia kolejność logiczna: zakończenie nad zmianą statusu, a ta nad rozpoczęciem
  const rank = e => e.k === 'start' ? 0 : ENDED.includes(e.k) ? 2 : 1;
  return out.sort((a, b) => b.d.localeCompare(a.d) || a.g.title.localeCompare(b.g.title, 'pl') || rank(b) - rank(a));
}
/* Edycja wpisu dziennika: zmiana daty albo usunięcie. */
function editEvent(id, src, k, d) {
  const g = Store.get(id); if (!g) return;
  const [label] = EV[k] || [k];
  openDlg(`<h2>Wpis w dzienniku</h2>
    <p><b>${esc(g.title)}</b> – ${esc(label)}</p>
    <div class="f"><label>Data<input type="date" id="evD" value="${esc(d)}"></label></div>
    <p class="mut" style="font-size:13px">${src === 'started' ? 'To data rozpoczęcia gry – zmiana zmieni ją też w edycji gry.' : src === 'finished' ? 'To data zakończenia gry – zmiana zmieni ją też w edycji gry.' : 'Ten wpis powstał przy zmianie statusu. Usunięcie nie zmienia obecnego statusu gry.'}</p>
    <div class="dbtn"><span><button id="evDel">Usuń wpis</button><button class="ghost" id="evOpen">Otwórz grę</button></span>
    <span><button id="evX">Anuluj</button><button class="pri" id="evSave">Zapisz</button></span></div>`);
  const sameLog = e => (k === 'start' ? e.s === 'playing' : e.s === k) && e.d === d;
  const apply = nd => {
    const old = Store.get(id), n = { ...old, log: (old.log || []).map(e => ({ ...e })) };
    if (src === 'started') { n.started = nd; if (nd) n.log.forEach(e => { if (sameLog(e)) e.d = nd; }); }
    else if (src === 'finished') { n.finished = nd; if (nd) n.log.forEach(e => { if (sameLog(e)) e.d = nd; }); }
    else { const i = +src.split(':')[1]; if (nd) n.log[i].d = nd; else n.log.splice(i, 1); }
    if (!nd) n.log = n.log.filter(e => !sameLog(e));
    if (!n.log.length) delete n.log;
    Store.put(id, n); closeDlg();
    toast(nd ? 'Zmieniono datę wpisu' : 'Usunięto wpis z dziennika', () => Store.put(id, old));
  };
  $('evX').onclick = closeDlg;
  $('evOpen').onclick = () => gameView(id);
  $('evSave').onclick = () => { const v = $('evD').value; if (!v) { toast('Wybierz datę albo usuń wpis'); return; } apply(v); };
  $('evDel').onclick = () => apply('');
}
function yearOptions(sel, years, withAll) {
  const cur = sel.value || String(new Date().getFullYear());
  const opts = (withAll ? ['all'] : []).concat(years);
  sel.innerHTML = opts.map(v => `<option value="${v}" ${v === cur ? 'selected' : ''}>${v === 'all' ? 'Wszystkie lata' : v}</option>`).join('');
  if (!opts.includes(sel.value)) sel.value = opts.includes(cur) ? cur : opts[0];
  return sel.value;
}
function renderJournal() {
  const all = events();
  const years = [...new Set(all.map(e => e.d.slice(0, 4)).concat(String(new Date().getFullYear())))].sort().reverse();
  const yr = yearOptions($('jYear'), years, true);
  const inYear = all.filter(e => yr === 'all' || e.d.startsWith(yr));
  // akcje: rozpoczęcie, zakończenie (Completed/Maxed/Played/Retired/Abandoned), zmiana statusu (Shelved, Backlog, Not played)
  const act = e => e.k === 'start' ? 'start' : ENDED.includes(e.k) ? 'end' : 'change';
  const cnt = a => inYear.filter(e => act(e) === a).length;
  $('jTabs').innerHTML = [['start', 'Rozpoczęcie'], ['end', 'Zakończenie'], ['change', 'Zmiana statusu']].map(([a, l]) => `<button aria-pressed="${jOn.has(a)}" data-j="${a}" title="Pokaż / ukryj">${jOn.has(a) ? '✓ ' : ''}${l}<span class="n">${cnt(a)}</span></button>`).join('')
    + `<select id="jSt" aria-label="Status">${['', ...Object.keys(EV).filter(k => k !== 'start')].map(k => `<option value="${k}" ${k === jSt ? 'selected' : ''}>${k ? EV[k][0] + ' (' + ST[k] + ')' : 'Wszystkie statusy'}</option>`).join('')}</select>`;
  $('jSt').onchange = e => { jSt = e.target.value; if (jSt) { jOn.add(act({ k: jSt })); } render(); };
  const n = k => inYear.filter(e => e.k === k).length;
  $('jSum').innerHTML = `<span><b>${n('start')}</b>rozpoczętych</span><span><b>${n('completed') + n('maxed')}</b>ukończonych</span><span><b>${n('abandoned')}</b>porzuconych</span><span><b>${n('shelved')}</b>odłożonych</span>`;
  const list = inYear.filter(e => jOn.has(act(e)) && (!jSt || e.k === jSt));
  if (!list.length) { $('journal').innerHTML = `<div class="empty">${all.length ? 'Brak wpisów dla tych filtrów.' : 'Dziennik jest pusty. Wpisy pojawią się, gdy zaczniesz lub skończysz grę („Zacznij”, „Completed” albo zmiana statusu w edycji gry), albo gdy gry mają wpisane daty rozpoczęcia i zakończenia.'}</div>`; return; }
  const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
  let html = '', curM = '';
  for (const e of list) {
    const m = e.d.slice(0, 7);
    if (m !== curM) { html += (curM ? '</div>' : '') + `<div class="month"><h3>${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}</h3>`; curM = m; }
    const g = e.g, dur = e.k !== 'start' && g.started && g.started <= e.d ? days(g.started, e.d) : null;
    const [label, sc] = EV[e.k];
    html += `<div class="ev" tabindex="0" data-ev="${esc(e.id)}" data-src="${esc(e.src)}" data-k="${esc(e.k)}" data-d="${esc(e.d)}"><span class="day">${+e.d.slice(8)}</span><div class="cv">${thumb(g)}</div>
      <div><b>${esc(g.title)}</b><small>${esc(pfText(g))}${dur != null ? ' · po ' + dur + ' dniach' : ''}${g.hours && e.k !== 'start' ? ' · ' + esc(g.hours) + ' h' : ''}</small></div>
      <span class="what">${stLabel(sc, label)}</span></div>`;
  }
  $('journal').innerHTML = html + '</div>';
}

/* ---------- statystyki ---------- */
function hbars(rows, unit) {
  const mx = Math.max(1, ...rows.map(r => r[1]));
  return rows.map(([t, v, c, id]) => `<div class="hb"${id ? ` data-open="${esc(id)}" style="cursor:pointer"` : ''}><span class="t">${esc(t)}</span><span class="tr"><i style="width:${v / mx * 100}%;${c ? '--c:' + c : ''}"></i></span><span class="v">${esc(unit ? unit(v) : v)}</span></div>`).join('');
}
function renderStats() {
  const all = Store.list().filter(([, g]) => g.status !== 'wish'); // wishlista to gry, których jeszcze nie masz
  const years = [...new Set(all.flatMap(([, g]) => [g.finished, g.started]).filter(Boolean).map(d => d.slice(0, 4)).concat(String(new Date().getFullYear())))].sort().reverse();
  const yr = yearOptions($('sYear'), years, false);
  const done = all.filter(([, g]) => FINISHED.includes(g.status) && (g.finished || '').startsWith(yr));
  const started = all.filter(([, g]) => (g.started || '').startsWith(yr));
  const hours = Math.round(all.reduce((a, [, g]) => a + (Number(g.hours) || 0), 0));
  const dur = done.map(([, g]) => g.started ? days(g.started, g.finished) : null).filter(v => v != null);
  const k = [[all.length, 'gier na półce'], [all.filter(([, g]) => g.status === 'backlog').length, 'w backlogu'], [started.length, 'rozpoczętych w ' + yr], [done.length, 'ukończonych w ' + yr],
    [dur.length ? Math.round(dur.reduce((a, b) => a + b, 0) / dur.length) + ' dni' : '–', 'śr. czas ukończenia w ' + yr]];
  $('kpis').innerHTML = k.map(([v, l]) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');

  const m = Array(12).fill(0); done.forEach(([, g]) => m[+g.finished.slice(5, 7) - 1]++);
  const mx = Math.max(1, ...m);
  $('mTitle').textContent = `Ukończone w ${yr}: ${done.length}`;
  if (sMonth != null && !m[sMonth]) sMonth = null;
  $('year').classList.toggle('has-sel', sMonth != null);
  $('year').innerHTML = m.map((v, i) => `<button type="button" class="col${sMonth === i ? ' on' : ''}" data-m="${i}" ${v ? '' : 'disabled'} aria-pressed="${sMonth === i}" title="${v ? 'Pokaż gry ukończone w tym miesiącu' : ''}"><b>${v || ''}</b><div class="bar-y" style="height:${v / mx * 100}%"></div><span>${MON[i]}</span></button>`).join('');
  const MONTHS_FULL = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
  const shown = done.filter(([, g]) => sMonth == null || +g.finished.slice(5, 7) - 1 === sMonth).sort((a, b) => b[1].finished.localeCompare(a[1].finished));
  $('doneList').innerHTML = !done.length ? '' : `<div class="dl-head"><b>${sMonth == null ? 'Wszystkie ukończone w ' + yr : 'Ukończone w ' + MONTHS_FULL[sMonth] + ' ' + yr} (${shown.length})</b>${sMonth != null ? '<button type="button" class="ghost" id="dlAll">Pokaż cały rok</button>' : '<span class="mut">Kliknij słupek, żeby zobaczyć jeden miesiąc</span>'}</div>`
    + shown.map(([id, g]) => `<div class="ev" tabindex="0" data-open="${esc(id)}"><span class="day">${+g.finished.slice(8)}<small>${MON[+g.finished.slice(5, 7) - 1]}</small></span><div class="cv">${thumb(g)}</div>
      <div><b>${esc(g.title)}</b><small>${esc(pfText(g))}${g.started ? ' · po ' + days(g.started, g.finished) + ' dniach' : ''}${g.hours ? ' · ' + esc(g.hours) + ' h' : ''}</small></div>
      <span class="what">${stLabel(g.status)}</span></div>`).join('');

  const sc = Object.keys(ST).map(s => [s, all.filter(([, g]) => g.status === s).length]).filter(x => x[1]);
  const vis = sc.filter(([s]) => !stHidden.has(s)), tot = Math.max(1, vis.reduce((a, [, n]) => a + n, 0));
  $('stStack').innerHTML = `<div class="stack">${vis.map(([s, n]) => `<i style="width:${n / tot * 100}%;background:var(--s-${s})" title="${ST[s]}: ${n} (${Math.round(n / tot * 100)}%)"></i>`).join('')}</div>
    <div class="legend">${sc.map(([s, n]) => `<button type="button" class="lg" data-sth="${s}" aria-pressed="${!stHidden.has(s)}" title="Pokaż / ukryj">${stLabel(s, ST[s] + ' ' + n + (stHidden.has(s) ? '' : ' · ' + Math.round(n / tot * 100) + '%'))}</button>`).join('')}</div>
    ${stHidden.size ? `<p class="mut" style="font-size:12px;margin:8px 0 0">Ukryte statusy nie liczą się do procentów. <button type="button" class="linkb" data-sth="__all">Pokaż wszystkie</button></p>` : '<p class="mut" style="font-size:12px;margin:8px 0 0">Kliknij status, żeby go ukryć.</p>'}`;

  // moje oceny (1–10)
  const rated = all.filter(([, g]) => Number(g.rating) > 0);
  if (!rated.length) $('stRate').innerHTML = '<p class="mut">Nie oceniłeś jeszcze żadnej gry. Ocenę 1–10 wpiszesz w edycji gry (pole „Ocena”).</p>';
  else {
    const avg = rated.reduce((a, [, g]) => a + Number(g.rating), 0) / rated.length;
    const dist = Array(10).fill(0); rated.forEach(([, g]) => dist[Math.min(10, Math.max(1, Math.round(g.rating))) - 1]++);
    const dmx = Math.max(1, ...dist);
    const withMc = rated.filter(([, g]) => (g.scores || {}).meta);
    const diff = withMc.length ? withMc.reduce((a, [, g]) => a + (g.rating * 10 - g.scores.meta), 0) / withMc.length : null;
    const top = rated.slice().sort((a, b) => b[1].rating - a[1].rating || a[1].title.localeCompare(b[1].title, 'pl')).slice(0, 5);
    const yrR = rated.filter(([, g]) => (g.finished || '').startsWith(yr));
    $('stRate').innerHTML = `<div class="rgrid"><div>
        <div class="big-num">${avg.toFixed(1).replace('.', ',')}<span class="mut" style="font-size:16px;font-weight:600"> / 10</span></div>
        <p class="mut" style="font-size:13px;margin:4px 0 0">średnia z ${rated.length} ${plural(rated.length)}${yrR.length ? ` · ukończone w ${yr}: ${(yrR.reduce((a, [, g]) => a + Number(g.rating), 0) / yrR.length).toFixed(1).replace('.', ',')}` : ''}</p>
        ${diff != null ? `<p class="mut" style="font-size:13px;margin:4px 0 0">Względem Metascore (${withMc.length} gier): oceniasz średnio o ${Math.abs(diff).toFixed(0)} pkt ${diff >= 0 ? 'wyżej' : 'niżej'} niż krytycy</p>` : ''}
        <p style="font-size:13px;margin:12px 0 0;font-weight:600">Najwyżej ocenione</p>
        <ul class="short">${top.map(([id, g]) => `<li data-open="${esc(id)}"><span>${esc(g.title)}</span><span>${esc(g.rating)} / 10</span></li>`).join('')}</ul></div>
      <div class="rdist">${dist.map((v, i) => `<div class="col"><b>${v || ''}</b><div class="bar-y" style="height:${v / dmx * 100}%;background:var(--s-maxed)"></div><span>${i + 1}</span></div>`).join('')}</div></div>`;
  }

  const byPf = {}; all.forEach(([, g]) => platsOf(g).forEach(p => byPf[p] = (byPf[p] || 0) + 1));
  $('stPf').innerHTML = hbars(Object.entries(byPf).sort((a, b) => b[1] - a[1]).map(([p, n]) => [p, n, col(p)]));
  const bySt = {}; all.forEach(([, g]) => (storesOf(g).length ? storesOf(g) : ['bez sklepu']).forEach(s => bySt[s] = (bySt[s] || 0) + 1));
  $('stStore').innerHTML = hbars(Object.entries(bySt).sort((a, b) => b[1] - a[1]).map(([s, n]) => [s, n]));

  const byG = {}; all.forEach(([, g]) => ((g.rawg || {}).genres || []).forEach(x => byG[x] = (byG[x] || 0) + 1));
  const gs = Object.entries(byG).sort((a, b) => b[1] - a[1]).slice(0, 10);
  $('stGenre').innerHTML = gs.length ? hbars(gs) + '<p class="mut" style="font-size:12px;margin:10px 0 0">Gatunki: <a href="https://rawg.io" target="_blank" rel="noopener">RAWG</a></p>' : '<p class="mut">Brak danych o gatunkach – pobierz oceny z RAWG (Import → Oceny z RAWG).</p>';
  const top = all.filter(([, g]) => g.hours).sort((a, b) => b[1].hours - a[1].hours).slice(0, 10);
  $('stTop').innerHTML = top.length ? hbars(top.map(([id, g]) => [g.title, g.hours, col(g.platform), id]), v => v + ' h') + `<p class="mut" style="font-size:13px;margin:10px 0 0">Łącznie na półce: ${hours} h</p>` : '<p class="mut">Brak danych o czasie gry – zaimportuj Steam, GG.deals albo Exophase.</p>';

  const bl = all.filter(([, g]) => g.status === 'backlog'), withH = bl.filter(([, g]) => (g.hltb || {}).main);
  const sum = Math.round(withH.reduce((a, [, g]) => a + g.hltb.main, 0));
  const shortest = withH.slice().sort((a, b) => a[1].hltb.main - b[1].hltb.main).slice(0, 6);
  $('stBacklog').innerHTML = withH.length ? `<div class="big-num">${sum} h</div>
    <p class="mut" style="font-size:13px;margin:4px 0 0">główny wątek ${withH.length} z ${bl.length} gier w backlogu (tyle ma dane HLTB) – to ok. ${Math.round(sum / 2)} wieczorów po 2 godziny</p>
    <p style="font-size:13px;margin:12px 0 0;font-weight:600">Najkrótsze w backlogu</p>
    <ul class="short">${shortest.map(([id, g]) => `<li data-open="${esc(id)}"><span>${esc(g.title)}</span><span>${esc(g.hltb.main)} h</span></li>`).join('')}</ul>`
    : '<p class="mut">Brak danych HowLongToBeat – uruchom pełny eksport z GG.deals.</p>';
}

/* ---------- okna ---------- */
const openDlg = (html, cls = '') => { const o = $('dlg'), n = o.cloneNode(false); n.className = 'dlg' + (cls ? ' ' + cls : ''); o.replaceWith(n); n.innerHTML = html; $('ov').classList.add('on'); const coarse = matchMedia('(pointer:coarse)').matches; const f = $('dlg').querySelector(coarse ? 'button' : 'input,select,button'); if (f) f.focus({ preventScroll: true }); };
const closeDlg = () => $('ov').classList.remove('on');
$('ov').addEventListener('click', e => { if (e.target === $('ov')) closeDlg(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDlg(); });

function details(g) {
  const sc = g.scores || {}, h = g.hltb || {}, rows = [];
  if (sc.meta || sc.metaUser) rows.push(['Metacritic', [sc.meta && 'krytycy ' + sc.meta, sc.metaUser && 'gracze ' + sc.metaUser].filter(Boolean).join(', ')]);
  if (sc.oc) rows.push(['OpenCritic', sc.oc]);
  if (sc.steam) rows.push(['Steam', sc.steam]);
  if (h.main || h.extra || h.comp) rows.push(['HowLongToBeat', [h.main && 'główny ' + h.main + ' h', h.extra && '+dodatki ' + h.extra + ' h', h.comp && '100% ' + h.comp + ' h'].filter(Boolean).join(', ')]);
  const PTL = { steam: 'Steam', gog: 'GOG', epic: 'Epic', xbox: 'Xbox', nintendo: 'Switch' };
  const ptE = Object.entries(g.pt || {}).filter(([, v]) => v);
  if (ptE.length) rows.push(['Czas gry wg źródeł', ptE.map(([k, v]) => (PTL[k] || k) + ' ' + v + ' h').join(', ') + (g.hoursManual ? ' (na półce: wpisane ręcznie)' : '')]);
  if (g.lastPlayed) rows.push(['Ostatnio grane', fmt(g.lastPlayed)]);
  const achs = [g.achSteam && g.achSteam[1] ? `Steam ${g.achSteam[0]} / ${g.achSteam[1]}${g.achSteam[0] === g.achSteam[1] ? ' 🏆' : ''}` : '', g.achXbox && g.achXbox[1] ? `Xbox ${g.achXbox[0]} / ${g.achXbox[1]} (${g.achXbox[2]}/${g.achXbox[3]} G)` : '', g.achGog ? (g.achGog[0] === 'pct' ? `GOG ${Math.round(g.achGog[1])}%` : g.achGog[1] ? `GOG ${g.achGog[0]} / ${g.achGog[1]}` : '') : '', g.achievements ? `${g.achSteam && g.achSteam[1] ? 'Exophase ' : ''}${g.achievements[0]} / ${g.achievements[1]}` : ''].filter(Boolean);
  if (achs.length) rows.push(['Osiągnięcia', achs.join(' · ')]);
  if (g.ggTags && g.ggTags.length) rows.push(['Tagi GG.deals', g.ggTags.join(', ')]);
  const rw = g.rawg || {};
  if (rw.rating) rows.push(['RAWG', 'gracze ' + rw.rating + ' / 5' + (rw.ratings ? ' (' + rw.ratings + ' ocen)' : '')]);
  if (rw.genres && rw.genres.length) rows.push(['Gatunki', rw.genres.join(', ')]);
  const pz = priceOf(g);
  if (pz && pz.cur != null) rows.push(['Cena (GG.deals)', { html: `${pz.atLow ? '🔥 ' : ''}<b>${esc(zl(pz.cur))}</b> · sklepy ${esc(zl(pz.r) || '–')} · keyshopy ${esc(zl(pz.k) || '–')} · najniżej ${esc(zl(pz.low) || '–')} ${pz.url && /^https:\/\/gg\.deals\//.test(pz.url) ? `· <a href="${esc(pz.url)}" target="_blank" rel="noopener">GG.deals</a>` : ''}` }]);
  else if (g.status === 'wish') rows.push(['Cena (GG.deals)', { html: (g.price && g.price.none ? 'GG.deals nie zna tej gry pod tym Steam App ID' : g.steamAppId ? 'jeszcze nie pobrana – Ustawienia → Odśwież ceny' : 'nie znalazłem gry na Steamie – wpisz Steam App ID w zakładce Kolekcja') + ` · <a href="https://gg.deals/search/?title=${encodeURIComponent(g.title)}" target="_blank" rel="noopener">szukaj na GG.deals</a>` }]);
  if (rw.tags && rw.tags.length) rows.push(['Tagi', { html: `<span class="tagl">${rw.tags.map(t => `<button type="button" class="why" data-ftag="${esc(t)}" title="Pokaż gry z tym tagiem">${esc(pretty(t))}</button>`).join('')}</span>` }]);
  if (rw.released) rows.push(['Premiera', fmt(rw.released)]);
  const ggUrl = g.ggSlug ? `https://gg.deals/game/${encodeURIComponent(g.ggSlug)}/` : `https://gg.deals/search/?title=${encodeURIComponent(ggClean(g.title))}`;
  const refresh = `<p class="mut" style="font-size:12.5px;margin:10px 0 0"><a href="${ggUrl}" target="_blank" rel="noopener" class="chip" style="text-decoration:none">Odśwież z GG.deals ↗</a> – otworzy stronę gry na GG.deals; kliknij tam zakładkę „Półka gier – eksport”, a HLTB i oceny wrócą tutaj.</p>`;
  if (!rows.length) return `<div class="w info"><b>Informacje</b>${refresh}</div>`;
  const link = (g.ggSlug ? ` <a href="https://gg.deals/game/${encodeURIComponent(g.ggSlug)}/" target="_blank" rel="noopener">GG.deals ↗</a>` : '')
    + (rw.slug ? ` <a href="https://rawg.io/games/${encodeURIComponent(rw.slug)}" target="_blank" rel="noopener">RAWG ↗</a>` : '');
  return `<div class="w info"><b>Informacje</b>${link}<dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v && v.html ? v.html : esc(v)}</dd>`).join('')}</dl>${refresh}</div>`;
}


/* ---------- podpowiedzi z RAWG w formularzu gry ---------- */
const RAWG_PF = p => {
  const names = (p || []).map(x => (x.platform || {}).name || '');
  if (names.some(n => /^PC$/i.test(n))) return 'PC';
  if (names.some(n => /Switch/i.test(n))) return 'Nintendo Switch 2';
  if (names.some(n => /Xbox/i.test(n))) return 'Xbox Series X';
  return null;
};
function setupRawgSuggest(F, g, isNew, extra) {
  const key = Store.steam.rawgKey, inp = F.elements.title, box = $('sug'), hint = $('rwHint');
  if (!key) { hint.innerHTML = 'Dodaj klucz RAWG (Import → Oceny z RAWG), a aplikacja podpowie grę i uzupełni dane.'; if ($('rwMatch')) $('rwMatch').hidden = true; return; }
  hint.textContent = isNew ? 'Zacznij pisać – podpowiem grę z RAWG i uzupełnię okładkę, oceny i gatunki.' : (g.rawg && g.rawg.id ? 'Dane z RAWG: dopasowane.' : '');
  let timer = null, seq = 0, armed = isNew;
  const search = async q => {
    const my = ++seq;
    if (q.trim().length < 3) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = '<p class="mut">Szukam…</p>';
    try {
      const r = await fetch(`https://api.rawg.io/api/games?key=${encodeURIComponent(key)}&search=${encodeURIComponent(q)}&page_size=6`);
      if (!r.ok) throw new Error(r.status === 401 ? 'zły klucz API' : 'błąd ' + r.status);
      const j = await r.json(); if (my !== seq) return;
      const res = j.results || [];
      box.innerHTML = res.length ? res.map((m, i) => `<button type="button" class="sg" data-i="${i}">
          <span class="sgi">${m.background_image && /^https:\/\/media\.rawg\.io\//.test(m.background_image) ? `<img alt="" loading="lazy" src="${esc(m.background_image.replace('/media/', '/media/crop/600/400/'))}">` : ''}</span>
          <span class="sgt"><b>${esc(m.name)}</b><small>${esc((m.released || '').slice(0, 4))}${(m.platforms || []).length ? ' · ' + esc((m.platforms || []).map(x => (x.platform || {}).name).filter(Boolean).slice(0, 4).join(', ')) : ''}${m.metacritic ? ' · MC ' + esc(m.metacritic) : ''}</small></span></button>`).join('')
        + '<button type="button" class="sg none" data-i="-1"><span class="sgt"><small>Żadna z tych – zostaw mój tytuł</small></span></button>'
        : '<p class="mut">Nic nie znaleziono w RAWG – możesz zapisać grę z własnym tytułem.</p>';
      box._res = res;
    } catch (e) { if (my === seq) box.innerHTML = `<p class="mut">Nie udało się zapytać RAWG (${esc(e.message)}).</p>`; }
  };
  inp.addEventListener('input', () => { if (!armed) return; clearTimeout(timer); timer = setTimeout(() => search(inp.value), 400); });
  if ($('rwMatch')) $('rwMatch').onclick = () => { armed = true; search(inp.value); };
  box.addEventListener('click', async e => {
    const b = e.target.closest('.sg'); if (!b) return;
    const i = +b.dataset.i; box.hidden = true; armed = false;
    if (i < 0) { hint.textContent = 'Zostawiam Twój tytuł bez danych z RAWG.'; return; }
    const m = box._res[i];
    inp.value = m.name;
    const data = { rawg: { id: m.id, slug: m.slug, metacritic: m.metacritic || null, rating: m.rating || null, ratings: m.ratings_count || 0,
      genres: (m.genres || []).map(x => x.name), tags: tagsOf(m), released: m.released || '', ts: Date.now() } };
    if (m.background_image && /^https:\/\/media\.rawg\.io\//.test(m.background_image) && !g.steamAppId && !g.cover) data.cover = m.background_image.replace('/media/', '/media/crop/600/400/');
    extra.data = data;
    extra.scores = m.metacritic && !(g.scores || {}).meta ? { meta: m.metacritic } : null;
    if (isNew) { const pf = RAWG_PF(m.platforms); if (pf && F.elements.platform.value === 'PC' && pf !== 'PC') F.elements.platform.value = pf; }
    hint.textContent = `Wybrano: ${m.name}${m.released ? ' (' + m.released.slice(0, 4) + ')' : ''}${m.metacritic ? ' · MC ' + m.metacritic : ''}${data.rawg.genres.length ? ' · ' + data.rawg.genres.slice(0, 3).join(', ') : ''}. Dane zapiszą się po kliknięciu „Zapisz”.`;
    // identyfikator Steam (okładka i późniejsze dopasowanie importu ze Steama)
    if (!g.steamAppId) {
      try {
        const r = await fetch(`https://api.rawg.io/api/games/${m.id}/stores?key=${encodeURIComponent(key)}`);
        const j = r.ok ? await r.json() : {};
        const st = (j.results || []).find(x => x.store_id === 1 && /\/app\/(\d+)/.test(x.url || ''));
        if (st) { data.steamAppId = Number(st.url.match(/\/app\/(\d+)/)[1]); delete data.cover; }
      } catch (_) { }
    }
  });
}

/* ---------- podgląd gry (bez edycji) ---------- */
function gameView(id) {
  const g = Store.get(id); if (!g) return;
  const c = criticOf(g), h = g.hltb || {};
  const lists = Store.lists().filter(([lid]) => (g.lists || []).includes(lid)).map(([, l]) => l.name);
  const facts = [
    g.hours ? ['Czas gry', g.hours + ' h'] : null, h.main ? ['HLTB', h.main + ' h'] : null,
    c.l ? ['Krytycy', c.l] : null, g.rating ? ['Twoja ocena', '★ ' + g.rating] : null,
    g.started ? ['Rozpoczęta', fmt(g.started)] : null, g.finished ? ['Zakończona', fmt(g.finished)] : null,
    g.added ? ['Dodana', fmt(g.added)] : null, g.format ? ['Format', g.format] : null,
    (g.stores || []).length ? ['Sklepy', g.stores.join(', ')] : null, lists.length ? ['Listy', lists.join(', ')] : null,
  ].filter(Boolean);
  const opt = Object.entries(ST).map(([k, l]) => `<option value="${esc(k)}" ${k === g.status ? 'selected' : ''}>${esc(l)}</option>`).join('');
  openDlg(`<div class="gv">
    ${cover(g) ? `<div class="gvc">${cover(g)}</div>` : ''}
    <div class="gvh"><h2>${g.priority ? '<span class="star">★</span> ' : ''}${esc(g.title)}</h2>
      <div class="sub">${stLabel(g.status)}<span>${esc(pfText(g))}</span>${g.next ? `<span>▶ Play Next #${g.next}</span>` : ''}</div></div>
    <div class="gvq">
      <label class="gvs">Status<select id="gvSt">${opt}</select></label>
      <button type="button" id="gvPri" aria-pressed="${!!g.priority}">${g.priority ? '★ Priorytet' : '☆ Priorytet'}</button>
      ${g.next ? '' : '<button type="button" id="gvNext">+ Play Next</button>'}
      <button type="button" id="gvToday">${g.lastPlayed === today() ? '✓ Grane dziś' : 'Zagrane dziś'}</button>
    </div>
    ${facts.length ? `<dl class="gvf">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    ${g.notes ? `<div class="gvn"><b>Notatki</b><p>${esc(g.notes).replace(/\n/g, '<br>')}</p></div>` : ''}
    <div class="gvd">${details(g) || ''}</div>
  </div>
  <div class="dbtn gv-foot"><span><button type="button" class="ghost" id="gvSim">Podobne gry</button><button type="button" class="ghost" id="gvMerge">Połącz z…</button></span>
    <span><button type="button" id="gvX">Zamknij</button><button type="button" class="pri" id="gvEdit">✎ Edytuj</button></span></div>`, 'gvd');
  const upd = (patch, msg) => { const old = Store.get(id); saveGame(id, { ...old, ...patch }, old, msg); gameView(id); };
  $('gvSt').onchange = e => {
    const s = e.target.value, old = Store.get(id), n = { ...old, status: s };
    if (s === 'playing' && !n.started) n.started = today();
    if (ENDED.includes(s) && !n.finished) n.finished = today();
    saveGame(id, n, old); gameView(id);
  };
  $('gvPri').onclick = () => { const old = Store.get(id); Store.put(id, { ...old, priority: !old.priority }); toast(`„${old.title}”: ${old.priority ? 'bez priorytetu' : '★ priorytet'}`, () => Store.put(id, old)); gameView(id); };
  if ($('gvNext')) $('gvNext').onclick = () => { addNext([id]); gameView(id); };
  $('gvToday').onclick = () => { const old = Store.get(id); if (old.lastPlayed === today()) return; Store.put(id, { ...old, lastPlayed: today() }); toast(`„${old.title}”: zagrane dziś`, () => Store.put(id, old)); gameView(id); };
  $('gvSim').onclick = () => similarDlg(id);
  $('gvMerge').onclick = () => mergePick(id);
  $('gvX').onclick = closeDlg; $('gvEdit').onclick = () => gameForm(id);
}
function gameForm(id) {
  const g = id ? Store.get(id) : { platform: 'PC', status: 'backlog', format: 'Cyfrowa' };
  const opt = (arr, v) => arr.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  openDlg(`<form id="gf" class="gform"><div class="gf-head"><h2>${id ? 'Edytuj grę' : 'Dodaj grę'}</h2><div class="f">
    <div class="w ttl"><label>Tytuł<input name="title" required maxlength="140" autocomplete="off" value="${esc(g.title)}"></label>
      <div class="ttl-row"><span id="rwHint" class="mut"></span>${id ? '<span class="ttl-b"><button type="button" class="ghost" id="simBtn" title="Podobne gry z kolekcji i warte kupienia">Podobne gry</button><button type="button" class="ghost" id="rwMatch">Dopasuj w RAWG</button><button type="button" class="ghost" id="mergeBtn" title="Połącz z innym rekordem tej samej gry">Połącz z…</button></span>' : ''}</div>
      <div class="sug" id="sug" hidden></div></div></div>
    <div class="gtabs" role="tablist"><button type="button" role="tab" data-gt="0" aria-selected="true">Podstawowe</button><button type="button" role="tab" data-gt="1" aria-selected="false">Kolekcja<span class="n" id="gtN1"></span></button><button type="button" role="tab" data-gt="2" aria-selected="false">Notatki i dane</button></div></div>
    <div class="gf-body"><div class="f gp" data-gp="0">
    <label>Platforma<select name="platform">${opt(Object.keys(PF).map(k => [k, k]), g.platform)}</select></label>
    <label>Status<select name="status">${opt(Object.entries(ST).map(([k, l]) => [k, l + ' – ' + ST_HINT[k]]), g.status)}</select></label>
    <label>Format<select name="format">${opt(FORMATS.map(k => [k, k]), g.format)}</select></label>
    <label>Ocena (1–10)<input name="rating" type="number" min="1" max="10" step="1" inputmode="numeric" value="${esc(g.rating)}"></label>
    <label>Rozpoczęta<input name="started" type="date" value="${esc(g.started)}"></label>
    <label>Zakończona<input name="finished" type="date" value="${esc(g.finished)}"></label>
    <label>Godziny gry<input name="hours" type="number" min="0" step="0.1" inputmode="decimal" value="${esc(g.hours)}"></label>
    <label class="ck"><input name="priority" type="checkbox" ${g.priority ? 'checked' : ''}> Priorytet w backlogu</label>
    <label class="ck"><input id="fNext" type="checkbox" ${g.next ? 'checked' : ''}> W kolejce Play Next${g.next ? ' (#' + g.next + ')' : ''}</label>
    </div><div class="f gp" data-gp="1" hidden>
    <div class="w"><span class="lab">Także na platformach</span><div class="stores" id="fPlats"></div></div>
    ${id ? (() => { const sib = siblings(id, g); return sib.length ? `<div class="w info"><b>Ta sama gra w innych rekordach</b><ul class="short">${sib.map(([sid, o]) => `<li><span>${sibLine(o)}</span><button type="button" class="ghost" data-merge="${esc(sid)}">Połącz z tym rekordem</button></li>`).join('')}</ul></div>` : ''; })() : ''}
    <div class="w"><span class="lab">Listy</span><div class="stores" id="fLists"></div>
      <div class="addst"><input id="fListNew" type="text" placeholder="Nowa lista, np. Kooperacja" maxlength="60" autocomplete="off"><button type="button" id="fListAdd">Dodaj</button></div></div>
    <div class="w"><span class="lab">Sklepy</span><div class="stores" id="fStores"></div>
      <div class="addst"><input id="fStoreNew" type="text" placeholder="Inny sklep, np. Humble" maxlength="40" autocomplete="off"><button type="button" id="fStoreAdd">Dodaj</button></div></div>
    <label class="w">Steam App ID <span class="mut" style="font-weight:400">– potrzebny do cen z GG.deals; wklej numer albo link ze sklepu Steam</span><input name="steamAppIdIn" type="text" inputmode="url" autocomplete="off" placeholder="np. 1145360 albo https://store.steampowered.com/app/1145360/" value="${esc(g.steamAppId || '')}"></label>
    </div><div class="f gp" data-gp="2" hidden>
    <label class="w">Notatki<textarea name="notes" rows="6" maxlength="2000">${esc(g.notes)}</textarea></label>
    ${details(g) || '<p class="w mut" style="font-size:13px">Brak danych z importów – użyj „Dopasuj w RAWG” albo odśwież grę z GG.deals.</p>'}
  </div></div><div class="dbtn gf-foot"><button type="button" id="delBtn" style="visibility:${id ? 'visible' : 'hidden'}">Usuń</button>
  <span><span class="kbd mut">Ctrl+Enter</span><button type="button" id="cancel">Anuluj</button><button class="pri" type="submit">Zapisz</button></span></div></form>`, 'gfd');
  const F = $('gf');
  if ($('mergeBtn')) $('mergeBtn').onclick = () => mergePick(id);
  if ($('simBtn')) $('simBtn').onclick = () => {
    const dirty = [...F.elements].some(el => el.name && ((el.type === 'checkbox' || el.type === 'radio') ? el.checked !== el.defaultChecked : el.value !== el.defaultValue && !(el.tagName === 'SELECT')) );
    if (dirty && !confirm('Masz niezapisane zmiany w tej grze. Przejść do podobnych gier bez zapisywania?')) return;
    similarDlg(id);
  };
  // zakładki formularza: wszystkie pola zostają w formularzu, ukrywamy tylko panele
  const gTab = i => { F.querySelectorAll('[data-gt]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.gt == i))); F.querySelectorAll('[data-gp]').forEach(p => p.hidden = p.dataset.gp != i); F.querySelector('.gf-body').scrollTop = 0; };
  F.querySelector('.gtabs').onclick = e => { const b = e.target.closest('[data-gt]'); if (b) gTab(b.dataset.gt); };
  F.addEventListener('invalid', e => { const p = e.target.closest('[data-gp]'); if (p && p.hidden) gTab(p.dataset.gp); }, true);
  F.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); F.requestSubmit(); } });
  const extra = {};
  setupRawgSuggest(F, g, !id, extra);
  const plats = new Set(platsOf(g).slice(1));
  const drawPlats = () => { const main = F.elements.platform.value; $('fPlats').innerHTML = Object.keys(PF).filter(p => p !== main).map(p => `<button type="button" class="stc" aria-pressed="${plats.has(p)}" data-pl="${esc(p)}">${esc(PF_SHORT[p] || p)}</button>`).join(''); };
  drawPlats();
  F.elements.platform.addEventListener('change', () => { plats.delete(F.elements.platform.value); drawPlats(); });
  $('fPlats').onclick = e => { const b = e.target.closest('[data-pl]'); if (!b) return; const p = b.dataset.pl; plats.has(p) ? plats.delete(p) : plats.add(p); drawPlats(); };
  F.querySelectorAll('[data-merge]').forEach(b => b.onclick = () => { mergeInto(id, [b.dataset.merge]); gameForm(id); });
  const lsel = new Set(g.lists || []);
  const drawLists = () => { $('fLists').innerHTML = Store.lists().map(([lid, l]) => `<button type="button" class="stc" aria-pressed="${lsel.has(lid)}" data-li="${esc(lid)}">${esc(l.name)}</button>`).join('') || '<span class="mut" style="font-size:13px">Nie masz jeszcze list – wpisz nazwę poniżej.</span>'; };
  drawLists();
  $('fLists').onclick = e => { const b = e.target.closest('[data-li]'); if (!b) return; const x = b.dataset.li; lsel.has(x) ? lsel.delete(x) : lsel.add(x); drawLists(); };
  const addL = () => { const id2 = newList($('fListNew').value); if (!id2) return; lsel.add(id2); $('fListNew').value = ''; drawLists(); };
  $('fListAdd').onclick = addL;
  $('fListNew').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addL(); } };
  const pick = new Set(storesOf(g));
  const known = [...new Set([...STORES, ...Store.list().flatMap(([, x]) => storesOf(x)), ...pick])];
  const drawStores = () => {
    $('fStores').innerHTML = known.map(s => `<button type="button" class="stc" aria-pressed="${pick.has(s)}" data-st="${esc(s)}">${esc(s)}</button>`).join('');
  };
  drawStores();
  $('fStores').onclick = e => { const b = e.target.closest('[data-st]'); if (!b) return; const s = b.dataset.st; pick.has(s) ? pick.delete(s) : pick.add(s); drawStores(); };
  const addStore = () => { const v = $('fStoreNew').value.trim(); if (!v) return; if (!known.includes(v)) known.push(v); pick.add(v); $('fStoreNew').value = ''; drawStores(); };
  $('fStoreAdd').onclick = addStore;
  $('fStoreNew').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addStore(); } };
  const n1 = () => { const k = plats.size + lsel.size + pick.size; $('gtN1').textContent = k ? ' ' + k : ''; };
  n1(); F.querySelector('[data-gp="1"]').addEventListener('click', () => setTimeout(n1)); F.querySelector('[data-gp="1"]').addEventListener('keyup', () => setTimeout(n1));
  $('cancel').onclick = closeDlg;
  $('delBtn').onclick = () => { const old = Store.get(id); Store.remove(id, true); lastDel = [id, old]; closeDlg(); toast('Usunięto „' + old.title + '”', true); };
  F.onsubmit = e => {
    e.preventDefault();
    const old = id ? Store.get(id) : null;
    const n = id ? { ...old } : { added: today() };
    for (const el of F.elements) {
      if (!el.name) continue;
      n[el.name] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? null : Number(el.value)) : el.value.trim();
    }
    if (!n.title) return;
    { const v = n.steamAppIdIn || '', m = v.match(/\/app\/(\d+)/) || v.match(/^(\d{1,9})$/); delete n.steamAppIdIn; if (m) { if (String(m[1]) !== String((old || {}).steamAppId || '')) { n.steamAppId = Number(m[1]); delete n.price; } } else if (!v) delete n.steamAppId; }
    Object.assign(n, extra.data || {});
    if (extra.scores) n.scores = { ...(n.scores || {}), ...extra.scores };
    n.stores = [...pick];
    n.lists = [...lsel].filter(x => Store.lists().some(([lid]) => lid === x));
    if (!n.lists.length) delete n.lists;
    n.platforms = [n.platform, ...[...plats].filter(p => p !== n.platform)];
    if (n.platforms.length < 2) delete n.platforms;
    if (old && n.hours !== old.hours) n.hoursManual = n.hours != null;
    if (!old && n.hours != null) n.hoursManual = true;
    // daty uzupełniamy tylko przy zmianie statusu (albo dla nowej gry) – edycja oceny czy notatki nie tworzy wpisów w dzienniku
    const stChanged = !old || old.status !== n.status;
    if (stChanged && (n.status === 'playing' || n.status === 'ongoing') && !n.started) n.started = today();
    const wantQ = $('fNext').checked && n.status !== 'playing' && n.status !== 'ongoing' && !ENDED.includes(n.status);
    const gid = id || Store.newId();
    if (stChanged && ENDED.includes(n.status) && !n.finished) n.finished = today();
    if (!ENDED.includes(n.status) && n.status !== 'playing' && n.finished && old && old.status !== n.status) n.finished = '';
    const hadQ = !!(old && old.next);
    if (!wantQ) delete n.next;
    saveGame(gid, n, old); closeDlg();
    if (old && old.status !== n.status && (n.status === 'playing' || ENDED.includes(n.status))) setTimeout(() => offerMerge(gid), 50);
    if (wantQ && !hadQ) addNext([gid]);
    else if (!wantQ && hadQ) { const q = queue().map(([x]) => x); if (q.length) renumber(q); }
  };
}

/* ---------- ustawienia ---------- */
function ignoredDlg() {
  const L = Store.ignored().sort((a, b) => a[1].title.localeCompare(b[1].title, 'pl'));
  openDlg(`<h2>Usunięte gry: ${L.length}</h2>
    <p class="mut" style="font-size:14px">Te gry nie są dodawane przy imporcie. „Pozwól zaimportować” sprawi, że następny import znów je zaproponuje.</p>
    ${L.length ? `<ul class="short">${L.map(([id, g]) => `<li><span>${esc(g.title)} <span class="mut">· ${esc(g.platform || '')}</span></span><button type="button" class="ghost" data-un="${esc(id)}">Pozwól zaimportować</button></li>`).join('')}</ul>` : '<p>Brak.</p>'}
    <div class="dbtn"><button id="igBack">Wróć do ustawień</button><button class="pri" id="igX">Gotowe</button></div>`);
  $('dlg').querySelectorAll('[data-un]').forEach(b => b.onclick = () => { Store.unignore([b.dataset.un]); ignoredDlg(); });
  $('igBack').onclick = settings; $('igX').onclick = closeDlg;
}
function settings() {
  const S = Store.settings, sm = Store.steam;
  const g = S.googleOn
    ? `<p>Połączono${S.googleEmail ? ' jako <b>' + esc(S.googleEmail) + '</b>' : ''}. Dane są w ukrytym folderze aplikacji na Twoim Dysku Google.</p>
       <div class="acts"><button id="sNow">Synchronizuj teraz</button><button id="sOut">Rozłącz</button></div>`
    : `<p>Synchronizacja przez ukryty folder aplikacji na Twoim Dysku Google, jak w Zadaniach.</p>
       <div class="f"><label class="w">OAuth Client ID<input id="sCid" type="text" value="${esc(S.clientId)}"></label></div>
       <div class="acts" style="margin-top:10px"><button class="pri" id="sIn">Połącz z Google</button></div>`;
  openDlg(`<div class="sethead"><img src="icons/logo-96.png" alt="" width="48" height="48"><h2>Ustawienia</h2></div>
    <h3>Wygląd</h3>
    <div class="acts" role="group" aria-label="Motyw">${[['dark', 'Ciemny'], ['light', 'Jasny'], ['auto', 'Jak w systemie']].map(([k, l]) => `<button type="button" data-theme-set="${k}" aria-pressed="${(S.theme || 'dark') === k}">${l}</button>`).join('')}</div>
    <h3>Konto Google</h3>${g}
    <h3>Steam</h3>
    <p class="mut">Adres Twojego Workera Cloudflare i token aplikacji (instrukcja w README). Zapisują się na Dysku, więc wpisujesz je raz.</p>
    <div class="f"><label class="w">Adres Workera<input id="wUrl" type="url" placeholder="https://polka-steam.TWOJA-NAZWA.workers.dev" value="${esc(sm.workerUrl)}"></label>
    <label class="w">Token aplikacji (APP_TOKEN)<input id="wTok" type="password" autocomplete="off" value="${esc(sm.token)}"></label></div>
    <h3>GG.deals i Exophase</h3>
    <p class="mut">Przeciągnij ten przycisk na pasek zakładek przeglądarki: <a class="chip" id="ggBm2" href="#">Półka gier – eksport</a>. Potem otwórz swoją kolekcję na gg.deals albo profil na exophase.com i kliknij zakładkę.</p>
    <div class="acts"><button id="ggOpen">Wklej dane z zakładki</button></div>
    <h3>Oceny (RAWG)</h3>
    <p class="mut">Metascore, ocena graczy i gatunki z bazy RAWG. ${Store.steam.rawgKey ? 'Klucz API jest zapisany.' : 'Potrzebny darmowy klucz API.'}</p>
    <div class="acts"><button id="rwOpen">Pobierz oceny z RAWG</button><button class="ghost" id="rwKeyBtn">${Store.steam.rawgKey ? 'Zmień klucz' : 'Dodaj klucz'}</button></div>
    <h3>Ceny z GG.deals</h3>
    <p class="mut">Ceny gier z wishlisty (sklepy, keyshopy, najniższa w historii). ${Store.steam.ggKey ? 'Klucz API jest zapisany.' : 'Potrzebny darmowy klucz API GG.deals.'}</p>
    <div class="acts"><button id="prNow">Odśwież ceny</button><button class="ghost" id="ggKeyBtn">${Store.steam.ggKey ? 'Zmień klucz' : 'Dodaj klucz'}</button></div>
    <h3>Duplikaty i porządki</h3>
    <p class="mut">Gry, które mają kilka rekordów (np. osobno na Switchu i na PC), możesz połączyć w jeden. W Porządkach przejrzysz też dema, różne wydania tej samej gry i dawno porzucone gry.</p>
    <div class="acts"><button id="dupBtn">Znajdź i połącz duplikaty</button><a class="btn ghost" href="#porzadki" id="toClean">Porządki w backlogu</a></div>
    <h3>Usunięte gry</h3>
    <p class="mut">Gry usunięte z półki i te odrzucone w podglądzie importu (opcja „Odznaczonych gier nie proponuj”) nie wracają przy kolejnych importach. ${Store.ignored().length ? `Pomijanych: <b>${Store.ignored().length}</b>.` : 'Na razie nic nie usunąłeś.'}</p>
    ${Store.ignored().length ? '<div class="acts"><button id="ignBtn">Pokaż usunięte gry</button></div>' : ''}
    <h3>Kopia zapasowa</h3>
    <div class="acts"><button id="bExp">Pobierz kopię (JSON)</button><label class="mut" style="display:flex;align-items:center;gap:8px">Wczytaj z pliku <input type="file" id="bImp" accept=".json,application/json"></label></div>
    <p class="mut" style="font-size:14px">Wczytasz tu też kopię skopiowaną z wersji testowej w Claude.</p>
    <div class="dbtn"><span></span><span><button class="pri" id="sClose">Gotowe</button></span></div>`);
  const saveSteam = () => { let u = $('wUrl').value.trim().replace(/\/+$/, ''); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u; $('wUrl').value = u; const t = $('wTok').value.trim(); if (u !== sm.workerUrl || t !== sm.token) Store.setSteam({ workerUrl: u, token: t }); };
  $('sClose').onclick = () => { saveSteam(); closeDlg(); };
  $('dlg').querySelectorAll('[data-theme-set]').forEach(b => b.onclick = () => { Store.setSettings({ theme: b.dataset.themeSet }); applyTheme(b.dataset.themeSet); $('dlg').querySelectorAll('[data-theme-set]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
  if ($('ignBtn')) $('ignBtn').onclick = () => { saveSteam(); ignoredDlg(); };
  $('wUrl').onchange = saveSteam; $('wTok').onchange = saveSteam;
  if ($('sCid')) $('sCid').onchange = e => { Store.setSettings({ clientId: e.target.value.trim() }); G.preload(); };
  if ($('sIn')) $('sIn').onclick = async () => {
    try { await G.getToken(true); Store.setSettings({ googleOn: true }); G.whoami().then(m => m && Store.setSettings({ googleEmail: m })).catch(() => { }); await doSync(); settings(); toast('Połączono z Google'); }
    catch (e) { toast(e.message); }
  };
  if ($('sOut')) $('sOut').onclick = () => { G.signOut(); Store.setSettings({ googleOn: false }); banner(''); setSync(); settings(); };
  if ($('sNow')) $('sNow').onclick = () => doSync(true);
  $('ggBm2').href = bookmarklet(); $('ggBm2').onclick = e => { e.preventDefault(); toast('Przeciągnij ten przycisk na pasek zakładek'); };
  $('ggOpen').onclick = ggPaste;
  $('dupBtn').onclick = mergeAll; $('toClean').onclick = () => closeDlg();
  $('prNow').onclick = () => Store.steam.ggKey ? refreshPrices() : ggKeySetup(settings); $('ggKeyBtn').onclick = () => ggKeySetup(settings);
  $('rwOpen').onclick = rawgFetch; $('rwKeyBtn').onclick = () => rawgSetup(settings);
  $('bExp').onclick = () => {
    const blob = new Blob([JSON.stringify(Store.exportData(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'polka-gier-' + today() + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  $('bImp').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const rows = Array.isArray(data) ? data.map(r => [r && r.id, r]) : Object.entries((data && data.games) || {});
      const ok = rows.filter(([, r]) => r && !r.deleted && r.title).map(([id, r]) => {
        const { id: _, updated, ...g } = r; g.title = String(g.title);
        return [String(id || Store.newId()).replace(/[^A-Za-z0-9_-]/g, '') || Store.newId(), g];
      });
      Store.putMany(ok); toast('Wczytano ' + ok.length + ' gier');
    } catch (err) { toast('Nie udało się odczytać pliku'); }
    e.target.value = '';
  };
}

/* ---------- Steam ---------- */

/* ---------- dopasowanie gier i czas gry z wielu źródeł ---------- */
// Czas gry trzymamy osobno dla każdego źródła (g.pt: steam, gog, epic, xbox, nintendo…), a „hours” to ich suma.
// Ręcznie wpisane godziny (hoursManual) nie są nadpisywane przez importy.
const FAM = { steam: 'steam', Steam: 'steam', gog: 'gog', GOG: 'gog', epic: 'epic', Epic: 'epic', 'Epic Games Launcher': 'epic', xbox: 'xbox', 'Microsoft Store': 'xbox', nintendo: 'nintendo', 'Nintendo eShop': 'nintendo' };
const famOf = s => FAM[s] || String(s || 'inne').toLowerCase();
function recalc(n) {
  if (n.hoursManual || !n.pt) return n;
  const sum = Math.round(Object.values(n.pt).reduce((a, b) => a + (Number(b) || 0), 0) * 10) / 10;
  n.hours = sum || null;
  return n;
}
function addPt(g, src, h) {
  const n = { ...g, pt: { ...(g.pt || {}) } };
  if (h != null && h > 0) n.pt[famOf(src)] = Math.max(n.pt[famOf(src)] || 0, Math.round(h * 10) / 10);
  return recalc(n);
}
const pcLike = p => p === 'PC' || p === 'Xbox Series X' || p === 'GeForce Now';
function titleIndex(all) {
  const m = new Map();
  for (const [id, g] of all) { const k = tkey((g.title)); if (!m.has(k)) m.set(k, []); m.get(k).push([id, g]); }
  return m;
}
// Gry usunięte przez użytkownika – importy ich nie dodają ponownie
// opcja w podglądach importu: odznaczone gry zapamiętaj jako pomijane
const ignCk = () => `<label class="ck" style="margin-top:12px"><input type="checkbox" id="ignUn" ${Store.settings.ignUn ? 'checked' : ''}> Odznaczonych gier nie proponuj przy kolejnych importach <span class="mut">(lista: Ustawienia → Usunięte gry)</span></label>`;
function ignUnchecked(items, sel, mk) {
  const c = $('ignUn'); if (!c) return 0;
  Store.setSettings({ ignUn: c.checked }); if (!c.checked) return 0;
  const L = [...$('dlg').querySelectorAll(sel)].filter(b => !b.checked).map(b => mk(items[b.dataset.i])).filter(x => x && x.title);
  if (L.length) Store.ignoreNew(L);
  return L.length;
}
const ignToast = n => n ? `, pomijane odtąd: ${n}` : '';
function ignoredSet() {
  const all = Store.ignored();
  const gg = new Set(all.flatMap(([, g]) => g.ggIds || [])), app = new Set(all.map(([, g]) => g.steamAppId).filter(Boolean)), idx = titleIndex(all);
  return { n: all.length, has: ({ ggId, appid, title, plat }) => (ggId != null && gg.has(String(ggId))) || (appid != null && app.has(String(appid))) || !!(title && matchTitle(idx, title, plat)) };
}
const ignNote = k => k ? `<p class="mut" style="font-size:14px">Pominąłem <b>${k}</b> ${k === 1 ? 'grę, którą usunąłeś lub odrzuciłeś' : 'gier, które usunąłeś lub odrzuciłeś'} wcześniej (Ustawienia → Usunięte gry).</p>` : '';
// Ta sama gra = ten sam tytuł i ta sama platforma (PC i Xbox traktujemy jak jedną rodzinę, Switch osobno).
function matchTitle(idx, title, platform) {
  const c = idx.get(tkey((title))) || [];
  const hit = c.find(([, g]) => platsOf(g).includes(platform)) || (pcLike(platform) && c.find(([, g]) => platsOf(g).some(pcLike)));
  return hit ? hit[0] : null;
}
// Naprawa: gry o tym samym tytule na kilku platformach dostają czas tylko ze swoich źródeł.
function repairDupHours(idx, out) {
  const touched = new Map(out);
  for (const [, list] of idx) {
    if (list.length < 2 || new Set(list.map(([, g]) => g.platform)).size < 2) continue;
    for (const [id, g0] of list) {
      const g = touched.get(id) || g0;
      if (g.hoursManual || !g.pt) continue;
      const n = recalc({ ...g, pt: { ...(g.pt || {}) } });
      if (n.hours !== g.hours) touched.set(id, n);
    }
  }
  return [...touched.entries()];
}


/* ---------- jeden rekord na grę: łączenie rekordów z różnych platform i sklepów ---------- */
const ST_RANK = { playing: 6, ongoing: 5, maxed: 5, completed: 5, retired: 4, abandoned: 3, shelved: 2, backlog: 1 };
const pickMain = list => list.slice().sort((a, b) => (ST_RANK[b[1].status] || 0) - (ST_RANK[a[1].status] || 0) || (b[1].hours || 0) - (a[1].hours || 0))[0][0];
function siblings(id, g) {
  const k = tkey((g.title));
  return Store.list().filter(([x, o]) => x !== id && tkey((o.title)) === k);
}
// Zwraca [rekord po scaleniu, id do usunięcia, stan sprzed zmiany] – bez zapisu.
function mergePlan(mainId, ids) {
  const main = Store.get(mainId), others = ids.filter(x => x !== mainId).map(x => [x, Store.get(x)]).filter(x => x[1]);
  const prev = [[mainId, main], ...others];
  const n = { ...main, pt: { ...(main.pt || {}) }, scores: { ...(main.scores || {}) } };
  const plats = new Set(platsOf(main)), stores = new Set(storesOf(main)), gg = new Set([main.ggId, ...(main.ggIds || [])].filter(Boolean).map(String));
  const log = [...(main.log || [])], notes = [main.notes].filter(Boolean);
  for (const [, o] of others) {
    platsOf(o).forEach(p => plats.add(p)); storesOf(o).forEach(x => stores.add(x));
    [o.ggId, ...(o.ggIds || [])].filter(Boolean).forEach(x => gg.add(String(x)));
    const opt = Object.entries(o.pt || {});
    for (const [k, v] of opt) n.pt[k] = Math.max(n.pt[k] || 0, v);
    if (!opt.length && o.hours) n.pt['inne:' + o.platform] = Math.max(n.pt['inne:' + o.platform] || 0, o.hours);
    for (const f of ['steamAppId', 'cover', 'rawg', 'hltb', 'ggSlug', 'rating', 'achievements', 'achSteam', 'achGog', 'gogId', 'epicId', 'xboxId', 'achXbox', 'amazonId', 'familyOwner']) if (n[f] == null && o[f] != null) n[f] = o[f];
    for (const [k, v] of Object.entries(o.scores || {})) if (n.scores[k] == null && v != null) n.scores[k] = v;
    if (o.lastPlayed && o.lastPlayed > (n.lastPlayed || '')) n.lastPlayed = o.lastPlayed;
    if (!n.started && o.started) n.started = o.started;
    if (!n.finished && o.finished && ENDED.includes(n.status)) n.finished = o.finished;
    if (o.added && (!n.added || o.added < n.added)) n.added = o.added;
    if (o.priority) n.priority = true;
    if (o.lists) n.lists = [...new Set([...(n.lists || []), ...o.lists])];
    if (!n.next && o.next) n.next = o.next;
    if (o.notes && !notes.includes(o.notes)) notes.push(o.notes);
    log.push(...(o.log || []));
  }
  n.platforms = [...plats]; n.stores = [...stores]; n.ggIds = [...gg]; if (!n.ggId && n.ggIds.length) n.ggId = n.ggIds[0];
  if (!n.ggIds.length) delete n.ggIds;
  if (notes.length) n.notes = notes.join('\n');
  if (log.length) n.log = log.sort((a, b) => a.d.localeCompare(b.d)).slice(-40);
  if (!Object.keys(n.pt).length && main.hours) n.pt['inne:' + main.platform] = main.hours;
  if (!Object.keys(n.scores).length) delete n.scores;
  recalc(n);
  return [[mainId, n], others.map(([x]) => x), prev];
}
function mergeInto(mainId, ids) {
  const [entry, rm, prev] = mergePlan(mainId, ids);
  if (!rm.length) return;
  Store.putMany([entry]); Store.removeMany(rm);
  toast(`Połączono w jeden rekord: ${entry[1].title}`, () => Store.putMany(prev));
}
const sibLine = o => `${esc(pfText(o))}${storesOf(o).length ? ' · ' + esc(storesOf(o).join(', ')) : ''} · ${esc(ST[o.status] || o.status)}${o.hours ? ' · ' + esc(o.hours) + ' h' : ''}`;
// Propozycja po zmianie statusu, gdy ta sama gra ma osobne rekordy.
function offerMerge(id) {
  const g = Store.get(id); if (!g || g.noMergeAsk) return;
  const sib = siblings(id, g); if (!sib.length) return;
  openDlg(`<h2>Jedna gra, kilka rekordów</h2>
    <p>Masz „${esc(g.title)}” także jako osobny rekord:</p>
    <ul class="short">${sib.map(([, o]) => `<li><span>${sibLine(o)}</span></li>`).join('')}</ul>
    <p class="mut" style="font-size:14px">Po połączeniu zostaje jeden rekord ze statusem i datami tej gry (${esc(pfText(g))}), a platformy, sklepy, czas gry i oceny zostaną zebrane razem. Statystyki i dziennik policzą grę raz.</p>
    <div class="dbtn"><button class="ghost" id="omNever">Nie pytaj o tę grę</button><span><button id="omX">Nie teraz</button><button class="pri" id="omGo">Połącz</button></span></div>`);
  $('omX').onclick = closeDlg;
  $('omNever').onclick = () => { Store.put(id, { ...Store.get(id), noMergeAsk: true }); closeDlg(); };
  $('omGo').onclick = () => { mergeInto(id, sib.map(([x]) => x)); closeDlg(); };
}
// Masowe łączenie: wszystkie gry, które mają kilka rekordów.
function mergeAll() {
  const groups = [...titleIndex(Store.list()).values()].filter(l => l.length > 1);
  if (!groups.length) { openDlg(`<h2>Duplikaty</h2><p>Każda gra ma już jeden rekord.</p><div class="dbtn"><span></span><button id="maX">Zamknij</button></div>`); $('maX').onclick = closeDlg; return; }
  groups.sort((a, b) => a[0][1].title.localeCompare(b[0][1].title, 'pl'));
  openDlg(`<h2>Duplikaty: ${groups.length}</h2>
    <p class="mut" style="font-size:14px">Te gry mają kilka rekordów (np. osobno na Switchu i na PC). Zaznacz, które połączyć. Rekord główny – jego status i daty zostają – to ten z największym postępem; możesz go zmienić.</p>
    <div class="acts"><button class="ghost" id="maAll">Zaznacz wszystkie</button><button class="ghost" id="maNone">Odznacz</button></div>
    <div class="imp" id="maList">${groups.map((l, gi) => { const main = pickMain(l); return `<div class="mg"><label class="mgh"><input type="checkbox" data-g="${gi}" checked><b>${esc(l[0][1].title)}</b></label>
      ${l.map(([id, o]) => `<label class="mgr"><input type="radio" name="mm${gi}" value="${esc(id)}" ${id === main ? 'checked' : ''}><span>${sibLine(o)}</span></label>`).join('')}</div>`; }).join('')}</div>
    <div class="dbtn"><button id="maX">Anuluj</button><button class="pri" id="maGo">Połącz</button></div>`);
  const boxes = () => [...$('dlg').querySelectorAll('[data-g]')];
  const label = () => { $('maGo').textContent = `Połącz ${boxes().filter(b => b.checked).length}`; };
  $('dlg').addEventListener('change', label); label();
  $('maAll').onclick = () => { boxes().forEach(b => b.checked = true); label(); };
  $('maNone').onclick = () => { boxes().forEach(b => b.checked = false); label(); };
  $('maX').onclick = closeDlg;
  $('maGo').onclick = () => {
    const put = [], rm = [], prev = [];
    for (const b of boxes().filter(x => x.checked)) {
      const gi = +b.dataset.g, l = groups[gi], main = $('dlg').querySelector(`input[name="mm${gi}"]:checked`).value;
      const [entry, r, p] = mergePlan(main, l.map(([id]) => id));
      put.push(entry); rm.push(...r); prev.push(...p);
    }
    if (!put.length) return;
    Store.putMany(put); Store.removeMany(rm); closeDlg();
    toast(`Połączono ${put.length} ${plural(put.length)} w pojedyncze rekordy`, () => Store.putMany(prev));
  };
}

/* ---------- RAWG: Metascore, ocena graczy, gatunki ---------- */
// Dane pobierane bezpośrednio z przeglądarki (RAWG pozwala na CORS). Darmowy klucz: rawg.io/apidocs
const RAWG_TTL = 90 * 864e5;
function rawgPick(title, results, platform) {
  const t = tkey((title));
  const fam = { 'PC': /pc|mac|linux/i, 'Xbox Series X': /xbox/i, 'Nintendo Switch 2': /nintendo|switch/i }[platform];
  let best = null, bestScore = 0;
  for (const r of results || []) {
    const n = norm(r.name);
    if (/\bdlc\b|soundtrack/i.test(r.name) && !/\bdlc\b|soundtrack/i.test(title)) continue;
    let s = n === t ? 10 : (n.startsWith(t) || t.startsWith(n)) && Math.min(n.length, t.length) >= 4 ? 4 : n.includes(t) || t.includes(n) ? 2 : 0;
    if (!s) continue;
    if (fam && (r.platforms || []).some(p => fam.test(p.platform && p.platform.name || ''))) s += 1;
    if (r.metacritic) s += 0.5;
    if (s > bestScore) { bestScore = s; best = r; }
  }
  return best;
}
function rawgSetup(after) {
  openDlg(`<h2>Oceny z RAWG</h2>
    <p>RAWG to darmowa baza gier z oceną Metacritic, oceną graczy i gatunkami. Potrzebny jest darmowy klucz API (raz, ok. minuty):</p>
    <ol style="margin:8px 0 0;padding-left:20px;font-size:14px">
      <li>Wejdź na <a href="https://rawg.io/apidocs" target="_blank" rel="noopener">rawg.io/apidocs</a> i kliknij „Get API Key”.</li>
      <li>Załóż konto (lub zaloguj się) i wypełnij krótki formularz – jako nazwę projektu wpisz np. „Półka gier”, adres: <code>https://filmowybb-create.github.io/gry/</code>.</li>
      <li>Skopiuj klucz i wklej go poniżej. Zapisze się na Twoim Dysku, więc na telefonie nie trzeba go wpisywać.</li></ol>
    <div class="f" style="margin-top:12px"><label class="w">Klucz API RAWG<input id="rwKey" type="text" autocomplete="off" value="${esc(Store.steam.rawgKey || '')}"></label></div>
    <div class="dbtn"><button id="rwX">Anuluj</button><button class="pri" id="rwSave">Zapisz</button></div>`);
  $('rwX').onclick = closeDlg;
  $('rwSave').onclick = () => {
    const k = $('rwKey').value.trim();
    if (!/^[a-f0-9]{20,}$/i.test(k)) { toast('To nie wygląda na klucz RAWG (ciąg liter i cyfr)'); return; }
    Store.setSteam({ rawgKey: k });
    after ? after() : closeDlg();
  };
}
function rawgFetch() {
  const key = Store.steam.rawgKey;
  if (!key) { rawgSetup(rawgFetch); return; }
  const all = Store.list();
  const fresh = ([, g]) => g.rawg && Date.now() - (g.rawg.ts || 0) < RAWG_TTL;
  const todoMissing = all.filter(x => !fresh(x));
  openDlg(`<h2>Oceny z RAWG</h2>
    <p>Gier na półce: <b>${all.length}</b>, bez danych z RAWG: <b>${todoMissing.length}</b>. Pobranie trwa ok. ${Math.max(1, Math.ceil(todoMissing.length / 300))} min.</p>
    <div class="f" style="margin-top:8px"><label class="ck w"><input type="checkbox" id="rwAll"> Odśwież też gry, które mają już dane z RAWG</label>
    <label class="ck w"><input type="checkbox" id="rwOver"> Nadpisz Metascore pobrany wcześniej z GG.deals</label></div>
    <p class="mut" style="font-size:13px">Gra jest dopasowywana po tytule i platformie. Jeśli coś się nie zgadza, popraw tytuł w edycji gry i pobierz ponownie. <span id="rwKeyLink" style="text-decoration:underline;cursor:pointer">Zmień klucz API</span></p>
    <p id="rwProg" class="mut"></p>
    <div class="dbtn"><button id="rwX">Zamknij</button><button class="pri" id="rwGo">Pobierz</button></div>`);
  $('rwKeyLink').onclick = () => rawgSetup(rawgFetch);
  let running = false, stop = false;
  $('rwX').onclick = () => { if (running) { stop = true; $('rwX').textContent = 'Kończę…'; } else closeDlg(); };
  $('rwGo').onclick = async () => {
    const list = ($('rwAll').checked ? all : todoMissing).map(([id]) => id);
    const over = $('rwOver').checked;
    if (!list.length) { toast('Wszystkie gry mają już dane z RAWG'); return; }
    running = true; $('rwGo').disabled = true; $('rwX').textContent = 'Przerwij';
    let n = 0, found = 0, miss = 0, err = '';
    const batch = [];
    const flush = () => { if (batch.length) Store.putMany(batch.splice(0)); };
    const one = async id => {
      const g = Store.get(id); if (!g) return;
      const q = ggClean(g.title);
      const r = await fetch(`https://api.rawg.io/api/games?key=${encodeURIComponent(key)}&search=${encodeURIComponent(q)}&page_size=8`);
      if (r.status === 401 || r.status === 403) throw new Error('RAWG odrzucił klucz API – sprawdź go w ustawieniach.');
      if (r.status === 429) throw new Error('Wykorzystano miesięczny limit zapytań RAWG. Spróbuj w przyszłym miesiącu.');
      if (!r.ok) throw new Error('RAWG zwrócił błąd ' + r.status);
      const j = await r.json();
      const m = rawgPick(g.title, j.results, g.platform);
      const n2 = { ...g, rawg: m ? {
        id: m.id, slug: m.slug, metacritic: m.metacritic || null, rating: m.rating || null, ratings: m.ratings_count || 0,
        genres: (m.genres || []).map(x => x.name), tags: tagsOf(m), released: m.released || '', ts: Date.now(),
      } : { none: true, ts: Date.now() } };
      if (m && m.metacritic) {
        const sc = { ...(g.scores || {}) };
        if (!sc.meta || over) { sc.meta = m.metacritic; n2.scores = sc; }
        found++;
      } else if (m) found++; else miss++;
      batch.push([id, n2]);
    };
    const queue = list.slice();
    const worker = async () => {
      while (queue.length && !stop && !err) {
        const id = queue.shift();
        try { await one(id); } catch (e) { err = e.message; break; }
        n++;
        $('rwProg').textContent = `Pobrano ${n} z ${list.length}…`;
        if (batch.length >= 40) flush();
        await new Promise(r => setTimeout(r, 120));
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    flush();
    running = false; $('rwX').textContent = 'Zamknij'; $('rwGo').disabled = false;
    $('rwProg').innerHTML = `${err ? `<b style="color:var(--acc)">${esc(err)}</b><br>` : ''}Gotowe. Sprawdzone: ${n}, dopasowane: ${found}, bez dopasowania: ${miss}${stop ? ' (przerwano)' : ''}.`;
  };
}

async function steamImport() {
  const sm = Store.steam;
  if (!sm.workerUrl || !sm.token) { settings(); toast('Najpierw wpisz adres Workera i token'); return; }
  openDlg(`<h2>Import ze Steam</h2><p>Pobieram listę gier…</p>`);
  let games, fam;
  try {
    let url = sm.workerUrl;
    if (!/^https?:\/\//i.test(url)) { url = 'https://' + url; Store.setSteam({ workerUrl: url }); }
    const r = await fetch(url, { headers: { 'X-Token': sm.token }, cache: 'no-store' });
    const j = await r.json().catch(() => null);
    if (!j) throw new Error('Pod adresem ' + url + ' nie odpowiada Worker z kodu Półki gier (błąd ' + r.status + '). Sprawdź adres w Ustawieniach i czy wkleiłeś kod Workera i kliknąłeś Deploy.');
    if (!r.ok) throw new Error(j.error || 'Błąd ' + r.status);
    games = j.games || []; fam = Array.isArray(j.family) ? j.family : null;
  } catch (e) {
    openDlg(`<h2>Import ze Steam</h2><p>Nie udało się pobrać biblioteki: ${esc(e instanceof TypeError ? 'Worker nie odpowiada albo odpowiada bez zgody dla tej strony (CORS). Otwórz adres Workera w nowej karcie: powinien pokazać {"error":"Zły token aplikacji"}. Jeśli widzisz „Hello World!” albo stronę błędu Cloudflare, wklej ponownie kod Workera i kliknij Deploy.' : e.message)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`);
    $('x').onclick = closeDlg; return;
  }
  const all = Store.list();
  const byApp = new Map(all.filter(([, g]) => g.steamAppId).map(([id, g]) => [String(g.steamAppId), id]));
  const idx = titleIndex(all.filter(([, g]) => !g.steamAppId));
  const upd = [], fresh = [], mine = new Set(), IG = ignoredSet(); let stSkip = 0;
  for (const s of games) {
    if (!s || !s.name) continue;
    mine.add(String(s.appid));
    const id = byApp.get(String(s.appid)) || matchTitle(idx, s.name, 'PC');
    const h = Math.round(s.minutes / 6) / 10;
    if (id) {
      const g = Store.get(id), fromFam = g.format === 'Rodzina Steam';
      if (fromFam || String(g.steamAppId) !== String(s.appid) || h > ((g.pt || {}).steam || 0)) {
        const n = addPt({ ...g, steamAppId: s.appid }, 'steam', h);
        if (fromFam) { n.format = 'Cyfrowa'; delete n.familyOwner; }
        upd.push([id, n]);
      }
    } else if (IG.has({ appid: s.appid, title: s.name, plat: 'PC' })) stSkip++;
    else fresh.push({ ...s, h });
  }
  fresh.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'pl'));
  // Gry rodziny, których nie masz i których nie ma jeszcze na półce
  const famMap = new Map();
  for (const m of fam || []) for (const s of m.games || []) {
    const k = String(s.appid);
    if (!s.name || mine.has(k) || byApp.has(k) || matchTitle(idx, s.name, 'PC') || IG.has({ appid: s.appid, title: s.name, plat: 'PC' })) continue;
    if (!famMap.has(k)) famMap.set(k, { appid: s.appid, name: s.name, owners: [] });
    famMap.get(k).owners.push(m.name);
  }
  const famNote = fam === null ? 'Worker w Cloudflare ma starą wersję kodu, więc nie pobiera gier rodziny. Wklej nowy kod Workera z GitHuba i kliknij Deploy.' : !fam.length ? 'Worker nie widzi zmiennej FAMILY. Dodaj ją w Settings → Variables and Secrets (typ Text) i kliknij Deploy.' : '';
  fam = fam || [];
  const famNew = [...famMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  const famErr = fam.filter(m => m.error);
  const rows = (arr, kind, checked, extra) => arr.map((s, i) => `<label><input type="checkbox" data-k="${kind}" data-i="${i}" ${checked ? 'checked' : ''}><span class="t">${esc(s.name)}</span><span class="h">${esc(extra(s))}</span></label>`).join('');
  openDlg(`<h2>Import ze Steam</h2>
    <p>Na Steam masz <b>${games.length}</b> gier. ${upd.length ? `Na półce zaktualizuję <b>${upd.length}</b> (godziny i okładki). ` : ''}${fresh.length ? `Twoje nowe gry: <b>${fresh.length}</b>.` : 'Nie masz nowych gier.'}</p>${ignNote(stSkip)}
    ${fresh.length ? `<div class="acts"><button data-s="own:all">Zaznacz wszystkie</button><button data-s="own:none">Odznacz</button><button data-s="own:played">Tylko grane</button></div>
    <div class="imp">${rows(fresh, 'own', true, s => s.minutes ? s.h + ' h' : 'nie grane')}</div>${ignCk()}` : ''}
    ${famNote ? `<h3>Z rodziny Steam</h3><p class="mut">${esc(famNote)}</p>` : ''}
    ${fam.length ? `<h3>Z rodziny Steam</h3>
    <p class="mut">${famNew.length ? `Gry rodziny, których nie masz: <b>${famNew.length}</b>. Zaznacz te, które chcesz mieć na półce.` : 'Brak nowych gier z rodziny.'}</p>
    ${famErr.length ? `<p class="mut" style="font-size:14px">Nie udało się pobrać: ${famErr.map(m => esc(m.name) + ' (' + esc(m.error) + ')').join(', ')}.</p>` : ''}
    ${famNew.length ? `<div class="acts"><button data-s="fam:all">Zaznacz wszystkie</button><button data-s="fam:none">Odznacz</button></div>
    <div class="imp">${rows(famNew, 'fam', false, s => s.owners.join(', '))}</div>` : ''}` : ''}
    ${fresh.length || famNew.length ? `<div class="f" style="margin-top:12px"><label>Status nowych gier<select id="iSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <label class="ck" style="margin-top:12px"><input type="checkbox" id="iAch" ${Store.settings.steamAch === false ? '' : 'checked'}> Pobierz też osiągnięcia Steam (gry, w które grałeś; tylko zmienione od ostatniego razu)</label>
    <div class="dbtn"><button id="iCancel">Anuluj</button><button class="pri" id="iGo">Zapisz</button></div>`);
  const boxes = k => [...$('dlg').querySelectorAll(`.imp input[data-k="${k}"]`)];
  const label = () => { const n = [...boxes('own'), ...boxes('fam')].filter(b => b.checked).length; $('iGo').textContent = n ? `Importuj ${n} ${plural(n)}` : upd.length ? 'Zapisz zmiany' : 'Zamknij'; };
  $('dlg').addEventListener('change', label);
  $('dlg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => {
    const [k, mode] = b.dataset.s.split(':');
    boxes(k).forEach(x => x.checked = mode === 'all' || (mode === 'played' && fresh[x.dataset.i].minutes > 0));
    label();
  });
  label();
  $('iCancel').onclick = closeDlg;
  $('iGo').onclick = () => {
    const status = $('iSt') ? $('iSt').value : 'backlog';
    const add = boxes('own').filter(b => b.checked).map(b => fresh[b.dataset.i]).map(s => [Store.newId() + s.appid, {
      title: s.name, platform: 'PC', format: 'Cyfrowa', status, steamAppId: s.appid, hours: s.h || null, pt: s.h ? { steam: s.h } : {}, added: today(), source: 'steam',
    }]);
    const addF = boxes('fam').filter(b => b.checked).map(b => famNew[b.dataset.i]).map(s => [Store.newId() + s.appid, {
      title: s.name, platform: 'PC', format: 'Rodzina Steam', familyOwner: s.owners.join(', '), status, steamAppId: s.appid, added: today(), source: 'steam-family',
    }]);
    const ign = ignUnchecked(fresh, '.imp input[data-k="own"]', s => ({ title: s.name, platform: 'PC', steamAppId: String(s.appid) }));
    if (upd.length || add.length || addF.length) Store.putMany([...upd, ...add, ...addF]);
    const wantAch = $('iAch').checked; Store.setSettings({ steamAch: wantAch });
    closeDlg();
    if (upd.length || add.length || addF.length) toast(`Dodano ${add.length + addF.length}, zaktualizowano ${upd.length}${ignToast(ign)}`); else if (ign) toast(`Pomijane odtąd: ${ign}`);
    if (wantAch) setTimeout(steamAchievements, 600);
  };
}
// osiągnięcia Steam przez Workera: tylko gry z czasem gry, i tylko gdy czas się zmienił od ostatniego pobrania
let achBusy = false;
async function steamAchievements() {
  if (achBusy) return; achBusy = true;
  const W = Store.steam;
  try {
    const todo = Store.list().filter(([, g]) => g.steamAppId && (g.pt || {}).steam > 0 && (!g.achSteam || g.achSteam[2] !== g.pt.steam));
    if (!todo.length) return;
    let done = 0, got = 0;
    for (let i = 0; i < todo.length; i += 40) {
      const chunk = todo.slice(i, i + 40);
      let r;
      try { r = await fetch(`${W.workerUrl}/?ach=${chunk.map(([, g]) => g.steamAppId).join(',')}`, { headers: { 'X-Token': W.token || '' } }); }
      catch (_) { throw new Error('Worker nie odpowiada'); }
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || !j.data) throw new Error((j && j.error) || (r.status === 200 ? 'Worker ma stary kod – wklej nowy z worker/steam-worker.js' : 'Worker: błąd ' + r.status));
      Store.putMany(chunk.map(([id]) => { const g = Store.get(id), a = j.data[String(g.steamAppId)]; if (a) got++; return [id, { ...g, achSteam: a ? [a[0], a[1], g.pt.steam] : [0, 0, g.pt.steam] }]; }));
      done += chunk.length;
      if (todo.length > 40) toast(`Osiągnięcia Steam: ${done} z ${todo.length}…`);
    }
    toast(`Osiągnięcia Steam: pobrane dla ${got} ${plural(got)}`);
  } catch (e) { toast('Osiągnięcia Steam: ' + e.message); }
  finally { achBusy = false; }
}

// dopasowanie „luźne” dla importów ze sklepów: gdy dokładny tytuł nie pasuje, ignoruje dopiski wydań (Ultimate Edition, GOTY…) – tylko przy jednym kandydacie
function looseIndex(all) { const m = new Map(); for (const [id, g] of all) { const k = edKey(g.title); if (k.length > 2) (m.get(k) || m.set(k, []).get(k)).push(id); } return m; }
const looseMatch = (li, t) => { const c = li.get(edKey(t)) || []; return c.length === 1 ? c[0] : null; };

/* ---------- Amazon Games (bezpośrednio, przez Workera; tokeny tylko w Workerze) ---------- */
async function amazonConnect(msg) {
  openDlg(`<h2>Połącz Amazon Games</h2><p>Przygotowuję logowanie…</p>`);
  let st; try { st = await wk('amzstart'); } catch (e) { st = { ok: false, j: { error: e.message } }; }
  if (!st.ok || !st.j.url) { openDlg(`<h2>Połącz Amazon Games</h2><p>${esc(st.j.error || 'Worker: błąd')}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; return; }
  if (!/^https:\/\/www\.amazon\.com\/ap\/signin\?/.test(st.j.url)) { toast('Nieoczekiwany adres logowania – przerwano'); closeDlg(); return; }
  openDlg(`<h2>Połącz Amazon Games</h2>
    ${msg ? `<p class="mut">${esc(msg)}</p>` : ''}
    <ol style="padding-left:20px;margin:8px 0">
      <li><a href="${esc(st.j.url)}" target="_blank" rel="noopener">Otwórz logowanie Amazon</a> i zaloguj się kontem, na którym masz gry z Prime Gaming / Amazon Games (oficjalna strona Amazon – hasło wpisujesz tylko tam).</li>
      <li>Po zalogowaniu otworzy się strona główna amazon.com. <b>Skopiuj cały adres z paska przeglądarki</b> (zawiera <code>openid.oa2.authorization_code=</code>) i wklej poniżej.</li>
    </ol>
    <div class="f"><label class="w">Adres po zalogowaniu<input id="amUrl" type="text" autocomplete="off" placeholder="https://www.amazon.com/?openid.oa2.authorization_code=…"></label></div>
    <p class="mut" style="font-size:13px">Worker zarejestruje się w Amazon jak aplikacja Amazon Games (na liście urządzeń konta zobaczysz „AGSLauncher for Windows”) i zachowa token tylko u siebie (magazyn KV). Token służy wyłącznie do odczytu listy gier. Amazon nie zapisuje czasu gry ani osiągnięć, więc import dodaje tylko gry i sklep Amazon. Dostęp odbierzesz „Odłącz Amazon” albo usuwając to urządzenie w ustawieniach konta Amazon (Zarządzaj treścią i urządzeniami).</p>
    <div class="dbtn"><button id="amX">Anuluj</button><button class="pri" id="amGo">Połącz</button></div>`);
  $('amX').onclick = closeDlg;
  $('amGo').onclick = async () => {
    const v = $('amUrl').value.trim();
    if (!/openid\.oa2\.authorization_code=/.test(v)) { toast('Wklej cały adres po zalogowaniu – musi zawierać „openid.oa2.authorization_code=”'); return; }
    $('amGo').disabled = true; $('amGo').textContent = 'Łączę…';
    try { const r = await wk('amzauth', { method: 'POST', body: JSON.stringify({ url: v }) }); if (!r.ok) throw new Error(r.j.error || 'błąd ' + r.status); toast('Amazon połączony'); amazonImport(); }
    catch (e) { $('amGo').disabled = false; $('amGo').textContent = 'Połącz'; toast('Amazon: ' + e.message); }
  };
}
async function amazonImport() {
  const fail = m => { openDlg(`<h2>Import z Amazon</h2><p>${esc(m)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; };
  openDlg(`<h2>Import z Amazon</h2><p>Pobieram listę gier z Amazon Games…</p>`);
  let r;
  try { r = await wk('amazon=1'); } catch (e) { return fail(e.message); }
  if (r.j.needLogin) return amazonConnect(/wygasło/.test(r.j.error || '') ? r.j.error : '');
  if (!r.ok) return fail(r.j.error || 'Worker: błąd ' + r.status);
  const games = r.j.games || [], all = Store.list();
  const byA = new Map(all.filter(([, g]) => g.amazonId).map(([id, g]) => [g.amazonId, id])), idx = titleIndex(all), li = looseIndex(all), IG = ignoredSet();
  const upd = [], fresh = []; let skip = 0;
  for (const s of games) {
    const id = byA.get(s.id) || matchTitle(idx, s.title, 'PC') || looseMatch(li, s.title);
    if (id) {
      const g = Store.get(id), n = { ...g, amazonId: s.id, stores: [...new Set([...storesOf(g), 'Amazon'])] };
      if (JSON.stringify(n) !== JSON.stringify(g)) upd.push([id, n]);
    } else if (IG.has({ title: s.title, plat: 'PC' })) skip++;
    else fresh.push({ ...s, name: s.title });
  }
  fresh.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  openDlg(`<h2>Import z Amazon</h2>
    <p>Na Amazon Games masz <b>${games.length}</b> gier. ${upd.length ? `Na półce dopiszę sklep Amazon przy <b>${upd.length}</b>. ` : ''}${fresh.length ? `Nowe gry: <b>${fresh.length}</b>.` : 'Nie masz nowych gier.'}</p>${ignNote(skip)}
    ${fresh.length ? `<div class="acts"><button data-s="all">Zaznacz wszystkie</button><button data-s="none">Odznacz</button></div>
    <div class="imp">${fresh.map((s, i) => `<label><input type="checkbox" data-i="${i}" checked><span class="t">${esc(s.name)}</span><span class="h"></span></label>`).join('')}</div>${ignCk()}
    <div class="f" style="margin-top:12px"><label>Status nowych gier<select id="aSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <div class="dbtn"><button id="aOut" class="ghost">Odłącz Amazon</button><span><button id="aX">Anuluj</button><button class="pri" id="aGo">Zapisz</button></span></div>`);
  const boxes = () => [...$('dlg').querySelectorAll('.imp input')];
  const label = () => { const k = boxes().filter(b => b.checked).length; $('aGo').textContent = k ? `Importuj ${k} ${plural(k)}` : upd.length ? 'Zapisz zmiany' : 'Zamknij'; };
  $('dlg').addEventListener('change', label);
  $('dlg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { boxes().forEach(x => x.checked = b.dataset.s === 'all'); label(); });
  label();
  $('aX').onclick = closeDlg;
  $('aOut').onclick = async () => { if (!confirm('Odłączyć Amazon? Worker usunie zapisany token (urządzenie możesz też usunąć w ustawieniach konta Amazon).')) return; try { await wk('amzout', { method: 'POST', body: '{}' }); toast('Amazon odłączony'); } catch (e) { toast('Amazon: ' + e.message); } closeDlg(); };
  $('aGo').onclick = () => {
    const status = $('aSt') ? $('aSt').value : 'backlog';
    const add = boxes().filter(b => b.checked).map(b => fresh[b.dataset.i]).map(s => [Store.newId() + 'a', { title: s.name, platform: 'PC', format: 'Cyfrowa', status, amazonId: s.id, stores: ['Amazon'], added: today(), source: 'amazon' }]);
    if (upd.length || add.length) Store.putMany([...upd, ...add]);
    const ign = ignUnchecked(fresh, '.imp input[data-i]', s => ({ title: s.name, platform: 'PC' }));
    closeDlg();
    if (upd.length || add.length) toast(`Amazon: dodano ${add.length}, zaktualizowano ${upd.length}${ignToast(ign)}`); else if (ign) toast(`Amazon: pomijane odtąd ${ign}`);
  };
}

/* ---------- Xbox (bezpośrednio, przez Workera; token tylko w Workerze) ---------- */
const XBOX_LOGIN = 'https://login.live.com/oauth20_authorize.srf?client_id=000000004C12AE6F&redirect_uri=' + encodeURIComponent('https://login.live.com/oauth20_desktop.srf') + '&response_type=code&scope=' + encodeURIComponent('service::user.auth.xboxlive.com::MBI_SSL') + '&display=touch&locale=pl';
function xboxConnect(msg) {
  openDlg(`<h2>Połącz Xbox</h2>
    ${msg ? `<p class="mut">${esc(msg)}</p>` : ''}
    <ol style="padding-left:20px;margin:8px 0">
      <li><a href="${XBOX_LOGIN}" target="_blank" rel="noopener">Otwórz logowanie Microsoft</a> i zaloguj się kontem, którego używasz na Xboksie (oficjalna strona Microsoft – hasło wpisujesz tylko tam). Jeśli zapyta o zgodę dla aplikacji Xbox, zaakceptuj.</li>
      <li>Po zalogowaniu otworzy się pusta strona. <b>Skopiuj cały adres z paska przeglądarki</b> (zaczyna się od <code>https://login.live.com/oauth20_desktop.srf?code=</code>) i wklej poniżej.</li>
    </ol>
    <div class="f"><label class="w">Adres po zalogowaniu<input id="xbUrl" type="text" autocomplete="off" placeholder="https://login.live.com/oauth20_desktop.srf?code=…"></label></div>
    <p class="mut" style="font-size:13px">Kod jest jednorazowy i ważny kilka minut. Worker wymieni go na token i zachowa go tylko u siebie (magazyn KV w Cloudflare) – do aplikacji i na Dysk nie trafia. Token służy wyłącznie do odczytu historii gier, czasu gry i osiągnięć. Dostęp odbierzesz przyciskiem „Odłącz Xbox” albo na account.microsoft.com → Prywatność → Aplikacje i usługi.</p>
    <div class="dbtn"><button id="xcX">Anuluj</button><button class="pri" id="xcGo">Połącz</button></div>`);
  $('xcX').onclick = closeDlg;
  $('xcGo').onclick = async () => {
    const v = $('xbUrl').value.trim(), code = decodeURIComponent((v.match(/[?&]code=([^&#\s]+)/) || [])[1] || '') || (/^M\.[\w.!*$-]{10,}$/.test(v) ? v : '');
    if (!code) { toast(/error=/.test(v) ? 'Microsoft zwrócił błąd logowania – spróbuj jeszcze raz' : 'Wklej cały adres po zalogowaniu – musi zawierać „code=”'); return; }
    $('xcGo').disabled = true; $('xcGo').textContent = 'Łączę…';
    try { const r = await wk('xboxauth', { method: 'POST', body: JSON.stringify({ code }) }); if (!r.ok) throw new Error(r.j.error || 'błąd ' + r.status); toast('Xbox połączony'); xboxImport(); }
    catch (e) { $('xcGo').disabled = false; $('xcGo').textContent = 'Połącz'; toast('Xbox: ' + e.message); }
  };
}
async function xboxImport() {
  const fail = m => { openDlg(`<h2>Import z Xbox</h2><p>${esc(m)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; };
  openDlg(`<h2>Import z Xbox</h2><p>Pobieram historię gier z Xbox…</p>`);
  let r;
  try { r = await wk('xbox=1'); } catch (e) { return fail(e.message); }
  if (r.j.needLogin) return xboxConnect(/wygasło/.test(r.j.error || '') ? r.j.error : '');
  if (!r.ok) return fail(r.j.error || 'Worker: błąd ' + r.status);
  const games = (r.j.games || []).filter(s => s.title), all = Store.list();
  const byX = new Map(all.filter(([, g]) => g.xboxId).map(([id, g]) => [String(g.xboxId), id])), idx = titleIndex(all), li = looseIndex(all), IG = ignoredSet();
  const pfOf = s => s.devices.some(d => /Xbox/i.test(d)) ? 'Xbox Series X' : 'PC';
  const upd = [], fresh = []; let skip = 0;
  for (const s of games) {
    const h = Math.round((s.minutes || 0) / 6) / 10, pf = pfOf(s), id = byX.get(String(s.id)) || matchTitle(idx, s.title, pf) || looseMatch(li, s.title);
    if (id) {
      const g = Store.get(id); let n = addPt({ ...g, xboxId: s.id }, 'xbox', h);
      n.stores = [...new Set([...storesOf(g), 'Microsoft Store'])];
      if (pf !== 'PC' && !platsOf(g).includes(pf)) n.platforms = [...platsOf(g), pf];
      if (s.last && (!g.lastPlayed || s.last.slice(0, 10) > g.lastPlayed)) n.lastPlayed = s.last.slice(0, 10);
      if (s.ach && s.ach[1]) n.achXbox = s.ach;
      if (!g.cover && s.img) n.cover = s.img;
      if (JSON.stringify(n) !== JSON.stringify(g)) upd.push([id, n]);
    } else if (IG.has({ title: s.title, plat: pf })) skip++;
    else fresh.push({ ...s, name: s.title, h, pf });
  }
  fresh.sort((a, b) => (b.minutes || 0) - (a.minutes || 0) || (b.last || '').localeCompare(a.last || ''));
  openDlg(`<h2>Import z Xbox${r.j.user ? ' · ' + esc(r.j.user) : ''}</h2>
    <p>Xbox pamięta <b>${games.length}</b> gier, w które grałeś (konsola i PC). ${upd.length ? `Na półce zaktualizuję <b>${upd.length}</b> (czas gry, ostatnia gra, osiągnięcia i gamerscore). ` : ''}${fresh.length ? `Nowe gry: <b>${fresh.length}</b>.` : 'Nie ma nowych gier.'}</p>${ignNote(skip)}
    <p class="mut" style="font-size:13px">Xbox udostępnia historię granych gier, a nie listę kupionych – gry, których nigdy nie uruchomiłeś, tu się nie pojawią.</p>
    ${fresh.length ? `<div class="acts"><button data-s="all">Zaznacz wszystkie</button><button data-s="none">Odznacz</button><button data-s="played">Tylko z czasem gry</button></div>
    <div class="imp">${fresh.map((s, i) => `<label><input type="checkbox" data-i="${i}" checked><span class="t">${esc(s.name)}</span><span class="h">${esc([PF_SHORT[s.pf] || s.pf, s.minutes ? s.h + ' h' : '', s.ach && s.ach[1] ? s.ach[0] + '/' + s.ach[1] + ' osiągn.' : ''].filter(Boolean).join(' · '))}</span></label>`).join('')}</div>${ignCk()}
    <div class="f" style="margin-top:12px"><label>Status nowych gier<select id="xSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <div class="dbtn"><button id="xOut" class="ghost">Odłącz Xbox</button><span><button id="xX">Anuluj</button><button class="pri" id="xGo">Zapisz</button></span></div>`);
  const boxes = () => [...$('dlg').querySelectorAll('.imp input')];
  const label = () => { const k = boxes().filter(b => b.checked).length; $('xGo').textContent = k ? `Importuj ${k} ${plural(k)}` : upd.length ? 'Zapisz zmiany' : 'Zamknij'; };
  $('dlg').addEventListener('change', label);
  $('dlg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { boxes().forEach(x => x.checked = b.dataset.s === 'all' || (b.dataset.s === 'played' && fresh[x.dataset.i].minutes > 0)); label(); });
  label();
  $('xX').onclick = closeDlg;
  $('xOut').onclick = async () => { if (!confirm('Odłączyć Xbox? Worker usunie zapisany token.')) return; try { await wk('xboxout', { method: 'POST', body: '{}' }); toast('Xbox odłączony'); } catch (e) { toast('Xbox: ' + e.message); } closeDlg(); };
  $('xGo').onclick = () => {
    const status = $('xSt') ? $('xSt').value : 'backlog';
    const add = boxes().filter(b => b.checked).map(b => fresh[b.dataset.i]).map(s => [Store.newId() + 'x', {
      title: s.name, platform: s.pf, format: 'Cyfrowa', status, xboxId: s.id, stores: ['Microsoft Store'], hours: s.h || null, pt: s.h ? { xbox: s.h } : {}, added: today(), source: 'xbox',
      ...(s.img ? { cover: s.img } : {}), ...(s.last ? { lastPlayed: s.last.slice(0, 10) } : {}), ...(s.ach && s.ach[1] ? { achXbox: s.ach } : {}),
    }]);
    if (upd.length || add.length) Store.putMany([...upd, ...add]);
    const ign = ignUnchecked(fresh, '.imp input[data-i]', s => ({ title: s.name, platform: s.pf }));
    closeDlg();
    if (upd.length || add.length) toast(`Xbox: dodano ${add.length}, zaktualizowano ${upd.length}${ignToast(ign)}`); else if (ign) toast(`Xbox: pomijane odtąd ${ign}`);
  };
}

/* ---------- Epic (bezpośrednio, przez Workera; token tylko w Workerze) ---------- */
const EPIC_LOGIN = 'https://www.epicgames.com/id/login?redirectUrl=' + encodeURIComponent('https://www.epicgames.com/id/api/redirect?clientId=34a02cf8f4414e29b15921876da36f9a&responseType=code');
function epicConnect(msg) {
  openDlg(`<h2>Połącz Epic Games</h2>
    ${msg ? `<p class="mut">${esc(msg)}</p>` : ''}
    <ol style="padding-left:20px;margin:8px 0">
      <li><a href="${EPIC_LOGIN}" target="_blank" rel="noopener">Otwórz logowanie Epic Games</a> i zaloguj się (oficjalna strona Epic – hasło wpisujesz tylko tam).</li>
      <li>Po zalogowaniu zobaczysz stronę z tekstem w nawiasach klamrowych, np. <code>{"redirectUrl":…,"authorizationCode":"…"}</code>. <b>Skopiuj cały ten tekst</b> (albo samą wartość authorizationCode) i wklej poniżej.</li>
    </ol>
    <div class="f"><label class="w">Tekst ze strony Epic<input id="epUrl" type="text" autocomplete="off" placeholder='{"authorizationCode":"…"}'></label></div>
    <p class="mut" style="font-size:13px">Kod jest jednorazowy i ważny kilka minut. Worker wymieni go na token i zachowa go tylko u siebie (magazyn KV w Cloudflare) – do aplikacji i na Dysk nie trafia. Token służy wyłącznie do odczytu biblioteki i czasu gry. Epic co jakiś czas unieważnia takie logowanie – wtedy aplikacja poprosi o ponowne połączenie.</p>
    <div class="dbtn"><button id="ecX">Anuluj</button><button class="pri" id="ecGo">Połącz</button></div>`);
  $('ecX').onclick = closeDlg;
  $('ecGo').onclick = async () => {
    const v = $('epUrl').value.trim(), code = (v.match(/"authorizationCode"\s*:\s*"([a-f0-9]+)"/i) || [])[1] || (/^[a-f0-9]{20,}$/i.test(v) ? v : '');
    if (!code) { toast(/"authorizationCode"\s*:\s*null/.test(v) ? 'Strona Epic nie pokazała kodu – zaloguj się najpierw, potem otwórz link jeszcze raz' : 'Wklej tekst ze strony Epic – musi zawierać authorizationCode'); return; }
    $('ecGo').disabled = true; $('ecGo').textContent = 'Łączę…';
    try { const r = await wk('epicauth', { method: 'POST', body: JSON.stringify({ code }) }); if (!r.ok) throw new Error(r.j.error || 'błąd ' + r.status); toast('Epic połączony'); epicImport(); }
    catch (e) { $('ecGo').disabled = false; $('ecGo').textContent = 'Połącz'; toast('Epic: ' + e.message); }
  };
}
async function epicImport() {
  const fail = m => { openDlg(`<h2>Import z Epic</h2><p>${esc(m)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; };
  openDlg(`<h2>Import z Epic</h2><p id="epProg">Pobieram bibliotekę i czas gry z Epic…</p>`);
  let r;
  try { r = await wk('epic=1'); } catch (e) { return fail(e.message); }
  if (r.j.needLogin) return epicConnect(/wygasło/.test(r.j.error || '') ? r.j.error : '');
  if (!r.ok) return fail(r.j.error || 'Worker: błąd ' + r.status);
  // tytuły z katalogu Epic (zapamiętywane, żeby nie pytać za każdym razem)
  const cache = { ...(Store.settings.epicNames || {}) }, recs = r.j.games || [];
  const need = recs.filter(x => !cache[x.ns + ':' + x.id]);
  for (let i = 0; i < need.length; i += 40) {
    if ($('epProg')) $('epProg').textContent = `Pobieram tytuły gier z Epic: ${Math.min(i + 40, need.length)} z ${need.length}…`;
    try { const q = await wk('epicnames=' + need.slice(i, i + 40).map(x => x.ns + ':' + x.id).join(',')); if (q.ok) Object.assign(cache, q.j.names || {}); } catch (_) { }
  }
  Store.setSettings({ epicNames: cache });
  const games = [], seen = new Set();
  for (const x of recs) {
    const c = cache[x.ns + ':' + x.id]; if (c && c.dlc) continue;
    const title = String((c && c.title) || x.sandbox || x.app || '').trim() || '(bez tytułu: ' + x.app + ')'; if (seen.has(x.app)) continue; seen.add(x.app);
    games.push({ app: x.app, title, img: (c && c.img) || '', minutes: x.minutes || 0 });
  }
  const all = Store.list(), byEpic = new Map(all.filter(([, g]) => g.epicId).map(([id, g]) => [g.epicId, id])), idx = titleIndex(all), li = looseIndex(all), IG = ignoredSet();
  const upd = [], fresh = []; let skip = 0;
  for (const s of games) {
    const h = Math.round(s.minutes / 6) / 10, id = byEpic.get(s.app) || matchTitle(idx, s.title, 'PC') || looseMatch(li, s.title);
    if (id) {
      const g = Store.get(id), n = addPt({ ...g, epicId: s.app }, 'epic', h);
      n.stores = [...new Set([...storesOf(g), 'Epic'])];
      if (!g.cover && s.img) n.cover = s.img;
      if (JSON.stringify(n) !== JSON.stringify(g)) upd.push([id, n]);
    } else if (IG.has({ title: s.title, plat: 'PC' })) skip++;
    else fresh.push({ ...s, name: s.title, h });
  }
  fresh.sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name, 'pl'));
  const played = games.filter(s => s.minutes > 0).length;
  openDlg(`<h2>Import z Epic${r.j.user ? ' · ' + esc(r.j.user) : ''}</h2>
    <p>Na Epic masz <b>${games.length}</b> gier${played ? `, w ${played} grałeś` : ''}. ${upd.length ? `Na półce zaktualizuję <b>${upd.length}</b> (sklep Epic, czas gry). ` : ''}${fresh.length ? `Nowe gry: <b>${fresh.length}</b>.` : 'Nie masz nowych gier.'}</p>${ignNote(skip)}
    ${fresh.length ? `<div class="acts"><button data-s="all">Zaznacz wszystkie</button><button data-s="none">Odznacz</button><button data-s="played">Tylko grane</button></div>
    <div class="imp">${fresh.map((s, i) => `<label><input type="checkbox" data-i="${i}" checked><span class="t">${esc(s.name)}</span><span class="h">${s.minutes ? esc(s.h + ' h') : 'nie grane'}</span></label>`).join('')}</div>${ignCk()}
    <div class="f" style="margin-top:12px"><label>Status nowych gier<select id="eSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <details style="margin-top:10px"><summary class="mut" style="font-size:13px">Dane techniczne (gdyby coś się nie zgadzało)</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:180px;overflow:auto">${esc(JSON.stringify({ rekordy: r.j.total, zCzasem: r.j.playCount, przyklad: r.j.raw, tytuly: Object.entries(cache).slice(0, 3) }, null, 1).slice(0, 2500))}</pre></details>
    <div class="dbtn"><button id="eOut" class="ghost">Odłącz Epic</button><span><button id="eX">Anuluj</button><button class="pri" id="eGo">Zapisz</button></span></div>`);
  const boxes = () => [...$('dlg').querySelectorAll('.imp input')];
  const label = () => { const k = boxes().filter(b => b.checked).length; $('eGo').textContent = k ? `Importuj ${k} ${plural(k)}` : upd.length ? 'Zapisz zmiany' : 'Zamknij'; };
  $('dlg').addEventListener('change', label);
  $('dlg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { boxes().forEach(x => x.checked = b.dataset.s === 'all' || (b.dataset.s === 'played' && fresh[x.dataset.i].minutes > 0)); label(); });
  label();
  $('eX').onclick = closeDlg;
  $('eOut').onclick = async () => { if (!confirm('Odłączyć Epic? Worker usunie zapisany token.')) return; try { await wk('epicout', { method: 'POST', body: '{}' }); toast('Epic odłączony'); } catch (e) { toast('Epic: ' + e.message); } closeDlg(); };
  $('eGo').onclick = () => {
    const status = $('eSt') ? $('eSt').value : 'backlog';
    const add = boxes().filter(b => b.checked).map(b => fresh[b.dataset.i]).map(s => [Store.newId() + 'e', {
      title: s.name, platform: 'PC', format: 'Cyfrowa', status, epicId: s.app, stores: ['Epic'], hours: s.h || null, pt: s.h ? { epic: s.h } : {}, added: today(), source: 'epic', ...(s.img ? { cover: s.img } : {}),
    }]);
    if (upd.length || add.length) Store.putMany([...upd, ...add]);
    const ign = ignUnchecked(fresh, '.imp input[data-i]', s => ({ title: s.name, platform: 'PC' }));
    closeDlg();
    if (upd.length || add.length) toast(`Epic: dodano ${add.length}, zaktualizowano ${upd.length}${ignToast(ign)}`); else if (ign) toast(`Epic: pomijane odtąd ${ign}`);
  };
}

/* ---------- GOG (bezpośrednio, przez Workera; token tylko w Workerze) ---------- */
const GOG_LOGIN = 'https://auth.gog.com/auth?client_id=46899977096215655&redirect_uri=' + encodeURIComponent('https://embed.gog.com/on_login_success?origin=client') + '&response_type=code&layout=client2';
const wk = async (q, opt = {}) => {
  const W = Store.steam; if (!W.workerUrl) throw new Error('najpierw skonfiguruj Workera (Import → Steam)');
  let r; try { r = await fetch(`${W.workerUrl}/?${q}`, { ...opt, headers: { 'X-Token': W.token || '', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } }); } catch (_) { throw new Error('Worker nie odpowiada albo ma stary kod – wklej nowy z worker/steam-worker.js'); }
  const j = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, j: j || {} };
};
function gogConnect(msg) {
  openDlg(`<h2>Połącz GOG</h2>
    ${msg ? `<p class="mut">${esc(msg)}</p>` : ''}
    <ol style="padding-left:20px;margin:8px 0">
      <li><a href="${GOG_LOGIN}" target="_blank" rel="noopener">Otwórz logowanie GOG</a> i zaloguj się na swoje konto (to oficjalna strona GOG – hasło wpisujesz tylko tam).</li>
      <li>Po zalogowaniu otworzy się prawie pusta strona. <b>Skopiuj cały adres z paska przeglądarki</b> (zaczyna się od <code>https://embed.gog.com/on_login_success</code>) i wklej poniżej.</li>
    </ol>
    <div class="f"><label class="w">Adres po zalogowaniu<input id="gogUrl" type="text" autocomplete="off" placeholder="https://embed.gog.com/on_login_success?origin=client&code=…"></label></div>
    <p class="mut" style="font-size:13px">Kod jest jednorazowy i ważny kilka minut. Worker wymieni go na token i zachowa go tylko u siebie (w magazynie KV w Cloudflare) – do aplikacji i na Dysk nie trafia. Token pozwala wyłącznie odczytać bibliotekę i statystyki. Dostęp odbierzesz przyciskiem „Odłącz GOG” albo zmieniając hasło GOG.</p>
    <div class="dbtn"><button id="gcX">Anuluj</button><button class="pri" id="gcGo">Połącz</button></div>`);
  $('gcX').onclick = closeDlg;
  $('gcGo').onclick = async () => {
    const v = $('gogUrl').value.trim(), code = (v.match(/[?&]code=([^&#\s]+)/) || [])[1] || (/^[\w-]{20,}$/.test(v) ? v : '');
    if (!code) { toast('Wklej cały adres ze strony po zalogowaniu – musi zawierać „code=”'); return; }
    $('gcGo').disabled = true; $('gcGo').textContent = 'Łączę…';
    try { const r = await wk('gogauth', { method: 'POST', body: JSON.stringify({ code }) }); if (!r.ok) throw new Error(r.j.error || 'błąd ' + r.status); toast('GOG połączony'); gogImport(); }
    catch (e) { $('gcGo').disabled = false; $('gcGo').textContent = 'Połącz'; toast('GOG: ' + e.message); }
  };
}
async function gogImport() {
  openDlg(`<h2>Import z GOG</h2><p>Pobieram bibliotekę i statystyki z GOG…</p>`);
  let r;
  try { r = await wk('gog=1'); } catch (e) { openDlg(`<h2>Import z GOG</h2><p>${esc(e.message)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; return; }
  if (r.j.needLogin) return gogConnect(r.status === 401 && /wygasło/.test(r.j.error || '') ? r.j.error : '');
  if (!r.ok) { openDlg(`<h2>Import z GOG</h2><p>${esc(r.j.error || 'Worker: błąd ' + r.status)}</p><div class="dbtn"><span></span><button id="x">Zamknij</button></div>`); $('x').onclick = closeDlg; return; }
  const games = r.j.games || [], all = Store.list();
  const byGog = new Map(all.filter(([, g]) => g.gogId).map(([id, g]) => [String(g.gogId), id])), idx = titleIndex(all), li = looseIndex(all), IG = ignoredSet();
  const achOf = a => a == null ? null : Array.isArray(a) ? [a.filter(Boolean).length, a.length] : typeof a === 'object' ? [a.unlocked ?? a.achieved ?? 0, a.total ?? a.count ?? 0] : typeof a === 'number' ? ['pct', a] : null;
  const upd = [], fresh = []; let skip = 0;
  for (const s of games) {
    if (!s || !s.title) continue;
    const h = Math.round((s.minutes || 0) / 6) / 10, id = byGog.get(String(s.id)) || matchTitle(idx, s.title, 'PC') || looseMatch(li, s.title);
    if (id) {
      const g = Store.get(id); let n = addPt({ ...g, gogId: s.id }, 'gog', h);
      n.stores = [...new Set([...storesOf(g), 'GOG'])];
      if (s.last && (!g.lastPlayed || s.last.slice(0, 10) > g.lastPlayed)) n.lastPlayed = s.last.slice(0, 10);
      const a = achOf(s.ach); if (a) n.achGog = a;
      if (!g.cover && s.image) n.cover = s.image;
      if (JSON.stringify(n) !== JSON.stringify(g)) upd.push([id, n]);
    } else if (IG.has({ title: s.title, plat: 'PC' })) skip++;
    else fresh.push({ ...s, name: s.title, h });
  }
  fresh.sort((a, b) => (b.minutes || 0) - (a.minutes || 0) || a.name.localeCompare(b.name, 'pl'));
  const played = games.filter(s => s.minutes > 0).length;
  openDlg(`<h2>Import z GOG${r.j.user ? ' · ' + esc(r.j.user) : ''}</h2>
    <p>Na GOG masz <b>${games.length}</b> gier${played ? `, w ${played} grałeś` : ''}. ${upd.length ? `Na półce zaktualizuję <b>${upd.length}</b> (sklep GOG, czas gry, ostatnia gra, osiągnięcia). ` : ''}${fresh.length ? `Nowe gry: <b>${fresh.length}</b>.` : 'Nie masz nowych gier.'}</p>${ignNote(skip)}
    ${r.j.statsErr ? `<p class="mut" style="font-size:14px">⚠️ ${esc(r.j.statsErr)}. Lista gier zaimportuje się bez czasu gry.</p>` : ''}
    ${fresh.length ? `<div class="acts"><button data-s="all">Zaznacz wszystkie</button><button data-s="none">Odznacz</button><button data-s="played">Tylko grane</button></div>
    <div class="imp">${fresh.map((s, i) => `<label><input type="checkbox" data-i="${i}" checked><span class="t">${esc(s.name)}</span><span class="h">${s.minutes ? esc(s.h + ' h') : 'nie grane'}</span></label>`).join('')}</div>${ignCk()}
    <div class="f" style="margin-top:12px"><label>Status nowych gier<select id="gSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <details style="margin-top:10px"><summary class="mut" style="font-size:13px">Dane techniczne (gdyby coś się nie zgadzało)</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:160px;overflow:auto">${esc(JSON.stringify(r.j.sample || null, null, 1).slice(0, 1500))}</pre></details>
    <div class="dbtn"><button id="gOut" class="ghost">Odłącz GOG</button><span><button id="gX">Anuluj</button><button class="pri" id="gGo">Zapisz</button></span></div>`);
  const boxes = () => [...$('dlg').querySelectorAll('.imp input')];
  const label = () => { const k = boxes().filter(b => b.checked).length; $('gGo').textContent = k ? `Importuj ${k} ${plural(k)}` : upd.length ? 'Zapisz zmiany' : 'Zamknij'; };
  $('dlg').addEventListener('change', label);
  $('dlg').querySelectorAll('[data-s]').forEach(b => b.onclick = () => { boxes().forEach(x => x.checked = b.dataset.s === 'all' || (b.dataset.s === 'played' && fresh[x.dataset.i].minutes > 0)); label(); });
  label();
  $('gX').onclick = closeDlg;
  $('gOut').onclick = async () => { if (!confirm('Odłączyć GOG? Worker usunie zapisany token.')) return; try { await wk('gogout', { method: 'POST', body: '{}' }); toast('GOG odłączony'); } catch (e) { toast('GOG: ' + e.message); } closeDlg(); };
  $('gGo').onclick = () => {
    const status = $('gSt') ? $('gSt').value : 'backlog';
    const add = boxes().filter(b => b.checked).map(b => fresh[b.dataset.i]).map(s => [Store.newId() + 'g' + s.id, {
      title: s.name, platform: 'PC', format: 'Cyfrowa', status, gogId: s.id, stores: ['GOG'], hours: s.h || null, pt: s.h ? { gog: s.h } : {}, added: today(), source: 'gog',
      ...(s.image ? { cover: s.image } : {}), ...(s.last ? { lastPlayed: s.last.slice(0, 10) } : {}), ...(achOf(s.ach) ? { achGog: achOf(s.ach) } : {}),
    }]);
    if (upd.length || add.length) Store.putMany([...upd, ...add]);
    const ign = ignUnchecked(fresh, '.imp input[data-i]', s => ({ title: s.name, platform: 'PC' }));
    closeDlg();
    if (upd.length || add.length) toast(`GOG: dodano ${add.length}, zaktualizowano ${upd.length}${ignToast(ign)}`); else if (ign) toast(`GOG: pomijane odtąd ${ign}`);
  };
}

/* ---------- GG.deals ---------- */
const GG_STORE = { 'Steam': 'Steam', 'GOG': 'GOG', 'Epic Games Launcher': 'Epic', 'Prime Gaming': 'Amazon', 'Microsoft Store': 'Microsoft Store', 'Nintendo eShop': 'Nintendo eShop', 'Other': 'Inne' };
const ggStore = s => GG_STORE[s] || s;
// GG.deals dopisuje platformę do tytułów konsolowych, np. „Wizordum Nintendo Switch”, „Forza Horizon 6 Xbox Series & PC”
const ggClean = t => String(t).replace(/\s+(Nintendo Switch(\s*2)?|Xbox(\s+(One|Series(\s+X\|S)?))?((\s*&\s*(Xbox\s+)?(One|Series|PC|Windows))*))\s*$/i, '').trim() || String(t);
function ggStatus(tags) {
  for (const t of tags.map(x => x.toLowerCase())) {
    if (/not\s*played|unplayed|never played/.test(t)) return 'backlog';
    if (t.includes('beaten') || t.includes('completed')) return 'completed';
    if (t.includes('maxed')) return 'maxed';
    if (t.includes('playing')) return 'playing';
    if (t.includes('played')) return 'backlog';
    if (t.includes('retired')) return 'retired';
    if (t.includes('shelved')) return 'shelved';
    if (t.includes('abandon') || t.includes('dropped')) return 'abandoned';
    if (t.includes('backlog')) return 'backlog';
  }
  return '';
}
function ggPlatform(g) {
  const p = g.platforms || '', s = g.stores || [];
  if (s.includes('Nintendo eShop') || (/Nintendo Switch/.test(p) && !/Windows|Mac|Linux/.test(p))) return 'Nintendo Switch 2';
  if ((s.length === 1 && s[0] === 'Microsoft Store' && /Xbox/.test(p)) || (/Xbox/.test(p) && !/Windows|Mac|Linux/.test(p))) return 'Xbox Series X';
  return 'PC';
}
const bookmarklet = () => 'javascript:' + encodeURIComponent('(' + polkaExport.toString() + ')()');

function ggPaste() {
  openDlg(`<h2>Import z GG.deals / Exophase</h2>
    <p>Na stronie kolekcji GG.deals albo na swoim profilu Exophase kliknij zakładkę „Półka gier – eksport”, potem „Kopiuj”, i wklej tutaj.</p>
    <div class="f"><label class="w">Skopiowane dane<textarea id="ggTxt" rows="6" placeholder='{"source":"gg.deals", …}'></textarea></label></div>
    <p class="mut" style="font-size:14px">Nie masz jeszcze zakładki? Przeciągnij ten przycisk na pasek zakładek: <a class="chip" id="ggBm" href="#">Półka gier – eksport</a></p>
    <div class="dbtn"><button id="ggX">Anuluj</button><button class="pri" id="ggNext">Dalej</button></div>`);
  $('ggBm').href = bookmarklet();
  $('ggBm').onclick = e => { e.preventDefault(); toast('Przeciągnij ten przycisk na pasek zakładek'); };
  $('ggX').onclick = closeDlg;
  $('ggNext').onclick = () => {
    let data;
    try { data = JSON.parse($('ggTxt').value.trim()); } catch (_) { toast('To nie wygląda na dane z zakładki – skopiuj je jeszcze raz'); return; }
    if (!data || !Array.isArray(data.games)) { toast('To nie wygląda na dane z zakładki'); return; }
    if (data.source === 'gg.deals') ggPreview(data.games.filter(g => g && g.title && g.ggId));
    else if (data.source === 'exophase') exoPreview(data.games.filter(g => g && g.title));
    else toast('Nieznane źródło danych');
  };
}

function ggPreview(rows) {
  const all = Store.list();
  const byGg = new Map(all.flatMap(([id, g]) => [g.ggId, ...(g.ggIds || [])].filter(Boolean).map(x => [String(x), id])));
  const idx = titleIndex(all);
  const IG = ignoredSet();
  const plan0 = rows.map(r => ({ r: { ...r, title: ggClean(r.title) }, stores: [...new Set((r.stores || []).map(ggStore))], id: byGg.get(String(r.ggId)) || matchTitle(idx, r.title, ggPlatform(r)) || null }));
  const plan = plan0.filter(x => x.id || !IG.has({ ggId: x.r.ggId, title: x.r.title, plat: ggPlatform(x.r) })), ggSkip = plan0.length - plan.length;
  const storeCount = {};
  plan.forEach(x => (x.stores.length ? x.stores : ['Inne']).forEach(s => storeCount[s] = (storeCount[s] || 0) + 1));
  const tagged = plan.filter(x => ggStatus(x.r.tags || [])).length;
  openDlg(`<h2>Import z GG.deals</h2>
    <p>W kolekcji jest <b>${plan.length}</b> gier (bez DLC). Na półce jest już <b>${plan.filter(x => x.id).length}</b> z nich (dopiszę sklepy, czas gry i oceny). ${tagged ? `<b>${tagged}</b> ma Twój tag statusu.` : ''}</p>${ignNote(ggSkip)}
    <h3>Ze sklepów</h3>
    <div class="imp" id="ggS">${Object.entries(storeCount).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<label><input type="checkbox" data-s="${esc(s)}" checked><span class="t">${esc(s)}</span><span class="h">${n}</span></label>`).join('')}</div>
    <div class="f" style="margin-top:12px"><label class="ck w"><input type="checkbox" id="ggOnlyTag"> Dodaj tylko gry z tagiem statusu (reszta pominięta)</label>
    <label class="w">Statusy gier, które już są na półce<select id="ggOver">
      <option value="never">Nie zmieniaj – zostaw moje statusy</option>
      <option value="backlog">Zmień tylko gry w Backlogu</option>
      <option value="always">Nadpisz statusami z GG.deals</option></select></label>
    <label class="w">Status nowych gier bez tagu<select id="ggSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}">${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>
    <div class="dbtn"><button id="ggX">Anuluj</button><button class="pri" id="ggGo">Importuj</button></div>`);
  const sel = () => {
    const on = new Set([...$('dlg').querySelectorAll('#ggS input')].filter(b => b.checked).map(b => b.dataset.s));
    const only = $('ggOnlyTag').checked;
    return plan.filter(x => (x.stores.length ? x.stores : ['Inne']).some(s => on.has(s)) && (x.id || !only || ggStatus(x.r.tags || [])));
  };
  const label = () => { const s = sel(), n = s.filter(x => !x.id).length, u = s.length - n; $('ggGo').textContent = `Dodaj ${n}, zaktualizuj ${u}`; };
  $('ggOver').value = Store.settings.ggOverwrite || 'never';
  $('ggOver').onchange = e => Store.setSettings({ ggOverwrite: e.target.value });
  $('dlg').addEventListener('change', label); label();
  $('ggX').onclick = closeDlg;
  $('ggGo').onclick = () => {
    const def = $('ggSt').value, out = [];
    // odczyt przed zamknięciem okna
    const acc = new Map();
    for (const { r, stores, id } of sel()) {
      const st = ggStatus(r.tags || []);
      const extra = (r.tags || []).filter(t => !ggStatus([t]));
      const cov = r.img && /^https:\/\/img\.gg\.deals\//.test(r.img) ? r.img.replace('_188xr88', '_376xr176') : '';
      const rating = r.rating ? Math.round(Number(r.rating) * 2) : null;
      const hrs = Math.round(Object.values(r.playtime || {}).reduce((a, b) => a + (Number(b) || 0), 0) * 10) / 10 || null;
      const d0 = r.details, det = d0 ? { scores: { meta: d0.meta ?? null, metaUser: d0.metaUser ?? null, oc: d0.oc ?? null, steam: d0.steam || '' }, hltb: d0.hltb || {} } : null;
      if (id) {
        const g = acc.get(id) || Store.get(id);
        const n = { ...g, ggId: g.ggId || r.ggId, ggIds: [...new Set([...(g.ggIds || []), g.ggId, r.ggId].filter(Boolean).map(String))], stores: [...new Set([...(g.stores || []), ...stores])] };
        const rp = ggPlatform(r); if (!platsOf(n).includes(rp) && !(pcLike(rp) && platsOf(n).some(pcLike))) n.platforms = [...platsOf(n), rp];
        const over = $('ggOver').value;
        if (st && st !== g.status && (over === 'always' || (over === 'backlog' && g.status === 'backlog'))) n.status = st;
        if (!n.rating && rating) n.rating = rating;
        if (!n.cover && cov) n.cover = cov;
        if (extra.length) n.ggTags = extra;
        let m = n;
        for (const [store, h] of Object.entries(r.playtime || {})) m = addPt(m, store, Number(h));
        if (det) { m.scores = det.scores; m.hltb = det.hltb; m.ggSlug = m.ggSlug || r.slug; }
        acc.set(id, m);
      } else {
        out.push([Store.newId(), {
          title: r.title, platform: ggPlatform(r), format: 'Cyfrowa', stores, status: st || def,
          rating, added: (r.added || '').slice(0, 10) || today(), ggId: r.ggId, ggSlug: r.slug, cover: cov, ggTags: extra.length ? extra : undefined, source: 'gg.deals',
          hours: hrs, pt: Object.fromEntries(Object.entries(r.playtime || {}).map(([k, v]) => [famOf(k), Number(v)])), scores: det ? det.scores : undefined, hltb: det ? det.hltb : undefined,
        }]);
      }
    }
    out.push(...acc.entries());
    Store.putMany(repairDupHours(idx, out)); closeDlg(); toast(`Zaimportowano ${out.length} gier z GG.deals`);
  };
}


/* ---------- Exophase ---------- */
const EXO_STORE = { steam: 'Steam', gog: 'GOG', epic: 'Epic', nintendo: 'Nintendo eShop', xbox: 'Microsoft Store' };
function exoPlatform(r) {
  if (r.env === 'nintendo') return 'Nintendo Switch 2';
  if (r.env === 'xbox' && (r.platforms || []).some(p => /Xbox/.test(p))) return 'Xbox Series X';
  return 'PC';
}
const ENV_LABEL = { nintendo: 'Nintendo Switch', xbox: 'Xbox', steam: 'Steam', gog: 'GOG', epic: 'Epic' };
function exoPreview(rows) {
  const all = Store.list();
  const idx = titleIndex(all);
  // jedna gra może mieć kilka wpisów (np. Steam i GOG) – łączymy po tytule i platformie
  const groups = new Map();
  for (const r of rows) {
    const plat = exoPlatform(r), k = tkey((r.title)) + '|' + (pcLike(plat) ? 'pc' : plat);
    if (!groups.has(k)) groups.set(k, { title: ggClean(r.title), plat, rows: [] });
    groups.get(k).rows.push(r);
  }
  const plan = [...groups.values()].map(g => ({ ...g, id: matchTitle(idx, g.title, g.plat),
    minutes: g.rows.reduce((a, r) => a + (r.minutes || 0), 0), last: Math.max(0, ...g.rows.map(r => r.last || 0)), main: g.rows.slice().sort((a, b) => (b.minutes || 0) - (a.minutes || 0))[0] }));
  const IG = ignoredSet();
  const matched = plan.filter(x => x.id), fresh0 = plan.filter(x => !x.id), fresh = fresh0.filter(x => !IG.has({ title: x.title, plat: x.plat })), exSkip = fresh0.length - fresh.length;
  const envCount = {};
  fresh.forEach(x => { const e = x.main.env || 'inne'; envCount[e] = (envCount[e] || 0) + 1; });
  openDlg(`<h2>Import z Exophase</h2>
    <p>Exophase zna <b>${plan.length}</b> Twoich gier. Na półce jest już <b>${matched.length}</b> z nich (dopiszę czas gry, datę ostatniej gry i osiągnięcia).</p>${ignNote(exSkip)}
    ${fresh.length ? `<h3>Gry, których nie ma na półce: ${fresh.length}</h3>
    <p class="mut" style="font-size:14px">To gry, w które grałeś, ale nie ma ich w Twojej kolekcji (np. z Game Pass, demo albo ze Switcha). Zaznacz platformy, z których chcesz je dodać.</p>
    <div class="imp" id="exS">${Object.entries(envCount).sort((a, b) => b[1] - a[1]).map(([e, n]) => `<label><input type="checkbox" data-e="${esc(e)}" ${e === 'nintendo' ? 'checked' : ''}><span class="t">${esc(ENV_LABEL[e] || e)}</span><span class="h">${n}</span></label>`).join('')}</div>
    <div class="f" style="margin-top:12px"><label class="ck w"><input type="checkbox" id="exMin" checked> Pomiń gry z czasem poniżej 30 minut</label>
    <label class="w">Status nowych gier<select id="exSt">${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${k === 'backlog' ? 'selected' : ''}>${l} – ${ST_HINT[k]}</option>`).join('')}</select></label></div>` : ''}
    <div class="dbtn"><button id="exX">Anuluj</button><button class="pri" id="exGo">Importuj</button></div>`);
  const pick = () => {
    const on = new Set([...$('dlg').querySelectorAll('#exS input')].filter(b => b.checked).map(b => b.dataset.e));
    const skip = $('exMin') && $('exMin').checked;
    return fresh.filter(x => on.has(x.main.env || 'inne') && !(skip && x.minutes < 30));
  };
  const label = () => { $('exGo').textContent = `Zaktualizuj ${matched.length}, dodaj ${fresh.length ? pick().length : 0}`; };
  $('dlg').addEventListener('change', label); label();
  $('exX').onclick = closeDlg;
  $('exGo').onclick = () => {
    const out = [], dt = ts => { if (!ts) return ''; const d = new Date(ts * 1000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
    const acc = new Map();
    for (const x of matched) {
      const g = acc.get(x.id) || Store.get(x.id);
      let n = { ...g };
      if (!platsOf(n).includes(x.plat)) n.platforms = [...platsOf(n), x.plat];
      for (const r of x.rows) n = addPt(n, r.env, Math.round((r.minutes || 0) / 6) / 10);
      if (x.last && dt(x.last) > (n.lastPlayed || '')) n.lastPlayed = dt(x.last);
      const ach = x.rows.filter(r => r.awards && r.awards[1]).map(r => r.awards);
      if (ach.length) { const a = ach.reduce((p, q) => [p[0] + q[0], p[1] + q[1]], [0, 0]); n.achievements = acc.has(x.id) && g.achievements ? [g.achievements[0] + a[0], g.achievements[1] + a[1]] : a; }
      acc.set(x.id, n);
    }
    out.push(...acc.entries());
    const st = $('exSt') ? $('exSt').value : 'backlog';
    for (const x of fresh.length ? pick() : []) {
      const ach = x.rows.filter(r => r.awards && r.awards[1]).map(r => r.awards);
      out.push([Store.newId(), {
        title: x.title, platform: x.plat, format: 'Cyfrowa', status: st, hours: Math.round(x.minutes / 6) / 10 || null,
        pt: Object.fromEntries(x.rows.filter(r => r.minutes).map(r => [famOf(r.env), Math.round(r.minutes / 6) / 10])),
        lastPlayed: dt(x.last), added: today(), source: 'exophase', exoEnv: [...new Set(x.rows.map(r => r.env))],
        achievements: ach.length ? ach.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]) : undefined,
      }]);
    }
    const fixed = repairDupHours(idx, out);
    if (fixed.length) Store.putMany(fixed);
    closeDlg(); toast(`Exophase: zapisano ${fixed.length} gier`);
  };
}

/* ---------- synchronizacja z Dyskiem ---------- */
let syncTimer = null, authBusy = false;
function setSync(txt) {
  const S = Store.settings, L = Store.local;
  $('syncBtn').textContent = txt || (!S.googleOn ? 'Tylko na tym urządzeniu' : L.lastSync ? 'Zsynchr. ' + new Date(L.lastSync).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : 'Nie zsynchronizowano');
}
function banner(html) { $('banner').innerHTML = html; }
async function doSync(interactive) {
  if (!Store.settings.googleOn) return;
  try {
    if (interactive && !G.hasValidToken()) await G.getToken(true);
    setSync('Synchronizuję…'); await G.syncData(); banner(''); setSync();
  } catch (e) {
    if (e.needAuth) { setSync('Sesja wygasła'); banner(`<div class="note"><span>Sesja Google wygasła. Dotknij dowolnego miejsca, aby ją odnowić.</span><button class="pri" id="reAuth">Połącz</button></div>`); }
    else { setSync('Błąd synchronizacji'); console.warn(e); }
  }
}
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => { if (Store.local.dirty) doSync(false); }, 1500); }
// Pierwsze dotknięcie po wygaśnięciu sesji (lub 5 min przed) odnawia ją oknem Google, które samo się zamyka.
document.addEventListener('pointerdown', () => {
  const S = Store.settings;
  if (!S.googleOn || authBusy || !navigator.onLine || G.expiresIn() > 5 * 60e3) return;
  authBusy = true;
  G.getToken(true, true).then(() => doSync(false)).catch(() => { }).finally(() => { authBusy = false; });
}, true);
$('syncBtn').onclick = () => doSync(true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && G.hasValidToken()) doSync(false); });
window.addEventListener('online', () => { if (G.hasValidToken()) doSync(false); });

/* ---------- zdarzenia ---------- */
$('pf').innerHTML = '<option value="">Wszystkie platformy</option>' + Object.keys(PF).map(p => `<option>${p}</option>`).join('');
$('addBtn').onclick = () => gameForm();
$('setBtn').onclick = settings;
$('steamBtn').onclick = () => {
  openDlg(`<h2>Import</h2><p>Skąd chcesz pobrać gry?</p>
    <div class="acts"><button class="pri" id="imSteam">Steam (z godzinami i rodziną)</button><button class="pri" id="imGog">GOG (bezpośrednio)</button><button class="pri" id="imEpic">Epic (bezpośrednio)</button><button class="pri" id="imXbox">Xbox (bezpośrednio)</button><button class="pri" id="imAmz">Amazon (bezpośrednio)</button><button class="pri" id="imGg">GG.deals / Exophase (zakładka)</button><button class="pri" id="imRw">Oceny z RAWG</button></div>
    <p class="mut" style="font-size:14px">GG.deals: wszystkie sklepy, statusy, czas gry z GOG, oceny i HowLongToBeat. Exophase: czas gry ze Switcha, Xboxa i innych platform oraz data ostatniej gry. RAWG: Metascore, ocena graczy i gatunki dla całej półki w kilka minut.</p>
    <div class="dbtn"><span></span><button id="imX">Anuluj</button></div>`);
  $('imSteam').onclick = steamImport; $('imGog').onclick = gogImport; $('imEpic').onclick = epicImport; $('imXbox').onclick = xboxImport; $('imAmz').onclick = amazonImport; $('imGg').onclick = ggPaste; $('imRw').onclick = rawgFetch; $('imX').onclick = closeDlg;
};
document.body.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (b) {
    e.stopPropagation(); const id = b.dataset.id, old = Store.get(id), g = { ...old };
    if (b.dataset.a === 'up' || b.dataset.a === 'down') { moveNext(id, b.dataset.a === 'up' ? -1 : 1); return; }
    if (b.dataset.a === 'unq') { removeNext(id); toast('Usunięto z Play Next'); return; }
    if (b.dataset.a === 'start') { g.status = 'playing'; g.started = today(); g.finished = ''; const wasQ = g.next; delete g.next; saveGame(id, g, old); if (wasQ) { const q = queue().map(([x]) => x); if (q.length) renumber(q); } }
    else if (b.dataset.a === 'fin') { setTimeout(() => offerMerge(id), 50); g.status = 'completed'; g.finished = today(); if (!g.started) g.started = today(); saveGame(id, g, old, 'Gratulacje! „' + g.title + '” ukończona'); }
    else if (b.dataset.a === 'today') { if (g.lastPlayed === today()) { toast('Dziś już zapisane'); return; } g.lastPlayed = today(); Store.put(id, g); toast(`„${g.title}”: zagrane dziś`, () => Store.put(id, old)); }
    else if (b.dataset.a === 'retire') { g.status = 'retired'; g.finished = today(); saveGame(id, g, old); }
    else if (b.dataset.a === 'shelve') { g.status = 'shelved'; saveGame(id, g, old); }
    else if (b.dataset.a === 'drop') { g.status = 'abandoned'; g.finished = today(); saveGame(id, g, old); }
    else gameView(id);
    return;
  }
  const f = e.target.closest('[data-f]'); if (f) {
    const k = f.dataset.f;
    if (k === 'all') { fInc.clear(); fExc.clear(); }
    else if (fInc.has(k)) { fInc.delete(k); fExc.add(k); }
    else if (fExc.has(k)) fExc.delete(k);
    else fInc.add(k);
    shown = PAGE; render(); return;
  }
  const j = e.target.closest('[data-j]'); if (j) { const a = j.dataset.j; jOn.has(a) ? jOn.delete(a) : jOn.add(a); if (!jOn.size) jOn.add(a); render(); return; }
  const lc = e.target.closest('[data-list]'); if (lc) { curListId = lc.dataset.list; render(); window.scrollTo(0, 0); return; }
  const ul = e.target.closest('[data-unlist]'); if (ul) { e.stopPropagation(); const id = ul.dataset.unlist, g = Store.get(id), lid = curListId; Store.put(id, { ...g, lists: (g.lists || []).filter(x => x !== lid) }); toast(`Usunięto „${g.title}” z listy`, () => Store.put(id, g)); return; }
  const al = e.target.closest('[data-addl]'); if (al) { const id = al.dataset.addl; addToList(curListId, [id]); const s = $('lSearch'); if (s) { s.value = ''; s.focus(); } return; }
  const sth = e.target.closest('[data-sth]'); if (sth) { const k = sth.dataset.sth; if (k === '__all') stHidden.clear(); else stHidden.has(k) ? stHidden.delete(k) : stHidden.add(k); try { localStorage.setItem('gry-sthidden', JSON.stringify([...stHidden])); } catch (_) { } render(); return; }
  const mb = e.target.closest('[data-m]'); if (mb) { const i = +mb.dataset.m; sMonth = sMonth === i ? null : i; render(); return; }
  if (e.target.id === 'dlAll') { sMonth = null; render(); return; }
  const ev = e.target.closest('[data-ev]'); if (ev) { editEvent(ev.dataset.ev, ev.dataset.src, ev.dataset.k, ev.dataset.d); return; }
  if (e.target.id === 'moreBtn') { shown += PAGE; render(); return; }
  const o = e.target.closest('[data-open]');
  if (o) { if (selecting && o.closest('#grid')) toggleSel(o.dataset.open, o); else gameView(o.dataset.open); }
});
document.body.addEventListener('keydown', e => {
  const o = e.target.closest && e.target.closest('[data-open],[data-ev]');
  if (o && e.target === o && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); o.click(); }
});
['q', 'pf', 'sf', 'sort', 'genre', 'fmt', 'hMin', 'hMax', 'mcMin', 'myMin', 'played', 'lastP', 'needData'].forEach(i => $(i).addEventListener('input', () => { shown = PAGE; render(); }));
$('jYear').addEventListener('input', render);
$('sYear').addEventListener('input', () => { sMonth = null; render(); });
const kOpen = o => { $('kol').classList.toggle('open', o); document.body.classList.toggle('kopen', o); $('fBtn').setAttribute('aria-expanded', o); if (o) $('kside').scrollTop = 0; else window.scrollTo(0, 0); };
$('fBtn').onclick = () => kOpen(!$('kol').classList.contains('open'));
$('kClose').onclick = () => kOpen(false); $('kDone').onclick = () => kOpen(false);
const setView = v => { viewMode = v; try { localStorage.setItem('gry-view', v); } catch (_) { } render(); };

$('adv').addEventListener('click', e => {
  const h = e.target.closest('[data-hq]'), m = e.target.closest('[data-mq]');
  if (h) { const [a, z] = h.dataset.hq.split('-'); const on = h.getAttribute('aria-pressed') === 'true'; $('hMin').value = on || a === '0' ? '' : a; $('hMax').value = on ? '' : z; }
  else if (m) { $('mcMin').value = m.getAttribute('aria-pressed') === 'true' ? '' : m.dataset.mq; }
  else if (e.target.id === 'advClear') { ['hMin', 'hMax', 'mcMin', 'myMin', 'played', 'lastP', 'tagIn'].forEach(i => $(i).value = ''); $('needData').checked = false; fTags.clear(); }
  else return;
  shown = PAGE; render();
});
$('sort').value = DEFAULT_SORT;
$('vGrid').onclick = () => setView('grid'); $('vList').onclick = () => setView('list');

Store.on(() => { render(); if (Store.local.dirty) scheduleSync(); });
route(); setSync();
G.preload();
if (Store.settings.googleOn) doSync(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
}
