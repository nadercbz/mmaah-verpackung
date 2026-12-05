// Verpackungen im Regal. Reihenfolge je Verpackung: GLB aus Blender (modelle/pakete/<id>.glb), sonst
// Entwurf: Faltmodell aus site/js/falten.js mit gebackenen Texturen, Bestand: Platzhalter in echten Maßen aus dem Manifest.
// Alle Modelle: Meter, Ursprung unten Mitte, Vorderseite zeigt nach +z, geschlossen.
import * as THREE from "three";
import { glbLader } from "./lader.js?v=20261205a";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { baueModell } from "../../js/falten.js";
import { verlauf } from "./raum.js?v=20261205a";

const blobUrls = [];

// Bild kleiner rechnen, wenn es größer als max ist (4096er Bakes kosten sonst 85 MB Grafikspeicher je Stück)
// bekannt: Breite laut Regel in CLAUDE.md (<id>_web.jpg 2048, <id>_baked_web.jpg 4096), spart das doppelte Laden
export async function bildUrl(url, max, bekannt = 0) {
  if (bekannt && bekannt <= max) return url;
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    if (bmp.width <= max) { bmp.close(); return url; }
    const w = max, h = Math.round(bmp.height * max / bmp.width);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, w, h); bmp.close();
    const klein = await new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
    const u = URL.createObjectURL(klein); blobUrls.push(u);
    return u;
  } catch (e) { return url; }
}
export function gibFrei() { blobUrls.splice(0).forEach(u => URL.revokeObjectURL(u)); }

// Faltmodell in Millimetern, gedreht wie im Viewer, Boden auf 0, Mitte auf 0
async function faltModell(e, PAKETE, META, max) {
  const pak = PAKETE.pakete.find(p => p.id === e.id), meta = META[e.id];
  // fertige kleinere Stufen aus tools/raum_manifest.py nehmen, sonst im Browser verkleinern
  const ts = e.textur_stufen?.[max], bs = e.baked_stufen?.[max];
  const [live, baked] = await Promise.all([
    ts ? ts : bildUrl(e.textur, max, /_web\.jpg$/.test(e.textur) ? 2048 : 0),
    bs ? bs : e.baked ? bildUrl(e.baked, max, /_baked_web\.jpg$/.test(e.baked) ? 4096 : 0) : null]);
  const m = baueModell(pak, live, meta, baked || undefined);
  if (e.stehend) m.root.rotation.set(Math.PI, 0, 0); else m.root.rotation.set(-Math.PI / 2, 0, Math.PI);
  m.setze(1, 1); m.zeigeGebacken(true);
  const mm = new THREE.Group(); mm.add(m.root); mm.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m.root), c = box.getCenter(new THREE.Vector3());
  m.root.position.set(-c.x, -box.min.y, -c.z);
  mm.scale.setScalar(0.001); mm.updateMatrixWorld(true);
  return { mm, setze: m.setze, zeigeGebacken: m.zeigeGebacken, groesse: box.getSize(new THREE.Vector3()).multiplyScalar(0.001) };
}

// sichtbare Teile je Material zu einem Mesh verschmelzen: im Regal 2 bis 3 Zeichenaufrufe statt 40
function verschmelze(gr) {
  gr.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(gr.matrixWorld).invert(), tmp = new THREE.Matrix4(), je = new Map();
  gr.traverseVisible(o => {
    if (!o.isMesh) return;
    const g = o.geometry.clone(); g.applyMatrix4(tmp.multiplyMatrices(inv, o.matrixWorld));
    if (!je.has(o.material)) je.set(o.material, []);
    je.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [m, gs] of je) { const g = mergeGeometries(gs); gs.forEach(x => x.dispose()); if (g) out.add(new THREE.Mesh(g, m)); }
  out.scale.copy(gr.scale); out.position.copy(gr.position);
  return out;
}

// ---------------------------------------------------------------- Platzhalter für den Bestand
const mmV = v => v / 1000;
function trapezBox(unten, oben, h, offen) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const oberseite = p.getY(i) > 0, [L, W] = oberseite ? oben : unten;
    p.setXYZ(i, p.getX(i) * mmV(L), oberseite ? mmV(h) : 0, p.getZ(i) * mmV(W));
  }
  g.computeVertexNormals();
  if (offen) {     // Gruppe 2 ist die Oberseite: Dreiecke entfernen
    const idx = Array.from(g.index.array), o = g.groups[2];
    g.setIndex([...idx.slice(0, o.start), ...idx.slice(o.start + o.count)]); g.clearGroups();
  }
  return g;
}
const halmTextur = (() => { let t; return () => t || (t = (() => {
  const c = document.createElement("canvas"); c.width = 64; c.height = 256; const g = c.getContext("2d");
  g.fillStyle = "#fcfaf7"; g.fillRect(0, 0, 64, 256); g.fillStyle = "#ff4005";
  for (let y = -64; y < 256; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 24); g.lineTo(64, y + 38); g.lineTo(0, y + 14); g.fill(); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(1, 3); return tx;
})()); })();

function platzhalter(form) {
  const gr = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: form.farbe || "#f4efe6", roughness: 0.72, side: THREE.DoubleSide });
  const kraft = new THREE.MeshStandardMaterial({ color: 0xcbb89a, roughness: 0.9, side: THREE.DoubleSide });
  const add = (g, m = mat) => { const x = new THREE.Mesh(g, m); gr.add(x); return x; };
  switch (form.typ) {
    case "schachtel": {
      add(trapezBox(form.unten, form.oben, form.h, false));
      add(new THREE.BoxGeometry(mmV(form.oben[0] + 3), mmV(2), mmV(form.oben[1] + 3)).translate(0, mmV(form.h + 1), 0));
      break;
    }
    case "schale": {
      add(trapezBox(form.unten, form.oben, form.h, true));
      const innen = trapezBox(form.unten.map(v => v - 2), form.oben.map(v => v - 2), form.h - 1, true); innen.translate(0, mmV(1), 0);
      add(innen, kraft);
      break;
    }
    case "tuete": {
      add(trapezBox([form.b, form.t], [form.b, form.t], form.h, true));
      const henkel = new THREE.TorusGeometry(mmV(45), mmV(3), 6, 18, Math.PI);
      for (const z of [1, -1]) { const m = add(henkel.clone(), kraft); m.position.set(0, mmV(form.h), z * mmV(form.t / 2)); }
      break;
    }
    case "becher": {
      const r1 = mmV(form.d_oben / 2), r0 = mmV(form.d_unten / 2), h = mmV(form.h);
      add(new THREE.CylinderGeometry(r1, r0, h, 40, 1, true).translate(0, h / 2, 0));
      add(new THREE.CircleGeometry(r0, 40).rotateX(Math.PI / 2).translate(0, 0.001, 0));
      const deckel = new THREE.CylinderGeometry(r1 * 0.98, r1 * 1.03, mmV(8), 40).translate(0, h + mmV(4), 0);
      add(deckel, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.55 }));
      break;
    }
    case "stapel": {
      const n = form.anzahl || 1, h = mmV(form.h);
      let g;
      if (form.rund) {
        const s = new THREE.Shape(), w = mmV(form.b) / 2, d = mmV(form.t) / 2, r = mmV(form.rund);
        s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.quadraticCurveTo(w, -d, w, -d + r); s.lineTo(w, d - r); s.quadraticCurveTo(w, d, w - r, d);
        s.lineTo(-w + r, d); s.quadraticCurveTo(-w, d, -w, d - r); s.lineTo(-w, -d + r); s.quadraticCurveTo(-w, -d, -w + r, -d);
        g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
      } else g = new THREE.BoxGeometry(mmV(form.b), h, mmV(form.t)).translate(0, h / 2, 0);
      for (let i = 0; i < n; i++) { const m = add(g); m.position.set((i - (n - 1) / 2) * mmV(form.b) * 0.18, i * h, (i % 2) * mmV(6)); m.rotation.y = (i - 1) * 0.12; }
      break;
    }
    case "halm": {
      const n = form.anzahl || 1, r = mmV(form.d / 2), l = mmV(form.l);
      const g = new THREE.CylinderGeometry(r, r, l, 12).rotateZ(Math.PI / 2);
      const m2 = new THREE.MeshStandardMaterial({ map: halmTextur(), roughness: 0.6 });
      for (let i = 0; i < n; i++) { const m = add(g, m2); m.position.set(0, r, (i - (n - 1) / 2) * r * 2.3); }
      break;
    }
    case "kissen": {
      const g = new THREE.BoxGeometry(mmV(form.b), mmV(form.h), mmV(form.t), 1, 1, 16), p = g.attributes.position, hz = mmV(form.t) / 2;
      for (let i = 0; i < p.count; i++) { const k = Math.max(0.08, Math.sqrt(Math.max(0, 1 - (p.getZ(i) / hz) ** 2))); p.setY(i, p.getY(i) * k + mmV(form.h) / 2); }
      g.computeVertexNormals(); add(g);
      break;
    }
    default: add(new THREE.BoxGeometry(0.1, 0.05, 0.1).translate(0, 0.025, 0));
  }
  return gr;
}

// Namenskärtchen vor jeder Verpackung
function karte(daten) {
  const c = document.createElement("canvas"); c.width = 512; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#3f0d20"; g.fillRect(0, 0, 512, 128);
  g.fillStyle = "#fcfaf7"; g.font = "900 46px Archivo, sans-serif"; g.textBaseline = "alphabetic";
  let name = daten.name;
  while (g.measureText(name).width > 480 && name.length > 4) name = name.slice(0, -2);
  g.fillText(name, 18, 62);
  g.fillStyle = daten.gruppe === "entwurf" ? "#ff4005" : "rgba(252,250,247,.7)"; g.font = "600 26px Archivo, sans-serif";
  g.fillText(daten.gruppe === "entwurf" ? "Entwurf" : "Bestand", 18, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.03), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  return m;
}

// Auffüllen im echten Raum: stapel = Boxen aufeinander, nest = Schalen und Becher ineinander, reihe = hintereinander stehend
const FUELLEN = {
  togo: { art: "stapel", n: 3 }, beilage: { art: "stapel", n: 3 }, deckelbox: { art: "stapel", n: 2 }, dessert: { art: "stapel", n: 3 },
  big: { art: "stapel", n: 3 }, mini: { art: "stapel", n: 3 }, bucket: { art: "stapel", n: 2 },
  serviette: { art: "stapel", n: 5 }, tuch: { art: "stapel", n: 4 }, tablett: { art: "stapel", n: 8 },
  boot_k: { art: "nest", n: 5, dy: 0.009 }, boot_m: { art: "nest", n: 5, dy: 0.011 }, tray2: { art: "nest", n: 4, dy: 0.011 }, tray3: { art: "nest", n: 4, dy: 0.009 },
  becher: { art: "nest", n: 3, dy: 0.022 }, pocket: { art: "reihe", n: 3, abstand: 0.03 },
};

export async function ladePakete({ eintraege, plaetze, extra = new Map(), PAKETE, META, maxTextur, standAbstand, fuellen = false, raumObjekt = null }) {
  try { await document.fonts.load("900 46px Archivo"); } catch (e) { /* Ersatzschrift */ }
  const rund = verlauf("rund");
  const schattenMat = new THREE.MeshBasicMaterial({ map: rund, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false, color: 0x2a1a1f });
  const schattenFlach = schattenMat.clone(); schattenFlach.opacity = 0.14;
  const gruppe = new THREE.Group(); gruppe.name = "pakete";
  const liste = await Promise.all(eintraege.map(async (e) => {
    const platz = plaetze.get(e.id);
    if (!platz) { console.warn("kein Platz im Regal für", e.id); return null; }
    const halter = new THREE.Group(); halter.name = "paket_" + e.id;
    halter.position.copy(platz.pos); halter.quaternion.copy(platz.quat);
    const inhalt = new THREE.Group(); halter.add(inhalt);
    let regalModell = null, falt = null, groesse = null;
    if (e.glb_vorhanden) {
      try { const g = await glbLader.loadAsync(e.glb); regalModell = g.scene; }
      catch (err) { console.warn("GLB fehlt", e.glb, err); }
    }
    if (e.gruppe === "entwurf" && PAKETE && META?.[e.id]) {
      if (!regalModell) { falt = await faltModell(e, PAKETE, META, maxTextur); regalModell = verschmelze(falt.mm); }
    }
    if (!regalModell) regalModell = e.form ? platzhalter(e.form) : platzhalter({ typ: "?" });
    // Morph Targets "offen" und "flach" aus Blender: dann lässt sich auch diese Verpackung in der Hand auffalten
    let morph = null;
    regalModell.traverse(x => {
      const d = x.morphTargetDictionary; if (!d) return;
      x.morphTargetInfluences.fill(0);          // geschlossen = alle Morphs 0 (Blender exportiert sonst die zuletzt gesetzten Werte)
      if ("offen" in d || "flach" in d) morph = { offen: (morph?.offen || "offen" in d), flach: (morph?.flach || "flach" in d) };
    });
    inhalt.add(regalModell);
    if (!groesse) { inhalt.updateMatrixWorld(true); groesse = new THREE.Box3().setFromObject(regalModell).getSize(new THREE.Vector3()); }
    // Schatten und Kärtchen bleiben im Regal, wenn die Verpackung in die Hand genommen wird
    const sch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), groesse.y < 0.02 ? schattenFlach : schattenMat);   // flache Teile werfen kaum Schatten
    sch.rotation.x = -Math.PI / 2; sch.scale.set(groesse.x * 1.45 + 0.02, groesse.z * 1.45 + 0.02, 1); sch.position.y = 0.0015; sch.renderOrder = 1;
    halter.add(sch);
    const k = karte(e); k.position.set(0, 0.006, Math.min(Math.max(groesse.z / 2 + 0.035, 0.08), 0.16)); k.rotation.x = -1.25;   // flach an der Vorderkante
    halter.add(k);
    gruppe.add(halter);
    return {
      id: e.id, daten: e, halter, inhalt, regalModell, groesse, schatten: sch,
      faltbar: !!e.faltbar && !!PAKETE?.pakete.find(p => p.id === e.id),
      morph,
      falt, hitBox: new THREE.Box3(), front: new THREE.Vector3(), mitte: new THREE.Vector3(),
    };
  }));
  const pakete = liste.filter(Boolean);
  gruppe.updateMatrixWorld(true);
  for (const p of pakete) aktualisiereLage(p);
  // Faltmodell erst bei Bedarf bauen (Entwurf mit GLB im Regal)
  for (const p of pakete) {
    p.holeFalt = async () => {
      if (!p.falt) p.falt = await faltModell(p.daten, PAKETE, META, maxTextur);
      return p.falt;
    };
    p.zeigeFalt = function (an) {        // this = das Exemplar, das gerade in der Hand ist
      if (!p.falt) return;
      this.inhalt.remove(an ? this.regalModell : p.falt.mm);
      this.inhalt.add(an ? p.falt.mm : this.regalModell);
    };
  }
  // weitere Exemplare: gleiche Verpackung, Modell als Kopie (Geometrie und Material geteilt), Zielen und E öffnen dieselbe Verpackung
  const exemplare = [...pakete];
  const kopie = (p, pos, quat, schatten) => {
    const halter = new THREE.Group(); halter.name = "paket_" + p.id + "_kopie";
    halter.position.copy(pos); halter.quaternion.copy(quat);
    const inhalt = new THREE.Group(), modell = p.regalModell.clone(true);
    inhalt.add(modell); halter.add(inhalt);
    const sch = new THREE.Mesh(p.schatten.geometry, p.schatten.material); sch.rotation.copy(p.schatten.rotation); sch.scale.copy(p.schatten.scale); sch.position.y = 0.0015; sch.renderOrder = 1;
    sch.visible = schatten; halter.add(sch); gruppe.add(halter);
    const k = Object.create(p);
    Object.assign(k, { halter, inhalt, regalModell: modell, schatten: sch, kopie: true, hitBox: new THREE.Box3(), front: new THREE.Vector3(), mitte: new THREE.Vector3() });
    k.schattenAn = schatten;
    aktualisiereLage(k);
    exemplare.push(k);
    return k;
  };
  // 1) Plätze aus Blender: platz_<id>_2, _3
  for (const p of pakete) for (const pl of extra.get(p.id) || []) kopie(p, pl.pos, pl.quat, true);
  // 2) Regal wie im Laden auffüllen: Stapel, ineinander gesteckte Schalen und Reihen, nie höher als bis kurz unter den nächsten Boden
  if (fuellen) {
    const alle = [...plaetze.values(), ...[...extra.values()].flat()];
    const ebenen = [...new Set(alle.map(pl => Math.round(pl.pos.y * 100) / 100))].sort((a, b) => a - b);
    const naechste = y => ebenen.find(e => e > y + 0.05) ?? y + 0.32;
    const aufEbene = y => ebenen.some(e => Math.abs(e - y) < 0.012);
    const dreh = (q, w) => q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), w));
    const basen = exemplare.slice();
    for (const b of basen) {
      const regel = FUELLEN[b.id]; if (!regel) continue;
      const pos = b.halter.position, quat = b.halter.quaternion;
      if (!aufEbene(pos.y)) continue;                                   // liegt schon auf etwas: keine Basis
      const grenze = naechste(pos.y) - 0.04;
      // was Blender schon auf diese Basis gestellt hat (gleiche Stelle, höher, aber unter dem nächsten Boden)
      const gleiche = basen.filter(o => o !== b && o.id === b.id && o.halter.position.y > pos.y + 0.005 && o.halter.position.y < grenze &&
        Math.hypot(o.halter.position.x - pos.x, o.halter.position.z - pos.z) < 0.03);
      if (regel.art === "reihe") {
        const hinten = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
        for (let i = 1; i < regel.n; i++) kopie(b, pos.clone().addScaledVector(hinten, regel.abstand * i), dreh(quat, (i % 2 ? 1 : -1) * 0.02), false);
        continue;
      }
      const dy = regel.art === "stapel" ? b.groesse.y + 0.0008 : regel.dy;
      for (let i = 1 + gleiche.length; i < regel.n; i++) {
        const y = pos.y + dy * i;
        if (y + b.groesse.y > grenze) break;
        kopie(b, new THREE.Vector3(pos.x, y, pos.z), dreh(quat, regel.art === "stapel" ? (i % 2 ? 0.035 : -0.02) : 0), false);
      }
    }
  }
  // 3) Vorrat im untersten Fach: die unterste belegte Reihe nach unten spiegeln, wenn dort ein Boden ist und der Platz frei ist
  if (fuellen && raumObjekt) {
    const ray = new THREE.Raycaster(), unten = new THREE.Vector3(0, -1, 0), treffer = [];
    raumObjekt.updateMatrixWorld(true);
    raumObjekt.traverse(o => { if (o.isMesh && o.visible) treffer.push(o); });
    const frei = (box) => !exemplare.some(e => e.hitBox.min.y < box.max.y && e.hitBox.max.y > box.min.y &&
      e.hitBox.min.x < box.max.x && e.hitBox.max.x > box.min.x && e.hitBox.min.z < box.max.z && e.hitBox.max.z > box.min.z);
    for (const b of exemplare.slice()) {
      const regel = FUELLEN[b.id], pos = b.halter.position;
      if (!regel || regel.art === "reihe" || b.schattenAn === false) continue;     // nur Basen, die selbst auf einem Boden stehen
      ray.set(new THREE.Vector3(pos.x, pos.y - 0.04, pos.z), unten); ray.far = 0.6;
      const h = ray.intersectObjects(treffer, false)[0];
      if (!h || h.point.y < 0.02 || pos.y - h.point.y < b.groesse.y * 2) continue;
      ray.set(new THREE.Vector3(pos.x, h.point.y - 0.05, pos.z), unten); ray.far = 3;   // unter der Bodenstärke weiter suchen
      const darunter = ray.intersectObjects(treffer, false)[0];
      if (darunter && darunter.point.y > 0.02) continue;                         // nur das unterste Fach
      const y0 = h.point.y + 0.001, platzBox = new THREE.Box3().setFromCenterAndSize(
        new THREE.Vector3(pos.x, y0 + 0.05, pos.z), new THREE.Vector3(b.hitBox.max.x - b.hitBox.min.x - 0.02, 0.08, b.hitBox.max.z - b.hitBox.min.z - 0.02));
      if (!frei(platzBox)) continue;
      const dy = regel.art === "stapel" ? b.groesse.y + 0.0008 : regel.dy, grenze = pos.y - 0.04;
      kopie(b, new THREE.Vector3(pos.x, y0, pos.z), b.halter.quaternion, true);
      for (let i = 1; i < regel.n && y0 + dy * i + b.groesse.y < grenze; i++) kopie(b, new THREE.Vector3(pos.x, y0 + dy * i, pos.z), b.halter.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i % 2 ? 0.03 : -0.02)), false);
    }
  }
  return { gruppe, pakete, exemplare, standAbstand };
}

// Trefferbox (mindestens 14 cm, damit kleine Teile gut zu treffen sind), Vorderseite und Mitte in Weltkoordinaten
export function aktualisiereLage(p) {
  p.halter.updateMatrixWorld(true);
  p.hitBox.setFromObject(p.regalModell);
  const c = p.hitBox.getCenter(p.mitte), s = p.hitBox.getSize(new THREE.Vector3());
  s.max(new THREE.Vector3(0.14, 0.1, 0.14)); p.hitBox.setFromCenterAndSize(c, s);
  p.front.set(0, 0, 1).applyQuaternion(p.halter.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
}

export function entsorge(gruppe) {
  gruppe.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material ?? []].flat()) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); }
  });
  gibFrei();
}
