// Leise Klänge aus WebAudio, ohne Dateien. Start erst nach der ersten Geste, stumm schaltbar (gespeichert im Browser).
let ctx = null, master = null, rausch = null, raumton = null;
let stumm = false;
try { stumm = localStorage.getItem("raum_ton") === "aus"; } catch (e) { /* privater Modus */ }

export function tonStart() {
  if (ctx) { if (ctx.state === "suspended" && !stumm) ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC({ latencyHint: "interactive" });
  master = ctx.createGain(); master.gain.value = stumm ? 0 : 0.9;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.003; limiter.release.value = 0.1;
  master.connect(limiter).connect(ctx.destination);
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  rausch = b;
  // Raumton: kaum hörbares tiefes Rauschen, damit der Raum nicht tot klingt
  const src = new AudioBufferSourceNode(ctx, { buffer: rausch, loop: true });
  const lp = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 180, Q: 0.5 });
  raumton = new GainNode(ctx, { gain: 0 });
  src.connect(lp).connect(raumton).connect(master); src.start();
  raumton.gain.setTargetAtTime(0.035, ctx.currentTime, 1.5);
  document.addEventListener("visibilitychange", () => { if (!ctx) return; document.hidden ? ctx.suspend() : (!stumm && ctx.resume()); });
}

export const istStumm = () => stumm;
export function setzeStumm(an) {
  stumm = an;
  try { localStorage.setItem("raum_ton", an ? "aus" : "an"); } catch (e) { /* egal */ }
  if (!ctx) return;
  master.gain.setTargetAtTime(an ? 0 : 0.9, ctx.currentTime, 0.05);
  if (!an) ctx.resume();
}

function bereit() { return ctx && !stumm && ctx.state === "running"; }
const zufall = (a, b) => a + Math.random() * (b - a);

function rauschStoss(t, { typ = "bandpass", f = 1000, q = 1, gain = 0.1, an = 0.003, ab = 0.08, f2 = null }) {
  const src = new AudioBufferSourceNode(ctx, { buffer: rausch, playbackRate: zufall(0.9, 1.1) });
  const fl = new BiquadFilterNode(ctx, { type: typ, frequency: f, Q: q });
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + an + ab);
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + an); g.gain.exponentialRampToValueAtTime(0.0001, t + an + ab);
  src.connect(fl).connect(g).connect(master);
  src.start(t, Math.random()); src.stop(t + an + ab + 0.05);
}
function ton(t, { f = 440, f2 = null, gain = 0.05, ab = 0.1, typ = "sine" }) {
  const o = new OscillatorNode(ctx, { type: typ, frequency: f });
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + ab);
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + ab);
  o.connect(g).connect(master); o.start(t); o.stop(t + ab + 0.05);
}

// Schritt auf hartem Boden: gedämpftes Klacken plus tiefer Anteil, jedes Mal etwas anders
export function schritt() {
  if (!bereit()) return;
  const t = ctx.currentTime;
  rauschStoss(t, { typ: "lowpass", f: zufall(700, 1100), q: 0.8, gain: zufall(0.05, 0.075), ab: zufall(0.06, 0.09) });
  ton(t, { f: zufall(85, 105), f2: 55, gain: 0.05, ab: 0.08 });
}
// Karton aus dem Regal nehmen: Luftzug nach oben und ein trockenes Papp Geräusch
export function aufnehmen() {
  if (!bereit()) return;
  const t = ctx.currentTime;
  rauschStoss(t, { f: 500, f2: 2600, q: 1.2, gain: 0.06, an: 0.12, ab: 0.28 });
  rauschStoss(t + 0.02, { f: 2400, q: 3, gain: 0.05, ab: 0.03 });
  ton(t + 0.2, { f: 660, f2: 990, gain: 0.025, ab: 0.16 });
}
// Zurücklegen: Luftzug nach unten und weiches Aufsetzen
export function ablegen() {
  if (!bereit()) return;
  const t = ctx.currentTime;
  rauschStoss(t, { f: 2200, f2: 450, q: 1.2, gain: 0.05, an: 0.05, ab: 0.3 });
  const auf = t + 0.42;
  rauschStoss(auf, { typ: "lowpass", f: 900, q: 0.7, gain: 0.08, ab: 0.07 });
  ton(auf, { f: 150, f2: 80, gain: 0.06, ab: 0.12 });
}
// Klick für Knöpfe
export function klick() {
  if (!bereit()) return;
  ton(ctx.currentTime, { f: 1900, f2: 1400, gain: 0.03, ab: 0.035, typ: "triangle" });
}
// Falten: Karton knarzt kurz
export function falten() {
  if (!bereit()) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 4; i++) rauschStoss(t + i * 0.07 + zufall(0, 0.03), { f: zufall(1300, 2200), q: 4, gain: 0.03, ab: 0.05 });
}
