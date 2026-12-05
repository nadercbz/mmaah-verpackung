// Sonne durch die Fenster: volumetrische Lichtkarten (mehrere weiche Ebenen im Lichtkegel) und schwebender Staub.
// Quelle: Empties licht_fenster_<n> im raum.glb. In three.js zeigt die lokale -Y Achse in Lichtrichtung (Blender -Z),
// lokale X = Fensterbreite (scale.x), lokale Z = Fensterhöhe (scale.z, Blender Y). Optional userData.laenge (Meter).
// Das ist ein künstlerischer Näherungseffekt wie im Skill 3d-sky-rays beschrieben, keine echte Streuung: Wände verdecken ihn über den Tiefentest.
import * as THREE from "three";

const STRAHL_VS = /* glsl */`
  attribute vec2 quer;            // x: -1..1 quer zur Karte, y: 0..1 entlang des Lichts
  varying vec2 vQuer; varying vec3 vWelt; varying vec3 vNormale;
  void main() {
    vQuer = quer;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWelt = w.xyz; vNormale = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const STRAHL_FS = /* glsl */`
  uniform vec3 farbe; uniform float staerke; uniform float zeit; uniform float streifen;
  varying vec2 vQuer; varying vec3 vWelt; varying vec3 vNormale;
  float rausch(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  float glatt(float x) { float i = floor(x), f = fract(x); return mix(rausch(i), rausch(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    float quer = 1.0 - smoothstep(0.55, 1.0, abs(vQuer.x));             // weiche Ränder des Kegels
    float laengs = smoothstep(0.0, 0.08, vQuer.y) * pow(1.0 - vQuer.y, 1.6); // hell am Fenster, läuft aus
    float band = mix(1.0, 0.55 + 0.9 * glatt(vQuer.x * 6.0 + zeit * 0.05 + streifen), 0.6);  // Streifen wie durch Sprossen und Staub
    vec3 blick = normalize(cameraPosition - vWelt);
    float kante = smoothstep(0.05, 0.45, abs(dot(blick, vNormale)));   // Karten von der Seite ausblenden, sonst sieht man Linien
    float nah = smoothstep(0.4, 1.6, distance(cameraPosition, vWelt));  // in der Nähe ausblenden, sonst Nebelwand vor der Kamera
    float a = quer * laengs * band * kante * nah * staerke;
    gl_FragColor = vec4(farbe * a, 1.0);
  }`;

const STAUB_VS = /* glsl */`
  uniform float zeit; uniform float groesse; uniform float pr;
  attribute vec4 zufall;          // xyz Phase, w Helligkeit
  attribute float entlang;        // 0..1 Position im Kegel (für Ausblenden an den Enden)
  varying float vHell;
  void main() {
    vec3 p = position + vec3(sin(zeit * 0.21 + zufall.x * 6.28), sin(zeit * 0.13 + zufall.y * 6.28) * 0.6 - mod(zeit * 0.01 + zufall.z, 1.0) * 0.05, cos(zeit * 0.17 + zufall.z * 6.28)) * 0.06;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = groesse * pr * (0.6 + zufall.w) / max(0.4, -mv.z);
    float flimmern = 0.6 + 0.4 * sin(zeit * (0.6 + zufall.x) + zufall.y * 30.0);
    vHell = zufall.w * flimmern * smoothstep(0.0, 0.15, entlang) * (1.0 - smoothstep(0.65, 1.0, entlang)) * smoothstep(0.3, 1.2, -mv.z);
  }`;
const STAUB_FS = /* glsl */`
  uniform vec3 farbe; varying float vHell;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(farbe * a * vHell, 1.0);
  }`;

function lichtFenster(gruppe) {
  const liste = [];
  gruppe.traverse(o => { if (/^licht_fenster_\d+/.test(o.name || "")) liste.push(o); });
  return liste;
}

export function baueLichtstrahlen(raumGruppe, raumMitte, { stufe = "hoch", weniger = false } = {}) {
  const fenster = lichtFenster(raumGruppe);
  const gruppe = new THREE.Group(); gruppe.name = "lichtstrahlen";
  if (!fenster.length) return { gruppe, update() {}, anzahl: 0 };
  raumGruppe.updateMatrixWorld(true);
  const uniforms = { zeit: { value: 0 } };
  const strahlMat = new THREE.ShaderMaterial({
    uniforms: { farbe: { value: new THREE.Color(1.0, 0.86, 0.66) }, staerke: { value: stufe === "hoch" ? 0.11 : 0.09 }, zeit: uniforms.zeit, streifen: { value: 0 } },
    vertexShader: STRAHL_VS, fragmentShader: STRAHL_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const staubMat = new THREE.ShaderMaterial({
    uniforms: { farbe: { value: new THREE.Color(1.0, 0.9, 0.75).multiplyScalar(0.9) }, zeit: uniforms.zeit, groesse: { value: 14 }, pr: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: STAUB_VS, fragmentShader: STAUB_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const proFenster = stufe === "hoch" ? 260 : 90;
  fenster.forEach((f, n) => {
    const pos = f.getWorldPosition(new THREE.Vector3()), quat = f.getWorldQuaternion(new THREE.Quaternion()), s = f.getWorldScale(new THREE.Vector3());
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(quat), az = new THREE.Vector3(0, 0, 1).applyQuaternion(quat);
    const dir = new THREE.Vector3(0, -1, 0).applyQuaternion(quat).normalize();
    // Sicherheitsnetz: Licht muss in den Raum und nach unten fallen
    const zurMitte = raumMitte.clone().sub(pos).setY(0);
    if (dir.clone().setY(0).dot(zurMitte) < 0) { dir.x *= -1; dir.z *= -1; }
    if (dir.y > -0.05) dir.y = -Math.max(0.35, Math.abs(dir.y));
    dir.normalize();
    const breite = s.x > 0.2 ? s.x : 1.2, hoehe = s.z > 0.2 ? s.z : 1.6;
    const laenge = f.userData?.laenge || Math.min(14, (pos.y / -dir.y) * 1.25);
    // Karten: Ebenen entlang des Lichts, je drei pro Achse, leicht versetzt
    const pos3 = [], quer = [], idx = [];
    const karte = (versatz, quer1, quer2, ausdehnung) => {
      const b = pos3.length / 3;
      const ecke = (u, v) => {
        const p = pos.clone().addScaledVector(quer2, versatz).addScaledVector(quer1, u * ausdehnung / 2).addScaledVector(dir, v * laenge);
        pos3.push(p.x, p.y, p.z); quer.push(u, v);
      };
      ecke(-1, 0); ecke(1, 0); ecke(1, 1); ecke(-1, 1);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    for (const k of [-0.33, 0, 0.33]) karte(k * breite, az, ax, hoehe);   // Ebenen quer zur Breite
    for (const k of [-0.33, 0, 0.33]) karte(k * hoehe, ax, az, breite);   // Ebenen quer zur Höhe
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos3, 3));
    g.setAttribute("quer", new THREE.Float32BufferAttribute(quer, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = strahlMat.clone(); m.uniforms.zeit = uniforms.zeit; m.uniforms.streifen.value = n * 3.7;
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.frustumCulled = true; mesh.name = "strahl_" + (n + 1);
    gruppe.add(mesh);
    // Staub im Kegel
    const sp = new Float32Array(proFenster * 3), zf = new Float32Array(proFenster * 4), ent = new Float32Array(proFenster);
    for (let i = 0; i < proFenster; i++) {
      const t = Math.random(), u = (Math.random() - 0.5) * breite * 0.9, v = (Math.random() - 0.5) * hoehe * 0.9;
      const p = pos.clone().addScaledVector(ax, u).addScaledVector(az, v).addScaledVector(dir, t * laenge * 0.85);
      sp.set([p.x, p.y, p.z], i * 3); zf.set([Math.random(), Math.random(), Math.random(), 0.25 + Math.random() * 0.75], i * 4); ent[i] = t;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    sg.setAttribute("zufall", new THREE.BufferAttribute(zf, 4));
    sg.setAttribute("entlang", new THREE.BufferAttribute(ent, 1));
    const staub = new THREE.Points(sg, staubMat); staub.renderOrder = 6; staub.name = "staub_" + (n + 1);
    gruppe.add(staub);
  });
  return {
    gruppe, anzahl: fenster.length,
    update(dt) { if (!weniger) uniforms.zeit.value += dt; },
    setzePixelRatio(pr) { staubMat.uniforms.pr.value = pr; },
  };
}
