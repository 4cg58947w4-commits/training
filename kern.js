/* Kern der App: Zugang, Ablage auf dem Gerät, Abgleich mit dem privaten Bereich, Einrichtung und Start.
   Dieser Code ist öffentlich und enthält keine persönlichen Daten. Inhalte und Einträge liegen im
   privaten Bereich und kommen erst nach dem Verbinden auf das Gerät.

   Privater Bereich:  app/paket.json  nennt Gerüst, Stile und Skripte der App (alles unter app/)
                      app/img/        Fotos, liegen auf dem Gerät im Bildspeicher (Cache „bilder-1“)
                      daten/{days|tests|state|coach}/{id}.json  je Eintrag eine Datei
   Auf dem Gerät:     Kopie der Dateien, dazu eine Warteschlange mit Änderungen, die noch nicht übertragen sind. */
const Kern = (() => {
  'use strict';
  const FASSUNG = 2, ZWEIG = 'main', BEREICH = 'training-daten', SAMML = ['days', 'tests', 'state', 'coach'];
  const LOKAL = location.hostname === 'localhost';
  const lies = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  let voll = false;
  const leg = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); voll = false; return true; } catch (e) { voll = true; return false; } };
  const KONTO = LOKAL ? lies('tr-konto') || 'beispiel' : location.hostname.split('.')[0];
  const API = LOKAL ? location.origin + '/api' : 'https://api.github.com', R = `/repos/${KONTO}/${BEREICH}`;
  const K = { zugang: 'tr-zugang', kopf: 'tr-kopf', docs: 'tr-docs', offen: 'tr-offen', paket: 'tr-paket', alt: 'tr-paket-alt', start: 'tr-start', kaputt: 'tr-kaputt', bilder: 'tr-bilder' };
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const warte = ms => new Promise(r => setTimeout(r, ms));
  const kopie = o => JSON.parse(JSON.stringify(o));
  const objekt = v => v && typeof v === 'object' && !Array.isArray(v);
  const misch = (a, b) => { const r = objekt(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b)) r[k] = objekt(v) ? misch(r[k], v) : v; return r; };
  const alsText = d => JSON.stringify(d, null, 1) + '\n';

  /* ---------- Stand auf dem Gerät ---------- */
  let zugang = lies(K.zugang), kopf = lies(K.kopf) || { alt: [] }, docs = lies(K.docs) || {}, offen = lies(K.offen) || {}, paket = lies(K.paket), sicht = baue();
  const stand = { art: 'ok', laeuft: false }, hoerer = new Set();
  function baue() {
    const s = Object.fromEntries(SAMML.map(c => [c, {}])), teil = p => { const i = p.indexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
    for (const [p, x] of Object.entries(docs)) { const [c, id] = teil(p); if (s[c]) s[c][id] = x.d; }
    for (const [p, patch] of Object.entries(offen)) { const [c, id] = teil(p); if (s[c]) s[c][id] = misch(s[c][id], patch); }
    return s;
  }
  const wartend = () => Object.keys(offen).length;
  let rufUhr = 0;
  const melde = () => { if (!rufUhr) rufUhr = setTimeout(() => { rufUhr = 0; for (const f of hoerer) f(); }, 0); };
  function schreib(pfad, patch) {
    offen[pfad] = misch(offen[pfad], kopie(patch)); leg(K.offen, offen); sicht = baue(); melde(); plane(1500);
  }
  addEventListener('storage', e => { if (e.key === K.offen || e.key === K.docs) { offen = lies(K.offen) || {}; docs = lies(K.docs) || {}; sicht = baue(); melde(); } if (e.key === K.kopf) kopf = lies(K.kopf) || kopf; });

  /* ---------- Schnittstelle ---------- */
  class Fehler extends Error { constructor(art, status = 0) { super(art + ' ' + status); this.art = art; this.status = status; } }
  let abbruch = null, laufStart = 0;                                   /* bricht einen Abgleich ab, der im Hintergrund hängen blieb */
  async function ruf(weg, { art = 'GET', daten, roh, etag, erlaubt = [], key = zugang && zugang.key } = {}) {
    const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 25000), dazu = abbruch && abbruch.signal, stopp = () => ab.abort(), h = { Authorization: 'Bearer ' + key, Accept: roh ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }; let a, t;
    if (etag) h['If-None-Match'] = etag; if (daten) h['Content-Type'] = 'application/json'; if (dazu) dazu.addEventListener('abort', stopp);
    try { a = await fetch(API + weg, { method: art, headers: h, body: daten ? JSON.stringify(daten) : undefined, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ab.signal }); t = a.status === 304 ? '' : roh === 'bild' && a.ok ? await a.arrayBuffer() : await a.text(); }
    catch (e) { throw new Fehler('netz'); } finally { clearTimeout(uhr); if (dazu) dazu.removeEventListener('abort', stopp); }
    if (a.ok && roh === 'bild') return { b: t };
    if (a.ok || a.status === 304 || erlaubt.includes(a.status)) { let j = null; if (!roh && t) try { j = JSON.parse(t); } catch (e) { throw new Fehler('server', a.status); } return { ok: a.ok, status: a.status, j, t, etag: a.headers.get('etag') }; }
    if (a.status === 401) throw new Fehler('schluessel', 401);
    if (a.status === 403 || a.status === 429) throw new Fehler(a.status === 429 || a.headers.get('retry-after') || a.headers.get('x-ratelimit-remaining') === '0' || (typeof t === 'string' && /rate limit|abuse|wait/i.test(t)) ? 'warten' : 'recht', a.status);
    if (a.status === 404) throw new Fehler('weg', 404);
    if (a.status === 409) throw new Fehler('leer', 409);
    throw new Fehler('server', a.status);
  }
  async function parallel(liste, n, f) { const q = liste.slice(), l = []; for (let i = 0; i < Math.min(n, q.length); i++) l.push((async () => { while (q.length) await f(q.shift()); })()); await Promise.all(l); }
  async function blobSha(t) { const e = new TextEncoder(), b = e.encode(t), k = e.encode(`blob ${b.length}\0`), g = new Uint8Array(k.length + b.length); g.set(k); g.set(b, k.length); return [...new Uint8Array(await crypto.subtle.digest('SHA-1', g))].map(x => x.toString(16).padStart(2, '0')).join(''); }

  /* ---------- Abgleich: erst holen, dann senden ---------- */
  const pruefe = d => { try { const p = JSON.parse(d['paket.json'].t); return [p.geruest, ...p.css, ...p.js].every(n => d[n]) ? p : null; } catch (e) { return null; } };
  async function hole(fortschritt) {
    const a = await ruf(`${R}/git/ref/heads/${ZWEIG}`, { etag: kopf.etag }); if (a.status === 304) return;
    const commit = a.j.object.sha; if (kopf.alt.includes(commit)) return;           /* ältere Antwort eines Zwischenspeichers */
    if (commit === kopf.commit) { kopf.etag = a.etag; leg(K.kopf, kopf); return; }
    const baum = (await ruf(`${R}/git/commits/${commit}`)).j.tree.sha, t = (await ruf(`${R}/git/trees/${baum}?recursive=1`)).j;
    const neu = {}, teile = {}, fotos = {}, holen = [];
    for (const e of t.tree) {
      if (e.type !== 'blob') continue; const m = /^daten\/([a-z]+\/[\w.-]+)\.json$/.exec(e.path);
      if (m && SAMML.includes(m[1].split('/')[0])) { const x = docs[m[1]]; if (x && x.sha === e.sha) neu[m[1]] = x; else holen.push({ p: m[1], sha: e.sha }); }
      else if (e.path.startsWith('app/img/')) fotos[e.path.slice(8)] = e.sha;
      else if (e.path.startsWith('app/')) teile[e.path.slice(4)] = e.sha;
    }
    const marke = Object.keys(teile).sort().map(n => n + teile[n]).join(), dateien = {}, da = paket ? paket.dateien : {};
    const wechsel = Object.keys(teile).length && (!paket || paket.marke !== marke) && lies(K.kaputt) !== marke;
    if (wechsel) for (const [n, sha] of Object.entries(teile)) { if (da[n] && da[n].sha === sha) dateien[n] = da[n]; else holen.push({ n, sha }); }
    let fertig = 0; const alle = holen.length;
    await parallel(holen, 6, async x => {
      const r = await ruf(`${R}/git/blobs/${x.sha}`, { roh: 1 });
      if (x.n) dateien[x.n] = { sha: x.sha, t: r.t };
      else { let d = null; try { d = JSON.parse(r.t); } catch (e) { } neu[x.p] = objekt(d) ? { sha: x.sha, d } : { ...(docs[x.p] || { d: {} }), defekt: x.sha }; }
      if (fortschritt) fortschritt(++fertig, alle);
    });
    if (wechsel) { const p = pruefe(dateien); if (p) { if (paket) leg(K.alt, paket); paket = { v: p.v, marke, dateien }; leg(K.paket, paket); if (gestartet) wartetNeu = true; } }
    docs = neu; kopf = { commit, baum, etag: a.etag, alt: [...kopf.alt, ...(kopf.commit ? [kopf.commit] : [])].slice(-40), zeit: kopf.zeit, fotos };
    leg(K.docs, docs); leg(K.kopf, kopf); sicht = baue(); melde();
  }
  async function sende() {
    for (let versuch = 0; wartend() && versuch < 6; versuch++) {
      if (!kopf.commit) await hole(); const plan = Object.entries(offen), teile = [], neu = {};
      for (const [p, patch] of plan) { const alt = docs[p], d = misch(alt && alt.d, patch), t = alsText(d), sha = await blobSha(t); neu[p] = { sha, d }; if (!alt || alt.sha !== sha) teile.push({ path: `daten/${p}.json`, mode: '100644', type: 'blob', content: t }); }
      if (teile.length) {
        const baum = (await ruf(`${R}/git/trees`, { art: 'POST', daten: { base_tree: kopf.baum, tree: teile } })).j.sha;
        const commit = (await ruf(`${R}/git/commits`, { art: 'POST', daten: { message: 'App: ' + teile.slice(0, 4).map(x => x.path.slice(6, -5)).join(', ') + (teile.length > 4 ? ' und mehr' : ''), tree: baum, parents: [kopf.commit] } })).j.sha;
        const r = await ruf(`${R}/git/refs/heads/${ZWEIG}`, { art: 'PATCH', daten: { sha: commit, force: false }, erlaubt: [409, 422] });
        if (!r.ok) { await warte(300 * (versuch + 1)); await hole(); continue; }         /* inzwischen kam etwas anderes dazu: neu mischen */
        kopf = { ...kopf, commit, baum, etag: null, alt: [...kopf.alt, kopf.commit].slice(-40) };
      }
      Object.assign(docs, neu); for (const [p, patch] of plan) if (offen[p] === patch) delete offen[p];
      leg(K.docs, docs); leg(K.kopf, kopf); leg(K.offen, wartend() ? offen : null); sicht = baue();
    }
  }
  let lauf = null, nochmal = false, uhr = 0, patzer = 0;
  function abgleich() {
    clearTimeout(uhr); uhr = 0; if (!zugang) return Promise.resolve(); if (lauf) { nochmal = true; return lauf; }
    stand.laeuft = true; laufStart = Date.now(); abbruch = new AbortController(); melde();
    lauf = (async () => {
      try { await hole(); await sende(); stand.art = voll ? 'voll' : 'ok'; patzer = 0; kopf.zeit = new Date().toISOString(); leg(K.kopf, kopf); }
      catch (e) { stand.art = e instanceof Fehler ? e.art : 'server'; if (!(e instanceof Fehler)) console.error(e); patzer++; plane(Math.min(300000, 8000 * 2 ** Math.min(patzer, 6)) * (stand.art === 'netz' && !navigator.onLine ? 4 : 1)); }
      finally { lauf = null; abbruch = null; stand.laeuft = false; melde(); neueFassung(); if (stand.art === 'ok') holeFotos(); if (nochmal) { const sofort = nochmal === 'sofort'; nochmal = false; if (sofort || stand.art === 'ok') abgleich(); } }
    })();
    return lauf;
  }
  function plane(ms) { clearTimeout(uhr); uhr = setTimeout(abgleich, ms); }

  /* Fotos liegen im Bildspeicher, der Service Worker liefert sie unter img/ aus. */
  const FOTO = n => new URL('img/' + n, document.baseURI).href;
  let fotoLauf = false;
  async function holeFotos() {
    if (fotoLauf || !kopf.fotos || !window.caches) return; fotoLauf = true; const da = lies(K.bilder) || {}; let neu = 0;
    try {
      const c = await caches.open('bilder-1'), liegt = new Set((await c.keys()).map(r => r.url.split('/').pop())), soll = kopf.fotos;
      for (const n of Object.keys(da)) if (!liegt.has(n)) delete da[n]; else if (!soll[n]) { await c.delete(FOTO(n)); delete da[n]; }
      const fehlt = Object.entries(soll).filter(([n, sha]) => da[n] !== sha); if (!fehlt.length) return;
      await parallel(fehlt, 8, async ([n, sha]) => { const r = await ruf(`${R}/git/blobs/${sha}`, { roh: 'bild' }); await c.put(FOTO(n), new Response(r.b, { headers: { 'Content-Type': n.endsWith('.webp') ? 'image/webp' : n.endsWith('.png') ? 'image/png' : 'image/jpeg' } })); da[n] = sha; if (++neu % 10 === 0) { leg(K.bilder, da); fotosNeu(); } });
    } catch (e) { if (!(e instanceof Fehler)) console.error(e); } finally { leg(K.bilder, da); fotoLauf = false; if (neu) fotosNeu(); }
  }
  addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG' && /\/img\//.test(i.src)) i.classList.add('fehlt'); }, true);
  async function fotosNeu() {
    const w = navigator.serviceWorker; if (!w) return; if (!w.controller) await Promise.race([new Promise(r => w.addEventListener('controllerchange', r, { once: true })), warte(4000)]);
    document.querySelectorAll('img.fehlt').forEach(i => { i.classList.remove('fehlt'); i.src = i.src.split('?')[0] + '?' + Date.now(); });
  }

  /* ---------- Start der Inhalte ---------- */
  let gestartet = false, wartetNeu = false, beruehrt = 0, sichtbar = Date.now(), belegt = () => false;
  function starte() {
    const p = pruefe(paket.dateien), s = lies(K.start) || {}, n = s.marke === paket.marke ? s.n + 1 : 1; if (!p) return fehlerbild();
    if (n > 2 && zurueck()) return starte(); leg(K.start, { marke: paket.marke, n });
    const stil = document.createElement('style'); stil.textContent = p.css.map(x => paket.dateien[x].t).join('\n'); document.head.append(stil);
    $('buehne').innerHTML = paket.dateien[p.geruest].t; addEventListener('error', kaputt);
    for (const x of p.js) { const e = document.createElement('script'); e.src = URL.createObjectURL(new Blob([paket.dateien[x].t + '\n//# sourceURL=' + x], { type: 'text/javascript' })); e.async = false; document.body.append(e); }
  }
  function zurueck() { const alt = lies(K.alt); if (!alt || !paket || alt.marke === paket.marke || !pruefe(alt.dateien)) return false; leg(K.kaputt, paket.marke); paket = alt; leg(K.paket, paket); leg(K.alt, null); leg(K.start, null); return true; }
  function kaputt(e) { if (gestartet) return; removeEventListener('error', kaputt); console.error('Start fehlgeschlagen', e && e.message); if (zurueck()) location.reload(); else fehlerbild(); }
  function da(o = {}) {
    gestartet = true; removeEventListener('error', kaputt); leg(K.start, { marke: paket.marke, n: 0 }); if (o.belegt) belegt = o.belegt; const h = $('huelle'); h.classList.add('weg'); setTimeout(() => { h.hidden = true; h.innerHTML = ''; }, 260);
  }
  /* Neue Inhalte übernimmt die App nur, wenn gerade nichts offen ist und niemand tippt. */
  function neueFassung() { if (!wartetNeu || !gestartet || belegt()) return; const j = Date.now(); if (document.hidden || j - beruehrt > 25000 || (beruehrt < sichtbar && j - sichtbar < 12000)) { wartetNeu = false; location.reload(); } }
  setInterval(neueFassung, 5000); for (const t of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(t, () => { beruehrt = Date.now(); }, { passive: true, capture: true });

  /* ---------- Bilder der Hülle: Laden, Installieren, Verbinden, Fehler ---------- */
  const installiert = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), android = /Android/i.test(navigator.userAgent);
  const SCHLUESSEL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Trainings-App', description: `Liest und schreibt nur ${BEREICH}`, target_name: KONTO, expires_in: '366', contents: 'write' });
  const TEILEN = '<svg class="hi" viewBox="0 0 24 24" role="img" aria-label="Teilen-Symbol"><path d="M12 15V3M8 6.500L12 3l4 3.500M7 10H5.500v10.500h13V10H17"/></svg>', PUNKTE = '<svg class="hi" viewBox="0 0 24 24" role="img" aria-label="drei Punkte"><path d="M5 12h.01M12 12h.01M19 12h.01" style="stroke-width:3.500"/></svg>';
  const LOGO = '<img class="h-logo" src="symbol/icon-192.png" alt="" width="84" height="84">';
  let frage = null;
  function bild(html) { const h = $('huelle'); h.hidden = false; h.classList.remove('weg'); h.innerHTML = html; h.scrollTop = 0; }
  const laedt = t => bild(`<div class="h-laden"><img src="symbol/icon-192.png" alt="" width="112" height="112"><h1>Training</h1><p id="h-text" role="status">${esc(t || '')}</p></div>`);
  function installieren() {
    const weg = apple ? `<ol><li><p>Unten rechts auf ${PUNKTE} tippen, dann auf „Teilen“. Siehst du ${TEILEN} direkt in der Leiste, tipp darauf.</p></li><li><p>Nach unten scrollen und „Zum Home-Bildschirm“ wählen.</p></li><li><p>„Als Web-App öffnen“ eingeschaltet lassen und auf „Hinzufügen“ tippen.</p></li></ol>`
      : `<ol><li><p>Oben rechts das Menü des Browsers öffnen.</p></li><li><p>„Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen und bestätigen.</p></li></ol>`;
    bild(`<div class="h-blatt">${LOGO}<h1>App installieren</h1><p>Leg die App auf den Home-Bildschirm. Dann startet sie wie jede andere App, auch ohne Netz.</p>${frage ? '<button class="h-k" data-h="frage">Jetzt installieren</button>' : `<div class="h-karte">${weg}</div>${apple ? '<p class="h-klein">Das geht am besten in Safari. Öffnet sich die Seite in einer anderen App, kopier den Link und füg ihn in Safari ein.</p>' : ''}`}<p>Danach diese Seite schließen und die App über ihr Symbol öffnen. Dort verbindest du sie einmal mit deinem Plan.</p><button class="h-k still" data-h="hier">Ohne Installation weiter</button></div>`);
  }
  function einrichten(grund) {
    bild(`<div class="h-blatt">${LOGO}<h1>${zugang ? 'Neu verbinden' : 'Einmal verbinden'}</h1><p>${grund ? esc(grund) : 'Dein Plan und deine Einträge liegen in deinem privaten Bereich bei GitHub. Damit die App dort lesen und schreiben darf, braucht sie einen Zugangsschlüssel.'}</p>
      <div class="h-karte"><h2>1. Schlüssel erstellen</h2><a class="h-k" href="${esc(SCHLUESSEL)}" target="_blank" rel="noopener">GitHub öffnen</a><p>Melde dich an, falls GitHub danach fragt. Name und Rechte sind schon ausgefüllt, du machst nur noch das:</p><ol><li><p>Bei „Repository access“ die Option „Only select repositories“ antippen und <b>${esc(BEREICH)}</b> auswählen.</p></li><li><p>Ganz unten auf „Generate token“ tippen und bestätigen.</p></li><li><p>Den Schlüssel kopieren. Er wird nur einmal angezeigt.</p></li></ol></div>
      <form class="h-karte" id="h-form"><h2>2. Schlüssel einfügen</h2><label for="h-key">Zugangsschlüssel</label><div class="h-reihe"><input id="h-key" type="password" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="github_pat_…"><button type="button" class="h-k hell" data-h="einfuegen">Einfügen</button></div><p id="h-text" role="alert"></p><button class="h-k" id="h-los">Verbinden</button></form>
      <p class="h-klein">Der Schlüssel bleibt auf diesem Gerät und öffnet nur diesen einen Bereich. Gib ihn niemandem weiter, auch nicht im Chat.</p>${zugang && paket ? '<button class="h-k still" data-h="spaeter">Später, erst weitertrainieren</button>' : ''}</div>`);
  }
  function fehlerbild(t) { bild(`<div class="h-blatt">${LOGO}<h1>Die App startet nicht</h1><p>${esc(t || 'Die Inhalte auf diesem Gerät sind unvollständig. Deine Einträge sind davon nicht betroffen.')}</p><button class="h-k" data-h="frisch">Inhalte neu laden</button></div>`); }
  const GRUND = { netz: 'Keine Verbindung zu GitHub. Prüf dein Netz und versuch es noch einmal.', schluessel: 'GitHub kennt diesen Schlüssel nicht. Kopier ihn noch einmal vollständig oder erstell einen neuen.', weg: `Der Schlüssel darf nicht auf ${BEREICH} zugreifen. Wähl bei „Repository access“ genau diesen Bereich aus.`, recht: 'Der Schlüssel darf nur lesen. Bei „Permissions“ muss „Contents“ auf „Read and write“ stehen.', leer: 'Der private Bereich ist noch leer. Er muss zuerst gefüllt werden.', warten: 'GitHub bremst gerade. Warte eine Minute und versuch es noch einmal.', server: 'GitHub antwortet gerade nicht richtig. Versuch es gleich noch einmal.' };
  async function verbinde(key) {
    key = key.replace(/\s+/g, ''); const sag = t => { const e = $('h-text'); if (e) e.textContent = t; }, k = $('h-los');
    if (!/^(github_pat_|gh[a-z]_)\w{20,}$/.test(key)) return sag(key ? 'Das ist kein vollständiger Schlüssel. Er beginnt mit github_pat_.' : 'Füg zuerst den Schlüssel ein.');
    if (k) { k.disabled = true; k.textContent = 'Prüfe …'; }
    try {
      await ruf(R, { key }); await ruf(`${R}/git/blobs`, { art: 'POST', daten: { content: 'Verbindungstest', encoding: 'utf-8' }, key });
      const erst = !paket; zugang = { key, seit: new Date().toISOString() }; leg(K.zugang, zugang); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
      if (gestartet) { $('huelle').hidden = true; return abgleich(); } laedt('Verbunden. Dein Plan wird geladen.'); if (erst) await ladeAlles(); else { starte(); abgleich(); }
    } catch (e) { const t = GRUND[e.art] || GRUND.server; if (!(e instanceof Fehler)) console.error(e); if ($('h-los')) sag(t); else einrichten(t); if (k) { k.disabled = false; k.textContent = 'Verbinden'; } }
  }
  async function ladeAlles() {
    kopf = { alt: [] }; await hole((n, m) => { const e = $('h-text'); if (e) e.textContent = `Dein Plan wird geladen, ${n} von ${m}`; }); if (!paket) throw new Fehler('leer'); kopf.zeit = new Date().toISOString(); leg(K.kopf, kopf); if (voll) return fehlerbild('Der Speicher auf diesem Gerät ist voll. Schaff etwas Platz und versuch es noch einmal.'); starte(); abgleich();
  }
  async function trennen() { for (const k of Object.values(K)) leg(k, null); try { await caches.delete('bilder-1'); } catch (e) { } location.hash = ''; location.reload(); }
  const H = {
    hier: () => { try { sessionStorage.setItem('tr-hier', '1'); } catch (e) { } einrichten(); }, frage: async () => { const f = frage; frage = null; f.prompt(); const w = await f.userChoice; if (w.outcome !== 'accepted') installieren(); },
    einfuegen: async () => { try { $('h-key').value = (await navigator.clipboard.readText()).trim(); $('h-text').textContent = ''; } catch (e) { $('h-key').focus(); $('h-text').textContent = 'Tipp lange in das Feld und wähl „Einsetzen“.'; } },
    spaeter: () => { if (gestartet) { $('huelle').hidden = true; } else { laedt(); starte(); } }, frisch: () => { for (const k of ['paket', 'kaputt', 'start', 'kopf']) leg(K[k], null); location.reload(); }
  };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); frage = e; if (!zugang && !installiert && document.querySelector('[data-h=hier]')) installieren(); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b && H[b.dataset.h]) H[b.dataset.h](); });
  document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'h-form') verbinde($('h-key').value); });

  async function los() {
    if (navigator.serviceWorker) navigator.serviceWorker.register('sw.js').catch(() => { });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (wartend()) abgleich(); neueFassung(); } else { sichtbar = Date.now(); if (lauf && Date.now() - laufStart > 6000) { nochmal = 'sofort'; abbruch.abort(); } else abgleich(); } });
    addEventListener('online', abgleich); setInterval(() => { if (!document.hidden && !lauf) abgleich(); }, 300000);
    if (zugang && paket) { starte(); return abgleich(); }
    if (zugang) { laedt('Dein Plan wird geladen.'); try { await ladeAlles(); } catch (e) { e.art === 'schluessel' ? einrichten('Der Zugangsschlüssel gilt nicht mehr. Erstell einen neuen, deine Einträge bleiben erhalten.') : fehlerbild(GRUND[e.art] || GRUND.server); } return; }
    let hier = false; try { hier = !!sessionStorage.getItem('tr-hier'); } catch (e) { }
    if ((apple || android) && !installiert && !hier) installieren(); else einrichten();
  }
  return {
    FASSUNG, los, da, schreib, abgleich, trennen, misch, stand, neuVerbinden: () => einrichten('Der Zugangsschlüssel gilt nicht mehr oder hat nicht genug Rechte. Erstell einen neuen, deine Einträge bleiben erhalten.'), hoer: f => { hoerer.add(f); return () => hoerer.delete(f); },
    alle: c => sicht[c] || {}, get wartend() { return wartend(); }, get zeit() { return kopf.zeit; }, get inhalt() { return paket ? paket.v : ''; }, get seit() { return zugang ? zugang.seit : ''; }, get installiert() { return installiert; }
  };
})();
Kern.los();
