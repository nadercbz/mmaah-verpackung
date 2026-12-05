// Ansehen: die Verpackung fliegt aus dem Regal groß vor die Kamera, dreht sich, lässt sich falten und wieder zurücklegen.
// Sie wird in einer eigenen Szene über dem Raum gezeichnet (nach clearDepth), damit kein Regalbrett sie verdeckt.
import * as THREE from "three";
import { aufnehmen, ablegen, falten } from "./ton.js?v=20261205a";
import { aktualisiereLage } from "./pakete3d.js?v=20261205a";

const ease = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export class Ansicht {
  constructor(kamera, umgebung, weniger) {
    this.kamera = kamera; this.weniger = weniger;
    this.szene = new THREE.Scene(); this.szene.environment = umgebung;
    this.szene.add(new THREE.HemisphereLight(0xfff6ec, 0x5a3a44, 0.8));
    this.key = new THREE.DirectionalLight(0xffffff, 2.2); this.szene.add(this.key, this.key.target);
    this.paket = null; this.phase = null; this.t = 0; this.dim = 0;
    this.spin = 0; this.kipp = this.kippZiel = this.kippStart = 0.32; this.dreht = true; this.ziehen = null;
    this.fold = { t: 1, d: 1, zt: 1, zd: 1 }; this.radius = 0.1; this.mitteLokal = new THREE.Vector3();
    this.morph = { offen: 0, flach: 0, zo: 0, zf: 0 };       // Morph Targets der Blender GLBs (offen, flach)
    this.p0 = new THREE.Vector3(); this.q0 = new THREE.Quaternion(); this.s0 = new THREE.Vector3();
    this.ausschnitt = { links: 0, unten: 0 };     // Teil des Bildes, den das Info Feld verdeckt (in Pixeln)
    this.onWechsel = null;
  }
  get aktiv() { return !!this.paket; }
  get bereit() { return this.phase === "da"; }

  oeffne(p) {
    if (this.paket) return;
    this.paket = p; this.phase = "hin"; this.t = 0;
    this.spin = 0; this.kipp = this.kippZiel = this.kippStart = p.daten.stehend ? 0.12 : 0.36; this.dreht = true;
    this.fold = { t: 1, d: 1, zt: 1, zd: 1 };
    this.morph = { offen: 0, flach: 0, zo: 0, zf: 0 };
    const o = p.inhalt;
    o.getWorldPosition(this.p0); o.getWorldQuaternion(this.q0); o.getWorldScale(this.s0);
    this.messen();
    this.szene.add(o);                       // aus dem Regal in die Ansicht Szene, Weltlage wird unten gesetzt
    o.position.copy(this.p0); o.quaternion.copy(this.q0); o.scale.copy(this.s0);
    p.schatten.visible = false;
    aufnehmen();
    this.onWechsel?.("auf", p);
  }
  schliesse() {
    if (!this.paket || this.phase === "zurueck") return;
    this.phase = "zurueck"; this.t = 0;
    this.fold.zt = 1; this.fold.zd = 1; this.morph.zo = 0; this.morph.zf = 0;
    this.pS = this.paket.inhalt.position.clone(); this.qS = this.paket.inhalt.quaternion.clone(); this.sS = this.paket.inhalt.scale.clone();
    ablegen();
    this.onWechsel?.("zu", this.paket);
  }
  // Größe und Mitte des aktuellen Modells in seinem eigenen Raum (Meter, ohne Ansicht Skalierung)
  messen() {
    const o = this.paket.inhalt;
    const alt = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), parent: o.parent };
    const tmp = new THREE.Group(); tmp.add(o); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
    tmp.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o, true);
    box.getCenter(this.mitteLokal);
    this.radius = Math.max(0.03, box.getSize(new THREE.Vector3()).length() / 2);
    tmp.remove(o);
    if (alt.parent) alt.parent.add(o);
    o.position.copy(alt.p); o.quaternion.copy(alt.q); o.scale.copy(alt.s);
  }
  async faltZiel(zt, zd) {
    const p = this.paket;
    if (!p?.faltbar) return;
    if (!p.falt || p.inhalt.children[0] !== p.falt.mm) {
      await p.holeFalt(); if (this.paket !== p) return;
      p.zeigeFalt(true);
    }
    this.fold.zt = zt; this.fold.zd = zd;
    this.kippZiel = zt < 0.5 ? (p.daten.stehend ? 0 : -1.05) : this.kippStart;      // Zuschnitt: Druckseite liegt unten, also von unten zeigen
    falten();
  }
  get offen() { return this.fold.zd < 0.99 || this.fold.zt < 0.99; }
  // Zielzustand für die Knöpfe: Faltmodell (falten.js) oder Morph Targets aus Blender
  get istFlach() { return this.paket?.faltbar ? this.fold.zt < 0.5 : this.morph.zf > 0.5; }
  get istOffen() { return !this.istFlach && (this.paket?.faltbar ? this.fold.zd < 0.99 : this.morph.zo > 0.5); }
  async aktion(art) {
    const p = this.paket; if (!p || this.phase === "zurueck") return;
    if (p.faltbar) {
      if (art === "oeffnen") return this.faltZiel(1, p.daten.stehend ? 0.15 : 0.3);
      if (art === "schliessen" || art === "zusammen") return this.faltZiel(1, 1);
      if (art === "flach") return this.faltZiel(0, 0);
      return;
    }
    if (!p.morph) return;
    const m = this.morph;
    if (art === "oeffnen") { m.zo = 1; m.zf = 0; }
    if (art === "schliessen") { m.zo = 0; }
    if (art === "flach") { m.zf = 1; m.zo = 0; }
    if (art === "zusammen") { m.zf = 0; }
    this.kippZiel = m.zf > 0.5 ? -1.05 : this.kippStart;
    falten();
  }
  // t von 0 bis 1. Gibt es ein Zwischenziel <name>_halb, wird erst dorthin und dann zum Ziel überblendet (Bogen statt gerader Linie)
  setzeMorph(o, name, t) {
    o.traverse(x => {
      const d = x.morphTargetDictionary; if (!d) return;
      const i = d[name], h = d[name + "_halb"];
      if (i === undefined) return;
      if (h === undefined) { x.morphTargetInfluences[i] = t; return; }
      x.morphTargetInfluences[h] = t < 0.5 ? t * 2 : 2 - t * 2;
      x.morphTargetInfluences[i] = t < 0.5 ? 0 : t * 2 - 1;
    });
  }

  // Zielpose vor der Kamera: Abstand D, Größe so, dass die Verpackung gut 60 % der freien Bildhöhe füllt
  zielPose(outP, outQ, outS) {
    const k = this.kamera, D = 0.85;
    const halbH = Math.tan(THREE.MathUtils.degToRad(k.fov / 2)) * D, halbW = halbH * k.aspect;
    const W = innerWidth, H = innerHeight, fx = this.ausschnitt.links / W, fy = this.ausschnitt.unten / H;
    const freiW = halbW * (1 - fx), freiH = halbH * (1 - fy);
    const zielR = Math.min(freiW, freiH) * 0.62;
    const s = zielR / this.radius;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.kipp, this.spin, 0, "XYZ"));
    outQ.copy(k.quaternion).multiply(q);
    const mitte = new THREE.Vector3(-halbW * fx, halbH * fy, -D).applyQuaternion(k.quaternion).add(k.position);
    outP.copy(this.mitteLokal).multiplyScalar(s).applyQuaternion(outQ).negate().add(mitte);
    outS.setScalar(s);
  }

  update(dt) {
    const zielDim = this.paket && this.phase !== "zurueck" ? 1 : 0;
    this.dim += (zielDim - this.dim) * (1 - Math.exp(-dt * 6));
    if (!this.paket) return;
    const p = this.paket, o = p.inhalt;
    // Falten weich nachführen
    const f = this.fold, kf = 1 - Math.exp(-dt * 3.2);
    if (Math.abs(f.zt - f.t) > 0.001 || Math.abs(f.zd - f.d) > 0.001) {
      f.t += (f.zt - f.t) * kf; f.d += (f.zd - f.d) * kf;
      if (Math.abs(f.zt - f.t) < 0.002 && Math.abs(f.zd - f.d) < 0.002) { f.t = f.zt; f.d = f.zd; }
      if (p.falt) { p.falt.setze(f.t, f.d); p.falt.zeigeGebacken(f.t > 0.999 && f.d > 0.999); }
      this.messenNach = (this.messenNach || 0) - 1;
      if (this.messenNach <= 0) { this.messen(); this.messenNach = 3; }
    }
    // Morph Targets weich nachführen (Blender Verpackungen)
    const m = this.morph;
    if (p.morph && (Math.abs(m.zo - m.offen) > 0.001 || Math.abs(m.zf - m.flach) > 0.001)) {
      const km = 1 - Math.exp(-dt * 3.4);
      m.offen += (m.zo - m.offen) * km; m.flach += (m.zf - m.flach) * km;
      if (Math.abs(m.zo - m.offen) < 0.002) m.offen = m.zo;
      if (Math.abs(m.zf - m.flach) < 0.002) m.flach = m.zf;
      this.setzeMorph(o, "offen", m.offen); this.setzeMorph(o, "flach", m.flach);
      this.messenNach = (this.messenNach || 0) - 1;
      if (this.messenNach <= 0) { this.messen(); this.messenNach = 3; }
    }
    if (this.dreht && !this.ziehen && this.phase !== "zurueck") this.spin += dt * (this.weniger ? 0.2 : 0.45);
    if (!this.ziehen) this.kipp += (this.kippZiel - this.kipp) * (1 - Math.exp(-dt * 3));
    const zp = new THREE.Vector3(), zq = new THREE.Quaternion(), zs = new THREE.Vector3();
    this.zielPose(zp, zq, zs);
    // Licht kommt von oben links vor der Kamera
    this.key.position.copy(this.kamera.position).add(new THREE.Vector3(-1.2, 1.6, 0.6).applyQuaternion(this.kamera.quaternion));
    this.key.target.position.copy(zp);
    if (this.phase === "hin") {
      this.t = Math.min(1, this.t + dt / (this.weniger ? 0.35 : 0.65));
      const k = ease(this.t);
      o.position.lerpVectors(this.p0, zp, k); o.quaternion.slerpQuaternions(this.q0, zq, k); o.scale.lerpVectors(this.s0, zs, k);
      o.position.y += Math.sin(k * Math.PI) * 0.08;      // kleiner Bogen beim Herausnehmen
      if (this.t >= 1) { this.phase = "da"; this.onWechsel?.("da", p); }
    } else if (this.phase === "da") {
      const k = 1 - Math.exp(-dt * 12);
      o.position.lerp(zp, k); o.quaternion.slerp(zq, k); o.scale.lerp(zs, k);
    } else if (this.phase === "zurueck") {
      this.t = Math.min(1, this.t + dt / (this.weniger ? 0.35 : 0.6));
      const k = easeInOut(this.t);
      p.halter.updateMatrixWorld(true);
      const hp = p.halter.getWorldPosition(new THREE.Vector3()), hq = p.halter.getWorldQuaternion(new THREE.Quaternion());
      o.position.lerpVectors(this.pS, hp, k); o.quaternion.slerpQuaternions(this.qS, hq, k); o.scale.lerpVectors(this.sS, new THREE.Vector3(1, 1, 1), k);
      o.position.y += Math.sin(k * Math.PI) * 0.06;
      if (this.t >= 1) {
        if (p.falt) { p.falt.setze(1, 1); p.falt.zeigeGebacken(true); if (p.inhalt.children[0] === p.falt.mm) p.zeigeFalt(false); }
        if (p.morph) { this.setzeMorph(o, "offen", 0); this.setzeMorph(o, "flach", 0); this.morph = { offen: 0, flach: 0, zo: 0, zf: 0 }; }
        p.halter.add(o); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1);
        p.schatten.visible = p.schattenAn ?? true; aktualisiereLage(p);
        const war = p; this.paket = null; this.phase = null;
        this.onWechsel?.("weg", war);
      }
    }
  }
  // Ziehen dreht die Verpackung selbst
  ziehStart(x, y) { if (this.bereit) this.ziehen = { x, y }; }
  ziehBewegung(x, y) {
    if (!this.ziehen) return;
    this.spin += (x - this.ziehen.x) * 0.01;
    this.kipp = this.kippZiel = Math.max(-1.3, Math.min(1.5, this.kipp + (y - this.ziehen.y) * 0.01));
    this.ziehen = { x, y };
  }
  ziehEnde() { this.ziehen = null; }
}
