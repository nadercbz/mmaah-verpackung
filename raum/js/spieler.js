// First Person: Blick (Gier, Nick), Laufen mit Tasten und Joystick, weiches Hinlaufen zu einem Ziel, Kollision im Grundriss.
import { bewege, blickZu, frei, wegpunkte, findeWeg } from "./logik.js?v=20261205a";
import { AUGE } from "./raum.js?v=20261205a";
import { schritt } from "./ton.js?v=20261205a";

// Tempo für den großen Raum V2: zügig gehen, Shift rennt, beim Hinlaufen über lange Strecken schneller (bis 3,6 m/s)
const RADIUS = 0.3, GEHEN = 2.0, RENNEN = 4.2, AUTO = 2.4, AUTO_WEIT = 3.6, NICK_MAX = 1.35;
const winkelDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export class Spieler {
  constructor(kamera, boxen, weniger) {
    this.kamera = kamera; this.boxen = boxen; this.weniger = weniger;
    this.x = 0; this.z = 0; this.gier = 0; this.nick = -0.08;
    this.vx = 0; this.vz = 0; this.tasten = new Set(); this.stick = [0, 0];
    this.ziel = null; this.phase = 0; this.wippen = 0; this.gesperrt = false;
    kamera.rotation.order = "YXZ";
  }
  setze(x, z, gier, nick = this.nick) { this.x = x; this.z = z; this.gier = gier; this.nick = nick; this.vx = this.vz = 0; this.ziel = null; this.anwenden(); }
  schaue(dx, dy) {
    if (this.gesperrt) return;
    this.gier -= dx; this.nick = Math.max(-NICK_MAX, Math.min(NICK_MAX, this.nick - dy));
    if (this.ziel) this.ziel.blick = null;          // eigener Blick schlägt automatisches Hinschauen
  }
  // Ziel im Grundriss, optional ein Punkt zum Hinschauen und ein Rückruf bei Ankunft
  laufeZu(x, z, blick = null, fertig = null) {
    if (!frei([x, z], RADIUS, this.boxen)) {      // Ziel in einer Box: auf der Linie zurück bis frei
      const dx = x - this.x, dz = z - this.z, l = Math.hypot(dx, dz) || 1;
      for (let t = l; t > 0; t -= 0.05) { const p = [this.x + dx * t / l, this.z + dz * t / l]; if (frei(p, RADIUS, this.boxen)) { x = p[0]; z = p[1]; break; } }
    }
    const weg = this.grenzen                                                   // Wegfindung um Möbel (A* im Grundriss)
      ? findeWeg([this.x, this.z], [x, z], RADIUS, this.boxen, this.grenzen)
      : wegpunkte([this.x, this.z], [x, z], RADIUS, this.boxen);
    const [erst] = weg;
    this.ziel = { x: erst[0], z: erst[1], rest: weg.slice(1), blick, fertig, stillstand: 0 };
  }
  stopp() { this.ziel = null; }
  get laeuft() { return !!this.ziel; }

  update(dt) {
    let wx = 0, wz = 0, tempo = GEHEN;
    if (!this.gesperrt) {
      const t = this.tasten;
      const vor = (t.has("KeyW") || t.has("ArrowUp") ? 1 : 0) - (t.has("KeyS") || t.has("ArrowDown") ? 1 : 0) - this.stick[1];
      const seit = (t.has("KeyD") || t.has("ArrowRight") ? 1 : 0) - (t.has("KeyA") || t.has("ArrowLeft") ? 1 : 0) + this.stick[0];
      if (vor || seit) {
        this.ziel = null;
        const s = Math.sin(this.gier), c = Math.cos(this.gier);
        wx = -s * vor + c * seit; wz = -c * vor - s * seit;
        const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
        tempo = t.has("ShiftLeft") || t.has("ShiftRight") ? RENNEN : GEHEN;
      }
    }
    if (this.ziel) {
      const z = this.ziel, dx = z.x - this.x, dz = z.z - this.z, d = Math.hypot(dx, dz);
      if (z.blick) {
        const [g, n] = blickZu([this.x, AUGE, this.z], z.blick);
        const k = 1 - Math.exp(-dt * 4.5);
        this.gier += winkelDiff(this.gier, g) * k; this.nick += (n - this.nick) * k;
      }
      if (z.rest?.length && d < 0.18) {          // Zwischenpunkt erreicht: ohne Halt weiter
        const [n] = z.rest.splice(0, 1); z.x = n[0]; z.z = n[1]; z.stillstand = 0;
      } else if (d < 0.04) {
        if (!z.blick || Math.abs(winkelDiff(this.gier, blickZu([this.x, AUGE, this.z], z.blick)[0])) < 0.03) {
          const f = z.fertig; this.ziel = null; f?.();
        }
      } else {
        wx = dx / d; wz = dz / d;
        const rest = d + (z.rest || []).reduce((sum, q, i, arr) => sum + Math.hypot(q[0] - (i ? arr[i - 1][0] : z.x), q[1] - (i ? arr[i - 1][1] : z.z)), 0);
        const vmax = rest > 6 ? AUTO_WEIT : AUTO;
        tempo = z.rest?.length ? vmax : Math.min(vmax, d * 2.6 + 0.15);
      }
    }
    const zielVx = wx * tempo, zielVz = wz * tempo;
    const k = 1 - Math.exp(-dt * (wx || wz ? 9 : 12));
    this.vx += (zielVx - this.vx) * k; this.vz += (zielVz - this.vz) * k;
    const vorher = [this.x, this.z];
    [this.x, this.z] = bewege(vorher, [this.vx * dt, this.vz * dt], RADIUS, this.boxen);
    const weg = Math.hypot(this.x - vorher[0], this.z - vorher[1]);
    if (this.ziel && weg < 0.002 * (dt * 60) && Math.hypot(this.ziel.x - this.x, this.ziel.z - this.z) > 0.04) {
      if ((this.ziel.stillstand += dt) > 0.4) { this.ziel.x = this.x; this.ziel.z = this.z; }   // hängt an einer Kante: hier ankommen
    }
    // Wippen und Schritte: Schrittlänge 0,72 m, jeder halbe Zyklus ein Schritt
    const speed = weg / Math.max(dt, 1e-4);
    if (speed > 0.25) {
      const alt = Math.floor(this.phase / Math.PI);
      this.phase += weg / 0.72 * Math.PI;
      if (Math.floor(this.phase / Math.PI) !== alt) schritt();
    }
    const amp = this.weniger ? 0 : Math.min(speed / GEHEN, 1.3) * 0.022;
    this.wippen += (Math.abs(Math.sin(this.phase)) * amp - this.wippen) * (1 - Math.exp(-dt * 14));
    this.anwenden();
  }
  anwenden() {
    this.kamera.position.set(this.x, AUGE + this.wippen - 0.011, this.z);
    this.kamera.rotation.set(this.nick, this.gier, 0);
  }
}
