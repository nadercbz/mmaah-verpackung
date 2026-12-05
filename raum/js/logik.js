// Reine Logik des 3D Raums ohne three.js, damit sie im Prüfstand (tools/raum_test.mjs) unter node läuft.
// Grundriss Koordinaten: x nach rechts, z nach vorn (three.js), Boxen als [minX, minZ, maxX, maxZ] in Metern.

// Kreis (Spieler) aus allen Boxen herausschieben. Gibt die korrigierte Position zurück.
export function schiebeRaus(p, r, boxen) {
  let [x, z] = p;
  for (let runde = 0; runde < 3; runde++) {
    let bewegt = false;
    for (const [x0, z0, x1, z1] of boxen) {
      const nx = Math.max(x0, Math.min(x, x1)), nz = Math.max(z0, Math.min(z, z1));
      const dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-12) {                       // Mittelpunkt außerhalb: entlang der Normalen raus
        const d = Math.sqrt(d2), k = (r - d) / d;
        x += dx * k; z += dz * k;
      } else {                                 // Mittelpunkt in der Box: kürzester Weg zur Kante
        const wege = [[x - x0 + r, -1, 0], [x1 - x + r, 1, 0], [z - z0 + r, 0, -1], [z1 - z + r, 0, 1]];
        wege.sort((a, b) => a[0] - b[0]);
        const [w, sx, sz] = wege[0];
        x += sx * w; z += sz * w;
      }
      bewegt = true;
    }
    if (!bewegt) break;
  }
  return [x, z];
}

// Schritt mit Kollision: in kleinen Teilschritten (nie mehr als ein halber Radius), damit nichts durch dünne Wände springt.
export function bewege(p, d, r, boxen) {
  const len = Math.hypot(d[0], d[1]);
  const n = Math.max(1, Math.ceil(len / (r * 0.5)));
  let q = [p[0], p[1]];
  for (let i = 0; i < n; i++) q = schiebeRaus([q[0] + d[0] / n, q[1] + d[1] / n], r, boxen);
  return q;
}

export const frei = (p, r, boxen) => boxen.every(([x0, z0, x1, z1]) => {
  const dx = p[0] - Math.max(x0, Math.min(p[0], x1)), dz = p[1] - Math.max(z0, Math.min(p[1], z1));
  return dx * dx + dz * dz >= r * r - 1e-9;
});

// Standplatz vor einer Verpackung: im Abstand vor der Vorderseite (front = Einheitsvektor im Grundriss).
// Steht dort etwas im Weg, rückt der Platz auf der Linie zur Verpackung zurück, notfalls aus der nächsten Box heraus.
export function standplatzVor(pos, front, abstand, r, boxen) {
  for (let t = abstand; t >= 0; t -= 0.02) {
    const p = [pos[0] + front[0] * t, pos[1] + front[1] * t];
    if (frei(p, r, boxen)) return p;
  }
  return schiebeRaus(pos, r, boxen);
}

// Gier (um y, 0 = Blick nach -z, positiv = nach links) und Nick (positiv = nach oben) von a nach b.
export function blickZu(a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
}

// Zahlen deutsch: 72.7 -> "72,7", 55.0 -> "55"
export const zahl = v => (+v).toLocaleString("de-DE", { maximumFractionDigits: 1 });
export const ml = v => `${Math.round(v).toLocaleString("de-DE")} ml`;

// Anzeige Daten einer Verpackung. Entwürfe nehmen Name, Maße und Volumen immer aus pakete.js (eine Quelle für alles).
export function paketDaten(eintrag, PAKETE) {
  const e = { ...eintrag };
  if (eintrag.gruppe !== "entwurf" || !PAKETE) return e;
  const p = PAKETE.pakete.find(q => q.id === eintrag.id);
  if (!p) return e;
  e.name = p.name; e.ko = p.ko; e.volumen_ml = p.volumen_ml;
  const i = p.info || {};
  e.masse = i.B != null
    ? `Innen ${zahl(i.B)} x ${zahl(i.H)} mm · Seitenfalte ${zahl(i.D)} mm`
    : `Boden ${zahl(p.boden[0])} x ${zahl(p.boden[1])} mm · Höhe ${zahl(p.hoehe)} mm`;
  return e;
}

// Touch Joystick: Auslenkung in Pixeln -> Vektor mit Länge 0 bis 1, 12 % Totzone, weich ansteigend.
export function joystick(dx, dy, radius) {
  const len = Math.hypot(dx, dy) / radius;
  if (len < 0.12) return [0, 0];
  const k = Math.min(1, (len - 0.12) / 0.88) / (len || 1);
  return [dx / radius * k, dy / radius * k];
}

// Schneidet die Strecke a nach b die um r vergrößerte Box? (Slab Verfahren im Grundriss)
function schneidet(a, b, [x0, z0, x1, z1], r) {
  let t0 = 0, t1 = 1;
  const d = [b[0] - a[0], b[1] - a[1]], lo = [x0 - r, z0 - r], hi = [x1 + r, z1 + r];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (a[i] <= lo[i] || a[i] >= hi[i]) return false; continue; }
    let u = (lo[i] - a[i]) / d[i], v = (hi[i] - a[i]) / d[i];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 >= t1) return false;
  }
  return true;
}

// Wegpunkte für das Hinlaufen: gerade, oder um das erste Hindernis über ein oder zwei Ecken herum (kürzester freier Weg).
export function wegpunkte(start, ziel, r, boxen) {
  const block = boxen.find(b => !frei(start, r, [b]) ? false : schneidet(start, ziel, b, r - 1e-6));
  if (!block) return [ziel];
  const m = r + 0.12, [x0, z0, x1, z1] = block;
  const ecken = [[x0 - m, z0 - m], [x1 + m, z0 - m], [x1 + m, z1 + m], [x0 - m, z1 + m]];
  const ok = (a, b) => !boxen.some(bx => schneidet(a, b, bx, r - 1e-6));
  const laenge = w => w.reduce((s, q, i) => s + Math.hypot(q[0] - (i ? w[i - 1][0] : start[0]), q[1] - (i ? w[i - 1][1] : start[1])), 0);
  const kandidaten = [];
  ecken.forEach((c, i) => {
    if (ok(start, c) && ok(c, ziel)) kandidaten.push([c, ziel]);
    for (const j of [(i + 1) % 4, (i + 3) % 4]) if (ok(start, c) && ok(c, ecken[j]) && ok(ecken[j], ziel)) kandidaten.push([c, ecken[j], ziel]);
  });
  if (!kandidaten.length) return [ziel];
  return kandidaten.sort((a, b) => laenge(a) - laenge(b))[0];
}

const strecke = (a, b, r, boxen) => !boxen.some(bx => schneidet(a, b, bx, r - 1e-6));

// Wegfindung im Grundriss: A* auf einem Raster (Zelle 0,25 m) um alle Boxen, danach geglättet (Sichtlinien).
// Liefert die Wegpunkte ohne den Start, der letzte ist das (notfalls in einen freien Punkt verschobene) Ziel.
export function findeWeg(start, ziel, r, boxen, grenzen, zelle = 0.25) {
  if (!frei(ziel, r, boxen)) ziel = schiebeRaus(ziel, r + 0.01, boxen);
  if (strecke(start, ziel, r, boxen)) return [ziel];
  const [gx0, gz0, gx1, gz1] = grenzen;
  const nx = Math.max(1, Math.ceil((gx1 - gx0) / zelle)), nz = Math.max(1, Math.ceil((gz1 - gz0) / zelle));
  const mitte = (i, j) => [gx0 + (i + 0.5) * zelle, gz0 + (j + 0.5) * zelle];
  const geht = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) geht[j * nx + i] = frei(mitte(i, j), r + 0.02, boxen) ? 1 : 0;
  const zuZelle = ([x, z]) => {
    let i = Math.min(nx - 1, Math.max(0, Math.floor((x - gx0) / zelle))), j = Math.min(nz - 1, Math.max(0, Math.floor((z - gz0) / zelle)));
    if (geht[j * nx + i]) return j * nx + i;
    let best = -1, bd = Infinity;                       // nächste freie Zelle
    for (let k = 0; k < geht.length; k++) if (geht[k]) {
      const d = (k % nx - i) ** 2 + (Math.floor(k / nx) - j) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
  const s = zuZelle(start), e = zuZelle(ziel);
  if (s < 0 || e < 0) return [ziel];
  const g = new Float32Array(nx * nz).fill(Infinity), von = new Int32Array(nx * nz).fill(-1), zu = new Uint8Array(nx * nz);
  const h = k => Math.hypot(k % nx - e % nx, Math.floor(k / nx) - Math.floor(e / nx));
  const offen = [s]; g[s] = 0;
  const f = new Float32Array(nx * nz).fill(Infinity); f[s] = h(s);
  while (offen.length) {
    let bi = 0; for (let k = 1; k < offen.length; k++) if (f[offen[k]] < f[offen[bi]]) bi = k;
    const k = offen.splice(bi, 1)[0];
    if (k === e) break;
    zu[k] = 1;
    const i = k % nx, j = Math.floor(k / nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const n = nj * nx + ni;
      if (!geht[n] || zu[n]) continue;
      if (di && dj && (!geht[j * nx + ni] || !geht[nj * nx + i])) continue;   // keine Ecken schneiden
      const ng = g[k] + (di && dj ? Math.SQRT2 : 1);
      if (ng < g[n]) { g[n] = ng; f[n] = ng + h(n); von[n] = k; if (!offen.includes(n)) offen.push(n); }
    }
  }
  if (von[e] < 0 && e !== s) return [ziel];
  const roh = [];
  for (let k = e; k !== -1 && k !== s; k = von[k]) roh.unshift(mitte(k % nx, Math.floor(k / nx)));
  roh.push(ziel);
  // glätten: vom aktuellen Punkt immer den weitesten noch sichtbaren Wegpunkt nehmen
  const weg = []; let p = start, a = 0;
  while (a < roh.length) {
    let b = roh.length - 1;
    while (b > a && !strecke(p, roh[b], r, boxen)) b--;
    weg.push(roh[b]); p = roh[b]; a = b + 1;
  }
  return weg;
}
