// Small enhancements. Every page reads fine without this file.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);
  const storeTime = (opts) => new Intl.DateTimeFormat("en-US", Object.assign({ timeZone: "America/New_York" }, opts)).format(new Date());

  // Local time at the store
  const clock = $("clock");
  if (clock) { const tick = () => { clock.textContent = storeTime({ hour: "numeric", minute: "2-digit", second: "2-digit" }); }; tick(); setInterval(tick, 1000); }

  // Late at night, the hero line speaks to whoever is still up
  const tonight = $("tonight");
  if (tonight) { const h = +storeTime({ hour: "numeric", hour12: false }) % 24; if (h >= 22 || h < 5) tonight.textContent = tonight.dataset.night.replace("%s", storeTime({ hour: "numeric", minute: "2-digit" })); }

  // Price cards tilt toward the pointer
  if (!reduce) document.querySelectorAll(".unit").forEach((el) => {
    el.addEventListener("pointermove", (e) => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; el.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateZ(8px)`; });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  });

  // ---- Home page scene: sheep jump a fence; tap one and it goes to bed instead ----
  const cv = $("scene"), hero = $("hero");
  if (!cv || !hero) return;
  const ctx = cv.getContext("2d"), countEl = $("count"), asleepEl = $("asleep");
  const C = { hi: "#9cc8ff", blue: "#3d7bff", hot: "#ffe500", wool: "#081238", void: "#04081a" };
  let W = 0, H = 0, dpr = 1, last = performance.now(), T = 0, nextSpawn = .4, counted = 0, asleep = 1, landedAt = -9;
  const flock = [];
  const stars = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: .2 + Math.random() * .8, t: Math.random() * 6.28 }));
  const geo = () => { const wide = W > 820, s = wide ? 1 : .62; return { wide, s, G: H * (wide ? .38 : .36), FX: W * (wide ? .38 : .3), BX: W * (wide ? .8 : .8), k: wide ? 2.5 : 1.5, speed: Math.max(150, W / 7) }; };

  function resize() { dpr = Math.min(devicePixelRatio || 1, 2); W = hero.clientWidth; H = hero.clientHeight; cv.width = W * dpr; cv.height = H * dpr; if (reduce) draw(); }
  addEventListener("resize", resize);

  const WOOL = [[-30, -6, 21], [-10, -19, 23], [13, -16, 22], [30, -3, 19], [14, 8, 21], [-10, 10, 22], [-34, 9, 15], [-50, -4, 8]];
  function sheep(x, y, s, o = {}) { // (x, y) is where the feet touch
    const k = s * 1.15;
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0); ctx.scale(k, k * (o.squash ?? 1)); ctx.translate(0, o.asleep ? -22 : -50);
    ctx.lineCap = "round";
    if (!o.asleep) { ctx.strokeStyle = C.hi; ctx.lineWidth = 3.4; ctx.shadowColor = C.blue; ctx.shadowBlur = 10; ctx.beginPath(); [-22, -9, 13, 25].forEach((lx, i) => { const sw = o.air ? (i < 2 ? -13 : 13) : Math.sin((o.leg || 0) + i * 1.7) * 10; ctx.moveTo(lx, 20); ctx.lineTo(lx + sw, 49); }); ctx.stroke(); }
    ctx.strokeStyle = C.hi; ctx.lineWidth = 6.4; ctx.shadowColor = C.blue; ctx.shadowBlur = 16;
    for (const [cx, cy, r] of WOOL) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.3); ctx.stroke(); }
    ctx.shadowBlur = 0; ctx.fillStyle = C.wool;
    for (const [cx, cy, r] of WOOL) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.3); ctx.fill(); }
    ctx.translate(46, o.asleep ? 6 : -12); ctx.rotate(o.asleep ? .5 : .12);
    ctx.fillStyle = "#0d1a4d"; ctx.strokeStyle = C.hi; ctx.lineWidth = 3.2; ctx.shadowColor = C.blue; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.ellipse(0, 0, 17, 13, 0, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-12, -11, 8, 4.5, -.7, 0, 6.3); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
    if (o.asleep) { ctx.strokeStyle = C.hot; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(3, -2, 4.5, .2, 2.9); ctx.stroke(); }
    else { ctx.fillStyle = C.hot; ctx.beginPath(); ctx.arc(3, -3, 3.4, 0, 6.3); ctx.fill(); }
    ctx.restore();
  }

  function outline(w, l, r) { const pts = [], hw = w / 2, hl = l / 2, n = 5; [[hw - r, hl - r, 0], [-hw + r, hl - r, 1], [-hw + r, -hl + r, 2], [hw - r, -hl + r, 3]].forEach(([cx, cz, q]) => { for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } }); return pts; }
  function bedSegments(w, l, h, y0) {
    const segs = [], o = outline(w, l, 7), n = o.length, ring = (y) => { for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; segs.push([a[0], y, a[1], b[0], y, b[1]]); } };
    ring(y0 - h / 2); ring(y0 + h / 2); ring(y0 + h * .18); ring(y0 - h * .18);
    for (let i = 0; i < n; i += 2) segs.push([o[i][0], y0 - h / 2, o[i][1], o[i][0], y0 + h / 2, o[i][1]]);
    const top = y0 + h / 2, nx = Math.round(w / 12), nz = Math.round(l / 12), ix = w / 2 - 6, iz = l / 2 - 6;
    for (let i = 1; i < nx; i++) { const x = -ix + (2 * ix * i) / nx; segs.push([x, top, -iz, x, top, iz]); }
    for (let j = 1; j < nz; j++) { const z = -iz + (2 * iz * j) / nz; segs.push([-ix, top, z, ix, top, z]); }
    return segs;
  }
  function stack(g) { // three beds standing on the field; returns where a sheep lies on top
    const yaw = -0.62 + T * .12, pitch = .46, cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), dip = Math.exp(-(T - landedAt) * 7) * Math.cos((T - landedAt) * 18) * 5;
    const pr = (x, y, z) => { const x1 = x * cs - z * sn, z1 = x * sn + z * cs, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp, k = g.k * 320 / (z2 + 320); return [g.BX + x1 * k, g.G - 14 * g.k - y2 * k]; };
    const cols = ["36,71,184", "61,123,255", "156,200,255"];
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const path = new Path2D();
      for (const s of bedSegments(60, 80, 11, i * 23 - dip * i * .5)) { const a = pr(s[0], s[1], s[2]), b = pr(s[3], s[4], s[5]); path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]); }
      ctx.strokeStyle = `rgba(${cols[i]},.22)`; ctx.lineWidth = 5; ctx.stroke(path); ctx.strokeStyle = `rgba(${cols[i]},.95)`; ctx.lineWidth = 1.15; ctx.stroke(path);
    }
    ctx.restore();
    return pr(0, 52.5 - dip, 0);
  }

  function draw() {
    const g = geo();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    for (const s of stars) { const tw = reduce ? .7 : .5 + .5 * Math.sin(T * 1.3 + s.t); ctx.fillStyle = `rgba(200,220,255,${.15 + .55 * tw * s.z})`; ctx.fillRect(s.x * W, s.y * H, s.z * 1.8, s.z * 1.8); }
    // moon
    const mx = W * (g.wide ? .56 : .6), my = g.G - (g.wide ? 185 : 150), mr = g.wide ? 34 : 22;
    ctx.save(); ctx.strokeStyle = C.hi; ctx.lineWidth = 2; ctx.shadowColor = C.blue; ctx.shadowBlur = 18; ctx.beginPath(); ctx.arc(mx, my, mr, .35 * Math.PI, 1.65 * Math.PI); ctx.arc(mx + mr * .55, my, mr * .86, 1.32 * Math.PI, .68 * Math.PI, true); ctx.closePath(); ctx.stroke(); ctx.restore();
    // field and fence
    ctx.strokeStyle = "rgba(61,123,255,.55)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, g.G); ctx.lineTo(W, g.G); ctx.stroke();
    const fw = 130 * g.s, fh = 84 * g.s;
    ctx.save(); ctx.strokeStyle = C.hi; ctx.lineWidth = 3.4 * g.s; ctx.lineCap = "round"; ctx.shadowColor = C.blue; ctx.shadowBlur = 12; ctx.beginPath();
    [-fw / 2, 0, fw / 2].forEach((dx) => { ctx.moveTo(g.FX + dx, g.G); ctx.lineTo(g.FX + dx, g.G - fh); });
    [.38, .8].forEach((k) => { ctx.moveTo(g.FX - fw / 2 - 14 * g.s, g.G - fh * k); ctx.lineTo(g.FX + fw / 2 + 14 * g.s, g.G - fh * k); });
    ctx.stroke(); ctx.restore();
    // the flock
    const top = stack(g), reach = 120 * g.s, jump = 150 * g.s;
    for (const f of flock) {
      if (f.bed != null) { // hopping onto the bed
        const k = Math.min(1, (T - f.bed) / .7), x = f.x0 + (top[0] - f.x0) * k, y = f.y0 + (top[1] - f.y0) * k - Math.sin(Math.PI * k) * 130 * g.s;
        f.sx = x; f.sy = y; sheep(x, y, g.s, { air: true, rot: -.3 + k * .5 });
      } else {
        const d = f.x - g.FX, air = Math.abs(d) < reach ? Math.cos(d / reach * Math.PI / 2) : 0;
        f.sx = f.x; f.sy = g.G - air * jump; sheep(f.sx, f.sy, g.s, { air: air > 0, leg: T * 15 + f.id, rot: air ? d / reach * .36 : 0 });
      }
    }
    // the sleeper
    const since = T - landedAt;
    sheep(top[0], top[1] + 3, g.s * 1.05, { asleep: true, squash: 1 - .25 * Math.exp(-since * 8) * Math.cos(since * 20) });
    ctx.fillStyle = C.hot; ctx.textAlign = "center";
    for (let i = 0; i < Math.min(3, asleep + 1); i++) { const ph = reduce ? (i + 1) / 4 : (T * .45 + i / 3) % 1; ctx.globalAlpha = Math.sin(Math.PI * ph); ctx.font = `900 ${(14 + ph * 22) * g.s}px "Unbounded", sans-serif`; ctx.fillText("Z", top[0] + (62 + ph * 44) * g.s, top[1] - (70 + ph * 84) * g.s); }
    ctx.globalAlpha = 1;
  }

  function step(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
    const g = geo();
    if (T >= nextSpawn) { flock.push({ x: -80, id: Math.random() * 9, counted: false }); nextSpawn = T + 1.7 + Math.random() * 1.3; }
    for (let i = flock.length - 1; i >= 0; i--) {
      const f = flock[i];
      if (f.bed != null) { if (T - f.bed >= .7) { flock.splice(i, 1); asleep++; landedAt = T; if (asleepEl) asleepEl.textContent = asleep; } continue; }
      f.x += g.speed * dt;
      if (!f.counted && f.x >= g.FX) { f.counted = true; counted++; if (countEl) countEl.textContent = counted.toLocaleString("en-US"); }
      if (f.x > W + 100) flock.splice(i, 1);
    }
    draw(); requestAnimationFrame(step);
  }

  cv.addEventListener("pointerdown", (e) => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, g = geo();
    let best = null, bd = 90 * g.s + 30;
    for (const f of flock) { if (f.bed != null || f.sx == null) continue; const d = Math.hypot(f.sx - x, f.sy - 45 * g.s - y); if (d < bd) { bd = d; best = f; } }
    if (best) { best.bed = T; best.x0 = best.sx; best.y0 = best.sy; }
  });
  hero.addEventListener("pointermove", (e) => { const r = hero.getBoundingClientRect(); hero.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100) + "%"); hero.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100) + "%"); });

  resize();
  if (reduce) { const g = geo(); flock.push({ x: g.FX, id: 0, counted: true }, { x: g.FX - 260 * g.s, id: 3, counted: false }); draw(); }
  else requestAnimationFrame((n) => { last = n; step(n); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (reduce) draw(); });
})();
