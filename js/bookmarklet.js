/* Półka gier – skrypt zakładki „Półka gier – eksport”.
   Działa na stronie kolekcji GG.deals oraz na profilu Exophase. Zbiera dane i pokazuje je do skopiowania.
   Aplikacja zamienia tę funkcję w link javascript: (polkaExport.toString()). */
function polkaExport() {
  if (document.getElementById('polka-export')) return;
  const host = location.hostname;
  const isGG = /(^|\.)gg\.deals$/.test(host) && /\/collection\//.test(location.pathname);
  const isExo = /(^|\.)exophase\.com$/.test(host) && /^\/user\//.test(location.pathname);
  const gameM = /(^|\.)gg\.deals$/.test(host) && location.pathname.match(/\/game\/([^/]+)\/?$/);
  if (!isGG && !isExo && !gameM) { alert('Otwórz swoją kolekcję lub stronę gry na gg.deals albo swój profil na exophase.com i kliknij zakładkę jeszcze raz.'); return; }

  const box = document.createElement('div');
  box.id = 'polka-export';
  box.style.cssText = 'position:fixed;z-index:2147483647;inset:20px;max-width:640px;margin:auto;height:fit-content;max-height:90vh;overflow:auto;background:#fff;color:#17151b;border-radius:16px;padding:20px;font:16px/1.5 system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5)';
  document.body.appendChild(box);
  const el = (tag, text, css) => { const e = document.createElement(tag); if (text) e.textContent = text; if (css) e.style.cssText = css; return e; };
  const btn = (text, main) => el('button', text, 'font:600 16px system-ui;padding:10px 18px;margin:4px 8px 4px 0;border-radius:10px;cursor:pointer;border:1px solid ' + (main ? '#e3412b;background:#e3412b;color:#fff' : '#ccc;background:#fff;color:#17151b'));
  const status = t => { box.textContent = ''; box.append(el('b', 'Półka gier'), el('p', t)); };
  const txt = e => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  const hrs = s => {
    if (!s) return null;
    const h = (s.match(/(\d+)\s*h/) || [])[1], m = (s.match(/(\d+)\s*m(?!o)/) || [])[1];
    return h || m ? Math.round(((+h || 0) + (+m || 0) / 60) * 10) / 10 : null;
  };
  const num = s => { const m = String(s || '').match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

  function done(payload, count, extra) {
    const json = JSON.stringify(payload);
    box.textContent = '';
    box.append(el('b', 'Półka gier: ' + count + ' gier gotowych do przeniesienia'),
      el('p', 'Kliknij „Kopiuj”, a potem w aplikacji: Import → ' + (payload.source === 'exophase' ? 'Exophase' : 'GG.deals') + ' i wklej.'));
    if (extra) box.append(el('p', extra, 'font-size:14px;color:#6a6570'));
    const ta = el('textarea', '', 'width:100%;height:100px;font:12px monospace;margin:8px 0;border:1px solid #ccc;border-radius:8px');
    ta.value = json; ta.readOnly = true;
    const copy = btn('Kopiuj', true), close = btn('Zamknij');
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(json); } catch (_) { ta.select(); document.execCommand('copy'); }
      copy.textContent = 'Skopiowano ✓';
    };
    close.onclick = () => box.remove();
    box.append(ta, copy, close);
  }


  /* ---------- GG.deals: strona jednej gry – dane od razu do aplikacji ---------- */
  if (gameM) {
    const APP = 'https://filmowybb-create.github.io/gry/';
    const q = x => document.querySelector(x);
    const hl = {};
    document.querySelectorAll('#game-hltb .how-long-to-beat-single').forEach(e => { hl[txt(e.querySelector('.title'))] = hrs(txt(e.querySelector('.value'))); });
    const st = q('.game-info-steam-score-section');
    const h1 = q('h1');
    const data = {
      source: 'gg.deals-game', slug: gameM[1], title: h1 ? txt(h1).replace(/\s*(CD Key|Key|Steam Key)\s*$/i, '') : document.title,
      details: {
        meta: num(txt(q('.game-score-meta-value.game-score-square'))), metaUser: num(txt(q('.game-score-meta-value.game-score-circle'))),
        oc: num(txt(q('.opencritic-score'))), steam: st ? txt(st).replace(/^Steam:\s*/i, '') : '',
        hltb: { main: hl['Main Story'] || null, extra: hl['Main + Extra'] || null, comp: hl['Completionist'] || null },
      },
    };
    try { const c = JSON.parse(localStorage.getItem('polka-gg-details') || '{}'); c[data.slug] = { ...data.details, ts: Date.now() }; localStorage.setItem('polka-gg-details', JSON.stringify(c)); } catch (_) { }
    const url = APP + '#gg1=' + encodeURIComponent(JSON.stringify(data));
    const w = window.open(url, 'polka-gier');
    status(w ? 'Wysłano dane „' + data.title + '” do Półki gier.' : 'Przeglądarka zablokowała otwarcie aplikacji – kliknij poniżej.');
    const a = el('a', 'Otwórz w Półce gier', 'display:inline-block;font:600 16px system-ui;padding:10px 18px;border-radius:10px;background:#e3412b;color:#fff;text-decoration:none;margin-right:8px');
    a.href = url; a.target = 'polka-gier';
    const close = btn('Zamknij'); close.onclick = () => box.remove();
    box.append(a, close);
    if (w) setTimeout(() => box.remove(), 4000);
    return;
  }

  /* ---------- Exophase ---------- */
  if (isExo) {
    (async () => {
      status('Pobieram gry z Exophase…');
      const pe = document.querySelector('[data-playerid]');
      const pid = pe && pe.dataset.playerid;
      if (!pid) { status('Nie znalazłem identyfikatora gracza na tej stronie. Otwórz swój profil (exophase.com/user/NAZWA/) i spróbuj ponownie.'); return; }
      const games = [];
      try {
        for (let p = 1; p < 200; p++) {
          const j = await fetch('https://api.exophase.com/public/player/' + pid + '/games?page=' + p).then(r => r.json());
          if (!j.games || !j.games.length) break;
          for (const g of j.games) {
            const m = g.meta || {}, u = g.playtimeUnits || {};
            games.push({
              title: m.title, env: m.environment_slug, platforms: (m.platforms || []).map(x => x.name),
              minutes: (u.hours || 0) * 60 + (u.minutes || 0), last: g.lastplayed || 0, first: g.firstplayed || 0,
              percent: g.percent || 0, awards: [g.earned_awards || 0, g.total_awards || 0], img: g.resource_standard || '',
            });
          }
          status('Pobieram gry z Exophase… ' + games.length);
        }
      } catch (e) { status('Nie udało się pobrać danych z Exophase (' + e.message + ').'); return; }
      done({ source: 'exophase', v: 1, exported: new Date().toISOString(), games }, games.length);
    })();
    return;
  }

  /* ---------- GG.deals ---------- */
  const base = location.origin + location.pathname;
  const CACHE = 'polka-gg-details';
  const BLOCKED = 'GG.deals chwilowo wstrzymał pobieranie (zabezpieczenie przed botami). Odczekaj 15–30 minut, odśwież stronę – jeśli pojawi się weryfikacja „czy jesteś człowiekiem”, potwierdź ją – i uruchom zakładkę ponownie. Pobierze tylko brakujące gry.';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch (_) { }

  async function list() {
    const seen = new Map();
    for (const [type, kind] of [[1, 'game'], [3, 'bundle']]) {
      for (let p = 1; p < 400; p++) {
        const res = await fetch(base + '?type=' + type + '&sort=played_time&page=' + p, { credentials: 'include' });
        if (!res.ok || res.headers.get('cf-mitigated')) throw new Error(BLOCKED);
        const d = new DOMParser().parseFromString(await res.text(), 'text/html');
        const its = [...d.querySelectorAll('.collection-item')];
        for (const e of its) {
          const id = e.dataset.containerGameId;
          if (!id || seen.has(id)) continue;
          const time = e.querySelector('time[datetime]');
          const stars = (e.querySelector('.rating-stars') || { getAttribute: () => '' }).getAttribute('aria-label') || '';
          const img = e.querySelector('img');
          const play = {};
          e.querySelectorAll('[class*="time badge"]').forEach(b => {
            const store = txt(b.querySelector('.sr-only')) || 'Inne', h = hrs(b.textContent.replace(store, ''));
            if (h != null) play[store] = Math.max(play[store] || 0, h);
          });
          seen.set(id, {
            ggId: id, slug: e.dataset.gameName || '', title: e.dataset.gameTitle || txt(e.querySelector('.game-info-title')), kind,
            stores: [...new Set([...e.querySelectorAll('.collection-drms .drm .sr-only')].map(txt))],
            tags: [...new Set([...e.querySelectorAll('.badge-user-tag')].map(txt))],
            added: time ? time.getAttribute('datetime') : '',
            rating: (stars.match(/(\d+(?:\.\d+)?)\s*\/\s*5/) || [])[1] || '',
            platforms: [...e.querySelectorAll('.tag-platforms .sr-only')].map(x => x.textContent).join('').replace(/^\s*Platforms:\s*/i, ''),
            img: img ? (img.getAttribute('data-src') || img.getAttribute('src') || '') : '',
            playtime: play,
          });
        }
        status('Pobieram kolekcję… ' + seen.size);
        if (!its.length || !d.querySelector('a[href*="page=' + (p + 1) + '"]')) break;
      }
    }
    return [...seen.values()];
  }

  // Strona gry: oceny i HowLongToBeat. Czytamy tylko początek strony, do sekcji HLTB.
  async function details(slug) {
    const r = await fetch('/game/' + slug + '/', { credentials: 'include' });
    if (r.status === 429 || r.status === 403 || r.headers.get('cf-mitigated')) return 'blocked';
    if (!r.ok) return null;
    const rd = r.body.getReader(), dec = new TextDecoder();
    let s = '';
    for (;;) {
      const { done: end, value } = await rd.read();
      if (end) break;
      s += dec.decode(value, { stream: true });
      const i = s.indexOf('id="game-hltb"');
      if (i >= 0 && (s.indexOf('</section>', i) > 0 || s.length > i + 6000)) { rd.cancel().catch(() => { }); break; }
    }
    const d = new DOMParser().parseFromString(s, 'text/html'), q = x => d.querySelector(x);
    const hl = {};
    d.querySelectorAll('#game-hltb .how-long-to-beat-single').forEach(e => { hl[txt(e.querySelector('.title'))] = hrs(txt(e.querySelector('.value'))); });
    const st = q('.game-info-steam-score-section');
    return {
      meta: num(txt(q('.game-score-meta-value.game-score-square'))), metaUser: num(txt(q('.game-score-meta-value.game-score-circle'))),
      oc: num(txt(q('.opencritic-score'))), steam: st ? txt(st).replace(/^Steam:\s*/i, '') : '',
      hltb: { main: hl['Main Story'] || null, extra: hl['Main + Extra'] || null, comp: hl['Completionist'] || null },
      ts: Date.now(),
    };
  }

  status('Co pobrać?');
  const fast = btn('Szybko: lista, sklepy, statusy, czas gry', true);
  const full = btn('Pełny: też oceny i HowLongToBeat');
  const cached = Object.keys(cache).length;
  box.append(fast, full, el('p', 'Pełny eksport pobiera gry powoli, żeby GG.deals nie zablokował pobierania – przy pierwszym razie może to potrwać ok. 40 minut dla 1000 gier. Postęp jest zapamiętywany w tej przeglądarce, więc możesz przerwać w dowolnej chwili, a kolejne eksporty pobiorą tylko brakujące gry.' + (cached ? ' Zapamiętane: ' + cached + '.' : ''), 'font-size:14px;color:#6a6570'));
  const go = async withDetails => {
    let games;
    try { games = await list(); } catch (e) { status(e.message === BLOCKED ? BLOCKED : 'Nie udało się pobrać kolekcji (' + e.message + '). Odśwież stronę i spróbuj ponownie.'); return; }
    let note = '';
    if (withDetails) {
      const month = 30 * 864e5, todo = games.filter(g => g.slug && !(cache[g.slug] && Date.now() - cache[g.slug].ts < month));
      let n = 0, fail = 0, stop = false, blocked = false;
      const t0 = Date.now();
      box.textContent = '';
      const prog = el('p'), stopBtn = btn('Przerwij i eksportuj to, co już jest');
      stopBtn.onclick = () => { stop = true; stopBtn.disabled = true; stopBtn.textContent = 'Kończę…'; };
      box.append(el('b', 'Półka gier: oceny i HowLongToBeat'), prog, el('p', 'Pobieram powoli, gra po grze, żeby GG.deals nie zablokował pobierania. Możesz zostawić kartę otwartą i zająć się czymś innym. Postęp jest zapisywany – po przerwaniu następny raz zacznie od brakujących gier.', 'font-size:14px;color:#6a6570'), stopBtn);
      for (const g of todo) {
        if (stop) break;
        const left = todo.length - n, eta = n ? Math.ceil((Date.now() - t0) / n * left / 60000) : Math.ceil(left * 2.5 / 60);
        prog.textContent = 'Gra ' + (n + 1) + ' z ' + todo.length + ' – zostało ok. ' + eta + ' min.';
        let det = null;
        try { det = await details(g.slug); } catch (_) { det = null; }
        if (det === 'blocked') { blocked = true; break; }
        if (det) { cache[g.slug] = det; try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch (_) { } } else fail++;
        n++;
        await sleep(1800 + Math.random() * 1200);
      }
      const missing = todo.length - n;
      if (blocked) note = BLOCKED + ' Brakuje jeszcze ' + missing + ' gier – możesz już teraz zaimportować to, co jest.';
      else if (stop) note = 'Przerwano. Brakuje jeszcze ' + missing + ' gier – uruchom pełny eksport ponownie, gdy zechcesz.';
      if (fail) note += (note ? ' ' : '') + 'Dla ' + fail + ' gier nie udało się pobrać strony.';
    }
    for (const g of games) if (cache[g.slug]) { const { ts, ...det } = cache[g.slug]; g.details = det; }
    done({ source: 'gg.deals', v: 2, exported: new Date().toISOString(), games }, games.length, note);
  };
  fast.onclick = () => go(false);
  full.onclick = () => go(true);
}
