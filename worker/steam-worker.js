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
 *   ALLOWED_ORIGIN (Text)    – opcjonalnie, domyślnie https://filmowybb-create.github.io
 */
export default {
  async fetch(req, env) {
    const allowed = env.ALLOWED_ORIGIN || 'https://filmowybb-create.github.io';
    const cors = {
      'Access-Control-Allow-Origin': allowed,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'X-Token',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'GET') return json({ error: 'Tylko GET' }, 405);
    if (!env.APP_TOKEN || req.headers.get('X-Token') !== env.APP_TOKEN) return json({ error: 'Zły token aplikacji' }, 401);
    if (!env.STEAM_API_KEY || !env.STEAM_ID) return json({ error: 'Brak STEAM_API_KEY lub STEAM_ID w ustawieniach Workera' }, 500);

    const url = 'https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?format=json&include_appinfo=1&include_played_free_games=1'
      + '&key=' + encodeURIComponent(env.STEAM_API_KEY) + '&steamid=' + encodeURIComponent(env.STEAM_ID);
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': 'polka-gier' } }); }
    catch (e) { return json({ error: 'Steam nie odpowiada' }, 502); }
    if (r.status === 401 || r.status === 403) return json({ error: 'Steam odrzucił klucz API (sprawdź STEAM_API_KEY)' }, 502);
    if (!r.ok) return json({ error: 'Steam zwrócił błąd ' + r.status }, 502);

    const data = await r.json().catch(() => ({}));
    const resp = data.response || {};
    if (!resp.games) return json({ error: 'Steam nie zwrócił listy gier. Sprawdź STEAM_ID i czy w ustawieniach prywatności Steam „Szczegóły gier” nie są ustawione na „Prywatne”.' }, 404);
    const games = resp.games.map(g => ({ appid: g.appid, name: g.name, minutes: g.playtime_forever || 0, last: g.rtime_last_played || 0 }));
    return json({ count: games.length, games });
  },
};
