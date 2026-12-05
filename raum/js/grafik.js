// Bildkette V2: Szene in HDR, selektiver Bloom nur auf Leuchtmaterialien (emissiv_*), Vignette und feines Korn, Tone Mapping am Ende.
// Stufen: "hoch" (Rechner: MSAA 4x, Bloom halbe Auflösung, Korn), "mittel" (Handy: ohne MSAA, FXAA, Bloom in 1/3 Auflösung, ohne Korn),
// "aus" (direkt rendern wie V1). SSAO gibt es bewusst nicht: das Licht ist in Blender gebacken, mit Umgebungsverdeckung, ein zweites AO macht nur Matsch.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";

const TONE = { agx: THREE.AgXToneMapping, aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, keins: THREE.NoToneMapping };

const MischShader = {
  uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, bloom: { value: 1 }, vignette: { value: 0.22 }, korn: { value: 0.012 }, zeit: { value: 0 }, seitenverh: { value: 1 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform float bloom; uniform float vignette; uniform float korn; uniform float zeit; uniform float seitenverh;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb += texture2D(tBloom, vUv).rgb * bloom;
      vec2 d = (vUv - 0.5) * vec2(seitenverh, 1.0);
      c.rgb *= 1.0 - vignette * smoothstep(0.35, 1.05, length(d) * 1.25);
      float n = hash(vUv * 1024.0 + zeit) - 0.5;
      c.rgb += n * korn * (0.35 + 0.65 * dot(c.rgb, vec3(0.333)));   // Korn vor allem in hellen Flächen, wie Film
      gl_FragColor = c;
    }`,
};

export class Grafik {
  constructor(renderer, scene, kamera, { stufe = "hoch", tonemapping = "neutral", belichtung = 1, bloomStaerke = 0.85, weniger = false } = {}) {
    this.r = renderer; this.szene = scene; this.kamera = kamera; this.weniger = weniger;
    this.leuchtend = new Set();
    this.dunkel = new THREE.MeshBasicMaterial({ color: 0x000000 });
    this.gemerkt = new Map(); this.versteckt = [];
    this.bloomStaerke = bloomStaerke;
    renderer.toneMapping = TONE[tonemapping] ?? THREE.NeutralToneMapping;
    renderer.toneMappingExposure = belichtung;
    this.setzeStufe(stufe);
  }

  setzeStufe(stufe) {
    this.entsorgeKette();
    this.stufe = stufe;
    if (stufe === "aus") return;
    const r = this.r, w = innerWidth, h = innerHeight, hoch = stufe === "hoch";
    const ziel = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: hoch ? 4 : 0 });
    this.haupt = new EffectComposer(r, ziel);
    this.haupt.addPass(new RenderPass(this.szene, this.kamera));
    // Bloom Kette: nur Leuchtmaterialien, alles andere schwarz, eigene kleinere Auflösung
    this.bloomKette = new EffectComposer(r, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }));
    this.bloomKette.renderToScreen = false;
    this.bloomKette.addPass(new RenderPass(this.szene, this.kamera, null, new THREE.Color(0x000000), 1));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 1.0, hoch ? 0.42 : 0.36, 0.0);
    this.bloomKette.addPass(this.bloomPass);
    this.misch = new ShaderPass(MischShader);
    this.misch.uniforms.tBloom.value = this.bloomKette.renderTarget2.texture;
    this.misch.uniforms.korn.value = hoch && !this.weniger ? 0.012 : 0;
    this.misch.uniforms.vignette.value = hoch ? 0.22 : 0.16;
    this.haupt.addPass(this.misch);
    this.haupt.addPass(new OutputPass());
    if (!hoch) { this.fxaa = new ShaderPass(FXAAShader); this.haupt.addPass(this.fxaa); }
    this.groesse();
  }

  entsorgeKette() {
    for (const k of [this.haupt, this.bloomKette]) if (k) { k.passes.forEach(p => p.dispose?.()); k.renderTarget1.dispose(); k.renderTarget2.dispose(); }
    this.haupt = this.bloomKette = this.fxaa = null;
  }

  groesse() {
    if (!this.haupt) return;
    const w = innerWidth, h = innerHeight, pr = this.r.getPixelRatio();
    this.haupt.setPixelRatio(pr); this.haupt.setSize(w, h);
    this.bloomKette.setPixelRatio(pr * (this.stufe === "hoch" ? 0.5 : 0.34)); this.bloomKette.setSize(w, h);
    this.misch.uniforms.seitenverh.value = w / h;
    if (this.fxaa) this.fxaa.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
  }

  // Meshes mit Leuchtmaterial (Name beginnt mit einem der Präfixe) für den Bloom markieren und etwas über 1 heben (HDR)
  markiereLeuchtend(wurzel, praefixe = ["emissiv_"], verstaerkung = 1.6) {
    wurzel.traverse(o => {
      if (!o.isMesh) return;
      const mats = [o.material].flat();
      if (!mats.some(m => praefixe.some(p => (m.name || "").startsWith(p)))) return;
      if (mats.some(m => /leuchtkasten/.test(m.name || ""))) return;   // Leuchtkasten mit Schrift ohne Bloom, sonst ist MMAAH! nicht lesbar (Licht ist gebacken)
      this.leuchtend.add(o);
      for (const m of mats) {
        if (m.userData.verstaerkt) continue;
        const v = verstaerkung;
        if (m.isMeshBasicMaterial) m.color.multiplyScalar(v);
        else if (m.emissive) m.emissiveIntensity = Math.min(3, (m.emissiveIntensity || 1) * v);   // sehr hohe Blender Stärken deckeln, sonst überstrahlt der Bloom alles
        m.userData.verstaerkt = true;
      }
    });
    return this.leuchtend.size;
  }

  render(dt) {
    if (!this.haupt) { this.r.clear(); this.r.render(this.szene, this.kamera); return; }
    // Bloom ändert sich langsam: nur jedes zweite Bild neu (Handy jedes dritte), dazwischen bleibt das letzte Leuchten stehen
    this.bild = (this.bild || 0) + 1;
    const neuBloom = this.bild % (this.stufe === "hoch" ? 2 : 3) === 0;
    if (this.leuchtend.size && !neuBloom) this.misch.uniforms.bloom.value = this.bloomStaerke;
    else if (this.leuchtend.size) {
      // alles außer den Leuchtmaterialien schwarz, durchsichtige Effekte (Lichtstrahlen, Staub, Schatten) aus
      this.szene.traverseVisible(o => {
        if (!o.isMesh && !o.isPoints) return;
        if (this.leuchtend.has(o)) return;
        if (o.isPoints || o.material.transparent || o.material.blending === THREE.AdditiveBlending) { o.visible = false; this.versteckt.push(o); return; }
        this.gemerkt.set(o, o.material); o.material = this.dunkel;
      });
      this.bloomKette.render(dt);
      for (const [o, m] of this.gemerkt) o.material = m;
      this.gemerkt.clear();
      for (const o of this.versteckt) o.visible = true;
      this.versteckt.length = 0;
      this.misch.uniforms.bloom.value = this.bloomStaerke;
    } else this.misch.uniforms.bloom.value = 0;
    if (!this.weniger) this.misch.uniforms.zeit.value = (this.misch.uniforms.zeit.value + 0.61) % 100;
    this.haupt.render(dt);
  }

  dispose() { this.entsorgeKette(); this.dunkel.dispose(); }
}
