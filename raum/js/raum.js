// Der Raum: entweder modelle/raum.glb aus Blender (Vertrag in CLAUDE.md, Abschnitt 3D Raum) oder ein Platzhalter aus three.js.
// Ergebnis für alle anderen Module: Kollisionsboxen im Grundriss, Wände für die Sichtprüfung, Plätze im Regal, Bilderrahmen, Start.
import * as THREE from "three";
import { glbLader } from "./lader.js?v=20261205a";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const AUGE = 1.65;

// Platzhalter Maße in Metern
const B = 10, T = 7, H = 3;                     // Raum x von -5 bis 5, z von -3,5 bis 3,5
const REGAL = { x0: -2.4, x1: 2.4, z0: -T / 2, tiefe: 0.4, boeden: [0.42, 0.92, 1.42], oben: 1.92, stark: 0.025 };

function leinwand(w, h, mal) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  mal(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Boden: heller warmer Estrich mit feinem Korn
function bodenTextur() {
  const t = leinwand(512, 512, (g, w, h) => {
    g.fillStyle = "#e4dfd8"; g.fillRect(0, 0, w, h);
    const d = g.getImageData(0, 0, w, h), p = d.data;
    for (let i = 0; i < p.length; i += 4) { const n = (Math.random() - 0.5) * 9; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
    g.putImageData(d, 0, 0);
    g.globalAlpha = 0.05;
    for (let i = 0; i < 70; i++) { g.fillStyle = Math.random() < 0.5 ? "#b8afa4" : "#ffffff"; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 60, 10 + Math.random() * 30, Math.random() * 3, 0, 7); g.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(B / 2.5, T / 2.5); t.anisotropy = 8;
  return t;
}

// weicher Schatten als Verlauf (Ecken Wand Boden, unter Verpackungen)
export const verlauf = (() => {
  let t = null;
  return (art) => {
    if (art === "rund") return leinwand(128, 128, (g, w) => { const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, "rgba(0,0,0,1)"); r.addColorStop(0.55, "rgba(0,0,0,.45)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    if (!t) t = leinwand(4, 128, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, "rgba(0,0,0,0)"); l.addColorStop(1, "rgba(0,0,0,1)"); g.fillStyle = l; g.fillRect(0, 0, w, h); });
    return t;
  };
})();

function box(w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }

function baueRegal() {
  const { x0, x1, z0, tiefe, boeden, oben, stark } = REGAL;
  const L = x1 - x0, zm = z0 + tiefe / 2, teile = [];
  teile.push(box(L, 0.08, tiefe - 0.04, 0, 0.04, zm + 0.02));                         // Sockel, leicht zurückgesetzt
  for (const y of [...boeden, oben]) teile.push(box(L + stark, stark, tiefe, 0, y - stark / 2, zm));
  const fach = 4;
  for (let i = 0; i <= fach; i++) teile.push(box(stark, oben, tiefe, x0 + i * L / fach, oben / 2, zm));
  const g = mergeGeometries(teile); teile.forEach(t => t.dispose());
  // LED Leiste unter jedem Boden vorn
  const leds = [boeden[1], boeden[2], oben].map(y => box(L - 0.04, 0.006, 0.012, 0, y - stark - 0.003, z0 + tiefe - 0.03));
  const led = new THREE.Mesh(mergeGeometries(leds), new THREE.MeshBasicMaterial({ color: 0xfff4e2, toneMapped: false }));
  const lack = new THREE.MeshStandardMaterial({ color: 0xf8f7f4, roughness: 0.42, metalness: 0 });
  const regal = new THREE.Mesh(g, lack); regal.name = "regal";
  const rueck = new THREE.Mesh(new THREE.PlaneGeometry(L, oben), new THREE.MeshStandardMaterial({ color: 0xeeeae4, roughness: 0.9 }));
  rueck.position.set(0, oben / 2, z0 + 0.004);
  const gr = new THREE.Group(); gr.add(regal, rueck, led);
  return gr;
}

// Plätze im Platzhalter Regal: Entwürfe oben auf Augenhöhe, Bestand darunter
function platzhalterPlaetze(pakete) {
  const { x0, x1, z0, tiefe, boeden } = REGAL;
  const reihen = [[], [], []];
  const entwurf = pakete.filter(p => p.gruppe === "entwurf"), bestand = pakete.filter(p => p.gruppe !== "entwurf");
  const UNTEN = new Set(["tuete", "tablett", "serviette", "tuch", "halm"]);   // groß oder flach: unterster Boden
  reihen[2] = entwurf;
  reihen[1] = bestand.filter(p => !UNTEN.has(p.id));
  reihen[0] = bestand.filter(p => UNTEN.has(p.id));
  const plaetze = new Map(), quat = new THREE.Quaternion();
  // jede Reihe auf die 4 Fächer verteilen, im Fach gleichmäßig, nie auf einer Trennwand
  const FACH = 4, fb = (x1 - x0) / FACH, aussen = [0, 3, 1, 2];
  reihen.forEach((reihe, r) => {
    const n = reihe.length, anzahl = Array(FACH).fill(Math.floor(n / FACH));
    for (let k = 0; k < n % FACH; k++) anzahl[aussen[k]]++;
    let i = 0;
    anzahl.forEach((m, f) => {
      for (let j = 0; j < m; j++, i++) {
        const x = x0 + f * fb + fb * (j + 1) / (m + 1);
        plaetze.set(reihe[i].id, { pos: new THREE.Vector3(x, boeden[r], z0 + tiefe / 2 + 0.02), quat: quat.clone() });
      }
    });
  });
  return plaetze;
}

function platzhalterRahmen(anzahl) {
  const liste = [], q = (gier) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), gier);
  // Südwand (Blick nach -z ins Regal ist Norden): 6 Drucke nebeneinander, Bild zeigt nach -z
  for (let i = 0; i < 6; i++) liste.push({ pos: new THREE.Vector3(3.625 - i * 1.45, 1.55, T / 2 - 0.02), quat: q(Math.PI), breite: 1.0, hoehe: 1.2 });
  // Westwand: großes Bild der Familie, zeigt nach +x
  liste.push({ pos: new THREE.Vector3(-B / 2 + 0.02, 1.6, 0), quat: q(Math.PI / 2), breite: 2.6, hoehe: 1.6 });
  // Ostwand: drei Renders, zeigen nach -x (von links nach rechts gelesen)
  for (let i = 0; i < 3; i++) liste.push({ pos: new THREE.Vector3(B / 2 - 0.02, 1.6, 1.9 - i * 1.9), quat: q(-Math.PI / 2), breite: 1.45, hoehe: 0.95 });
  while (liste.length < anzahl) {   // weitere Bilder an die Ostwand darunter
    const i = liste.length - 10;
    liste.push({ pos: new THREE.Vector3(B / 2 - 0.02, 0.85, -1.9 + (i % 3) * 1.9), quat: q(-Math.PI / 2), breite: 0.9, hoehe: 0.6 });
  }
  return liste.slice(0, Math.max(anzahl, 0)).map((r, i) => ({ ...r, n: i + 1 }));
}

async function logoTextur() {
  const img = new Image(); img.src = "../assets/img/logo.svg";
  await img.decode();
  return leinwand(1536, Math.round(1536 * img.naturalHeight / img.naturalWidth), (g, w, h) => g.drawImage(img, 0, 0, w, h));
}

async function platzhalter(manifest) {
  const gruppe = new THREE.Group(); gruppe.name = "raum_platzhalter";
  // Wände, Decke, Boden als Lambert: ohne Umgebungsbild, sonst wird jede Wand je nach Richtung anders hell
  const wand = new THREE.MeshLambertMaterial({ color: 0xf7f6f3 });
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(B, T), new THREE.MeshLambertMaterial({ map: bodenTextur() }));
  boden.rotation.x = -Math.PI / 2; boden.name = "boden"; gruppe.add(boden);
  const decke = new THREE.Mesh(new THREE.PlaneGeometry(B, T), new THREE.MeshLambertMaterial({ color: 0xfbfaf8, emissive: 0x9c9893 }));
  decke.rotation.x = Math.PI / 2; decke.position.y = H; gruppe.add(decke);
  const waende = [[B, 0, -T / 2, 0], [B, 0, T / 2, Math.PI], [T, -B / 2, 0, Math.PI / 2], [T, B / 2, 0, -Math.PI / 2]];
  const sockel = [], schatten = new THREE.MeshBasicMaterial({ map: verlauf(), transparent: true, opacity: 0.07, depthWrite: false });
  for (const [w, x, z, ry] of waende) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), wand); m.position.set(x, H / 2, z); m.rotation.y = ry; gruppe.add(m);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.7), schatten); s.position.set(x, 0.35, z); s.rotation.y = ry; s.translateZ(0.003); gruppe.add(s);
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.5), schatten); s2.position.set(x, H - 0.25, z); s2.rotation.set(0, ry, Math.PI); s2.translateZ(0.003); gruppe.add(s2);
    const g = new THREE.BoxGeometry(w, 0.07, 0.014); g.rotateY(ry); g.translate(x, 0.035, z); sockel.push(g);
  }
  gruppe.add(new THREE.Mesh(mergeGeometries(sockel), new THREE.MeshStandardMaterial({ color: 0xebe7e1, roughness: 0.6 })));
  // weicher Schatten auf dem Boden entlang der Wände und vor dem Regal (Verlauf: dunkel an der Wand)
  const bodenSchatten = (w, tief, x, z, ry, staerke) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, tief), new THREE.MeshBasicMaterial({ map: verlauf(), transparent: true, opacity: staerke, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, 0.002, z); m.renderOrder = 1; gruppe.add(m);
  };
  bodenSchatten(B, 0.7, 0, -T / 2 + 0.35, Math.PI, 0.06); bodenSchatten(B, 0.7, 0, T / 2 - 0.35, 0, 0.06);
  bodenSchatten(T, 0.7, -B / 2 + 0.35, 0, -Math.PI / 2, 0.06); bodenSchatten(T, 0.7, B / 2 - 0.35, 0, Math.PI / 2, 0.06);
  bodenSchatten(REGAL.x1 - REGAL.x0 + 0.3, 0.45, 0, REGAL.z0 + REGAL.tiefe + 0.2, Math.PI, 0.12);
  // Lichtbänder an der Decke
  const licht = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const baender = [-2.2, 0, 2.2].map(z => box(6.5, 0.02, 0.22, 0, H - 0.012, z));
  gruppe.add(new THREE.Mesh(mergeGeometries(baender), licht));
  const regal = baueRegal(); gruppe.add(regal);
  // Logo über dem Regal: Orange auf Weiß, wie die Brand Guideline es erlaubt
  try {
    const t = await logoTextur(); t.anisotropy = 8;
    const w = 1.5, h = w * t.image.height / t.image.width;
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false }));
    logo.position.set(0, 2.42, -T / 2 + 0.01); gruppe.add(logo);
  } catch (e) { console.warn("Logo nicht geladen", e); }

  const boxen = [
    [-B / 2 - 1, -T / 2 - 1, B / 2 + 1, -T / 2], [-B / 2 - 1, T / 2, B / 2 + 1, T / 2 + 1],
    [-B / 2 - 1, -T / 2, -B / 2, T / 2], [B / 2, -T / 2, B / 2 + 1, T / 2],
    [REGAL.x0 - 0.03, REGAL.z0, REGAL.x1 + 0.03, REGAL.z0 + REGAL.tiefe + 0.02],
  ];
  const waende3D = boxen.slice(0, 4).map(([x0, z0, x1, z1]) => new THREE.Box3(new THREE.Vector3(x0, 0, z0), new THREE.Vector3(x1, H, z1)));
  return {
    gruppe, boxen, waende3D, grenzen: [-B / 2, -T / 2, B / 2, T / 2], hoehe: H,
    plaetze: platzhalterPlaetze(manifest.pakete), extra: new Map(), rahmen: platzhalterRahmen(manifest.galerie.length),
    start: { x: 0, z: 1.2, gier: 0 }, platzhalter: true,
  };
}

// Raum aus Blender. Namen: kol_* Kollision (unsichtbar), platz_<id> Plätze, rahmen_<n> Bildflächen, start (optional) Startpunkt.
async function ausBlender(manifest, renderer, fortschritt) {
  const gltf = await glbLader.loadAsync(manifest.raum.glb, e => e.total && fortschritt(e.loaded / e.total));
  const gruppe = gltf.scene; gruppe.name = "raum_blender";
  gruppe.updateMatrixWorld(true);
  let lm = null;
  if (manifest.raum.lightmap_vorhanden) {
    lm = await new THREE.TextureLoader().loadAsync(manifest.raum.lightmap);
    lm.flipY = false; lm.colorSpace = THREE.SRGBColorSpace; lm.channel = 1; lm.anisotropy = 4;
  }
  const staerke = manifest.raum.lightmap_staerke ?? 1;
  const kol = [], plaetze = new Map(), extra = new Map(), rahmen = [], gesamt = new THREE.Box3();
  let start = null;
  const raus = [];
  gruppe.traverse(o => {
    const n = o.name || "";
    if (n.startsWith("kol_")) { kol.push(new THREE.Box3().setFromObject(o)); raus.push(o); return; }
    if (n.startsWith("platz_")) {      // platz_<id> ist das Hauptexemplar, platz_<id>_2, _3 weitere Exemplare
      const [, id, nr] = n.match(/^platz_(.+?)(?:_(\d+))?$/);
      const pl = { pos: o.getWorldPosition(new THREE.Vector3()), quat: o.getWorldQuaternion(new THREE.Quaternion()) };
      if (nr) { if (!extra.has(id)) extra.set(id, []); extra.get(id).push(pl); } else plaetze.set(id, pl);
      return;
    }
    if (/^rahmen_\d+/.test(n)) {
      const nr = parseInt(n.slice(7), 10), pos = o.getWorldPosition(new THREE.Vector3()), quat = o.getWorldQuaternion(new THREE.Quaternion());
      const s = o.getWorldScale(new THREE.Vector3());
      let breite = s.x, hoehe = s.y;
      if (o.isMesh) {        // Fläche: dünnste Achse ist die Normale, Mitte aus der Geometrie (Exporter backen die Lage oft in die Punkte)
        new THREE.Box3().setFromObject(o).getCenter(pos);
        o.geometry.computeBoundingBox();
        const g = o.geometry.boundingBox.getSize(new THREE.Vector3()).multiply(s);
        const achsen = [["x", g.x], ["y", g.y], ["z", g.z]].sort((a, b) => a[1] - b[1]);
        const normal = achsen[0][0];
        if (normal === "y") quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
        if (normal === "x") quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
        const rest = achsen.slice(1).map(a => a[1]);
        [breite, hoehe] = normal === "y" ? [g.x, g.z] : normal === "x" ? [g.z, g.y] : [g.x, g.y];
        if (!breite || !hoehe) [breite, hoehe] = rest;
        raus.push(o);
      }
      rahmen.push({ n: nr, pos, quat, breite, hoehe });
      return;
    }
    if (n === "start") { const p = o.getWorldPosition(new THREE.Vector3()); start = { x: p.x, z: p.z, gier: new THREE.Euler().setFromQuaternion(o.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y }; return; }
    if (!o.isMesh) return;
    gesamt.expandByObject(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => {
      if (lm && o.geometry.attributes.uv1) {
        m.lightMap = lm; m.lightMapIntensity = staerke * Math.PI; m.envMapIntensity = 0.15; m.needsUpdate = true;
      } else if (!lm && m.map) {           // Licht schon in der Basecolor: unbeleuchtet zeigen
        const b = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, color: m.color, transparent: m.transparent, opacity: m.opacity, side: m.side, toneMapped: false });
        if (Array.isArray(o.material)) o.material[i] = b; else o.material = b;
        m.dispose();
      }
    });
    if (o.material.map) o.material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  });
  raus.forEach(o => { o.visible = false; });
  // Plätze: Vorderseite (lokal +z) muss in den Raum zeigen
  const mitte = gesamt.getCenter(new THREE.Vector3());
  for (const p of [...plaetze.values(), ...[...extra.values()].flat()]) {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(p.quat); f.y = 0;
    if (f.dot(mitte.clone().sub(p.pos).setY(0)) < 0) p.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  }
  for (const r of rahmen) {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(r.quat);
    if (f.dot(mitte.clone().sub(r.pos)) < 0) r.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
  }
  rahmen.sort((a, b) => a.n - b.n);
  const istPlatzDrin = b => [...plaetze.values()].some(p => b.containsPoint(p.pos));
  const boxen = kol.map(b => [b.min.x, b.min.z, b.max.x, b.max.z]);
  const waende3D = kol.filter(b => !istPlatzDrin(b));
  if (!boxen.length) {   // ohne Kollision wenigstens die Außenmaße
    const { min: a, max: z } = gesamt;
    boxen.push([a.x - 1, a.z - 1, z.x + 1, a.z], [a.x - 1, z.z, z.x + 1, z.z + 1], [a.x - 1, a.z, a.x, z.z], [z.x, a.z, z.x + 1, z.z]);
  }
  return {
    gruppe, boxen, waende3D, grenzen: [gesamt.min.x, gesamt.min.z, gesamt.max.x, gesamt.max.z], hoehe: gesamt.max.y,
    plaetze, extra, rahmen, start: start || { x: mitte.x, z: mitte.z, gier: 0 }, platzhalter: false,
  };
}

export async function baueRaum(manifest, renderer, fortschritt = () => {}) {
  if (manifest.raum?.glb_vorhanden) {
    try { return await ausBlender(manifest, renderer, fortschritt); }
    catch (e) { console.warn("raum.glb konnte nicht geladen werden, Platzhalter wird gebaut", e); }
  }
  return platzhalter(manifest);
}

// Gerahmte Bilder an die Rahmen Plätze hängen. Bildfläche liegt in der lokalen xy Ebene, Blick lokal +z.
export async function haengeBilder(raum, galerie, ladeUrl = async u => u) {
  const loader = new THREE.TextureLoader(), gruppe = new THREE.Group(); gruppe.name = "bilder";
  const schwarz = new THREE.MeshStandardMaterial({ color: 0x1d1a1b, roughness: 0.5 });
  const passe = new THREE.MeshStandardMaterial({ color: 0xfdfcfa, roughness: 0.9 });
  const jobs = galerie.map(async (g) => {
    const r = raum.rahmen.find(x => x.n === g.rahmen);
    if (!r) return;
    let t;
    try { t = await loader.loadAsync(await ladeUrl(g.bild)); } catch (e) { console.warn("Bild fehlt", g.bild); return; }
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const quer = t.image.width / t.image.height;
    const rand = raum.platzhalter ? 0.07 : Math.min(r.breite, r.hoehe) * 0.11;   // Blender baut den Rahmen, hier nur Passepartout und Bild
    let w = r.breite - 2 * rand, h = w / quer;
    if (h > r.hoehe - 2 * rand) { h = r.hoehe - 2 * rand; w = h * quer; }
    const halter = new THREE.Group(); halter.position.copy(r.pos); halter.quaternion.copy(r.quat);
    if (raum.platzhalter) {
      const tief = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * rand + 0.03, h + 2 * rand + 0.03, 0.035), schwarz); tief.position.z = 0.0175;
      const pp = new THREE.Mesh(new THREE.PlaneGeometry(w + 2 * rand, h + 2 * rand), passe); pp.position.z = 0.036;
      halter.add(tief, pp);
      // Bildunterschrift
      const schild = leinwand(512, 64, (c, cw, ch) => { c.fillStyle = "#f5f3ef"; c.fillRect(0, 0, cw, ch); c.fillStyle = "#3f0d20"; c.font = "600 26px Archivo, sans-serif"; c.textBaseline = "middle"; c.fillText(g.titel, 6, ch / 2); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.075), new THREE.MeshBasicMaterial({ map: schild, toneMapped: false }));
      s.position.set(-(w + 2 * rand) / 2 + 0.3, -(h + 2 * rand) / 2 - 0.09, 0.002); halter.add(s);
    }
    if (!raum.platzhalter) {
      const pp = new THREE.Mesh(new THREE.PlaneGeometry(r.breite, r.hoehe), new THREE.MeshBasicMaterial({ color: 0xf2f0ec, toneMapped: false }));
      pp.position.z = 0.002; halter.add(pp);
    }
    const bild = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: 0xf2f2f2 }));
    bild.position.z = raum.platzhalter ? 0.038 : 0.004;
    halter.add(bild);
    gruppe.add(halter);
  });
  await Promise.all(jobs);
  return gruppe;
}
