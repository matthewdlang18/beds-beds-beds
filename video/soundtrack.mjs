// Synthesizes the 30-second soundtrack (original, no samples). Usage: node soundtrack.mjs out/soundtrack.wav
import { writeFileSync } from "node:fs";
const SR = 44100, DUR = 30, N = SR * DUR, BPM = 120, BEAT = 60 / BPM;
const L = new Float32Array(N), R = new Float32Array(N);
const add = (i, l, r = l) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r; } };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (semi) => 55 * Math.pow(2, semi / 12); // semitones above A1

// chords, one per bar (2 s): Am, F, C, G as semitone offsets from A1
const BARS = [[0, [12, 15, 19, 24]], [-4, [8, 12, 15, 20]], [3, [15, 19, 22, 27]], [-2, [10, 14, 17, 22]]];
const barAt = (t) => BARS[Math.floor(t / 2) % 4];

// pad: soft detuned chord, whole film
for (let i = 0; i < N; i++) {
  const t = i / SR, [, ch] = barAt(t), bt = (t % 2) / 2, env = Math.min(1, bt * 6) * Math.min(1, (1 - bt) * 6);
  const lvl = (t < 4 ? .5 + t * .1 : 1) * .05 * env;
  let l = 0, r = 0;
  for (const s of ch) { const f = hz(s + 12); l += Math.sin(6.2832 * f * 1.003 * t) + .4 * Math.sin(6.2832 * f * 2 * t); r += Math.sin(6.2832 * f * .997 * t) + .4 * Math.sin(6.2832 * f * 2.01 * t); }
  add(i, l * lvl, r * lvl);
}
// kick on every beat from 4 s, resting 22-24 s for the build
for (let b = 8; b < 60; b++) {
  const t0 = b * BEAT; if (t0 >= 22 && t0 < 24) continue;
  let ph = 0;
  for (let j = 0; j < SR * .32; j++) { const tt = j / SR, f = 46 + 110 * Math.exp(-tt * 34); ph += 6.2832 * f / SR; add(Math.floor(t0 * SR) + j, Math.sin(ph) * Math.exp(-tt * 9) * .85); }
}
// bass: eighth notes from 4 s
for (let e = 16; e < 120; e++) {
  const t0 = e * BEAT / 2; if (t0 >= 22 && t0 < 24) continue;
  const [root] = barAt(t0), f = hz(root), off = e % 2 ? 1 : .55;
  for (let j = 0; j < SR * .22; j++) { const tt = j / SR, x = 6.2832 * f * tt; const s = Math.sin(x) + .5 * Math.sin(2 * x) + .28 * Math.sin(3 * x) * Math.exp(-tt * 14); add(Math.floor(t0 * SR) + j, s * Math.exp(-tt * 11) * .2 * off * Math.min(1, tt * 400)); }
}
// arpeggio: sixteenth notes from 8 s, with a ping-pong echo
for (let s16 = 64; s16 < 232; s16++) {
  const t0 = s16 * BEAT / 4, [, ch] = barAt(t0), pat = [0, 2, 1, 3, 2, 1, 3, 2], f = hz(ch[pat[s16 % 8]] + 24 + (s16 % 16 === 15 ? 12 : 0));
  const lvl = (t0 >= 13 && t0 < 19 ? .075 : .055) * (t0 >= 22 && t0 < 24 ? .5 : 1);
  for (let j = 0; j < SR * .16; j++) {
    const tt = j / SR, x = 6.2832 * f * tt, v = (Math.sin(x) + .33 * Math.sin(3 * x) + .2 * Math.sin(5 * x)) * Math.exp(-tt * 22) * lvl * Math.min(1, tt * 600), i = Math.floor(t0 * SR) + j, pan = s16 % 2 ? .25 : .75;
    add(i, v * (1 - pan), v * pan); add(i + Math.floor(SR * BEAT * .75), v * .35 * pan, v * .35 * (1 - pan)); add(i + Math.floor(SR * BEAT * 1.5), v * .14 * (1 - pan), v * .14 * pan);
  }
}
// hats: off-beats from 8 s
for (let b = 16; b < 60; b++) {
  const t0 = b * BEAT + BEAT / 2; if (t0 >= 22 && t0 < 24) continue; let prev = 0;
  for (let j = 0; j < SR * .05; j++) { const n = rnd(), hp = n - prev; prev = n; const v = hp * Math.exp(-j / SR * 90) * .07; add(Math.floor(t0 * SR) + j, v * .7, v); }
}
// risers into the first hit (0-4 s) and the end card (22-24 s), plus impacts on each cut
const riser = (a, b, lvl) => { let lp = 0; for (let i = Math.floor(a * SR); i < b * SR; i++) { const k = (i / SR - a) / (b - a); lp += (rnd() - lp) * (.02 + k * k * .5); add(i, lp * k * k * lvl, lp * k * k * lvl * .9); } };
riser(.5, 4, .5); riser(22, 24, .6);
for (const c of [4, 8, 13, 19, 24]) {
  let lp = 0, ph = 0;
  for (let j = 0; j < SR * 1.4; j++) { const tt = j / SR; lp += (rnd() - lp) * .25; ph += 6.2832 * (34 + 40 * Math.exp(-tt * 6)) / SR; add(Math.floor(c * SR) + j, lp * Math.exp(-tt * 5) * .3 + Math.sin(ph) * Math.exp(-tt * 3.2) * .5); }
}
// master: soft clip, normalise, fades
let peak = 0;
for (let i = 0; i < N; i++) { const f = Math.min(1, i / (SR * .3)) * Math.min(1, (N - i) / (SR * 1.4)); L[i] = Math.tanh(L[i] * 1.5) * f; R[i] = Math.tanh(R[i] * 1.5) * f; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(L[i] / peak * .92 * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(R[i] / peak * .92 * 32767), 46 + i * 4); }
writeFileSync(process.argv[2] || "out/soundtrack.wav", buf);
console.log("soundtrack written");
