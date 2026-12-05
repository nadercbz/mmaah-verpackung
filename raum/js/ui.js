// Oberfläche: Info Feld beim Ansehen, Galerie, flache Ansicht der Designs. Nur DOM, kein three.js.
import { ml } from "./logik.js?v=20261205a";
import { klick } from "./ton.js?v=20261205a";

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let bhs = null;
function ladeHangul() {
  if (bhs || !window.FontFace) return;
  bhs = new FontFace("BHS", "url(../assets/fonts/BlackHanSans-Regular.ttf)", { display: "swap" });
  bhs.load().then(f => document.fonts.add(f)).catch(() => {});
}

export function zeigeInfo(d, falten = { oeffnen: d.faltbar, flach: d.faltbar }) {
  if (d.ko) ladeHangul();
  $("#a-gruppe").textContent = d.gruppe === "entwurf" ? "Unser Entwurf" : "Bestand von Andreas";
  $("#a-name").textContent = d.name;
  const laengstes = Math.max(...d.name.split(/\s+/).map(w => w.length));     // lange Wörter (Papiertragetasche) kleiner setzen statt zu zerreißen
  $("#a-name").classList.toggle("lang", laengstes > 9);
  $("#a-name").classList.toggle("sehrlang", laengstes > 13);
  $("#a-ko").textContent = d.ko || "";
  $("#a-ko").hidden = !d.ko;
  const zeilen = [["Maße", d.masse]];
  if (d.volumen_ml) zeilen.push(["Volumen", ml(d.volumen_ml)]);
  if (d.gruppe !== "entwurf") {
    zeilen.push(["Druckbild", d.druckbild ? "vorhanden, heutiges Mmaah Design" : "folgt, bisher nur Vorlage vom Lieferanten. Das Logo im 3D Modell ist ein Platzhalter."]);
    zeilen.push(["3D Modell", d.glb_vorhanden ? "aus Blender" : "Platzhalter in echten Maßen"]);
  }
  $("#a-fakten").innerHTML = zeilen.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("");
  $("#a-text").textContent = d.text || "";
  $("#a-oeffnen").hidden = !falten.oeffnen; $("#a-flach").hidden = !falten.flach;
  $("#a-oeffnen").textContent = "Öffnen"; $("#a-oeffnen").classList.remove("an");
  $("#a-flach").textContent = "Auffalten"; $("#a-flach").classList.remove("an");
  $("#a-drehen").textContent = "Drehen anhalten"; $("#a-drehen").classList.remove("an");
  $("#a-design").hidden = !(d.druck && d.druck.length);
  $("#ansicht").hidden = false;
}
export function versteckeInfo() { $("#ansicht").hidden = true; }

// Flache Ansicht: Druckdesign, Schnittmuster oder Muster PDF als Bild
let flachZu = null;
export function zeigeFlach(titel, bilder, aufZu) {
  const tabs = $("#f-tabs"), img = $("#f-bild");
  const name = u => /schnitt\//.test(u) ? "Schnittmuster" : /muster\//.test(u) ? "Vorlage vom Lieferanten" : /druck\//.test(u) ? "Druckdesign" : /galerie\//.test(u) ? "Render" : "Bild";
  const setze = (i) => {
    img.src = bilder[i]; img.alt = `${titel}, ${name(bilder[i])}`;
    [...tabs.children].forEach((b, j) => b.classList.toggle("an", i === j));
  };
  $("#f-titel").textContent = titel;
  tabs.innerHTML = bilder.length > 1 ? bilder.map((u, i) => `<button class="knopf" data-i="${i}">${name(u)}</button>`).join("") : "";
  tabs.querySelectorAll("button").forEach(b => b.onclick = () => { klick(); setze(+b.dataset.i); });
  setze(0);
  $("#flach").hidden = false; flachZu = aufZu;
  $("#f-zu").focus();
}
export function schliesseFlach() { if ($("#flach").hidden) return false; $("#flach").hidden = true; flachZu?.(); flachZu = null; return true; }
$("#f-zu").onclick = () => { klick(); schliesseFlach(); };

// Galerie mit allen Verpackungen und Bildern
export function baueGalerie(pakete, galerie, springe, oeffneBild) {
  const bildVon = d => d.renders.find(r => /_zu\./.test(r)) || d.renders[0] || d.druck[0];
  const karte = (p) => {
    const d = p.daten, b = bildVon(d), render = d.renders.includes(b);
    return `<button class="g-karte" data-id="${esc(d.id)}"><span class="g-foto ${render ? "render" : ""}"><img src="${esc(b)}" alt="" loading="lazy"></span><b>${esc(d.name)}</b><small>${esc(d.masse)}${d.volumen_ml ? " · " + ml(d.volumen_ml) : ""}${d.gruppe !== "entwurf" && !d.druckbild ? "<br>Vorlage, Druckbild folgt" : ""}</small></button>`;
  };
  $("#g-entwurf").innerHTML = pakete.filter(p => p.daten.gruppe === "entwurf").map(karte).join("");
  $("#g-bestand").innerHTML = pakete.filter(p => p.daten.gruppe !== "entwurf").map(karte).join("");
  const bilder = [];
  for (const p of pakete) for (const r of p.daten.renders) bilder.push({ bild: r, titel: p.daten.name });
  for (const g of galerie) if (!bilder.some(b => b.bild === g.bild)) bilder.push({ bild: g.bild, titel: g.titel });
  $("#g-bilder").innerHTML = bilder.map((b, i) => `<button data-i="${i}" class="${/druck\//.test(b.bild) ? "druck" : ""}" aria-label="${esc(b.titel)} groß ansehen"><img src="${esc(b.bild)}" alt="" loading="lazy"></button>`).join("");
  document.querySelectorAll(".g-karte").forEach(k => k.onclick = () => { klick(); springe(k.dataset.id); });
  document.querySelectorAll("#g-bilder button").forEach(k => k.onclick = () => { klick(); oeffneBild(bilder[+k.dataset.i]); });
}

// Raumplan: Grundriss von oben mit Möbeln (Kollisionsboxen), Verpackungen als Punkte und dem eigenen Standort
export function zeichnePlan(raum, pakete, ich, { springe, teleport }) {
  const c = document.querySelector("#g-plan"), tipp = document.querySelector("#g-plan-tipp");
  const [x0, z0, x1, z1] = raum.grenzen, rand = 0.4;
  const bw = x1 - x0 + 2 * rand, bh = z1 - z0 + 2 * rand;
  const breite = Math.min(1100, c.parentElement.clientWidth - 24), skala = breite / bw, hoehe = Math.round(bh * skala);
  const dpr = Math.min(devicePixelRatio, 2);
  c.width = Math.round(breite * dpr); c.height = Math.round(hoehe * dpr); c.style.aspectRatio = `${breite} / ${hoehe}`;
  const g = c.getContext("2d"); g.setTransform(dpr * skala, 0, 0, dpr * skala, (rand - x0) * dpr * skala, (rand - z0) * dpr * skala);
  const zeichne = (hover) => {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.restore();
    g.fillStyle = "#4a1428"; g.fillRect(x0, z0, x1 - x0, z1 - z0);                      // Boden
    g.fillStyle = "rgba(252,250,247,.22)";
    for (const [a, b, e, f] of raum.boxen) {                                              // Möbel und Wände, auf den Raum begrenzt
      const ax = Math.max(a, x0), bz = Math.max(b, z0), ex = Math.min(e, x1), fz = Math.min(f, z1);
      if (ex > ax && fz > bz) g.fillRect(ax, bz, ex - ax, fz - bz);
    }
    for (const p of pakete) {
      const q = punkte.get(p); g.beginPath(); g.arc(q.x, q.z, (p === hover ? 0.2 : 0.13), 0, 7);
      g.fillStyle = p.daten.gruppe === "entwurf" ? "#ff4005" : "#fcfaf7"; g.fill();
    }
    // ich: Pfeil in Blickrichtung (Gier 0 = -z)
    g.save(); g.translate(ich.x, ich.z); g.rotate(-ich.gier);
    g.beginPath(); g.moveTo(0, -0.42); g.lineTo(0.26, 0.22); g.lineTo(0, 0.1); g.lineTo(-0.26, 0.22); g.closePath();
    g.fillStyle = "#3b8bff"; g.fill(); g.restore();
    if (hover) {
      g.save(); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const q = punkte.get(hover), sx = (q.x - x0 + rand) * skala, sy = (q.z - z0 + rand) * skala;
      g.font = "800 14px Archivo, sans-serif"; const w = g.measureText(hover.daten.name).width + 16;
      const lx = Math.min(Math.max(4, sx - w / 2), breite - w - 4), ly = Math.max(4, sy - 34);
      g.fillStyle = "#fcfaf7"; g.fillRect(lx, ly, w, 24); g.fillStyle = "#3f0d20"; g.fillText(hover.daten.name, lx + 8, ly + 17); g.restore();
    }
  };
  // übereinander liegende Plätze (Regalböden) im Plan nebeneinander zeigen, vor dem Regal in Richtung Raum
  const punkte = new Map(), belegt = new Map();
  for (const p of pakete) {
    const k = `${Math.round(p.mitte.x * 4)},${Math.round(p.mitte.z * 4)}`, n = belegt.get(k) || 0; belegt.set(k, n + 1);
    punkte.set(p, { x: p.mitte.x + p.front.x * (0.28 + 0.34 * n), z: p.mitte.z + p.front.z * (0.28 + 0.34 * n) });
  }
  const welt = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * bw + x0 - rand, (e.clientY - r.top) / r.height * bh + z0 - rand]; };
  const naechstes = ([x, z]) => { let best = null, bd = 0.25; for (const p of pakete) { const q = punkte.get(p), d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = p; } } return best; };
  c.onpointermove = e => zeichne(naechstes(welt(e)));
  c.onpointerleave = () => zeichne(null);
  c.onclick = e => {
    const w = welt(e), p = naechstes(w);
    klick();
    if (p) return springe(p.id);
    if (w[0] > x0 && w[0] < x1 && w[1] > z0 && w[1] < z1) teleport(w[0], w[1]);
  };
  tipp.hidden = false;
  zeichne(null);
}
