// Mmaah Verpackungsraum: begehbarer weißer Raum mit Regal, Verpackungen zum Ansehen und Drucken an der Wand.
// Daten: manifest.json (tools/raum_manifest.py) plus ../data/pakete.js für die Zahlen der Entwürfe.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { baueRaum, haengeBilder, AUGE } from "./raum.js?v=20261205a";
import { ladePakete, entsorge, bildUrl } from "./pakete3d.js?v=20261205a";
import { laderFrei, glbLader } from "./lader.js?v=20261205a";
import { Grafik } from "./grafik.js?v=20261205a";
import { baueLichtstrahlen } from "./lichtstrahlen.js?v=20261205a";
import { Spieler } from "./spieler.js?v=20261205a";
import { Ansicht } from "./ansicht.js?v=20261205a";
import { zeigeInfo, versteckeInfo, zeigeFlach, schliesseFlach, baueGalerie, zeichnePlan } from "./ui.js?v=20261205a";
import { tonStart, setzeStumm, istStumm, klick } from "./ton.js?v=20261205a";
import { paketDaten, standplatzVor, joystick, blickZu, frei } from "./logik.js?v=20261205a";

const $ = s => document.querySelector(s);
const TOUCH = matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && !matchMedia("(pointer: fine)").matches);
const WENIGER = matchMedia("(prefers-reduced-motion: reduce)").matches;
const NAH = 2.0, STAND = 1.05, SENS = 0.0022, TOUCH_SENS = 0.0055;
if (TOUCH) document.body.classList.add("touch");

// ---------------------------------------------------------------- Renderer und Szene
const canvas = $("#bild");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
let pixelRatio = Math.min(devicePixelRatio, TOUCH ? 1.5 : 2);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.autoClear = false;
renderer.info.autoReset = false;      // Zählung über alle Durchgänge eines Bildes
renderer.setClearColor(0xefebe5, 1);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const umgebung = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();
scene.environment = umgebung;
scene.environmentIntensity = 0.3;
// Licht für den Platzhalter Raum und den Bestand: Himmel plus zwei weiche Richtungen von gegenüber, damit keine Wand grau absäuft
const himmel = new THREE.HemisphereLight(0xffffff, 0xebe5dd, 2.7); scene.add(himmel);
const sonne = new THREE.DirectionalLight(0xfff7ee, 0.95); sonne.position.set(2, 6, 4); scene.add(sonne);
const gegen = new THREE.DirectionalLight(0xf4f1ff, 0.8); gegen.position.set(-3, 6, -4); scene.add(gegen);

const kamera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.03, 40);
const spieler = new Spieler(kamera, [], WENIGER);
const ansicht = new Ansicht(kamera, umgebung, WENIGER);

// Abdunkeln hinter der angesehenen Verpackung (Aubergine)
const dimSzene = new THREE.Scene(), dimKamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const dimMat = new THREE.MeshBasicMaterial({ color: 0x3f0d20, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
dimSzene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dimMat));

// Zielmarke auf dem Boden beim Hinlaufen
const marke = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 40), new THREE.MeshBasicMaterial({ color: 0xff4005, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
marke.rotation.x = -Math.PI / 2; marke.renderOrder = 2; scene.add(marke);
let markeZeit = 0;

let grafik = null, strahlen = null;
let raum = null, pakete = [], exemplare = [], manifest = null, modus = "laden", gefangen = false, ziel = null;

// ---------------------------------------------------------------- Laden mit Fortschritt
const balken = $("#fortschritt"), status = $("#ladestatus");
const fortschritt = (anteil, text) => { balken.style.width = (Math.max(0, Math.min(1, anteil)) * 100).toFixed(1) + "%"; if (text) status.textContent = text; };
let ladeStand = { geladen: 0, gesamt: 0 };
THREE.DefaultLoadingManager.onProgress = (url, geladen, gesamt) => { ladeStand = { geladen, gesamt }; };
const warteAufTexturen = () => new Promise(res => {
  const t0 = performance.now();
  const pruef = () => {
    const { geladen, gesamt } = ladeStand;
    if (gesamt) fortschritt(0.55 + 0.35 * geladen / gesamt, `Texturen ${geladen} von ${gesamt}`);
    if (geladen >= gesamt || performance.now() - t0 > 20000) res(); else setTimeout(pruef, 80);
  };
  pruef();
});

async function start() {
  fortschritt(0.03, "Manifest wird gelesen");
  manifest = await fetch("manifest.json", { cache: "no-cache" }).then(r => r.json());
  // Prüfhilfe: ?test_raum=<pfad.glb> lädt einen anderen Raum, ?test_paket=<id>:<pfad.glb> ein anderes Paket Modell
  const such = new URLSearchParams(location.search);
  if (such.get("test_raum")) manifest.raum = { ...manifest.raum, glb: such.get("test_raum"), glb_vorhanden: true, lightmap_vorhanden: false };
  for (const t of such.getAll("test_paket")) {
    const [id, pfad] = t.split(":"), e = manifest.pakete.find(q => q.id === id);
    if (e) { e.glb = pfad; e.glb_vorhanden = true; }
  }
  // Versionsnummer an alle 3D Dateien, damit kein alter Raum aus dem Browser Cache kommt (bei neuen Modellen MV hochzählen)
  const MV = "20261205a", mitV = u => u && !u.includes("?") ? `${u}?v=${MV}` : u;
  manifest.raum.glb = mitV(manifest.raum.glb);
  if (manifest.raum.info?.caddy) manifest.raum.info.caddy.glb = mitV(manifest.raum.info.caddy.glb);
  for (const e of manifest.pakete) e.glb = mitV(e.glb);
  const eintraege = manifest.pakete.map(e => paketDaten(e, window.PAKETE));
  fortschritt(0.08, "Raum wird aufgebaut");
  raum = await baueRaum(manifest, renderer, a => fortschritt(0.08 + a * 0.3, "Raum wird geladen"));
  scene.add(raum.gruppe);
  spieler.boxen = raum.boxen; spieler.grenzen = raum.grenzen;
  if (!raum.platzhalter) { himmel.intensity = 1.1; sonne.intensity = 0.7; gegen.intensity = 0.35; }   // Blender Raum hat sein Licht gebacken, Live Licht nur für PBR Reste
  // Bildkette V2: Stufe per ?grafik=hoch|mittel|aus, sonst Rechner hoch, Handy mittel. Werte aus modelle/raum_info.json über das Manifest.
  const info = manifest.raum?.info || {};
  const stufe = such.get("grafik") || (TOUCH ? "mittel" : "hoch");
  grafik = new Grafik(renderer, scene, kamera, { stufe, tonemapping: such.get("tonemapping") || info.tonemapping || "neutral",
    belichtung: +(such.get("belichtung") || info.belichtung || 1), bloomStaerke: +(info.bloom_staerke ?? 0.7), weniger: WENIGER });
  const praefixe = such.get("bloom") ? such.get("bloom").split(",") : (info.bloom_praefixe || ["emissiv_"]);
  grafik.markiereLeuchtend(raum.gruppe, praefixe, info.leucht_verstaerkung ?? 1.6);
  if (!raum.platzhalter && info.caddy?.glb) {   // Hausmeister Caddy mit Folierung (Projekt 146), Licht gebacken, Lage steckt schon im GLB
    try {
      const c = (await glbLader.loadAsync(info.caddy.glb)).scene; c.name = "caddy";
      c.traverse(o => { if (!o.isMesh) return;
        const m = o.material; if (m.map) { m.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
          if (!m.isMeshBasicMaterial) { o.material = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, color: m.color, transparent: m.transparent, opacity: m.opacity, side: m.side, toneMapped: false }); m.dispose(); } } });
      scene.add(c);
      const cr = $("#credit"); if (cr && info.caddy.credit) { cr.textContent = info.caddy.credit.replace(/\s*https?:\/\/[^\s,]+,?/, "").replace(/\s+/g, " ").trim(); cr.hidden = false; }
    } catch (e) { console.warn("caddy.glb fehlt", e); }
  }
  const [gx0, gz0, gx1, gz1] = raum.grenzen;
  strahlen = baueLichtstrahlen(raum.gruppe, new THREE.Vector3((gx0 + gx1) / 2, 0, (gz0 + gz1) / 2), { stufe, weniger: WENIGER });
  scene.add(strahlen.gruppe);
  fortschritt(0.4, "Verpackungen werden gefaltet");
  const ergebnis = await ladePakete({ eintraege, plaetze: raum.plaetze, extra: raum.extra, fuellen: !raum.platzhalter, raumObjekt: TOUCH ? null : raum.gruppe,   // Handy ohne Vorrat im untersten Fach (Zeichenaufrufe)
    PAKETE: window.PAKETE, META: window.TEXMETA, maxTextur: TOUCH ? 1024 : 2048 });
  pakete = ergebnis.pakete; exemplare = ergebnis.exemplare;
  scene.add(ergebnis.gruppe);
  fortschritt(0.5, "Bilder werden aufgehängt");
  scene.add(await haengeBilder(raum, manifest.galerie, u => bildUrl(u, TOUCH ? 1024 : 2048)));
  await warteAufTexturen();
  fortschritt(0.94, "Shader werden vorbereitet");
  spieler.setze(raum.start.x, raum.start.z, raum.start.gier);
  try { await renderer.compileAsync(scene, kamera); } catch (e) { /* ältere Browser */ }
  baueGalerie(pakete, manifest.galerie, springeZu, b => oeffneOverlay(() => zeigeFlach(b.titel, [b.bild], schliessOverlay)));
  fortschritt(1, "Fertig");
  const l = $("#laden"); l.style.opacity = 0; setTimeout(() => l.remove(), 650);
  modus = "start"; $("#start").hidden = false; if (window.top === window) $("#los").focus({ preventScroll: true });   // eingebettet (Dashboard) kein Fokus, sonst springt die Seite
  window.__RAUM__.bereit = true; window.__RAUM__.ladezeitMs = Math.round(performance.now());
}

// ---------------------------------------------------------------- Zielen
const raycaster = new THREE.Raycaster(), tv = new THREE.Vector3(), ndc = new THREE.Vector2();
function ziele(x = 0, y = 0) {
  kamera.updateMatrixWorld(); ndc.set(x, y); raycaster.setFromCamera(ndc, kamera);   // Kamera kann seit dem letzten Bild bewegt sein
  const r = raycaster.ray;
  let best = null, bestD = 30;
  for (const p of exemplare) {
    if (ansicht.paket === p) continue;
    if (r.intersectBox(p.hitBox, tv)) { const d = tv.distanceTo(r.origin); if (d < bestD) { bestD = d; best = { typ: "paket", p, d }; } }
  }
  for (const w of raum.waende3D) if (r.intersectBox(w, tv)) { const d = tv.distanceTo(r.origin); if (d < bestD) { bestD = d; best = { typ: "wand", d }; } }
  if (r.direction.y < -0.02) {
    const d = -r.origin.y / r.direction.y;
    if (d < bestD) {
      const pt = r.at(d, new THREE.Vector3()), [x0, z0, x1, z1] = raum.grenzen;
      const drin = pt.x > x0 && pt.x < x1 && pt.z > z0 && pt.z < z1 && frei([pt.x, pt.z], 0.12, raum.boxen);
      best = drin ? { typ: "boden", d, punkt: pt } : { typ: "wand", d };
    }
  }
  return best;
}
const abstand = p => Math.hypot(spieler.x - p.mitte.x, spieler.z - p.mitte.z);

function aktion(z, quelle) {
  if (!z || ansicht.aktiv) return;
  if (z.typ === "paket") {
    if (abstand(z.p) <= NAH) return oeffne(z.p);
    return geheZu(z.p, quelle !== "klick");
  }
  if (z.typ === "boden") {
    spieler.laufeZu(z.punkt.x, z.punkt.z);
    marke.position.set(spieler.ziel.x, 0.004, spieler.ziel.z); markeZeit = 1;
  }
}
function geheZu(p, dannOeffnen) {
  const [x, z] = standplatzVor([p.mitte.x, p.mitte.z], [p.front.x, p.front.z], STAND, 0.3, raum.boxen);
  spieler.laufeZu(x, z, [p.mitte.x, p.mitte.y, p.mitte.z], dannOeffnen ? () => oeffne(p) : null);
  marke.position.set(spieler.ziel.x, 0.004, spieler.ziel.z); markeZeit = 1;
}

// ---------------------------------------------------------------- Ansehen
function setzeAusschnitt() {
  const a = $("#ansicht");
  if (a.hidden) { ansicht.ausschnitt = { links: 0, unten: 0 }; return; }
  ansicht.ausschnitt = innerWidth <= 760 ? { links: 0, unten: a.offsetHeight } : { links: a.offsetWidth, unten: 0 };
}
function oeffne(p) {
  if (ansicht.aktiv) return;
  spieler.stopp(); spieler.gesperrt = true; spieler.tasten.clear(); spieler.stick = [0, 0];
  if (document.pointerLockElement) document.exitPointerLock();
  modus = "ansehen"; document.body.classList.add("ansehen");
  zeigeInfo(p.daten, p.faltbar ? { oeffnen: true, flach: true } : { oeffnen: !!p.morph?.offen, flach: !!p.morph?.flach }); setzeAusschnitt();
  ansicht.oeffne(p);
  $("#a-zurueck").focus({ preventScroll: true });
}
function schliesse(fangen) {
  if (!ansicht.aktiv || ansicht.phase === "zurueck") return;
  ansicht.schliesse(); versteckeInfo(); setzeAusschnitt();
  document.body.classList.remove("ansehen"); modus = "laufen"; spieler.gesperrt = false;
  if (fangen && !TOUCH) fange();
}

$("#a-zurueck").onclick = () => { klick(); schliesse(true); };
$("#a-drehen").onclick = e => { klick(); ansicht.dreht = !ansicht.dreht; e.currentTarget.textContent = ansicht.dreht ? "Drehen anhalten" : "Weiterdrehen"; e.currentTarget.classList.toggle("an", !ansicht.dreht); };
function faltKnoepfe() {
  const flach = ansicht.istFlach, offen = ansicht.istOffen;
  $("#a-oeffnen").textContent = offen ? "Schließen" : "Öffnen"; $("#a-oeffnen").classList.toggle("an", offen);
  $("#a-flach").textContent = flach ? "Zusammenfalten" : "Auffalten"; $("#a-flach").classList.toggle("an", flach);
}
$("#a-oeffnen").onclick = async () => { klick(); await ansicht.aktion(ansicht.istOffen ? "schliessen" : "oeffnen"); faltKnoepfe(); };
$("#a-flach").onclick = async () => { klick(); await ansicht.aktion(ansicht.istFlach ? "zusammen" : "flach"); faltKnoepfe(); };
$("#a-design").onclick = () => { klick(); const d = ansicht.paket?.daten; if (d) oeffneOverlay(() => zeigeFlach(d.name, d.druck, schliessOverlay)); };

// ---------------------------------------------------------------- Overlays (Galerie, flache Ansicht, Hilfe)
let overlayVorher = null;
function oeffneOverlay(zeige) {
  if (document.pointerLockElement) document.exitPointerLock();
  if (modus !== "overlay") overlayVorher = modus;
  modus = "overlay"; spieler.tasten.clear(); spieler.stick = [0, 0];
  zeige();
}
function schliessOverlay() { modus = overlayVorher || "laufen"; overlayVorher = null; }
function oeffneGalerie() {
  klick();
  oeffneOverlay(() => {
    $("#galerie").hidden = false; $("#g-zu").focus();
    zeichnePlan(raum, pakete, spieler, { springe: springeZu, teleport: springeAufBoden });
  });
}
// Sprung aus dem Raumplan auf eine freie Stelle, Blick zur Raummitte
function springeAufBoden(x, z) {
  schliesseGalerie();
  const [px, pz] = frei([x, z], 0.3, raum.boxen) ? [x, z] : standplatzVor([x, z], [0, 0], 0, 0.3, raum.boxen);
  const [gx0, gz0, gx1, gz1] = raum.grenzen, [g] = blickZu([px, AUGE, pz], [(gx0 + gx1) / 2, AUGE, (gz0 + gz1) / 2]);
  canvas.style.transition = "opacity .18s"; canvas.style.opacity = 0;
  setTimeout(() => { spieler.setze(px, pz, g, -0.05); canvas.style.opacity = 1; }, 200);
}
function schliesseGalerie() { $("#galerie").hidden = true; schliessOverlay(); }
$("#galerieknopf").onclick = oeffneGalerie;
$("#g-zu").onclick = () => { klick(); schliesseGalerie(); };
function springeZu(id) {
  const p = pakete.find(q => q.id === id);
  schliesseGalerie(); if (!p) return;
  if (ansicht.aktiv) { ansicht.schliesse(); versteckeInfo(); document.body.classList.remove("ansehen"); spieler.gesperrt = false; modus = "laufen"; }
  canvas.style.transition = "opacity .18s"; canvas.style.opacity = 0;
  setTimeout(() => {
    const [x, z] = standplatzVor([p.mitte.x, p.mitte.z], [p.front.x, p.front.z], STAND, 0.3, raum.boxen);
    const [g, n] = blickZu([x, AUGE, z], [p.mitte.x, p.mitte.y, p.mitte.z]);
    spieler.setze(x, z, g, n);
    canvas.style.opacity = 1;
  }, 200);
}
$("#hilfeknopf").onclick = () => { klick(); oeffneOverlay(() => { $("#start").hidden = false; $("#los").textContent = "Weiter"; $("#los").focus(); }); };
$("#los").onclick = () => {
  tonStart(); klick();
  $("#start").hidden = true;
  if (modus === "overlay") schliessOverlay(); else modus = "laufen";
  if (!TOUCH && modus === "laufen") fange();
};
function setzeTonKnopf() { const k = $("#tonknopf"), an = !istStumm(); k.setAttribute("aria-pressed", an); k.setAttribute("aria-label", an ? "Ton aus" : "Ton an"); }
$("#tonknopf").onclick = () => { tonStart(); setzeStumm(!istStumm()); setzeTonKnopf(); klick(); };
setzeTonKnopf();

// ---------------------------------------------------------------- Maus fangen (Pointer Lock)
function fange() {
  if (TOUCH || gefangen) return;
  try {
    const r = canvas.requestPointerLock({ unadjustedMovement: true });
    if (r?.catch) r.catch(() => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch (e) { /* ohne Fangen weiter */ } });
  } catch (e) { /* Browser ohne Pointer Lock: Ziehen zum Umschauen */ }
}
document.addEventListener("pointerlockchange", () => {
  gefangen = document.pointerLockElement === canvas;
  document.body.classList.toggle("gefangen", gefangen);
  if (!gefangen) spieler.tasten.clear();
});

// ---------------------------------------------------------------- Maus und Touch auf dem Bild
const zeiger = new Map();      // aktive Berührungen
let mausDruck = null, stickId = null;
const stickEl = $("#stick"), stickKnopf = stickEl.querySelector("i");
const zuNdc = (x, y) => [x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1];

canvas.addEventListener("pointerdown", e => {
  tonStart();
  if (modus !== "laufen" && modus !== "ansehen") return;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* Zeiger schon weg */ }
  if (ansicht.aktiv) { ansicht.ziehStart(e.clientX, e.clientY); return; }
  if (e.pointerType === "touch") {
    const links = e.clientX < innerWidth * 0.42 && stickId === null;
    zeiger.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), stick: links, bewegt: false });
    if (links) { stickId = e.pointerId; stickEl.style.left = e.clientX + "px"; stickEl.style.top = e.clientY + "px"; }
    return;
  }
  if (e.button !== 0) return;
  if (gefangen) { aktion(ziele(0, 0), "klick"); return; }
  mausDruck = { x: e.clientX, y: e.clientY, bewegt: false };
});
canvas.addEventListener("pointermove", e => {
  if (ansicht.aktiv) { ansicht.ziehBewegung(e.clientX, e.clientY); return; }
  if (modus !== "laufen") return;
  if (e.pointerType === "touch") {
    const z = zeiger.get(e.pointerId); if (!z) return;
    const dx = e.clientX - z.x, dy = e.clientY - z.y; z.x = e.clientX; z.y = e.clientY;
    if (Math.hypot(e.clientX - z.x0, e.clientY - z.y0) > 10) z.bewegt = true;
    if (z.stick) {
      if (z.bewegt) stickEl.classList.add("an");
      const sx = e.clientX - z.x0, sy = e.clientY - z.y0, r = 60, l = Math.hypot(sx, sy), k = l > r ? r / l : 1;
      stickKnopf.style.transform = `translate(${sx * k}px, ${sy * k}px)`;
      spieler.stick = z.bewegt ? joystick(sx, sy, r) : [0, 0];
    } else if (z.bewegt) spieler.schaue(dx * TOUCH_SENS, dy * TOUCH_SENS);
    return;
  }
  if (gefangen) { spieler.schaue(e.movementX * SENS, e.movementY * SENS); return; }
  if (mausDruck && (e.buttons & 1)) {     // ohne Fangen: Ziehen schaut sich um
    const dx = e.clientX - mausDruck.x, dy = e.clientY - mausDruck.y;
    if (mausDruck.bewegt || Math.hypot(dx, dy) > 4) { mausDruck.bewegt = true; spieler.schaue(dx * SENS * 1.4, dy * SENS * 1.4); mausDruck.x = e.clientX; mausDruck.y = e.clientY; }
  } else {
    const [nx, ny] = zuNdc(e.clientX, e.clientY), z = ziele(nx, ny);
    canvas.style.cursor = z?.typ === "paket" ? "pointer" : z?.typ === "boden" ? "crosshair" : "default";
  }
});
function zeigerEnde(e) {
  if (ansicht.aktiv) { ansicht.ziehEnde(); }
  if (e.pointerType === "touch") {
    const z = zeiger.get(e.pointerId); zeiger.delete(e.pointerId);
    if (e.pointerId === stickId) { stickId = null; spieler.stick = [0, 0]; stickEl.classList.remove("an"); stickKnopf.style.transform = ""; }
    if (z && !z.bewegt && performance.now() - z.t0 < 350 && modus === "laufen" && e.type === "pointerup") {
      const [nx, ny] = zuNdc(e.clientX, e.clientY); aktion(ziele(nx, ny), "tipp");
    }
    return;
  }
  if (mausDruck && !mausDruck.bewegt && e.type === "pointerup" && modus === "laufen") fange();
  mausDruck = null;
}
canvas.addEventListener("pointerup", zeigerEnde);
canvas.addEventListener("pointercancel", zeigerEnde);
canvas.addEventListener("dblclick", e => {
  if (gefangen || modus !== "laufen" || TOUCH) return;
  const [nx, ny] = zuNdc(e.clientX, e.clientY); aktion(ziele(nx, ny), "klick");
});
canvas.addEventListener("contextmenu", e => e.preventDefault());

// ---------------------------------------------------------------- Tastatur
const BEWEGUNG = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"]);
addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const imFeld = e.target.closest?.("button, a, input");
  if (e.code === "Escape") {
    if (schliesseFlach()) return;
    if (!$("#galerie").hidden) return schliesseGalerie();
    if (!$("#start").hidden && modus === "overlay") return $("#los").click();
    if (ansicht.aktiv) return schliesse(false);
    return;
  }
  if (modus === "overlay") { if (e.code === "KeyG" && !$("#galerie").hidden) schliesseGalerie(); return; }
  if (e.code === "KeyM") { $("#tonknopf").click(); return; }
  if (modus === "ansehen") { if (e.code === "KeyE") schliesse(true); return; }
  if (modus !== "laufen") return;
  if (e.code === "KeyG") { oeffneGalerie(); return; }
  if (e.code === "KeyH") { $("#hilfeknopf").click(); return; }
  if (e.code === "KeyE") { aktion(ziele(0, 0), "taste"); return; }
  if (BEWEGUNG.has(e.code)) {
    if (imFeld && e.code.startsWith("Arrow")) return;
    spieler.tasten.add(e.code); if (e.code.startsWith("Arrow")) e.preventDefault();
  }
});
addEventListener("keyup", e => spieler.tasten.delete(e.code));
addEventListener("blur", () => { spieler.tasten.clear(); spieler.stick = [0, 0]; });

// ---------------------------------------------------------------- Größe
function groesse() {
  renderer.setSize(innerWidth, innerHeight, false);
  kamera.aspect = innerWidth / innerHeight;
  kamera.fov = kamera.aspect < 1 ? 80 : 68;
  kamera.updateProjectionMatrix();
  setzeAusschnitt();
  grafik?.groesse();
}
addEventListener("resize", groesse); groesse();

// ---------------------------------------------------------------- Hinweis am Fadenkreuz
const kreuz = $("#fadenkreuz"), hinweis = $("#hinweis"), hName = $("#hinweis-name"), hAktion = $("#hinweis-aktion"), pause = $("#pause");
let hinweisId = "";
function zeigeHinweis(z) {
  const typ = z?.typ === "paket" ? "ziel" : z?.typ === "boden" ? "boden" : "";
  kreuz.className = typ;
  let id = "";
  if (z?.typ === "paket") {
    const nah = abstand(z.p) <= NAH;
    id = z.p.id + nah;
    if (id !== hinweisId) {
      hName.textContent = z.p.daten.name;
      hAktion.innerHTML = TOUCH ? (nah ? "Tippen zum Ansehen" : "Tippen: hingehen und ansehen")
        : nah ? "<kbd>E</kbd> oder Klick: ansehen" : "Klick: hingehen, <kbd>E</kbd>: ansehen";
    }
  }
  if (id !== hinweisId) { hinweis.hidden = !id; hinweisId = id; }
  pause.hidden = !(modus === "laufen" && !gefangen && !TOUCH && !spieler.laeuft);
}

// ---------------------------------------------------------------- Schleife mit Messung
const uhr = new THREE.Clock();
const intervalle = new Float32Array(600); let iPos = 0, iAnz = 0, letzte = performance.now(), cpuSumme = 0, cpuAnz = 0;
let pruefZeit = 0, pruefSumme = 0, pruefAnz = 0, automatikAus = new URLSearchParams(location.search).has("grafik");
function schleife() {
  const jetzt = performance.now(), iv = jetzt - letzte; letzte = jetzt;
  intervalle[iPos] = iv; iPos = (iPos + 1) % intervalle.length; iAnz = Math.min(iAnz + 1, intervalle.length);
  const dt = Math.min(uhr.getDelta(), 0.05);
  const c0 = performance.now();
  if (raum) {
    if (modus === "laufen" || modus === "ansehen") spieler.update(dt);
    ansicht.update(dt);
    if (markeZeit > 0) {
      markeZeit = spieler.laeuft ? Math.max(markeZeit - dt * 0.4, 0.45) : markeZeit - dt * 2.5;
      marke.material.opacity = Math.max(0, markeZeit) * 0.9; marke.scale.setScalar(1 + (1 - Math.min(markeZeit, 1)) * 0.4);
    }
    if (modus === "laufen") { ziel = ziele(0, 0); zeigeHinweis(ziel); }
    else if (hinweisId !== "x") { hinweis.hidden = true; kreuz.className = ""; pause.hidden = true; hinweisId = "x"; }
  }
  strahlen?.update(dt);
  renderer.info.reset();
  if (grafik) grafik.render(dt); else { renderer.clear(); renderer.render(scene, kamera); }
  renderer.setRenderTarget(null);
  if (ansicht.dim > 0.003) { dimMat.opacity = ansicht.dim * 0.5; renderer.render(dimSzene, dimKamera); }
  if (ansicht.aktiv) { renderer.clearDepth(); renderer.render(ansicht.szene, kamera); }
  cpuSumme += performance.now() - c0; cpuAnz++;
  // Auflösung senken, wenn das Gerät nicht mitkommt (Mittel über 2 s über 22 ms)
  if (modus === "laufen" || modus === "ansehen") {
    pruefZeit += iv; pruefSumme += iv; pruefAnz++;
    if (pruefZeit > 2000) {
      if (pruefSumme / pruefAnz > 22 && grafik?.stufe === "hoch" && !automatikAus) grafik.setzeStufe("mittel");      // erst die Bildkette leichter
      else if (pruefSumme / pruefAnz > 22 && pixelRatio > 1 && !automatikAus) { pixelRatio = Math.max(1, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight, false); grafik?.groesse(); strahlen?.setzePixelRatio?.(pixelRatio); }
      pruefZeit = pruefSumme = pruefAnz = 0;
    }
  }
}
renderer.setAnimationLoop(schleife);

// ---------------------------------------------------------------- Prüfhilfen für Tests (Playwright) und Konsole
window.__RAUM__ = {
  bereit: false,
  zustand: () => ({ x: +spieler.x.toFixed(3), z: +spieler.z.toFixed(3), gier: +spieler.gier.toFixed(3), nick: +spieler.nick.toFixed(3), modus, gefangen,
    laeuft: spieler.laeuft, ansicht: ansicht.paket?.id || null, phase: ansicht.phase, ziel: ziel ? { typ: ziel.typ, id: ziel.p?.id || null } : null, pixelRatio }),
  pakete: () => pakete.map(p => ({ id: p.id, gruppe: p.daten.gruppe, name: p.daten.name, masse: p.daten.masse, volumen_ml: p.daten.volumen_ml, mitte: p.mitte.toArray().map(v => +v.toFixed(3)), groesse: p.groesse.toArray().map(v => +v.toFixed(4)) })),
  teleport: (x, z, gier = spieler.gier, nick = spieler.nick) => spieler.setze(x, z, gier, nick),
  schaueAuf: (id) => { const p = pakete.find(q => q.id === id); const [g, n] = blickZu([spieler.x, AUGE, spieler.z], p.mitte.toArray()); spieler.setze(spieler.x, spieler.z, g, n); },
  geheZu: (id, oeffnen = false) => geheZu(pakete.find(q => q.id === id), oeffnen),
  ansehen: (id) => oeffne(pakete.find(q => q.id === id)),
  zurueck: () => schliesse(false),
  aktion: (quelle = "klick") => aktion(ziele(0, 0), quelle),
  starte: () => { $("#start").hidden = true; modus = "laufen"; tonStart(); },
  messung: () => {
    const n = iAnz, a = Array.from(intervalle.slice(0, n)).sort((x, y) => x - y);
    const q = f => a[Math.min(n - 1, Math.floor(f * n))];
    return { frames: n, p50: +q(0.5).toFixed(2), p95: +q(0.95).toFixed(2), p99: +q(0.99).toFixed(2), cpuMs: +(cpuSumme / Math.max(1, cpuAnz)).toFixed(2) };
  },
  messungReset: () => { iAnz = 0; iPos = 0; cpuSumme = 0; cpuAnz = 0; },
  info: () => ({ calls: renderer.info.render.calls, dreiecke: renderer.info.render.triangles, geometrien: renderer.info.memory.geometries, texturen: renderer.info.memory.textures, programme: renderer.info.programs.length }),
  three: { THREE, scene, kamera, renderer },
  grafik: () => ({ stufe: grafik?.stufe, leuchtend: grafik?.leuchtend.size || 0, strahlen: strahlen?.anzahl || 0, tonemapping: renderer.toneMapping, belichtung: renderer.toneMappingExposure }),
  setzeGrafik: (s) => { automatikAus = true; grafik?.setzeStufe(s); },
};

addEventListener("pagehide", () => { renderer.setAnimationLoop(null); grafik?.dispose(); entsorge(scene); laderFrei(); umgebung.dispose(); renderer.dispose(); });
start().catch(e => { console.error(e); status.textContent = "Der Raum konnte nicht geladen werden: " + e.message; });
