// Soundtrack for the "stop counting sheep" spot, synthesized from scratch and timed to the picture.
// Usage: node soundtrack-sheep.mjs out/soundtrack-sheep.wav
import { writeFileSync } from "node:fs";
const SR = 44100, DUR = 30, N = SR * DUR, BEAT = .5;
const L = new Float32Array(N), R = new Float32Array(N);
const add = (i, l, r = l) => { if (i >= 0 && i < N) { L[i] += l; R[i] += r; } };
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (semi) => 55 * Math.pow(2, semi / 12); // semitones above A1
const clamp = (x) => Math.max(0, Math.min(1, x)), lerp = (a, b, k) => a + (b - a) * k;
const at = (t) => Math.floor(t * SR);

// same flock timing as the picture
const crossings = []; { let s = 3.1; while (s < 9.3) { const k = clamp((s - 3.1) / 5.5), d = lerp(1.9, .8, k), u9 = (9 - s) / d; if (!(u9 > .26 && u9 < .74) && s + d * .5 < 9) crossings.push(s + d * .5); s += lerp(.85, .13, Math.pow(k, .7)); } }

const tone = (t0, f, len, lvl, dec, pan = .5, harm = [1, .3, .12]) => { for (let j = 0; j < SR * len; j++) { const tt = j / SR; let v = 0; harm.forEach((h, n) => { v += h * Math.sin(6.2832 * f * (n + 1) * tt); }); v *= Math.exp(-tt * dec) * lvl * Math.min(1, tt * 500); add(at(t0) + j, v * (1 - pan) * 1.4, v * pan * 1.4); } };
const boom = (t0, lvl, len = 1.4) => { let lp = 0, ph = 0; for (let j = 0; j < SR * len; j++) { const tt = j / SR; lp += (rnd() - lp) * .25; ph += 6.2832 * (34 + 46 * Math.exp(-tt * 6)) / SR; add(at(t0) + j, (lp * Math.exp(-tt * 5) * .35 + Math.sin(ph) * Math.exp(-tt * 3) * .6) * lvl); } };
const kick = (t0, lvl = .85) => { let ph = 0; for (let j = 0; j < SR * .32; j++) { const tt = j / SR; ph += 6.2832 * (46 + 110 * Math.exp(-tt * 34)) / SR; add(at(t0) + j, Math.sin(ph) * Math.exp(-tt * 9) * lvl); } };
const riser = (a, b, lvl) => { let lp = 0; for (let i = at(a); i < at(b); i++) { const k = (i / SR - a) / (b - a); lp += (rnd() - lp) * (.02 + k * k * .5); add(i, lp * k * k * lvl, lp * k * k * lvl * .9); } };

// 0-9: a sleepless room. Low drone, a clock, and one pluck per sheep, climbing.
for (let i = 0; i < at(9); i++) { const t = i / SR, a = Math.min(1, t / 1.5) * .07; add(i, a * (Math.sin(6.2832 * 55 * t) + .5 * Math.sin(6.2832 * 82.4 * t * 1.002)), a * (Math.sin(6.2832 * 55 * t * 1.003) + .5 * Math.sin(6.2832 * 82.4 * t))); }
for (let k = 1; k <= 17; k++) { const t0 = k * .5; tone(t0, k % 2 ? 2100 : 1500, .03, .12, 160, .5, [1]); }
const PENTA = [0, 2, 4, 7, 9];
crossings.forEach((t0, n) => { const semi = 24 + PENTA[n % 5] + 12 * Math.floor(n / 5); tone(t0, hz(Math.min(semi, 62)), .35, .16, 9, n % 2 ? .3 : .7, [1, .5, .25, .1]); tone(t0 - .12, 180, .05, .05, 70); });
{ let ph = 0; for (let i = at(6.2); i < at(9); i++) { const k = (i / SR - 6.2) / 2.8; ph += 6.2832 * (180 * Math.pow(9, k)) / SR; add(i, Math.sin(ph) * k * k * .13, Math.sin(ph * 1.005) * k * k * .13); } }
riser(6.8, 9, .45);
// 9.0: everything stops, like a tape being held
{ let ph = 0; for (let j = 0; j < SR * .3; j++) { const k = j / (SR * .3); ph += 6.2832 * (700 * Math.pow(.08, k)) / SR; add(at(9) + j, Math.sin(ph) * (1 - k) * .3); } }
// 9.4 / 10.6: two lines, two hits
boom(9.4, .8); boom(10.6, 1.1, 1.8); [12, 16, 19].forEach((s, i) => tone(10.6, hz(s + 12), 1.6, .07, 1.6, .3 + i * .2));
// 12.5-15.5: the bed arrives, the sheep lands, a warm major chord blooms
riser(12.5, 13.1, .3);
{ let lp = 0; for (let j = 0; j < SR * .5; j++) { const tt = j / SR; lp += (rnd() - lp) * .06; add(at(13.35) + j, lp * Math.exp(-tt * 12) * 1.6); } tone(13.35, 70, .4, .5, 9, .5, [1]); }
[12, 16, 19, 24, 28].forEach((s, i) => { for (let j = 0; j < SR * 2.4; j++) { const tt = j / SR, env = Math.min(1, tt / .5) * Math.min(1, (2.4 - tt) / .6), f = hz(s + 12); add(at(13.4) + j, Math.sin(6.2832 * f * tt) * env * .035, Math.sin(6.2832 * f * 1.004 * tt) * env * .035); } });
boom(13.9, .7);
// 15.5-24: the beat. A, F#m, D, E.
const BARS = [[0, [12, 16, 19, 24]], [-3, [9, 12, 16, 21]], [5, [17, 21, 24, 29]], [7, [19, 23, 26, 31]]];
const barAt = (t) => BARS[Math.floor((t - 15.5) / 2) % 4];
riser(14.9, 15.5, .4); boom(15.5, .9);
[[16, 12], [16.5, 16], [17, 19]].forEach(([t0, s]) => { boom(t0, .55, .8); tone(t0, hz(s + 12), .9, .2, 3.2, .5, [1, .6, .35, .2, .1]); tone(t0, hz(s + 24), .9, .1, 3.2, .5); });
for (let t0 = 15.5; t0 < 24; t0 += BEAT) kick(t0);
for (let t0 = 15.5; t0 < 24; t0 += BEAT / 2) { const [root] = barAt(t0), f = hz(root + 12) / 2, off = Math.round((t0 - 15.5) / (BEAT / 2)) % 2 ? 1 : .5; tone(t0, f, .22, .16 * off, 11, .5, [1, .5, .28]); }
for (let t0 = 17, n = 0; t0 < 24; t0 += BEAT / 4, n++) { const [, ch] = barAt(t0), f = hz(ch[[0, 2, 1, 3, 2, 1, 3, 2][n % 8]] + 24 + (n % 16 === 15 ? 12 : 0)), pan = n % 2 ? .25 : .75; tone(t0, f, .16, .05, 22, pan, [1, .33, .2]); tone(t0 + BEAT * .75, f, .16, .018, 22, 1 - pan, [1, .33]); }
for (let t0 = 17.25; t0 < 24; t0 += BEAT) { let prev = 0; for (let j = 0; j < SR * .05; j++) { const n = rnd(), hp = n - prev; prev = n; const v = hp * Math.exp(-j / SR * 90) * .07; add(at(t0) + j, v * .7, v); } }
for (let i = at(15.5); i < at(24); i++) { const t = i / SR, [, ch] = barAt(t), bt = ((t - 15.5) % 2) / 2, env = Math.min(1, bt * 6) * Math.min(1, (1 - bt) * 6) * .028; let l = 0, r = 0; for (const s of ch) { const f = hz(s + 12); l += Math.sin(6.2832 * f * 1.003 * t); r += Math.sin(6.2832 * f * .997 * t); } add(i, l * env, r * env); }
[19, 22, 22.5, 23].forEach((c, i) => boom(c, i ? .6 : .8, .9)); riser(23.2, 24, .35);
// 24-30: night again, but a good one. Music box over a held chord, then the sign-off.
boom(24, .7);
for (let i = at(24); i < N; i++) { const t = i / SR, env = Math.min(1, (t - 24) / .6) * .034; let l = 0, r = 0; for (const s of [12, 19, 24, 28]) { const f = hz(s); l += Math.sin(6.2832 * f * 1.002 * t); r += Math.sin(6.2832 * f * .998 * t); } add(i, l * env, r * env); }
[[24.2, 28], [24.55, 31], [24.9, 36], [25.25, 33], [25.6, 31], [25.95, 28], [26.3, 24]].forEach(([t0, s], i) => tone(t0, hz(s + 12), 1.4, .09, 3.4, i % 2 ? .35 : .65, [1, .2, .05]));
boom(26.6, 1); [[26.6, 24], [26.6, 28], [26.6, 31], [27.2, 36], [27.8, 40], [28.4, 36]].forEach(([t0, s], i) => tone(t0, hz(s + 12), 2.2, .08, 2, i % 2 ? .35 : .65, [1, .2, .05]));
tone(27.2, hz(36), 1.2, .18, 4, .5, [1, .6, .3, .15]);

// master
let peak = 0;
for (let i = 0; i < N; i++) { const f = Math.min(1, i / (SR * .4)) * Math.min(1, (N - i) / (SR * 1.5)); L[i] = Math.tanh(L[i] * 1.5) * f; R[i] = Math.tanh(R[i] * 1.5) * f; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(L[i] / peak * .92 * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(R[i] / peak * .92 * 32767), 46 + i * 4); }
writeFileSync(process.argv[2] || "out/soundtrack-sheep.wav", buf);
console.log("soundtrack written,", crossings.length, "sheep plucks");
