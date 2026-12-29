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
 * GOG (wymaga magazynu KV podpiętego jako KV):
 *   POST /?gogauth  {code}  – jednorazowo: wymienia kod z logowania GOG na token (token zostaje w KV, nie wraca do aplikacji)
 *   GET  /?gog=1            – gry z GOG, czas gry, osiągnięcia, ostatnia gra
 *   POST /?gogout           – usuwa token GOG z KV
 * Epic (też KV): POST /?epicauth {code} · GET /?epic=1 (gry + czas gry) · GET /?epicnames=ns:id,… (tytuły, do 40) · POST /?epicout
 * Xbox (też KV): POST /?xboxauth {code} · GET /?xbox=1 (grane gry, czas gry, osiągnięcia, ostatnia gra) · POST /?xboxout
 * Amazon Games (też KV): GET /?amzstart (link logowania) · POST /?amzauth {url} · GET /?amazon=1 (lista gier) · POST /?amzout
 * Osiągnięcia Steam: GET /?ach=APPID,APPID… (do 40) → {data:{appid:[zdobyte,wszystkie]}}.
 * Steam App ID po tytule: GET /?steamsearch=tytuł → {items:[{id,name}]}.
 * Okładki Steam: GET /?steamimg=id1,id2,… (do 40) → {items:{id: header_image}} – nowe gry mają obrazki pod adresem z hashem.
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
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Token, X-GG-Key, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET' && req.method !== 'POST') return json({ error: 'Tylko GET i POST' }, 405);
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
    if (url.searchParams.has('steamimg')) {
      const ids = (url.searchParams.get('steamimg') || '').split(',').map(x => x.trim()).filter(x => /^\d{1,9}$/.test(x)).slice(0, 40);
      const items = {};
      await Promise.all(ids.map(async id => {
        try {
          const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&filters=basic&l=english`);
          const d = ((await r.json().catch(() => null)) || {})[id];
          const u = d && d.success && d.data && d.data.header_image;
          if (u && /^https:\/\/[\w.-]+\.steamstatic\.com\//.test(u)) items[id] = u.split('?')[0];
          else items[id] = '';
        } catch (_) { }
      }));
      return json({ items });
    }
    if (url.searchParams.has('steamsearch')) {
      const term = (url.searchParams.get('steamsearch') || '').slice(0, 100);
      const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=english&cc=pl`);
      const body = await r.json().catch(() => null);
      return json({ items: ((body && body.items) || []).filter(x => x.type === 'app').slice(0, 10).map(x => ({ id: x.id, name: x.name })) });
    }
    // ---------- Amazon Games (rejestracja urządzenia jak Amazon Games App; tokeny tylko w KV Workera) ----------
    if (['amzstart', 'amzauth', 'amzout', 'amazon'].some(k => url.searchParams.has(k))) {
      if (!env.KV) return json({ error: 'Worker nie ma magazynu KV (Settings → Bindings → KV namespace, nazwa zmiennej: KV)' }, 500);
      const DT = 'A2UMVHOX7UP4V7', UA = 'com.amazon.agslauncher.win/3.0.9202.1';
      const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const hex = s => [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
      const sha = async s => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      if (url.searchParams.has('amzout')) { await env.KV.delete('amazon'); await env.KV.delete('amazon_pending'); return json({ ok: true }); }
      if (url.searchParams.has('amzstart')) {
        const serial = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
        const verifier = b64u(crypto.getRandomValues(new Uint8Array(32))), challenge = b64u(await sha(verifier)), clientId = hex(serial + '#' + DT);
        await env.KV.put('amazon_pending', JSON.stringify({ serial, verifier, clientId }), { expirationTtl: 1800 });
        const q = new URLSearchParams({ 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select', 'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
          'openid.mode': 'checkid_setup', 'openid.oa2.scope': 'device_auth_access', 'openid.ns.oa2': 'http://www.amazon.com/ap/ext/oauth/2', 'openid.oa2.response_type': 'code', 'openid.oa2.code_challenge_method': 'S256',
          'openid.oa2.client_id': 'device:' + clientId, 'language': 'en_US', 'marketPlaceId': 'ATVPDKIKX0DER', 'openid.return_to': 'https://www.amazon.com', 'openid.pape.max_auth_age': '0',
          'openid.assoc_handle': 'amzn_sonic_games_launcher', 'pageId': 'amzn_sonic_games_launcher', 'openid.oa2.code_challenge': challenge });
        return json({ url: 'https://www.amazon.com/ap/signin?' + q.toString() });
      }
      if (url.searchParams.has('amzauth')) {
        const b = await req.json().catch(() => ({})), m = String(b.url || '').match(/openid\.oa2\.authorization_code=([^&#\s]+)/);
        const p = JSON.parse(await env.KV.get('amazon_pending') || 'null');
        if (!m) return json({ error: 'W adresie nie ma kodu logowania Amazon (openid.oa2.authorization_code)' }, 400);
        if (!p) return json({ error: 'Logowanie wygasło – kliknij „Otwórz logowanie Amazon” jeszcze raz' }, 400);
        const r = await fetch('https://api.amazon.com/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Accept: 'application/json' }, body: JSON.stringify({
          auth_data: { authorization_code: decodeURIComponent(m[1]), client_domain: 'DeviceLegacy', client_id: p.clientId, code_algorithm: 'SHA-256', code_verifier: p.verifier, use_global_authentication: false },
          registration_data: { app_name: 'AGSLauncher for Windows', app_version: '1.0.0', device_model: 'Windows', device_name: null, device_serial: p.serial, device_type: DT, domain: 'Device', os_version: '10.0.19044.0' },
          requested_extensions: ['customer_info', 'device_info'], requested_token_type: ['bearer', 'mac_dms'], user_context_map: {} }) });
        const t = await r.json().catch(() => null), bt = t && t.response && t.response.success && t.response.success.tokens && t.response.success.tokens.bearer;
        if (!r.ok || !bt || !bt.refresh_token) return json({ error: 'Amazon nie przyjął logowania (' + ((t && t.response && t.response.error && t.response.error.message) || r.status) + ')' }, 400);
        await env.KV.put('amazon', JSON.stringify({ refresh: bt.refresh_token, serial: p.serial }));
        await env.KV.delete('amazon_pending');
        return json({ ok: true });
      }
      const saved = JSON.parse(await env.KV.get('amazon') || 'null');
      if (!saved) return json({ error: 'Amazon nie jest połączony', needLogin: true }, 401);
      const tr = await fetch('https://api.amazon.com/auth/token', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify({ app_name: 'AGSLauncher for Windows', app_version: '1.0.0', source_token: saved.refresh, requested_token_type: 'access_token', source_token_type: 'refresh_token' }) });
      const tk = await tr.json().catch(() => null);
      if (!tr.ok || !tk || !tk.access_token) { await env.KV.delete('amazon'); return json({ error: 'Logowanie Amazon wygasło – połącz konto jeszcze raz', needLogin: true }, 401); }
      const hw = [...new Uint8Array(await sha(saved.serial))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      const games = new Map(); let next = null;
      for (let i = 0; i < 30; i++) {
        const r = await fetch('https://gaming.amazon.com/api/distribution/entitlements', { method: 'POST', headers: { 'X-Amz-Target': 'com.amazon.animusdistributionservice.entitlement.AnimusEntitlementsService.GetEntitlements', 'x-amzn-token': tk.access_token, 'User-Agent': UA, 'Content-Type': 'application/json', 'Content-Encoding': 'amz-1.0' },
          body: JSON.stringify({ Operation: 'GetEntitlements', clientId: 'Sonic', syncPoint: null, nextToken: next, maxResults: 50, productIdFilter: null, keyId: 'd5dc8b8b-86c8-4fc4-ae93-18c0def5314d', hardwareHash: hw }) });
        const b = await r.json().catch(() => null);
        if (!r.ok || !b) return json({ error: 'Amazon nie zwrócił listy gier (' + r.status + ')' }, 502);
        (b.entitlements || []).forEach(e => { const p = e.product || {}; if (p.title && !games.has(p.id)) games.set(p.id, { id: p.id, title: p.title, img: ((p.productDetail && p.productDetail.details) || {}).logoUrl || '' }); });
        next = b.nextToken; if (!next) break;
      }
      return json({ games: [...games.values()] });
    }
    // ---------- Xbox (logowanie kontem Microsoft jak aplikacje Xbox; token tylko w KV Workera) ----------
    if (['xboxauth', 'xboxout', 'xbox'].some(k => url.searchParams.has(k))) {
      if (!env.KV) return json({ error: 'Worker nie ma magazynu KV (Settings → Bindings → KV namespace, nazwa zmiennej: KV)' }, 500);
      const CID = '000000004C12AE6F', REDIR = 'https://login.live.com/oauth20_desktop.srf', SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL';
      const live = body => fetch('https://login.live.com/oauth20_token.srf', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      if (url.searchParams.has('xboxout')) { await env.KV.delete('xbox'); return json({ ok: true }); }
      if (url.searchParams.has('xboxauth')) {
        const b = await req.json().catch(() => ({})), code = String(b.code || '').trim();
        if (!/^[\w.!*$-]{10,}$/.test(code)) return json({ error: 'To nie wygląda na kod z logowania Microsoft' }, 400);
        const r = await live(`client_id=${CID}&code=${encodeURIComponent(code)}&grant_type=authorization_code&redirect_uri=${encodeURIComponent(REDIR)}&scope=${encodeURIComponent(SCOPE)}`);
        const t = await r.json().catch(() => null);
        if (!r.ok || !t || !t.refresh_token) return json({ error: 'Microsoft nie przyjął kodu (' + ((t && t.error_description) || r.status) + ') – kod jest ważny kilka minut, zaloguj się jeszcze raz' }, 400);
        await env.KV.put('xbox', JSON.stringify({ refresh: t.refresh_token }));
        return json({ ok: true });
      }
      const saved = JSON.parse(await env.KV.get('xbox') || 'null');
      if (!saved) return json({ error: 'Xbox nie jest połączony', needLogin: true }, 401);
      const tr = await live(`client_id=${CID}&refresh_token=${encodeURIComponent(saved.refresh)}&grant_type=refresh_token&redirect_uri=${encodeURIComponent(REDIR)}&scope=${encodeURIComponent(SCOPE)}`);
      const tk = await tr.json().catch(() => null);
      if (!tr.ok || !tk || !tk.access_token) { await env.KV.delete('xbox'); return json({ error: 'Logowanie Microsoft wygasło – połącz konto jeszcze raz', needLogin: true }, 401); }
      await env.KV.put('xbox', JSON.stringify({ refresh: tk.refresh_token || saved.refresh }));
      const J = { 'Content-Type': 'application/json', 'x-xbl-contract-version': '1' };
      const ur = await fetch('https://user.auth.xboxlive.com/user/authenticate', { method: 'POST', headers: J, body: JSON.stringify({ RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT', Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: tk.access_token } }) });
      const ut = await ur.json().catch(() => null);
      if (!ur.ok || !ut || !ut.Token) return json({ error: 'Xbox Live nie przyjął logowania (' + ur.status + ')' }, 502);
      const xr = await fetch('https://xsts.auth.xboxlive.com/xsts/authorize', { method: 'POST', headers: J, body: JSON.stringify({ RelyingParty: 'http://xboxlive.com', TokenType: 'JWT', Properties: { UserTokens: [ut.Token], SandboxId: 'RETAIL' } }) });
      const xt = await xr.json().catch(() => null);
      if (!xr.ok || !xt || !xt.Token) return json({ error: 'Xbox Live odmówił dostępu (' + ((xt && xt.XErr) || xr.status) + ')' + (xt && xt.XErr === 2148916233 ? ' – to konto Microsoft nie ma profilu Xbox' : '') }, 502);
      const claim = (xt.DisplayClaims && xt.DisplayClaims.xui && xt.DisplayClaims.xui[0]) || {}, AUTH = `XBL3.0 x=${claim.uhs};${xt.Token}`;
      let xuid = claim.xid, gamertag = claim.gtg || '';
      if (!xuid) {
        const pr = await fetch('https://profile.xboxlive.com/users/me/profile/settings?settings=Gamertag', { headers: { Authorization: AUTH, 'x-xbl-contract-version': '3' } });
        const pb = await pr.json().catch(() => null), u = pb && pb.profileUsers && pb.profileUsers[0];
        if (u) { xuid = u.id; gamertag = ((u.settings || [])[0] || {}).value || gamertag; }
      }
      if (!xuid) return json({ error: 'Nie udało się odczytać identyfikatora konta Xbox' }, 502);
      const hr = await fetch(`https://titlehub.xboxlive.com/users/xuid(${xuid})/titles/titlehistory/decoration/achievement,image,detail`, { headers: { Authorization: AUTH, 'x-xbl-contract-version': '2', 'Accept-Language': 'en-US' } });
      const hb = await hr.json().catch(() => null);
      if (!hr.ok || !hb) return json({ error: 'Xbox nie zwrócił historii gier (' + hr.status + ')' }, 502);
      const titles = (hb.titles || []).filter(t => t.type === 'Game' && (t.devices || []).some(d => /Xbox|PC|Win32/i.test(d)));
      const mins = {};
      for (let i = 0; i < titles.length; i += 100) {
        try {
          const sr = await fetch('https://userstats.xboxlive.com/batch', { method: 'POST', headers: { Authorization: AUTH, 'x-xbl-contract-version': '2', 'Content-Type': 'application/json' },
            body: JSON.stringify({ arrangebyfield: 'xuid', xuids: [xuid], stats: titles.slice(i, i + 100).map(t => ({ name: 'MinutesPlayed', titleid: t.titleId })) }) });
          const sb = await sr.json().catch(() => null), st = sb && sb.statlistscollection && sb.statlistscollection[0] && sb.statlistscollection[0].stats;
          (st || []).forEach(x => { if (x.value) mins[x.titleid] = +x.value; });
        } catch (_) { }
      }
      return json({ user: gamertag, games: titles.map(t => ({ id: t.titleId, title: t.name, devices: t.devices || [], img: t.displayImage || '', last: (t.titleHistory && t.titleHistory.lastTimePlayed) || '',
        ach: t.achievement ? [t.achievement.currentAchievements || 0, t.achievement.totalAchievements || 0, t.achievement.currentGamerscore || 0, t.achievement.totalGamerscore || 0] : null, minutes: mins[t.titleId] || 0 })) });
    }
    // ---------- Epic (logowanie jak Epic Games Launcher; token tylko w KV Workera) ----------
    if (['epicauth', 'epicout', 'epic', 'epicnames'].some(k => url.searchParams.has(k))) {
      if (!env.KV) return json({ error: 'Worker nie ma magazynu KV (Settings → Bindings → KV namespace, nazwa zmiennej: KV)' }, 500);
      const OAUTH = 'https://account-public-service-prod03.ol.epicgames.com/account/api/oauth/token';
      const BASIC = 'Basic ' + btoa('34a02cf8f4414e29b15921876da36f9a:daafbccc737745039dffe53d94fc76cf');
      const tokenReq = body => fetch(OAUTH, { method: 'POST', headers: { Authorization: BASIC, 'Content-Type': 'application/x-www-form-urlencoded' }, body });
      if (url.searchParams.has('epicout')) { await env.KV.delete('epic'); return json({ ok: true }); }
      if (url.searchParams.has('epicauth')) {
        const b = await req.json().catch(() => ({})), code = String(b.code || '').trim();
        if (!/^[a-f0-9]{20,}$/i.test(code)) return json({ error: 'To nie wygląda na kod z logowania Epic (authorizationCode)' }, 400);
        const r = await tokenReq(`grant_type=authorization_code&code=${encodeURIComponent(code)}&token_type=eg1`);
        const t = await r.json().catch(() => null);
        if (!r.ok || !t || !t.refresh_token) return json({ error: 'Epic nie przyjął kodu (' + ((t && t.errorMessage) || r.status) + ') – kod jest ważny kilka minut, zaloguj się jeszcze raz' }, 400);
        await env.KV.put('epic', JSON.stringify({ refresh: t.refresh_token, account: t.account_id, name: t.displayName || '' }));
        return json({ ok: true });
      }
      const saved = JSON.parse(await env.KV.get('epic') || 'null');
      if (!saved) return json({ error: 'Epic nie jest połączony', needLogin: true }, 401);
      const tr = await tokenReq(`grant_type=refresh_token&refresh_token=${encodeURIComponent(saved.refresh)}&token_type=eg1`);
      const tk = await tr.json().catch(() => null);
      if (!tr.ok || !tk || !tk.access_token) { await env.KV.delete('epic'); return json({ error: 'Logowanie Epic wygasło – połącz konto jeszcze raz', needLogin: true }, 401); }
      await env.KV.put('epic', JSON.stringify({ refresh: tk.refresh_token || saved.refresh, account: tk.account_id || saved.account, name: tk.displayName || saved.name }));
      const H = { Authorization: 'Bearer ' + tk.access_token };
      if (url.searchParams.has('epicnames')) {
        const ids = url.searchParams.get('epicnames').split(',').map(x => x.split(':')).filter(x => x.length === 2 && /^[\w-]+$/.test(x[0]) && /^\w+$/.test(x[1])).slice(0, 40), names = {};
        await Promise.all(ids.map(async ([ns, id]) => {
          try {
            const r = await fetch(`https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace/${ns}/bulk/items?id=${id}&includeDLCDetails=true&includeMainGameDetails=true&country=PL&locale=pl`, { headers: H });
            const b = await r.json().catch(() => null), it = b && b[id];
            if (it) names[ns + ':' + id] = { title: it.title, dlc: !!(it.mainGameItem || (it.categories || []).some(c => /addons|dlc/i.test(c.path))), img: ((it.keyImages || []).find(k => /DieselGameBoxTall|OfferImageWide|DieselGameBox/.test(k.type)) || {}).url || '' };
          } catch (_) { }
        }));
        return json({ names });
      }
      const recs = [], raw = [];
      let cursor = '', total = 0;
      for (let i = 0; i < 20; i++) {
        const r = await fetch(`https://library-service.live.use1a.on.epicgames.com/library/api/public/items?includeMetadata=true${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { headers: H });
        const b = await r.json().catch(() => null);
        if (!r.ok || !b) return json({ error: 'Epic nie zwrócił biblioteki (' + r.status + ')' }, 502);
        total += (b.records || []).length; if (raw.length < 3) raw.push(...(b.records || []).slice(0, 3 - raw.length));
        (b.records || []).forEach(x => { if (x.namespace !== 'ue' && x.catalogItemId && x.recordType !== 'DLC') recs.push({ ns: x.namespace, id: x.catalogItemId, app: x.appName || x.catalogItemId, sandbox: x.sandboxName || x.productId || '' }); });
        cursor = b.responseMetadata && b.responseMetadata.nextCursor;
        if (!cursor) break;
      }
      let play = {};
      try {
        const r = await fetch(`https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/${saved.account}/all`, { headers: H });
        const b = await r.json().catch(() => null);
        if (Array.isArray(b)) b.forEach(x => { play[x.artifactId] = (play[x.artifactId] || 0) + (x.totalTime || 0); });
      } catch (_) { }
      return json({ user: saved.name, total, raw, playCount: Object.keys(play).length, games: recs.map(x => ({ ...x, minutes: Math.round((play[x.app] || 0) / 60) })) });
    }
    // ---------- GOG (logowanie jak GOG Galaxy; token tylko w KV Workera) ----------
    const GOG_ID = '46899977096215655', GOG_SECRET = '9d85c43b1482497dbbce61f6e4aa173a433796eeae2ca8c5f6129f2dc4de46d9', GOG_REDIR = 'https://embed.gog.com/on_login_success?origin=client';
    if (url.searchParams.has('gogauth') || url.searchParams.has('gogout') || url.searchParams.has('gog')) {
      if (!env.KV) return json({ error: 'Worker nie ma magazynu KV (Settings → Bindings → KV namespace, nazwa zmiennej: KV)' }, 500);
      if (url.searchParams.has('gogout')) { await env.KV.delete('gog'); return json({ ok: true }); }
      if (url.searchParams.has('gogauth')) {
        const body = await req.json().catch(() => ({})), code = String(body.code || '').trim();
        if (!/^[\w-]{20,}$/.test(code)) return json({ error: 'To nie wygląda na kod z logowania GOG' }, 400);
        const r = await fetch(`https://auth.gog.com/token?client_id=${GOG_ID}&client_secret=${GOG_SECRET}&grant_type=authorization_code&code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(GOG_REDIR)}`);
        const t = await r.json().catch(() => null);
        if (!r.ok || !t || !t.refresh_token) return json({ error: 'GOG nie przyjął kodu (mógł wygasnąć – zaloguj się jeszcze raz)' }, 400);
        await env.KV.put('gog', JSON.stringify({ refresh: t.refresh_token, user: t.user_id }));
        return json({ ok: true });
      }
      const saved = JSON.parse(await env.KV.get('gog') || 'null');
      if (!saved) return json({ error: 'GOG nie jest połączony – zaloguj się w aplikacji (Import → GOG)', needLogin: true }, 401);
      const tr = await fetch(`https://auth.gog.com/token?client_id=${GOG_ID}&client_secret=${GOG_SECRET}&grant_type=refresh_token&refresh_token=${encodeURIComponent(saved.refresh)}`);
      const tk = await tr.json().catch(() => null);
      if (!tr.ok || !tk || !tk.access_token) { await env.KV.delete('gog'); return json({ error: 'Logowanie GOG wygasło – połącz konto jeszcze raz', needLogin: true }, 401); }
      await env.KV.put('gog', JSON.stringify({ refresh: tk.refresh_token || saved.refresh, user: tk.user_id || saved.user }));
      const H = { Authorization: 'Bearer ' + tk.access_token, 'User-Agent': 'polka-gier' };
      // lista gier (po 100 na stronę)
      const games = new Map();
      for (let page = 1; page <= 20; page++) {
        const r = await fetch(`https://embed.gog.com/account/getFilteredProducts?mediaType=1&sortBy=title&page=${page}`, { headers: H });
        const b = await r.json().catch(() => null);
        if (!r.ok || !b) return json({ error: 'GOG nie zwrócił listy gier (' + r.status + ')' }, 502);
        (b.products || []).forEach(p => games.set(String(p.id), { id: p.id, title: p.title, slug: p.slug, image: p.image ? 'https:' + p.image + '_392.jpg' : '' }));
        if (page >= (b.totalPages || 1)) break;
      }
      // czas gry i osiągnięcia ze statystyk profilu
      let user = '', statsErr = '', sample = null;
      try { const u = await fetch(`https://users.gog.com/users/${saved.user}`); const ub = await u.json(); user = ub.username || ''; } catch (_) { }
      if (user) {
        for (let page = 1; page <= 20; page++) {
          const r = await fetch(`https://www.gog.com/u/${encodeURIComponent(user)}/games/stats?sort=recent_playtime&order=desc&page=${page}`, { headers: { ...H, Accept: 'application/json' } });
          const b = await r.json().catch(() => null);
          if (!r.ok || !b) { statsErr = 'GOG nie pokazał statystyk profilu (' + r.status + ') – ustaw w ustawieniach prywatności GOG profil jako publiczny'; break; }
          const items = (b._embedded && b._embedded.items) || [];
          if (!sample && items[0]) sample = items[0];
          for (const it of items) {
            const gid = String((it.game && it.game.id) || ''), st = it.stats ? (it.stats[saved.user] || Object.values(it.stats)[0]) : null;
            if (!gid || !st) continue;
            const g = games.get(gid) || { id: +gid, title: it.game.title, slug: it.game.url || '' };
            g.minutes = st.playtime || 0; g.last = st.lastSession || ''; g.ach = st.achievements != null ? st.achievements : null;
            if (it.game && it.game.achievementSupport != null) g.achSupport = it.game.achievementSupport;
            games.set(gid, g);
          }
          if (page >= (b.pages || 1)) break;
        }
      } else statsErr = 'Nie udało się ustalić nazwy profilu GOG';
      return json({ games: [...games.values()], user, statsErr, sample });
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
