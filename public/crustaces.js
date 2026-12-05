/* =========================================================
   LA GALERIE — crabes et bernard-l'ermite (module autonome, zéro dépendance)

   La faune de la nuit, vue du ciel, à la place des bécasseaux :
   - Des troupes de 5 ou 6 bernard-l'ermite, tout petits, coquille pointue,
     qui avancent en file vers la marée (si elle est proche) ou vers un coin
     de sable où ils s'enfouissent. Dès que la toile bouge ou que la souris
     approche, ils rentrent dans leur coquille et attendent.
   - Un à trois crabes qui sortent du sable, courent de travers par petites
     pointes, et s'enterrent d'un coup quand on les dérange, en laissant un
     trou entouré de boulettes de sable. Ils ressortent quand ça se calme.
   Personne ne marche sur les blocs ni les photos.

   Branchement (voir main.js) :
     const crabs = Crustaces.init({ host: viewport, obstacles, water });
     crabs.active = true;                     // la nuit seulement
     crabs.update(camX, camY, zoom, now);     // une fois par image
   ========================================================= */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const DEFAULTS = {
    size: 1,
    firstTravel: 500,       // px à parcourir avant la première apparition
    troop: [5, 6],          // bernard-l'ermite par troupe
    crabs: [1, 3],          // crabes par sortie
    hermitSpeed: [22, 34],  // px/s : ils sont lents
    crabSpeed: 170,         // px/s : pointes de travers
    cooldownTroop: [8, 16], // secondes entre deux troupes
    cooldownCrabs: [5, 12],
    scareSpeed: 110,        // vitesse de la toile (px/s) qui les dérange
    scareRadius: 95,        // distance souris / doigt
    trackLife: 9,           // durée des traces (s)
    holeLife: 14,           // durée d'un trou abandonné (s)
    obstacles: null,        // () => { w, h, rects:[{cx, cy, hw, hh}] }
    water: null,            // () => { x, y, d }
  };

  function init(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const host = o.host || document.body;
    const k = o.size;

    const cv = document.createElement('canvas');
    cv.className = 'crustaces';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;';
    host.appendChild(cv);
    const g = cv.getContext('2d');

    let line, fill, mark;
    function restyle() {
      const css = getComputedStyle(host), v = n => css.getPropertyValue(n).trim();
      line = v('--fx-line') || v('--ink') || '#16202e';
      fill = v('--fx-fill') || v('--paper') || '#fbf7ef';
      mark = v('--fx-mark') || line;
    }
    restyle();

    let vw = 0, vh = 0, dpr = 1, dirty = true;
    function resize() {
      vw = host.clientWidth || innerWidth; vh = host.clientHeight || innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
      dirty = true;
    }

    // ---- État ----
    let overlap = 0;
    let active = true, cam = null, zoom = 1, last = 0, clock = 0;
    const camV = { x: 0, y: 0 };
    let travel = 0, calm = 0, waitT = rand(1, 4), waitC = 0;
    let troop = null;        // { mode:'sea'|'hole', list:[...] , lost }
    let crabs = [];
    const tracks = [];       // { x, y, t }
    const holes = [];        // { x, y, t, seed }
    const ptr = { x: -1e4, y: -1e4, t: -1e4 };
    function onPtr(e) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = clock; }
    addEventListener('pointermove', onPtr, { passive: true });
    addEventListener('pointerdown', onPtr, { passive: true });
    addEventListener('resize', resize);
    resize();

    const sx = b => b.x - cam.x, sy = b => b.y - cam.y;
    function offscreen(b, m) {
      return Math.abs(sx(b) - vw / 2) > vw / 2 / zoom + m || Math.abs(sy(b) - vh / 2) > vh / 2 / zoom + m;
    }
    const nearPtr = (b, r) => clock - ptr.t < 0.5 && Math.hypot(sx(b) - ptr.x, sy(b) - ptr.y) < r;

    // ---- Obstacles et eau (mêmes conventions que becasseaux.js) ----
    let OB = { w: 1, h: 1, rects: [] }, WA = null;
    const hit = { nx: 0, ny: 0, d: 0 };
    function probe(r, x, y) {
      const lx = ((x - r.cx + OB.w / 2) % OB.w + OB.w) % OB.w - OB.w / 2;
      const ly = ((y - r.cy + OB.h / 2) % OB.h + OB.h) % OB.h - OB.h / 2;
      const ex = Math.abs(lx) - r.hw, ey = Math.abs(ly) - r.hh;
      const sgx = lx < 0 ? -1 : 1, sgy = ly < 0 ? -1 : 1;
      if (ex > 0 && ey > 0) { const d = Math.hypot(ex, ey); hit.nx = sgx * ex / d; hit.ny = sgy * ey / d; hit.d = d; }
      else if (ex > ey) { hit.nx = sgx; hit.ny = 0; hit.d = ex; }
      else { hit.nx = 0; hit.ny = sgy; hit.d = ey; }
      return hit.d;
    }
    const dry = (x, y) => WA ? WA.d - ((x - cam.x - vw / 2) * WA.x + (y - cam.y - vh / 2) * WA.y) : 1e9;
    function clearOf(x, y, m) { for (const r of OB.rects) if (probe(r, x, y) < m) return false; return true; }
    const free = (x, y, m) => dry(x, y) > m + 20 && clearOf(x, y, m);
    function clearPath(x0, y0, x1, y1) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10));
      for (let i = 1; i <= n; i++) if (!free(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 8)) return false;
      return true;
    }
    const vel = { x: 0, y: 0 };
    function steer(b, vx, vy, margin) {   // longe les blocs au lieu de les traverser
      const sp = Math.hypot(vx, vy);
      if (sp > 0) for (const r of OB.rects) {
        if (probe(r, b.x, b.y) > margin) continue;
        const vn = vx * hit.nx + vy * hit.ny;
        if (vn >= 0) continue;
        vx -= hit.nx * vn; vy -= hit.ny * vn;
        if (Math.hypot(vx, vy) < sp * 0.2) { vx = -hit.ny * b.bias; vy = hit.nx * b.bias; }
        if (hit.d < 4) { vx += hit.nx * sp * 0.3; vy += hit.ny * sp * 0.3; }
        const s = sp / (Math.hypot(vx, vy) || 1); vx *= s; vy *= s;
      }
      vel.x = vx; vel.y = vy;
    }
    function pushOut(b) {
      for (const r of OB.rects) { const d = probe(r, b.x, b.y); if (d < 2) { b.x += hit.nx * (2 - d); b.y += hit.ny * (2 - d); } }
    }
    function turn(h, want, max) {
      const d = ((want - h + Math.PI) % TAU + TAU) % TAU - Math.PI;
      return h + clamp(d, -max, max);
    }
    function addTrack(x, y) { tracks.push({ x, y, t: clock }); if (tracks.length > 900) tracks.shift(); }
    function addHole(x, y) { const h = { x, y, t: clock, seed: Math.random() * 100 }; holes.push(h); if (holes.length > 40) holes.shift(); return h; }

    // ---- Bernard-l'ermite ----
    function spawnTroop() {
      for (let attempt = 0; attempt < 12; attempt++) {
        const edge = randInt(0, 3), horiz = edge < 2;
        const nx = edge === 0 ? 1 : edge === 1 ? -1 : 0, ny = edge === 2 ? 1 : edge === 3 ? -1 : 0;
        if (WA && -(nx * WA.x + ny * WA.y) > 0.3) continue;   // jamais depuis l'océan
        const tx = horiz ? 0 : 1, ty = horiz ? 1 : 0, len = horiz ? vh : vw;
        const along = rand(0.2, 0.8) * len;
        const ex = cam.x + (horiz ? (edge === 0 ? 0 : vw) : along), ey = cam.y + (horiz ? along : (edge === 2 ? 0 : vh));
        const reach = WA ? Math.abs(WA.x) * vw / 2 + Math.abs(WA.y) * vh / 2 : 0;
        const toSea = WA && WA.d < reach + 250;               // la marée est en vue : ils y vont
        let gx, gy;
        if (!toSea) {
          gx = ex + nx * rand(170, 330) + tx * rand(-130, 130); gy = ey + ny * rand(170, 330) + ty * rand(-130, 130);
          if (!free(gx, gy, 30)) continue;
        }
        if (!clearOf(ex + nx * 30, ey + ny * 30, 14) || dry(ex, ey) < 170) continue;   // assez de plage devant eux
        const n = randInt(o.troop[0], o.troop[1]), list = [];
        for (let i = 0; i < n; i++) {
          const back = 45 + i * rand(15, 22), side = rand(-13, 13);
          const b = {
            x: ex - nx * back + tx * side, y: ey - ny * back + ty * side,
            h: Math.atan2(ny, nx), sp: rand(o.hermitSpeed[0], o.hermitSpeed[1]),
            state: 'walk', t: 0, hide: 0, amt: 1, phase: rand(0, TAU), step: 0, foot: 1,
            bias: Math.random() < 0.5 ? -1 : 1, wob: rand(0, TAU), pause: rand(2, 6), sc: rand(0.82, 1.12),
            tx: toSea ? 0 : gx + rand(-34, 34), ty: toSea ? 0 : gy + rand(-34, 34),
          };
          pushOut(b); pushOut(b);   // jamais posé sur un bloc, même hors champ
          list.push(b);
        }
        troop = { mode: toSea ? 'sea' : 'hole', list, lost: 0 };
        return true;
      }
      return false;
    }

    function stepHermit(b, mode, threat, dt) {
      if (b.state === 'gone') return;
      if (b.state === 'dig') {            // s'enfouit dans le sable (ou disparaît dans l'eau)
        b.amt -= dt / 0.6;
        if (b.amt <= 0) { if (mode === 'hole') addHole(b.x, b.y); b.state = 'gone'; }
        return;
      }
      if (threat && !offscreen(b, 20)) { b.state = 'hide'; b.t = rand(1, 2.4); }
      if (b.state === 'hide') {
        b.hide = Math.min(1, b.hide + dt * 9);
        if (!threat && (b.t -= dt) <= 0) b.state = 'walk';
        return;
      }
      b.hide = Math.max(0, b.hide - dt * 3.5);
      if (b.hide > 0.3) return;
      if ((b.pause -= dt) < 0) { if (b.pause < -rand(0.4, 1.1)) b.pause = rand(2, 7); return; }   // petites haltes
      let dx, dy;
      if (mode === 'sea' && WA) { dx = WA.x; dy = WA.y; if (dry(b.x, b.y) < -38) { b.state = 'dig'; return; } }
      else {
        dx = b.tx - b.x; dy = b.ty - b.y;
        const d = Math.hypot(dx, dy);
        if (d < 5) { b.state = 'dig'; return; }
        dx /= d; dy /= d;
      }
      b.wob += dt * 1.3;
      const a = Math.atan2(dy, dx) + Math.sin(b.wob) * 0.35;
      steer(b, Math.cos(a) * b.sp, Math.sin(a) * b.sp, 14);
      b.h = turn(b.h, Math.atan2(vel.y, vel.x), 5 * dt);
      const mv = b.sp * dt;
      b.x += Math.cos(b.h) * mv; b.y += Math.sin(b.h) * mv; pushOut(b);
      b.phase += mv * 0.9; b.step += mv;
      if (b.step > 5 * k) {
        b.step = 0; b.foot = -b.foot;
        addTrack(b.x - Math.sin(b.h) * 3.2 * k * b.foot, b.y + Math.cos(b.h) * 3.2 * k * b.foot);
      }
    }

    function drawHermit(b) {
      const s = k * b.sc * (b.state === 'dig' ? clamp(b.amt, 0, 1) : 1), out = 1 - b.hide;
      g.save();
      g.translate(b.x, b.y); g.rotate(b.h + b.hide * 0.5); g.scale(s, s);
      g.lineJoin = 'round'; g.lineCap = 'round';
      if (out > 0.05) {   // pattes, pinces et yeux qui dépassent de la coquille
        g.strokeStyle = fill; g.lineWidth = 1;
        g.beginPath();
        for (let i = 0; i < 2; i++) for (const sd of [-1, 1]) {
          const w = Math.sin(b.phase + i * 1.7 + (sd > 0 ? Math.PI : 0)) * 1.4;
          g.moveTo(3.5 - i * 2, sd * 2.5); g.lineTo(3.5 - i * 2 + w + 1.5 * out, sd * (2.5 + 4 * out));
        }
        g.moveTo(5, -1.4); g.lineTo(5 + 4.2 * out, -2.6); g.moveTo(5, 1.4); g.lineTo(5 + 4.2 * out, 2.6);
        g.stroke();
        g.fillStyle = fill;
        g.beginPath(); g.arc(4.6 + 1.2 * out, 0, 2.3, 0, TAU);
        g.arc(5 + 4.2 * out, -2.6, 1.15, 0, TAU); g.arc(5 + 4.2 * out, 2.6, 1.15, 0, TAU); g.fill();
      }
      // coquille pointue, enroulée
      g.beginPath();
      g.moveTo(5.2, 0); g.bezierCurveTo(5.2, -5.4, -1, -5, -11.5, 1.6); g.bezierCurveTo(-3, 5.6, 5.2, 5, 5.2, 0); g.closePath();
      g.fillStyle = fill; g.fill();
      g.strokeStyle = line; g.lineWidth = 1; g.stroke();
      g.beginPath();
      g.moveTo(1.6, -4.3); g.quadraticCurveTo(3, 0, 0.6, 4.6);
      g.moveTo(-2.4, -2.9); g.quadraticCurveTo(-1, 0.6, -3.2, 3.9);
      g.moveTo(-6, -1.2); g.quadraticCurveTo(-5, 0.9, -6.6, 2.6);
      g.lineWidth = 0.9; g.stroke();
      g.restore();
    }

    // ---- Crabes ----
    function spawnCrabs() {
      const n = randInt(o.crabs[0], o.crabs[1]);
      for (let i = 0; i < n; i++) for (let a = 0; a < 14; a++) {
        const x = cam.x + rand(70, vw - 70), y = cam.y + rand(110, vh - 70);
        if (!free(x, y, 26) || crowded({ x, y }, x, y)) continue;
        crabs.push({
          x, y, ang: rand(0, TAU), state: 'buried', t: rand(0.2, 3) + i, amt: 0, phase: 0, step: 0,
          tx: x, ty: y, life: rand(22, 40), hole: null, first: true, sc: rand(0.85, 1.15),
        });
        break;
      }
      return crabs.length > 0;
    }

    // un autre animal est-il sur le chemin ou à l'arrivée ?
    function crowded(c, x, y) {
      const others = troop ? troop.list.concat(crabs) : crabs;
      for (const b of others) {
        if (b === c || b.state === 'gone' || b.state === 'buried') continue;
        const ux = x - c.x, uy = y - c.y, l2 = ux * ux + uy * uy || 1;
        const t = clamp(((b.x - c.x) * ux + (b.y - c.y) * uy) / l2, 0, 1);
        if (Math.hypot(c.x + ux * t - b.x, c.y + uy * t - b.y) < 22 * k) return true;
      }
      return false;
    }

    function stepCrab(c, scared, dt) {
      const threat = !offscreen(c, 0) && (scared || nearPtr(c, o.scareRadius));
      if (c.hole && c.state !== 'scuttle') c.hole.t = clock;   // le trou reste tant qu'il est dedans ou à côté
      c.life -= dt;
      switch (c.state) {
        case 'buried':
          if (c.life <= 0) { c.state = 'gone'; break; }
          if (threat) { c.t = Math.max(c.t, rand(1.5, 3)); break; }
          if ((c.t -= dt) <= 0) {
            if (!c.hole) c.hole = addHole(c.x, c.y);
            c.state = 'emerge'; c.first = false;
          }
          break;
        case 'emerge':
          c.amt = Math.min(1, c.amt + dt / 0.45);
          if (threat) c.state = 'dig'; else if (c.amt >= 1) { c.state = 'idle'; c.t = rand(0.4, 1.6); }
          break;
        case 'idle':
          if (threat || c.life <= 0) { c.state = 'dig'; c.hole = addHole(c.x, c.y); break; }
          if ((c.t -= dt) <= 0) {
            for (let a = 0; a < 8; a++) {   // une pointe de travers, sur du sable libre
              const ang = c.ang + rand(-0.6, 0.6), dir = ang + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2, d = rand(30, 95);
              const x = c.x + Math.cos(dir) * d, y = c.y + Math.sin(dir) * d;
              if (!free(x, y, 16) || !clearPath(c.x, c.y, x, y) || crowded(c, x, y)) { c.ang += 0.8; continue; }
              c.ang = ang; c.tx = x; c.ty = y; c.state = 'scuttle'; c.hole = null;
              break;
            }
            if (c.state === 'idle') c.t = 0.5;
          }
          break;
        case 'scuttle': {
          if (threat) { c.state = 'dig'; c.hole = addHole(c.x, c.y); break; }
          const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy), mv = o.crabSpeed * dt;
          if (d <= mv) { c.x = c.tx; c.y = c.ty; c.state = 'idle'; c.t = rand(0.5, 2.6); break; }
          c.x += dx / d * mv; c.y += dy / d * mv; c.phase += mv * 0.55; c.step += mv;
          if (c.step > 7) { c.step = 0; addTrack(c.x + rand(-4, 4), c.y + rand(-4, 4)); }
          break;
        }
        case 'dig':
          c.amt -= dt / 0.28; c.phase += dt * 40;
          if (c.amt <= 0) { c.amt = 0; c.state = c.life <= 0 ? 'gone' : 'buried'; c.t = rand(3, 6.5); }
          break;
      }
    }

    function drawCrab(c) {
      if (c.amt <= 0.02) return;
      const s = k * c.sc * (0.35 + 0.65 * c.amt);
      g.save();
      g.translate(c.x, c.y); g.rotate(c.ang); g.scale(s, s);
      g.globalAlpha = clamp(c.amt * 1.6, 0, 1);
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = fill; g.lineWidth = 1.15;
      g.beginPath();
      for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {   // huit pattes, sur les côtés
        const w = Math.sin(c.phase + i * 1.4 + (sd > 0 ? 1.9 : 0)) * 1.6, x = 2.4 - i * 1.9;
        g.moveTo(x, sd * 4.2); g.lineTo(x + w * 0.5 - 0.6 * i, sd * 7.8); g.lineTo(x + w - 1.2 * i + 0.8, sd * 10.4);
      }
      g.moveTo(3.4, -3.6); g.lineTo(7.4, -5.6); g.moveTo(3.4, 3.6); g.lineTo(7.4, 5.6);   // bras des pinces
      g.stroke();
      g.fillStyle = fill;
      g.beginPath();
      g.ellipse(8.3, -4.4, 2.5, 1.7, 0.9, 0, TAU); g.ellipse(8.3, 4.4, 2.5, 1.7, -0.9, 0, TAU); g.fill();
      g.beginPath(); g.ellipse(0, 0, 4.6, 6.2, 0, 0, TAU); g.fill();   // carapace, plus large que longue
      g.strokeStyle = line; g.lineWidth = 1; g.stroke();
      g.fillStyle = line;
      g.beginPath(); g.arc(3.3, -1.9, 0.75, 0, TAU); g.arc(3.3, 1.9, 0.75, 0, TAU);
      for (const [x, y, r] of [[-0.6, -2.6, 0.5], [-1.8, 0, 0.6], [-0.6, 2.6, 0.5], [0.9, 0, 0.45], [-2.9, -1.8, 0.4], [-2.9, 1.8, 0.4]]) {
        g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU);
      }
      g.fill();
      g.restore();
    }

    // ---- Collisions entre eux : ils se poussent et se contournent, jamais à travers ----
    const bodies = [];
    function separate() {
      bodies.length = 0;
      if (troop) for (const b of troop.list) if (b.state !== 'gone' && b.state !== 'dig') { b.rad = 7.5 * k * b.sc; b.fixed = b.hide > 0.5; bodies.push(b); }
      for (const c of crabs) if (c.amt > 0.5 && c.state !== 'gone') { c.rad = 10 * k * c.sc; c.fixed = c.state !== 'scuttle'; bodies.push(c); }
      let worst = 0;
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        const min = a.rad + b.rad;
        if (d >= min) continue;
        if (d < 0.01) { dx = 1; dy = 0; d = 1; }
        const push = min - d, wa = a.fixed && !b.fixed ? 0 : b.fixed && !a.fixed ? 1 : 0.5;
        worst = Math.max(worst, push);
        // on écarte, avec un petit décalage de côté pour qu'ils se contournent au lieu de se bloquer
        const nx = dx / d, ny = dy / d, sl = 0.25 * push;
        a.x -= (nx * push + -ny * sl) * wa; a.y -= (ny * push + nx * sl) * wa;
        b.x += (nx * push + -ny * sl) * (1 - wa); b.y += (ny * push + nx * sl) * (1 - wa);
        pushOut(a); pushOut(b);
      }
      return worst;
    }

    // ---- Rendu ----
    function draw() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      const z = dpr * zoom;
      g.setTransform(z, 0, 0, z, dpr * vw / 2 * (1 - zoom) - cam.x * z, dpr * vh / 2 * (1 - zoom) - cam.y * z);
      // trous : une ouverture sombre et sa couronne de boulettes de sable
      for (const h of holes) {
        if (offscreen(h, 30)) continue;
        const a = clamp(1 - (clock - h.t) / o.holeLife, 0, 1);
        g.globalAlpha = a * 0.9; g.fillStyle = line;
        g.beginPath(); g.ellipse(h.x, h.y, 3.4 * k, 2.8 * k, 0, 0, TAU); g.fill();
        g.globalAlpha = a * 0.55; g.fillStyle = mark;
        g.beginPath();
        for (let i = 0; i < 9; i++) {
          const an = h.seed + i * 0.72 + Math.sin(h.seed * i) * 0.3, r = (7 + ((h.seed * (i + 3)) % 1) * 6) * k;
          const px = h.x + Math.cos(an) * r, py = h.y + Math.sin(an) * r;
          g.moveTo(px + 1.1 * k, py); g.arc(px, py, 1.1 * k, 0, TAU);
        }
        g.fill();
      }
      g.fillStyle = mark;
      for (const p of tracks) {
        if (offscreen(p, 10)) continue;
        g.globalAlpha = Math.pow(1 - (clock - p.t) / o.trackLife, 1.4) * 0.55;
        g.beginPath(); g.arc(p.x, p.y, 0.95 * k, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      for (const c of crabs) if (!offscreen(c, 30)) drawCrab(c);
      g.globalAlpha = 1;
      if (troop) for (const b of troop.list) if (b.state !== 'gone' && !offscreen(b, 30)) drawHermit(b);
    }

    // ---- Boucle ----
    function update(camX, camY, z, now) {
      if (now == null) now = performance.now();
      if (!cam) { cam = { x: camX, y: camY }; last = now; return; }
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now; clock += dt; zoom = z || 1;
      if (o.obstacles) OB = o.obstacles() || OB;
      WA = o.water ? o.water() : null;
      const mx = camX - cam.x, my = camY - cam.y;
      cam.x = camX; cam.y = camY;
      camV.x += (mx / dt - camV.x) * 0.5; camV.y += (my / dt - camV.y) * 0.5;
      const speed = Math.hypot(camV.x, camV.y);
      if (speed > 60) travel += Math.hypot(mx, my);
      calm = speed < 80 ? calm + dt : 0;
      const scared = speed > o.scareSpeed || !active;
      const ready = active && travel >= o.firstTravel && calm > 0.8 && !document.hidden && vw > 0;

      if (!troop) { waitT -= dt; if (ready && waitT <= 0 && !spawnTroop()) waitT = 1.5; }
      else {
        let alive = 0, seenNow = false;
        for (const b of troop.list) {
          stepHermit(b, troop.mode, scared || nearPtr(b, o.scareRadius * 0.8), dt);
          if (b.state !== 'gone') { alive++; if (!offscreen(b, 150)) seenNow = true; }
        }
        troop.lost = seenNow ? 0 : troop.lost + dt;
        if (!alive || troop.lost > 12 || (!active && !seenNow)) { troop = null; waitT = rand(o.cooldownTroop[0], o.cooldownTroop[1]); }
      }

      if (!crabs.length) { waitC -= dt; if (ready && waitC <= 0 && !spawnCrabs()) waitC = 1.5; }
      else {
        for (const c of crabs) { if (!active) c.life = 0; stepCrab(c, scared, dt); if (offscreen(c, 500)) c.state = 'gone'; }
        crabs = crabs.filter(c => c.state !== 'gone');
        if (!crabs.length) waitC = rand(o.cooldownCrabs[0], o.cooldownCrabs[1]);
      }

      overlap = separate(); if (overlap > 0.5) { separate(); separate(); }   // quelques passes quand ils sont en paquet
      while (tracks.length && clock - tracks[0].t > o.trackLife) tracks.shift();
      while (holes.length && clock - holes[0].t > o.holeLife) holes.shift();

      const busy = !!(troop || crabs.length || tracks.length || holes.length);
      if (busy || dirty) { draw(); dirty = busy; }
    }

    return {
      update, restyle() { restyle(); dirty = true; },
      get active() { return active; },
      set active(v) { active = !!v; },
      /** Pour les tests. */
      spawn() { if (cam) { if (!troop) spawnTroop(); if (!crabs.length) spawnCrabs(); } },
      debug() {
        const pos = b => ({ x: Math.round(sx(b)), y: Math.round(sy(b)), s: b.state, ok: clearOf(b.x, b.y, -1) });
        return { overlap, troop: troop && { mode: troop.mode, list: troop.list.map(pos) }, crabs: crabs.map(c => Object.assign(pos(c), { dry: dry(c.x, c.y) > 0 })), holes: holes.length };
      },
      destroy() {
        removeEventListener('pointermove', onPtr); removeEventListener('pointerdown', onPtr);
        removeEventListener('resize', resize); cv.remove();
      },
    };
  }

  window.Crustaces = { init };
})();
