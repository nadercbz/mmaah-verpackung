// Mmaah Verpackungsprojekt. Zahlen kommen nur aus data/pakete.js (tools/geometrie.py), Texte stehen hier.
import { viewer } from "./falten.js";

const D = window.PAKETE, M = window.TEXMETA;
const P = Object.fromEntries(D.pakete.map(p => [p.id, p]));
const $ = s => document.querySelector(s);
const ml = v => `${Math.round(v).toLocaleString("de-DE")} ml`;
const mm = v => `${(+v).toLocaleString("de-DE", { maximumFractionDigits: 1 })} mm`;
const V1 = D.ziel.form1_ml, F = D.vermessung;
const ZUSCHNITT_WENIGER = Math.round(100 - 100 * P.big.zuschnitt_mm[0] * P.big.zuschnitt_mm[1] / (F.form1_zuschnitt_mm[0] * F.form1_zuschnitt_mm[1]));

// ---------------------------------------------------------------- Fakten
$("#fakten").innerHTML = [
  [`${D.ziel.big_prozent} %`, "Volumen Big Box im Vergleich zu Form 1 (Vorgabe mindestens 90 %)"],
  ["2 Handgriffe", "zum Verschließen: Deckel zu, Zunge rein. Kein Sticker."],
  [`−${ZUSCHNITT_WENIGER} %`, "Zuschnitt Big Box gegenüber Form 1 (Bogenfläche)"],
  [ml(D.bucket.neu_ml), "neuer Bucket in Dönerbox Form, nächste Größe zum heutigen Bucket"],
].map(([a, b]) => `<div><strong>${a}</strong><span>${b}</span></div>`).join("");

// ---------------------------------------------------------------- Briefing
const BRIEF = [
  ["ToGo groß und klein", "THE BIG BOX und THE MINI, beide verschließbar, Form 2 und 3 bleiben als offene Inhouse Trays."],
  ["Form 1 fällt weg", "Die Big Box ersetzt Form 1 komplett. Maße nach Vorgabe vom 03.12.2026: Boden 170 x 90, Höhe 50, Deckel 200 x 120 wie bisher."],
  ["Einfacher Verschluss", "Klick Zunge statt Ohren und Laschen: Deckel zu, Zunge in den Schlitz. Zwei Handgriffe."],
  ["Formstabil, materialsparend, warm", `Eckzwickel innen doppelt (stabile Ecken), Deckel mit Schürzen auf drei Seiten, Zuschnitt rund ${ZUSCHNITT_WENIGER} % kleiner als Form 1.`],
  ["Löcher gegen Kondensat", "Eine Reihe Stanzungen Ø 5 mm am Deckel, nahe am Gelenk. Dort sammelt sich der Dampf, die Schrift bleibt frei."],
  ["Volumen max. 10 % kleiner", `Big Box ${ml(D.ziel.big_ml)} gegen ${ml(V1)} bei Form 1, also ${D.ziel.big_prozent} %. Boden 170 x 90, Höhe 50 mm, Deckel 200 x 120 wie bei Form 1, die Wandwinkel ergeben sich daraus.`],
  ["Mini aus der Big Box", `Gleiches Seitenverhältnis, gleiche Höhe ${mm(P.mini.hoehe)}, gleiche Wandwinkel, 40 % kleiner: ${ml(D.ziel.mini_ml)} gegen ${ml(D.ziel.big_ml)}, also ${Math.round(100 * D.ziel.mini_verhaeltnis)} % der Big Box.`],
  ["Bucket als Dönerbox", `Form der Dönerbox mit integriertem Verschluss, für Inhouse und Außer Haus. ${D.bucket.wahl_ml} ml ist die Größe, die dem heutigen Bucket am nächsten kommt.`],
  ["Cinnamon Pancake Tasche", "Quadratische Tasche aus dünnem Karton wie die Apfeltasche, Steckdeckel statt Sticker, Daumenkerbe zum Öffnen."],
  ["Alles in 3D, Schnittmuster 1:1", "Jede Form als 3D Modell zum Falten im Browser, Schnittmuster als PDF in A3 zum Ausdrucken und Nachbauen."],
  ["Eigenes Design, eigener Name", "THE BIG BOX 빅박스, THE MINI 미니, THE BUCKET 버킷, THE POCKET 포켓. Koreanischer Spruch mit Übersetzung auf jeder."],
  ["CI, Logo, hochwertig", "Original Logo, Zunge und Badge, Mmaah Farben, große Typo. Warm und humorvoll statt laut."],
];
$("#brief").innerHTML = BRIEF.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join("");

// ---------------------------------------------------------------- Rechnung
const zeilen = [
  ["Form 1 (alt, fällt weg)", F.F1, V1, false],
  ["Form 2 Inhouse (bleibt)", F.F2, P.tray2.volumen_ml, false],
  ["Form 3 Inhouse (bleibt)", F.F3, P.tray3.volumen_ml, false],
  ["THE BIG BOX (neu)", { L: P.big.boden[0], W: P.big.boden[1], h: P.big.hoehe }, P.big.volumen_ml, true],
  ["THE MINI (neu)", { L: P.mini.boden[0], W: P.mini.boden[1], h: P.mini.hoehe }, P.mini.volumen_ml, true],
];
$("#tab-vol").innerHTML = `<tr><th>Form</th><th>Boden</th><th>Höhe</th><th>Volumen</th></tr>` +
  zeilen.map(([n, f, v, neu]) => `<tr class="${neu ? "neu" : ""}"><td>${n}</td><td class="n">${Math.round(f.L)} x ${Math.round(f.W)}</td><td class="n">${mm(f.h)}</td><td class="n">${ml(v)}</td></tr>`).join("");
const vmax = Math.max(...zeilen.map(z => z[2]));
$("#balken").innerHTML = zeilen.map(([n, , v, neu]) => `<div class="${neu ? "neu" : ""}"><span>${n.split(" (")[0]}</span><i style="width:${(100 * v / vmax).toFixed(1)}%"></i><em>${Math.round(v)}</em></div>`).join("");

const f2 = F.F2;
const bg = { L: P.big.boden[0], W: P.big.boden[1], tx: P.big.info.fl / P.big.hoehe, ty: P.big.info.fw / P.big.hoehe };   // Wandwinkel der Big Box
const vol = h => (bg.L * bg.W * h + (bg.L * bg.ty + bg.W * bg.tx) * h * h + 4 / 3 * bg.tx * bg.ty * h ** 3) / 1000;
const hIn = $("#hoehe");
hIn.value = P.big.hoehe;
function rechne() {
  const h = +hIn.value, v = vol(h), pr = 100 * v / (F.F1.V / 1000);   // exaktes Form 1 Volumen, wie big_prozent
  $("#hoehe-wert").textContent = mm(h);
  $("#vol-wert").textContent = ml(v);
  $("#vol-prozent").textContent = `${pr.toFixed(1).replace(".", ",")} % von Form 1 (${ml(V1)})`;
  const ok = pr >= 90;
  $("#ampel").className = "ampel " + (ok ? "ok" : "nein");
  $("#ampel").textContent = ok ? "Vorgabe erfüllt" : "Zu klein";
  $("#rechner-fazit").textContent = h === P.big.hoehe
    ? `Gewählt: ${mm(h)} nach Vorgabe vom 03.12.2026, Deckel 200 x 120 wie Form 1. Ab ${mm(Math.ceil([...Array(400).keys()].map(i => 30 + i / 10).find(x => 100 * vol(x) / (F.F1.V / 1000) >= 90)))} wäre die 90 % Regel erfüllt.`
    : `Vorgabe für die Big Box: ${mm(P.big.hoehe)} Höhe, ${ml(vol(P.big.hoehe))}. Hier ${mm(h)} zum Vergleich, gleicher Boden 170 x 90 und gleiche Wandwinkel.`;
}
hIn.addEventListener("input", rechne); rechne();

const b = D.bucket;
$("#bucket-text").innerHTML = `
  <p style="margin:0 0 12px">Der heutige Bucket (Boden 120 x 120 mm, Wand 85 mm schräg, Deckel 152 x 152 mm) fasst <b>${ml(b.alt_ml)}</b>. Die Dönerbox von fast-pack24 gibt es in ${b.doener_ml.join(", ")} ml. Am nächsten dran ist <b>${b.wahl_ml} ml</b>, sie ist aber rund ${Math.round(100 - 100 * b.wahl_ml / b.alt_ml)} % kleiner als heute.</p>
  <table><tr><th>Variante</th><th>Boden</th><th>Höhe</th><th>Volumen</th></tr>
  <tr><td>Bucket heute</td><td class="n">120 x 120</td><td class="n">${mm(b.alt.h)}</td><td class="n">${ml(b.alt_ml)}</td></tr>
  <tr class="neu"><td>THE BUCKET neu (Dönerbox ${b.wahl_ml} ml)</td><td class="n">${P.bucket.boden.join(" x ")}</td><td class="n">${mm(P.bucket.hoehe)}</td><td class="n">${ml(P.bucket.volumen_ml)}</td></tr>
  <tr><td>Option XL, gleiches Volumen wie heute</td><td class="n">${b.xl.L} x ${b.xl.W}</td><td class="n">${mm(b.xl.h)}</td><td class="n">${ml(b.xl.V)}</td></tr></table>
  <p style="margin:12px 0 0;font-size:15px;color:rgba(252,250,247,.75)">Gebaut und gestaltet ist die ${b.wahl_ml} ml Variante wie gewünscht. Falls die Portion so nicht reinpasst: die XL Variante hat dieselbe Form und denselben Verschluss, nur größer. Kurz mit echtem Essen testen.</p>`;

// ---------------------------------------------------------------- Verpackungen
const TEXT = {
  big: {
    nr: "03 · A", farbe: "Aubergine", copy: [["밥 먹었어?", "Hast du schon gegessen? So sagt man in Korea Hallo. Jetzt ja."], ["빨리빨리", "Schnell, schnell (auf den Schürzen)"], ["맛있게 드세요", "Lass es dir schmecken (Boden)"]],
    idee: `Ersetzt Form 1. Nach Vorgabe vom 03.12.2026: Boden ${P.big.boden.join(" x ")} mm, Höhe ${mm(P.big.hoehe)}, Deckel ${D.ziel.big_vorgabe.deckel.join(" x ")} mm wie Form 1. Die Wandwinkel (${(+P.big.info.thS).toFixed(1).replace(".", ",")}° und ${(+P.big.info.thF).toFixed(1).replace(".", ",")}°) ergeben sich daraus, die Öffnung ist 1 mm kleiner als der Deckel, damit Schürzen und Lasche außen anliegen. Der Deckel hängt an der Hinterwand, Schürzen links und rechts fallen beim Zuklappen von selbst über die Stirnwände und halten die Wärme drin.`,
    falten: ["Ecken: Zwickel nach innen falten, an die Längswand kleben (ab Werk vorgeklebt, dann steht die Box mit einem Griff).", "Essen rein.", "Deckel zuklappen, Schürzen legen sich über die Seiten.", "Zunge in den Schlitz der Vorderwand drücken. Fertig."],
  },
  mini: {
    nr: "03 · B", farbe: "Weißer Karton", copy: [["작지만 강하다", "Klein, aber stark. Klein? Ja. Leer? Nie."], ["빨리빨리", "Schnell, schnell (Frontlasche)"], ["미니", "Mini (Schürzen)"]],
    idee: `Die kleine Schwester der Big Box (Vorgabe 03.12.2026): gleiches Seitenverhältnis, gleiche Höhe ${mm(P.mini.hoehe)}, gleiche Wandwinkel und gleicher Verschluss, 40 % weniger Volumen. Boden ${P.mini.boden.join(" x ")} mm, Deckel ${D.ziel.mini_vorgabe.deckel.map(v => Math.round(v)).join(" x ")} mm, ${ml(P.mini.volumen_ml)}.`,
    falten: ["Zwickel innen anlegen (vorgeklebt).", "Füllen.", "Deckel zu.", "Zunge rein."],
  },
  bucket: {
    nr: "03 · C", farbe: "Aubergine wie heute", copy: [["대박!", "Daebak. Heißt: krass gut."], ["먹자", "Lass uns essen (EAT KOREAN Badge)"], ["맛있는", "Lecker (Stirnwand)"]],
    idee: "Dönerbox Form: rechteckig, schräge Wände, Deckel fest angeschlagen, Verschluss integriert. Funktioniert Inhouse offen wie ein Tray und Außer Haus geschlossen. Gleicher Verschluss wie Big Box und Mini, das Team lernt nur einen Handgriff.",
    falten: ["Zwickel innen anlegen (vorgeklebt).", "Füllen. Inhouse: Deckel nach hinten klappen, steht als Rückwand.", "Außer Haus: Deckel zu.", "Zunge rein."],
  },
  pocket: {
    nr: "03 · D", farbe: "Plum tief wie die Banderole", copy: [["한 입만?", "Nur ein Bissen? Haha. Sagt jeder."], ["뜨거워요", "Vorsicht heiß"], ["넣어줘", "Steck mich rein (auf der Lasche)"]],
    idee: "Statt Papiertüte und Banderole eine quadratische Tasche aus dünnem Karton, innen 130 x 130 mm mit 14 mm Seitenfalte (die alte Tüte misst rund 12 x 12 cm). Steckdeckel mit runden Ecken statt Sticker, Daumenkerbe vorne zum Rausziehen. 3D Modell zum Testen ist trotzdem dabei.",
    falten: ["Tasche ist ab Werk an Seite und Boden geklebt.", "Pancake von oben rein.", "Deckel umlegen, Lasche vorne reinstecken. Kein Sticker."],
  },
};
const BILDER = { big: ["big_zu", "big_offen"], mini: ["mini_zu", "mini_offen"], bucket: ["bucket_zu", "bucket_offen"], pocket: ["pocket_zu"] };

$("#pakete").innerHTML = ["big", "mini", "bucket", "pocket"].map(id => {
  const p = P[id], t = TEXT[id], i = p.info;
  const reihen = id === "pocket"
    ? [["Innenmaß", `${i.B} x ${i.H} mm`], ["Seitenfalte", mm(i.D)], ["Steckdeckel", mm(i.tuck)], ["Volumen", ml(p.volumen_ml)], ["Zuschnitt", `${p.zuschnitt_mm.join(" x ")} mm`], ["Karton je Stück", `${p.karton_cm2.toLocaleString("de-DE")} cm²`]]
    : [["Boden", `${p.boden.join(" x ")} mm`], ["Wandhöhe", mm(p.hoehe)], ["Öffnung oben", `${(+i.topL).toFixed(1).replace(".", ",")} x ${(+i.topW).toFixed(1).replace(".", ",")} mm`], ["Wandneigung", `${(+i.thS).toFixed(1).replace(".", ",")}° / ${(+i.thF).toFixed(1).replace(".", ",")}°`], ["Volumen", ml(p.volumen_ml)],
       ["Verschluss", `Klick Zunge ${i.tongue[0]} x ${i.tongue[1]} mm, Schlitz in der Vorderwand`], ["Lüftung", `${i.vents} Löcher Ø 5 mm`], ["Zuschnitt", `${p.zuschnitt_mm.join(" x ")} mm`], ["Karton je Stück", `${p.karton_cm2.toLocaleString("de-DE")} cm²`]];
  const bilder = BILDER[id];
  return `<section class="paket" id="${id}"><div class="wrap">
    <div class="paket-kopf"><div><p class="eyebrow"><b>${t.nr}</b> · ${p.rolle}</p><h2 class="d">${p.name.replace("THE ", "The ")}<span class="ko">${p.ko}</span></h2></div>
      <div class="chips"><span class="chip o">${ml(p.volumen_ml)}</span><span class="chip">${t.farbe}</span><span class="chip">${id === "pocket" ? "Steckdeckel" : "2 Handgriffe"}</span></div></div>
    <div class="paket-grid">
      <div class="bilder ${bilder.length > 1 ? "zwei" : ""}">${bilder.map(n => `<img src="img/${n}.jpg" alt="${p.name} ${n.endsWith("offen") ? "offen mit Korean Fried Chicken" : "geschlossen"}" loading="lazy">`).join("")}
        <div class="copy">${t.copy.map(([k, d]) => `<span><span class="ko">${k}</span>${d}</span>`).join("")}</div></div>
      <div>
        <div class="viewer" data-id="${id}"><span class="hinweis">3D · ziehen zum Drehen</span></div>
        <div class="steuer">
          <label>Falten<input type="range" min="0" max="1" step="0.001" value="1" data-r="t"></label>
          <label>Deckel<input type="range" min="0" max="1" step="0.001" value="1" data-r="d"></label>
          <div class="knoepfe"><button class="btn hell" data-a="flach">Zuschnitt</button><button class="btn hell" data-a="falten">Falten</button><button class="btn" data-a="zu">Schließen</button></div>
        </div>
      </div>
    </div>
    <div class="text-block">
      <div><h4>Die Idee</h4><p>${t.idee}</p><div class="masse"><table>${reihen.map(([a, v]) => `<tr><td>${a}</td><td class="n">${v}</td></tr>`).join("")}</table></div></div>
      <div><h4>So wird gefaltet und verschlossen</h4><ol>${t.falten.map(x => `<li>${x}</li>`).join("")}</ol>
        <div class="knoepfe" style="margin-top:18px"><a class="btn" href="pdf/${id}_schnitt.pdf" download>Schnittmuster PDF A3</a><a class="btn hell" href="druck/${id}.svg" download>Druckdesign SVG</a><a class="btn hell" href="schnitt/${id}.svg" download>Schnitt SVG</a></div></div>
    </div>
    <div class="schnitt"><img src="druck/${id}.png" alt="Druckdesign mit Stanzlinien ${p.name}" loading="lazy"></div>
  </div></section>`;
}).join("");

// 3D Viewer erst laden, wenn sie in die Naehe kommen
document.querySelectorAll(".viewer").forEach(el => {
  const id = el.dataset.id, sec = el.closest(".paket");
  const io = new IntersectionObserver(es => {
    if (!es[0].isIntersecting) return; io.disconnect();
    const rT = sec.querySelector('[data-r="t"]'), rD = sec.querySelector('[data-r="d"]');
    const hint = el.querySelector(".hinweis");
    const v = viewer(el, P[id], `tex/${id}_web.jpg`, M[id], { stehend: id === "pocket", t: 1, deckel: +rD.value, baked: `tex/${id}_baked_web.jpg`,
      onChange: (t, d) => { rT.value = t; rD.value = d; },
      onBake: gb => { hint.textContent = gb ? "3D · Licht aus Blender gebacken · ziehen zum Drehen" : "3D · live gefaltet · ziehen zum Drehen"; } });
    rT.oninput = rD.oninput = () => v.set(+rT.value, +rD.value);
    sec.querySelector('[data-a="flach"]').onclick = () => v.animiere(0, 0);
    sec.querySelector('[data-a="falten"]').onclick = () => v.animiere(1, id === "pocket" ? 0.2 : 0.35);
    sec.querySelector('[data-a="zu"]').onclick = () => v.animiere(1, 1);
  }, { rootMargin: "300px" });
  io.observe(el);
});

// ---------------------------------------------------------------- Design Namen
const NAMEN = [
  ["버킷", "THE BUCKET", "Bucket in Dönerbox Form", "#4f0423", "#fcfaf7"],
  ["빅박스", "THE BIG BOX", "ToGo groß, ersetzt Form 1", "#6a0a33", "#fcfaf7"],
  ["미니", "THE MINI", "ToGo klein", "#f7f3ec", "#4f0423"],
  ["포켓", "THE POCKET", "Cinnamon Pancake", "#2e0214", "#ff4005"],
];
$("#namen").innerHTML = NAMEN.map(([k, e, r, bg, fg]) => `<div class="name" style="background:${bg};color:${fg}"><span class="ko">${k}</span><div><div class="d">${e}</div><small>${r}</small></div></div>`).join("");

// ---------------------------------------------------------------- Downloads
$("#tab-dl").innerHTML = `<tr><th>Verpackung</th><th>Zuschnitt</th><th>Schnittmuster</th><th>Druckdesign</th></tr>` +
  ["big", "mini", "bucket", "pocket", "tray2", "tray3"].map(id => { const p = P[id]; return `<tr><td>${p.name} ${p.ko} · ${p.rolle}</td><td class="n">${p.zuschnitt_mm.join(" x ")} mm</td>
    <td><a href="pdf/${id}_schnitt.pdf" download>PDF A3</a> · <a href="schnitt/${id}.svg" download>SVG</a></td><td><a href="pdf/${id}_druck.pdf" download>PDF A3</a> · <a href="druck/${id}.svg" download>SVG</a></td></tr>`; }).join("");

// ---------------------------------------------------------------- Higgsfield Prompts
const PROMPTS = [
  ["Big Box offen mit Chicken", "Use the reference image as the exact packaging: a deep aubergine paperboard takeaway box \"THE BIG BOX 빅박스\" by MMAAH, lid open, filled with glossy Korean fried chicken coated in gochujang glaze, sesame seeds and spring onion. Keep box shape, print and colors exactly as in the reference. Warm creme studio backdrop, soft window light from the left, shallow depth of field, steam rising, premium food packaging photography, 50mm lens, photorealistic."],
  ["Lineup Studio", "Use the reference image as exact layout and packaging. Four MMAAH Korean street food packages on a seamless creme backdrop: THE BUCKET and THE BIG BOX in aubergine, THE MINI in white board, THE POCKET pancake sleeve in deep plum. Keep every print, logo and Korean letter exactly as in the reference. Soft top light, gentle contact shadows, high-end packaging campaign, photorealistic."],
  ["Hand mit Pocket", "Use the reference image as the exact packaging. A hand pulls a cinnamon pancake out of the deep plum cardboard pocket \"THE POCKET 포켓\" by MMAAH, thumb in the semicircle notch, steam and cinnamon sugar, Berlin street at dusk blurred in the background, warm orange light, candid street food photo, photorealistic."],
  ["ToGo auf dem Fahrrad", "Use the reference image as the exact packaging. THE MINI white takeaway box and THE BIG BOX aubergine box stacked in a delivery bag on a bicycle in Berlin Kreuzberg, late afternoon sun, shallow depth of field, editorial lifestyle photo for a Korean street food brand, keep the print exactly as in the reference, photorealistic."],
];
$("#prompts").innerHTML = PROMPTS.map(([t, p], i) => `<div class="prompt"><h3 class="d" style="font-size:20px">${t}</h3><pre id="pr${i}">${p}</pre><button class="btn hell" data-copy="pr${i}">Prompt kopieren</button></div>`).join("");
document.querySelectorAll("[data-copy]").forEach(bt => bt.onclick = async () => {
  try { await navigator.clipboard.writeText(document.getElementById(bt.dataset.copy).textContent); bt.textContent = "Kopiert"; } catch { bt.textContent = "Bitte markieren"; }
  setTimeout(() => bt.textContent = "Prompt kopieren", 1600);
});

// ---------------------------------------------------------------- Offene Punkte
const OFFEN = [
  `Erledigt: Die Maße von Form 1, 2 und 3 stammen aus der echten Stanzzeichnung vom 02.12.2026 (aus den Vektoren der PDFs gelesen). Form 1 fasst damit ${ml(V1)}, Form 2 ${ml(P.tray2.volumen_ml)}, Form 3 ${ml(P.tray3.volumen_ml)}. Big Box und Mini sind darauf neu gerechnet.`,
  `Bucket: ${D.bucket.wahl_ml} ml ist die nächste Dönerbox Größe, aber kleiner als heute (${ml(D.bucket.alt_ml)}). Mit echtem Essen testen, sonst XL Variante (${ml(D.bucket.xl.V)}).`,
  "Material: Für Wärme und Stand empfehle ich Mikrowelle E Welle oder Frischfaserkarton ab 350 g/m² mit PFAS freier Barriere (fett und feuchtedicht). Mit dem Verpackungshersteller abstimmen, die Zwickel ab Werk vorkleben lassen.",
  "Druckdaten: Schrift National 2 Black einsetzen (im Entwurf Archivo als freier Ersatz), Texte in Pfade wandeln, Beschnitt 3 mm vom Hersteller bestätigen lassen. Koreanische Sprüche vor dem Druck einmal von einer Muttersprachlerin gegenlesen lassen.",
  "Higgsfield Moodbilder: Guthaben ist gerade leer (0,89 Credits). Prompts sind fertig, rund 4 bis 8 Credits je Bild, sobald aufgeladen ist.",
];
$("#offen-liste").innerHTML = OFFEN.map(x => `<li>${x}</li>`).join("");

// Lightbox
const lb = $("#lb");
document.addEventListener("click", e => {
  const img = e.target.closest(".bilder img, .hero-bild img, .schnitt img");
  if (img) { lb.querySelector("img").src = img.src; lb.classList.add("an"); }
  else if (e.target.closest("#lb")) lb.classList.remove("an");
});
document.addEventListener("keydown", e => { if (e.key === "Escape") lb.classList.remove("an"); });
