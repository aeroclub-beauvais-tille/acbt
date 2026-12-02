// Partage en direct des checklists et de l'ATIS entre plusieurs tablettes (Cloudflare Worker « acbt-partage »).
//
// Chaque code de partage (ex. HSLD14) est une « salle » (Durable Object) : toutes les tablettes qui ont tapé
// le même code y sont reliées par WebSocket. Quand l'une coche une ligne ou remplit une case ATIS, elle envoie
// la valeur, la salle la garde et la renvoie aussitôt aux autres (environ un dixième de seconde).
// La salle retient l'état complet : une tablette qui se (re)connecte reçoit tout et renvoie ce qu'elle avait de
// plus récent (chaque valeur porte l'heure à laquelle elle a été changée, la plus récente gagne).
// Une salle inutilisée pendant 3 jours est vidée.
//
// Les tablettes passent par le site (https://acbt60.fr/membre/api/partage/CODE), qui vérifie la session membre.

const VIE = 3 * 24 * 3600 * 1000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/s\/([A-Z0-9]{4,10})$/);
    if (!m) return new Response('acbt-partage', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    return env.SALLES.get(env.SALLES.idFromName(m[1])).fetch(request);
  },
};

export class Salle {
  constructor(state) {
    this.state = state;
    this.sql = state.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS e (k TEXT PRIMARY KEY, v TEXT, ts INTEGER)');
  }

  async fetch() {
    const [client, serveur] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(serveur);
    const tout = this.sql.exec('SELECT k, v, ts FROM e').toArray().map((r) => [r.k, JSON.parse(r.v), r.ts]);
    serveur.send(JSON.stringify({ t: 'tout', e: tout, n: this.state.getWebSockets().length }));
    this.annoncer();
    await this.state.storage.setAlarm(Date.now() + VIE);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, brut) {
    let m;
    try { m = JSON.parse(brut); } catch { return; }
    if (m.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (m.t !== 'set' || !Array.isArray(m.e)) return;
    const gardes = [];
    for (const [k, v, ts] of m.e.slice(0, 500)) {
      if (typeof k !== 'string' || k.length > 120 || typeof ts !== 'number') continue;
      const ancien = this.sql.exec('SELECT ts FROM e WHERE k = ?', k).toArray()[0];
      if (ancien && ancien.ts > ts) continue; // une valeur plus récente existe déjà
      this.sql.exec('INSERT OR REPLACE INTO e (k, v, ts) VALUES (?, ?, ?)', k, JSON.stringify(v ?? null), ts);
      gardes.push([k, v ?? null, ts]);
    }
    if (!gardes.length) return;
    const msg = JSON.stringify({ t: 'set', e: gardes });
    for (const autre of this.state.getWebSockets()) if (autre !== ws) { try { autre.send(msg); } catch { /* fermée */ } }
    await this.state.storage.setAlarm(Date.now() + VIE);
  }

  async webSocketClose(ws) { try { ws.close(); } catch { /* déjà fermée */ } this.annoncer(ws); }
  async webSocketError(ws) { this.annoncer(ws); }

  // Nombre de tablettes reliées, affiché dans l'appli
  annoncer(sauf) {
    const l = this.state.getWebSockets().filter((w) => w !== sauf);
    const msg = JSON.stringify({ t: 'n', n: l.length });
    for (const w of l) { try { w.send(msg); } catch { /* fermée */ } }
  }

  async alarm() {
    if (this.state.getWebSockets().length) { await this.state.storage.setAlarm(Date.now() + VIE); return; }
    await this.state.storage.deleteAll();
  }
}
