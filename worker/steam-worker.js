/*
 * Półka gier – pośrednik do Steam Web API (Cloudflare Worker, darmowy plan).
 *
 * Steam nie pozwala przeglądarce pytać swojego API bezpośrednio, a klucza API
 * nie wolno trzymać w kodzie strony. Ten Worker trzyma klucz u siebie
 * i zwraca aplikacji tylko listę Twoich gier.
 *
 * Zmienne w Cloudflare (Settings → Variables and Secrets):
 *   STEAM_API_KEY  (Secret)  – klucz z https://steamcommunity.com/dev/apikey
 *   STEAM_ID       (Text)    – Twój 64-bitowy SteamID (17 cyfr, zaczyna się od 7656…)
 *   APP_TOKEN      (Secret)  – dowolne długie hasło; to samo wpisujesz w aplikacji
 *   FAMILY         (Text)    – opcjonalnie: członkowie rodziny Steam, po przecinku –
 *                              SteamID64 albo nazwa z adresu profilu /id/NAZWA/
 *   ALLOWED_ORIGIN (Text)    – opcjonalnie, domyślnie https://filmowybb-create.github.io
 *   GG_DEALS_KEY   (Secret)  – opcjonalnie: klucz API GG.deals (inaczej aplikacja wysyła swój)
 *
 * Ceny: GET /?gg=APPID,APPID… zwraca odpowiedź API GG.deals (region pl).
 * Osiągnięcia Steam: GET /?ach=APPID,APPID… (do 40) → {data:{appid:[zdobyte,wszystkie]}}.
 * Steam App ID po tytule: GET /?steamsearch=tytuł → {items:[{id,name}]}.
 * Top 100 OpenCritic: GET /?octop=1 → {items:[{id,name,slug,score,date}]}.
 * Top 100 Metacritic: GET /?mctop=1 → lista „Best Games of All Time” z metacritic.com (2 strony po 50).
 */
const API = 'https://api.steampowered.com';
async function steam(path, params, key) {
  const q = new URLSearchParams({ format: 'json', key, ...params });
  const r = await fetch(`${API}/${path}?${q}`, { headers: { 'User-Agent': 'polka-gier' } });
  if (r.status === 401 || r.status === 403) throw new Error('Steam odrzucił klucz API (sprawdź STEAM_API_KEY)');
  if (!r.ok) throw new Error('Steam zwrócił błąd ' + r.status);
  return (await r.json().catch(() => ({}))).response || {};
}
async function owned(steamid, key) {
  const resp = await steam('IPlayerService/GetOwnedGames/v1/', { steamid, include_appinfo: '1', include_played_free_games: '1' }, key);
  return resp.games ? resp.games.map(g => ({ appid: g.appid, name: g.name, minutes: g.playtime_forever || 0, last: g.rtime_last_played || 0 })) : null;
}
async function family(list, key) {
  const items = String(list || '').split(/[\s,;]+/).map(s => s.trim().replace(/\/+$/, '').replace(/^.*\/(id|profiles)\//, '')).filter(Boolean);
  const ids = [];
  for (const it of items) {
    if (/^\d{17}$/.test(it)) { ids.push(it); continue; }
    const r = await steam('ISteamUser/ResolveVanityURL/v1/', { vanityurl: it }, key).catch(() => ({}));
    ids.push(r.steamid || ('?' + it));
  }
  const real = ids.filter(i => !i.startsWith('?'));
  const names = {};
  if (real.length) {
    const r = await fetch(`${API}/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(key)}&steamids=${real.join(',')}`).then(r => r.json()).catch(() => ({}));
    for (const p of (r.response && r.response.players) || []) names[p.steamid] = p.personaname;
  }
  return Promise.all(ids.map(async id => {
    if (id.startsWith('?')) return { steamid: '', name: id.slice(1), games: [], error: 'Nie znaleziono profilu' };
    const games = await owned(id, key).catch(() => null);
    return { steamid: id, name: names[id] || id, games: (games || []).map(g => ({ appid: g.appid, name: g.name })), error: games ? '' : 'Profil ma ukryte szczegóły gier' };
  }));
}
export default {
  async fetch(req, env) {
    const allowed = env.ALLOWED_ORIGIN || 'https://filmowybb-create.github.io';
    const cors = {
      'Access-Control-Allow-Origin': allowed,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Token, X-GG-Key',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET') return json({ error: 'Tylko GET' }, 405);
    if (!env.APP_TOKEN || req.headers.get('X-Token') !== env.APP_TOKEN) return json({ error: 'Zły token aplikacji' }, 401);
    const url = new URL(req.url);
    if (url.searchParams.has('mctop')) {
      const items = [], seen = new Set(), dec = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      for (let page = 1; page <= 2; page++) {
        const r = await fetch(`https://www.metacritic.com/browse/game/all/all/all-time/metascore/?page=${page}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'Accept': 'text/html', 'Accept-Language': 'en-US,en' } });
        if (!r.ok) return json({ error: 'Metacritic zwrócił błąd ' + r.status }, 502);
        const html = await r.text();
        // każda karta gry zaczyna się od linku /game/<slug>/
        const parts = html.split(/<a[^>]+href="\/game\//).slice(1);
        for (const p of parts) {
          const slug = (p.match(/^([^/"?#]+)/) || [])[1];
          if (!slug || seen.has(slug)) continue;
          const head = p.match(/titleHeading[^>]*>([\s\S]*?)<\/h3>/) || p.match(/<h3[^>]*>([\s\S]*?)<\/h3>/);
          if (!head) continue;
          const title = dec(head[1]).replace(/^\d+\.\s*/, '');
          const sc = p.match(/Metascore (\d{1,3})/i) || p.match(/c-siteReviewScore[^>]*>[\s\S]{0,200}?<span[^>]*>\s*(\d{1,3})\s*</) || p.match(/>\s*(\d{1,3})\s*<\/span>(?:\s*<\/div>)*[\s\S]{0,300}?Metascore/);
          if (!title || !sc) continue;
          const dt = p.match(/>\s*([A-Z][a-z]{2} \d{1,2}, \d{4})\s*</);
          seen.add(slug);
          items.push({ slug, name: title.replace(/\s*\((19|20)\d\d\)$/, ''), score: +sc[1], date: dt ? dt[1] : ((title.match(/\(((19|20)\d\d)\)$/) || [])[1] || '') });
          if (items.length >= 100) break;
        }
        if (items.length >= 100) break;
      }
      if (items.length < 10) return json({ error: 'Nie udało się odczytać listy z Metacritic (' + items.length + ')' }, 502);
      return json({ items });
    }
    if (url.searchParams.has('octop')) {
      // lista „Best Games of All Time” ze strony OpenCritic (5 stron po 20 gier)
      const items = [], dec = s => s.replace(/&amp;/g, '&').replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
      for (let page = 1; page <= 5; page++) {
        const r = await fetch(`https://opencritic.com/browse/all/all-time/score?page=${page}`, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36', 'Accept': 'text/html', 'Accept-Language': 'en' } });
        if (!r.ok) return json({ error: 'OpenCritic zwrócił błąd ' + r.status }, 502);
        const html = await r.text(), rows = html.split('game-row align-items-center').slice(1);
        for (const p of rows) {
          const sc = p.match(/inner-orb[^>]*>\s*(\d+)/), gm = p.match(/class="game-name[^"]*"[^>]*>\s*<a[^>]*href="\/game\/(\d+)\/([^"]+)"[^>]*>([^<]+)</);
          if (!gm) continue;
          const pf = p.match(/class="platforms[^"]*"[^>]*>([^<]*)</), ge = p.match(/class="genres[^"]*"[^>]*>([^<]*)</), dt = p.match(/first-release-date[^"]*"[^>]*>\s*<span[^>]*>([^<]+)</);
          items.push({ id: +gm[1], slug: gm[2], name: dec(gm[3]), score: sc ? +sc[1] : null, date: dt ? dec(dt[1]) : '', plats: pf ? dec(pf[1]) : '', genres: ge ? dec(ge[1]) : '' });
        }
        if (rows.length < 20) break;
      }
      if (!items.length) return json({ error: 'Nie udało się odczytać listy z OpenCritic' }, 502);
      return json({ items });
    }
    if (url.searchParams.has('steamsearch')) {
      const term = (url.searchParams.get('steamsearch') || '').slice(0, 100);
      const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=english&cc=pl`);
      const body = await r.json().catch(() => null);
      return json({ items: ((body && body.items) || []).filter(x => x.type === 'app').slice(0, 10).map(x => ({ id: x.id, name: x.name })) });
    }
    if (url.searchParams.has('ach')) {
      if (!env.STEAM_API_KEY || !env.STEAM_ID) return json({ error: 'Brak STEAM_API_KEY lub STEAM_ID w ustawieniach Workera' }, 500);
      // limit Cloudflare: 50 zapytań na jedno wywołanie Workera
      const ids = url.searchParams.get('ach').split(',').filter(x => /^\d+$/.test(x)).slice(0, 40), data = {};
      let priv = false;
      await Promise.all(ids.map(async id => {
        try {
          const r = await fetch(`https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?appid=${id}&key=${env.STEAM_API_KEY}&steamid=${env.STEAM_ID}`);
          const b = await r.json().catch(() => null), a = b && b.playerstats && b.playerstats.achievements;
          if (r.status === 403 || (b && b.playerstats && /private/i.test(b.playerstats.error || ''))) priv = true;
          data[id] = Array.isArray(a) && a.length ? [a.filter(x => x.achieved).length, a.length] : null;
        } catch (_) { data[id] = null; }
      }));
      if (priv && Object.values(data).every(v => !v)) return json({ error: 'Steam nie udostępnia osiągnięć – ustaw w prywatności Steam „Szczegóły gier” na Publiczne' }, 403);
      return json({ data });
    }
    if (url.searchParams.has('gg')) {
      const ids = url.searchParams.get('gg').split(',').filter(x => /^\d+$/.test(x)).slice(0, 100);
      const key = env.GG_DEALS_KEY || req.headers.get('X-GG-Key');
      if (!ids.length || !key) return json({ error: 'Brak identyfikatorów gier albo klucza GG.deals' }, 400);
      const r = await fetch(`https://api.gg.deals/v1/prices/by-steam-app-id/?ids=${ids.join(',')}&region=pl&key=${encodeURIComponent(key)}`, { headers: { 'User-Agent': 'polka-gier' } });
      const body = await r.json().catch(() => null);
      if (!r.ok || !body) return json({ error: (body && body.data && body.data.message) || 'GG.deals zwrócił błąd ' + r.status }, 502);
      return json(body);
    }
    if (!env.STEAM_API_KEY || !env.STEAM_ID) return json({ error: 'Brak STEAM_API_KEY lub STEAM_ID w ustawieniach Workera' }, 500);

    try {
      const games = await owned(env.STEAM_ID, env.STEAM_API_KEY);
      if (!games) return json({ error: 'Steam nie zwrócił listy gier. Sprawdź STEAM_ID i czy w ustawieniach prywatności Steam „Szczegóły gier” nie są ustawione na „Prywatne”.' }, 404);
      const fam = env.FAMILY ? await family(env.FAMILY, env.STEAM_API_KEY) : [];
      return json({ count: games.length, games, family: fam });
    } catch (e) {
      return json({ error: e.message || 'Steam nie odpowiada' }, 502);
    }
  },
};
