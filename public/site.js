// Small enhancements. Every page reads fine without this file.
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (id) => document.getElementById(id);

  // Local time at the store (America/New_York)
  const clock = $("clock");
  if (clock) {
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", second: "2-digit" });
    const tick = () => { clock.textContent = fmt.format(new Date()); };
    tick(); setInterval(tick, 1000);
  }

  // Price cards tilt toward the pointer
  if (!reduce) document.querySelectorAll(".unit").forEach((el) => {
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.transform = `rotateY(${x * 14}deg) rotateX(${-y * 14}deg) translateZ(8px)`;
    });
    el.addEventListener("pointerleave", () => { el.style.transform = ""; });
  });

  // ---- Home page scene: three wireframe beds ----
  const cv = $("scene"), hero = $("hero"), dataEl = $("scene-data");
  if (!cv || !hero || !dataEl) return;
  const DATA = JSON.parse(dataEl.textContent);
  const SIZES = { Twin: [38, 75, "97 × 191 cm"], Queen: [60, 80, "152 × 203 cm"], King: [76, 80, "193 × 203 cm"] };
  const ctx = cv.getContext("2d");
  const target = { w: 60, l: 80 }, cur = { w: 60, l: 80 };
  let W = 0, H = 0, dpr = 1, yaw = -0.62, pitch = 0.46, vyaw = 0.0022, dragging = false, lastX = 0, lastY = 0;
  const start = performance.now();
  const stars = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), z: .2 + Math.random() * .8, t: Math.random() * 6.28 }));
  const COLORS = ["36,71,184", "61,123,255", "156,200,255"]; // bottom, middle, top: the three blues of the logo

  function setSize(s) {
    target.w = SIZES[s][0]; target.l = SIZES[s][1];
    document.querySelectorAll(".sizes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.size === s)));
    $("dims").textContent = `${SIZES[s][0]} × ${SIZES[s][1]} in`;
    $("cm").textContent = SIZES[s][2];
    const hits = DATA.deals.filter((d) => d.size === s);
    $("offers").innerHTML = hits.length
      ? hits.map((d) => `<li><a href="${d.href}">${d.name}</a><b>${d.price}</b></li>`).join("")
      : `<li><span>${DATA.setsLabel.replace("%s", s)}</span><b>${DATA.callForPrice}</b></li>`;
    if (reduce) draw(performance.now());
  }
  document.querySelectorAll(".sizes button").forEach((b) => b.addEventListener("click", () => setSize(b.dataset.size)));

  function resize() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    if (reduce) draw(performance.now());
  }
  addEventListener("resize", resize);

  function project(x, y, z, cx, cy, F) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = x * cs - z * sn, z1 = x * sn + z * cs;
    const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const k = F / (z2 + 320);
    return [cx + x1 * k, cy - y2 * k];
  }
  function outline(w, l, r) { // rounded rectangle in the XZ plane
    const pts = [], hw = w / 2, hl = l / 2, n = 5;
    [[hw - r, hl - r, 0], [-hw + r, hl - r, 1], [-hw + r, -hl + r, 2], [hw - r, -hl + r, 3]].forEach(([cx, cz, q]) => {
      for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
    });
    return pts;
  }
  function bedSegments(w, l, h, y0) {
    const segs = [], o = outline(w, l, 7), n = o.length;
    const ring = (y) => { for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n]; segs.push([a[0], y, a[1], b[0], y, b[1]]); } };
    ring(y0 - h / 2); ring(y0 + h / 2); ring(y0 + h * .18); ring(y0 - h * .18);
    for (let i = 0; i < n; i += 2) segs.push([o[i][0], y0 - h / 2, o[i][1], o[i][0], y0 + h / 2, o[i][1]]);
    const top = y0 + h / 2, nx = Math.max(2, Math.round(w / 12)), nz = Math.max(2, Math.round(l / 12)), ix = w / 2 - 6, iz = l / 2 - 6;
    for (let i = 1; i < nx; i++) { const x = -ix + (2 * ix * i) / nx; segs.push([x, top, -iz, x, top, iz]); }
    for (let j = 1; j < nz; j++) { const z = -iz + (2 * iz * j) / nz; segs.push([-ix, top, z, ix, top, z]); }
    return { segs, tufts: { nx, nz, ix, iz, top } };
  }

  function draw(now) {
    const t = (now - start) / 1000, wide = W > 820;
    const cx = W * (wide ? .57 : .5), cy = H * (wide ? .48 : .33);
    const F = 320 * (Math.min(W * (wide ? .5 : .95), H * .8) / 150);
    const grow = reduce ? 1 : Math.min(1, t / 2.2);
    const scroll = Math.min(1, scrollY / (H * .8));
    cur.w += (target.w - cur.w) * (reduce ? 1 : .09); cur.l += (target.l - cur.l) * (reduce ? 1 : .09);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.globalCompositeOperation = "source-over";
    for (const s of stars) {
      const tw = reduce ? .7 : .5 + .5 * Math.sin(t * 1.3 + s.t);
      const x = ((s.x + yaw * .03 * s.z) % 1 + 1) % 1 * W, y = ((s.y - scroll * .12 * s.z) % 1 + 1) % 1 * H;
      ctx.fillStyle = `rgba(200,220,255,${.15 + .55 * tw * s.z})`;
      ctx.fillRect(x, y, s.z * 1.8, s.z * 1.8);
    }

    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    const h = 11, gap = 10 + scroll * 46;
    for (let i = 0; i < 3; i++) {
      const bob = reduce ? 0 : Math.sin(t * 1.1 + i * 1.7) * 2.4;
      const y0 = (i - 1) * (h + gap) + bob;
      const { segs, tufts } = bedSegments(cur.w, cur.l, h, y0);
      const count = Math.floor(segs.length * Math.min(1, Math.max(0, grow * 1.5 - i * .22)));
      const path = new Path2D();
      for (let s = 0; s < count; s++) {
        const g = segs[s], a = project(g[0], g[1], g[2], cx, cy, F), b = project(g[3], g[4], g[5], cx, cy, F);
        path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]);
      }
      ctx.strokeStyle = `rgba(${COLORS[i]},.22)`; ctx.lineWidth = 5; ctx.stroke(path);
      ctx.strokeStyle = `rgba(${COLORS[i]},.95)`; ctx.lineWidth = 1.15; ctx.stroke(path);

      if (i === 2 && grow > .8) { // tufting buttons and dimension lines on the top bed, in banner yellow
        ctx.fillStyle = "rgba(255,229,0,.95)";
        for (let a = 1; a < tufts.nx; a++) for (let b = 1; b < tufts.nz; b++) {
          const p = project(-tufts.ix + (2 * tufts.ix * a) / tufts.nx, tufts.top, -tufts.iz + (2 * tufts.iz * b) / tufts.nz, cx, cy, F);
          ctx.beginPath(); ctx.arc(p[0], p[1], 1.7, 0, 6.3); ctx.fill();
        }
        const hw = cur.w / 2, hl = cur.l / 2, off = 9, yT = tufts.top;
        const dim = (a, b, label) => {
          const A = project(...a, cx, cy, F), B = project(...b, cx, cy, F);
          ctx.strokeStyle = "rgba(255,229,0,.8)"; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); ctx.setLineDash([]);
          ctx.font = '600 12px "Martian Mono", monospace'; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, tw = ctx.measureText(label).width + 10;
          ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = "#04081a"; ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
          ctx.fillStyle = "#ffe500"; ctx.fillText(label, mx, my); ctx.globalCompositeOperation = "lighter";
        };
        dim([-hw, yT, hl + off], [hw, yT, hl + off], Math.round(cur.w) + '"');
        dim([hw + off, yT, -hl], [hw + off, yT, hl], Math.round(cur.l) + '"');
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function loop(now) {
    if (!dragging) yaw += vyaw;
    draw(now);
    requestAnimationFrame(loop);
  }

  cv.addEventListener("pointerdown", (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * .008; pitch = Math.max(.12, Math.min(1.1, pitch + (e.clientY - lastY) * .004));
    vyaw = Math.sign(e.clientX - lastX || vyaw) * .0022; lastX = e.clientX; lastY = e.clientY;
    if (reduce) draw(performance.now());
  });
  const end = () => { dragging = false; };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100) + "%");
    hero.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100) + "%");
  });

  resize(); setSize("Queen");
  if (reduce) draw(performance.now()); else requestAnimationFrame(loop);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (reduce) draw(performance.now()); });
})();
