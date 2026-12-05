// 3D Faltmodell, Gegenstueck zu tools/geometrie.py (fold). Jede Klappe dreht um ihr Gelenk, positiver Winkel = zur Innenseite.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const KRAFT = 0xcbb89a;

function unterDeckel(byId, id) {
  while (id) { if (id === "deckel") return true; id = byId[id].parent; }
  return false;
}

function hingeAxis(p) {
  const p0 = new THREE.Vector3(p.hinge[0][0], p.hinge[0][1], 0);
  const p1 = new THREE.Vector3(p.hinge[1][0], p.hinge[1][1], 0);
  const ax = p1.clone().sub(p0).normalize();
  const c = new THREE.Vector3(); p.poly.forEach(([x, y]) => c.add(new THREE.Vector3(x, y, 0))); c.divideScalar(p.poly.length);
  const t = c.clone().sub(p0).applyAxisAngle(ax, THREE.MathUtils.degToRad(10));
  if (t.z < 0) ax.negate();
  return { p0, ax };
}

const INNEN_PLUS = new Set(["klebe", "boden_klebe", "staub_l", "staub_r"]);   // liegen innen an einer Wand

export function baueModell(pak, texUrl, meta, bakedUrl) {
  const [xa, ya, w, h] = meta;
  const byId = Object.fromEntries(pak.panels.map(p => [p.id, p]));
  const root = new THREE.Group();
  const tex = new THREE.TextureLoader().load(texUrl);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const aussen = new THREE.MeshStandardMaterial({ map: tex, roughness: .5, metalness: 0, side: THREE.FrontSide, envMapIntensity: .55 });
  let gebacken = null;
  if (bakedUrl) {
    const bt = new THREE.TextureLoader().load(bakedUrl); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8;
    gebacken = new THREE.MeshBasicMaterial({ map: bt, toneMapped: false, side: THREE.FrontSide });   // exakt die Blender Farben
  }
  const bakeMeshes = [], liveMeshes = [], innenGruppen = [];
  const innen = new THREE.MeshStandardMaterial({ color: KRAFT, roughness: .9, side: THREE.BackSide });
  const nodes = {};
  for (const p of pak.panels) {
    let pts = p.poly.map(([x, y]) => [x, y]);
    let area = 0; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; });
    if (area > 0) pts = pts.slice().reverse();               // Normale nach -z = Aussenseite
    const pos = [], uv = [];
    for (let i = 1; i < pts.length - 1; i++) {
      for (const q of [pts[0], pts[i], pts[i + 1]]) { pos.push(q[0], q[1], 0); uv.push((q[0] - xa) / w, 1 - (q[1] - ya) / h); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const grp = new THREE.Group();
    const mA = new THREE.Mesh(g, aussen), mI = new THREE.Mesh(g, innen);
    grp.add(mA, mI); liveMeshes.push(mA);
    const liegtInnen = p.kind === "zwickel" || INNEN_PLUS.has(p.id) || p.id === "zunge" || (pak.id === "pocket" && p.id === "lasche");
    if (gebacken && !liegtInnen) { const mB = new THREE.Mesh(g, gebacken); mB.visible = false; grp.add(mB); bakeMeshes.push(mB); }
    if (liegtInnen) innenGruppen.push(grp);
    if (p.kind === "zwickel") grp.children.forEach(m => m.position.z = -0.9);   // Zwickel liegt innen an der Wand
    if (INNEN_PLUS.has(p.id)) grp.children.forEach(m => m.position.z = 0.9);
    grp.children.forEach(m => { m.castShadow = true; m.receiveShadow = true; });
    nodes[p.id] = { p, grp, hinge: p.parent ? hingeAxis(p) : null, deckel: unterDeckel(byId, p.id) };
  }
  // Baum aufbauen: Kind haengt im Gelenk des Elternteils
  for (const n of Object.values(nodes)) {
    if (!n.p.parent) { root.add(n.grp); continue; }
    const pivot = new THREE.Group(); pivot.position.copy(n.hinge.p0);
    n.grp.position.copy(n.hinge.p0).negate();
    pivot.add(n.grp); n.pivot = pivot;
    nodes[n.p.parent].grp.add(pivot);
  }
  function setze(t, deckel) {
    for (const n of Object.values(nodes)) {
      if (!n.pivot) continue;
      const f = t * (n.p.id === "deckel" ? deckel : n.deckel ? deckel : 1);
      n.pivot.quaternion.setFromAxisAngle(n.hinge.ax, THREE.MathUtils.degToRad(n.p.angle * f));
    }
  }
  function zeigeGebacken(an) {
    if (!gebacken) return false;
    bakeMeshes.forEach(m => m.visible = an); liveMeshes.forEach(m => m.visible = !an);
    innenGruppen.forEach(g => g.visible = !an);          // geschlossen nicht sichtbar, im Bake ohne Farbe
    return an;
  }
  return { root, setze, zeigeGebacken };
}

export function viewer(el, pak, texUrl, meta, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(32, 1, 1, 5000);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.add(new THREE.HemisphereLight(0xfff6ec, 0x5a3a44, .7));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(-300, 500, 350); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 1.2; Object.assign(key.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 10, far: 2000 });
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe8ff, .6); fill.position.set(400, 200, 200); scene.add(fill);
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.ShadowMaterial({ opacity: .18 }));
  boden.rotation.x = -Math.PI / 2; boden.receiveShadow = true; scene.add(boden);

  const { root, setze, zeigeGebacken } = baueModell(pak, texUrl, meta, opts.baked);
  const holder = new THREE.Group(); holder.add(root); scene.add(holder);
  if (opts.stehend) root.rotation.set(Math.PI, 0, 0); else root.rotation.set(-Math.PI / 2, 0, Math.PI);

  // gefaltet zentrieren, Boden auf y = 0
  setze(1, 1); root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root); const c = box.getCenter(new THREE.Vector3());
  holder.position.set(-c.x, -box.min.y, -c.z);
  const size = box.getSize(new THREE.Vector3()).length();
  const ctl = new OrbitControls(cam, renderer.domElement);
  ctl.enableDamping = true; ctl.minDistance = size * .6; ctl.maxDistance = size * 4;
  if (opts.stehend) { ctl.target.set(0, (box.max.y - box.min.y) * .5, 0); cam.position.set(size * .55, size * .55, size * 1.75); }
  else { ctl.target.set(0, size * .16, 0); cam.position.set(size * 1.0, size * .98, size * 1.55); }

  let t = opts.t ?? 1, d = opts.deckel ?? 1, ziel = null;
  function update() {
    setze(t, d);
    const gb = zeigeGebacken(t > .999 && d > .999);
    opts.onBake?.(gb);
  }
  update();
  function resize() {
    const r = el.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(el); resize();
  let sichtbar = true;
  new IntersectionObserver(e => { sichtbar = e[0].isIntersecting; }).observe(el);
  renderer.setAnimationLoop(() => {
    if (!sichtbar) return;
    if (ziel) {
      const k = .06; t += (ziel.t - t) * k; d += (ziel.d - d) * k;
      if (Math.abs(ziel.t - t) < .002 && Math.abs(ziel.d - d) < .002) { t = ziel.t; d = ziel.d; ziel.done?.(); ziel = null; }
      update(); opts.onChange?.(t, d);
    }
    ctl.update(); renderer.render(scene, cam);
  });
  return {
    set(nt, nd) { t = nt; d = nd; ziel = null; update(); },
    animiere(nt, nd, done) { ziel = { t: nt, d: nd, done }; },
    get: () => ({ t, d }),
  };
}
