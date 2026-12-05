/* =========================================================
   LA GALERIE — bécasseaux sanderling (module autonome, zéro dépendance)

   De petits oiseaux de plage vus du ciel, par groupes de 3 à 5.
   - Absents à l'arrivée : ils ne viennent qu'après un peu de déplacement.
   - Un éclaireur s'avance depuis un bord de l'écran, les autres restent
     près du bord. Ils courent, s'arrêtent, picorent.
   - Dès que la toile bouge vers eux (ou que la souris s'approche), ils
     filent hors de l'écran, toujours plus vite que le défilement.
   - Ils se reposent un peu plus loin dans leur direction de fuite : si on
     continue par là, on les retrouve posés, et ils repartent aussitôt.
   - Ils ne marchent jamais sur les blocs ni les photos : ils les contournent.
   - Leurs empreintes à trois doigts restent sur le sable et s'effacent.

   Branchement (voir main.js) :
     const birds = Becasseaux.init({ host: viewport, stage, obstacles });
     // dans la boucle, une fois par image :
     birds.update(camX, camY, zoom, now);

   Deux <canvas> sont ajoutés dans `host` : les empreintes SOUS la toile
   (elles sont sur le sable, les objets passent dessus), les oiseaux AU-DESSUS.
   ========================================================= */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ---- Réglages (tous surchargeables via Becasseaux.init({ ... })) ----
  const DEFAULTS = {
    size: 1,              // échelle des oiseaux (1 = environ 26 px de long, bec compris)
    firstTravel: 700,     // px à parcourir avant la toute première apparition
    cooldown: [6, 13],    // secondes entre deux groupes
    flock: [3, 5],        // taille d'un groupe
    stay: [14, 24],       // secondes avant qu'ils repartent d'eux-mêmes
    runSpeed: [230, 330], // px/s quand ils trottinent
    fleeSpeed: [720, 1050], // px/s à l'écran quand ils fuient (assez lent pour les voir s'échapper)
    chase: 0.85,          // part de la vitesse de la toile qu'ils ajoutent : < 1 = en scrollant très vite on leur arrive presque dessus
    scareSpeed: 120,      // vitesse de la toile (px/s) vers eux qui déclenche la fuite
    panicSpeed: 520,      // vitesse de la toile qui les fait fuir quelle que soit la direction
    scareRadius: 120,     // distance souris / doigt qui les fait fuir
    printLife: 7,         // durée de vie d'une empreinte (s)
    maxPrints: 1400,
    hops: 3,              // nombre de fois où on peut les retrouver plus loin après une fuite
    refuge: [110, 300],   // distance (px) au-delà du bord de l'écran où ils se reposent
    patience: 18,         // secondes pendant lesquelles ils attendent, posés hors champ
    shadow: null,         // () => { x, y, a } : direction × longueur et opacité de l'ombre (voir nuit.js)
    water: null,          // () => { x, y, d } : demi-plan mouillé à l'écran (voir maree.js) ; ils n'y vont jamais
    obstacles: null,      // () => { w, h, rects:[{cx, cy, hw, hh}] } : blocs à contourner (voir main.js)
    ink: null,            // couleurs : par défaut --ink et --paper du site
    paper: null,
  };

  // ---- Dessin d'un oiseau, en coordonnées locales (il regarde vers +x) ----
  const BODY = new Path2D('M7.5 0C7.5 -4.6 1 -6 -4 -4.6C-7.5 -3.6 -10 -1.6 -12 0C-10 1.6 -7.5 3.6 -4 4.6C1 6 7.5 4.6 7.5 0Z');
  const WINGTIPS = new Path2D('M-5.5 -3.6L-13.4 -0.9L-7 -0.5ZM-5.5 3.6L-13.4 0.9L-7 0.5Z');
  const FLAT = { x: 0.55, y: 0.76, a: 0.2 };   // ombre par défaut, sans soleil
  let DOTS = null; // trame de points sur le dos, calculée une fois

  function buildDots() {
    const c = document.createElement('canvas').getContext('2d');
    const out = [];
    const step = 1.7, a = Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
      const x = (i * ca - j * sa) * step, y = (i * sa + j * ca) * step;
      if (!c.isPointInPath(BODY, x, y)) continue;
      // plus dense vers la queue et sur les flancs, clair sur la nuque
      const tone = clamp((4 - x) / 14, 0, 1) * 0.75 + clamp(Math.abs(y) / 5, 0, 1) * 0.35;
      const r = 0.2 + tone * 0.52;
      if (r > 0.3) out.push(x, y, r);
    }
    return out;
  }

  function drawBird(ctx, b, k, ink, paper, sh) {
    const moving = b.v > 20;
    const peck = b.state === 'peck' ? Math.pow(Math.max(0, Math.sin(b.anim)), 2) * 2.8 : 0;
    const alert = b.state === 'alert' ? -1.2 : 0;
    const hx = peck + alert;
    const wob = moving ? Math.sin(b.phase) * 0.07 : 0;

    // ombre portée : c'est elle qui donne l'impression de vue du ciel
    ctx.save();
    ctx.translate(b.x + sh.x * 4.6 * k, b.y + sh.y * 4.6 * k);   // à l'opposé du soleil, longue quand il est bas
    ctx.rotate(b.h);
    ctx.scale(k, k);
    ctx.globalAlpha = sh.a;
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.ellipse(-1, 0, 10.5, 5.2, 0, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.h + wob);
    ctx.scale(k, k);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // pattes : deux traits qui dépassent en alternance quand il court
    if (moving) {
      const amp = clamp(4 + b.v / 110, 4, 11), s = Math.sin(b.phase);
      ctx.strokeStyle = ink; ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-1, -1.8); ctx.lineTo(-1 + s * amp, -2.6);
      ctx.moveTo(-1, 1.8); ctx.lineTo(-1 - s * amp, 2.6);
      ctx.stroke();
    }

    // corps
    ctx.fillStyle = paper; ctx.fill(BODY);
    ctx.fillStyle = ink;
    ctx.beginPath();
    for (let i = 0; i < DOTS.length; i += 3) {
      ctx.moveTo(DOTS[i] + DOTS[i + 2], DOTS[i + 1]);
      ctx.arc(DOTS[i], DOTS[i + 1], DOTS[i + 2], 0, TAU);
    }
    ctx.fill();
    ctx.fill(WINGTIPS);
    ctx.strokeStyle = ink; ctx.lineWidth = 1.1; ctx.stroke(BODY);

    // tête, yeux, bec
    ctx.beginPath(); ctx.arc(9.3 + hx, 0, 3.3, 0, TAU);
    ctx.fillStyle = paper; ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(12.2 + hx, -0.9); ctx.lineTo(18.6 + hx, 0); ctx.lineTo(12.2 + hx, 0.9);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.arc(10.4 + hx, -2.1, 0.65, 0, TAU); ctx.arc(10.4 + hx, 2.1, 0.65, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // ---- Module ----
  function init(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const host = o.host || document.body;
    const stage = o.stage || null;
    let ink, paper, mark, active = true;
    function restyle() {   // couleurs du site (elles changent entre le jour et la nuit)
      const css = getComputedStyle(host), v = n => css.getPropertyValue(n).trim();
      ink = o.ink || v('--fx-line') || v('--ink') || '#16202e';
      paper = o.paper || v('--fx-fill') || v('--paper') || '#fbf7ef';
      mark = v('--fx-mark') || ink;
    }
    restyle();
    if (!DOTS) DOTS = buildDots();

    function makeCanvas(name) {
      const c = document.createElement('canvas');
      c.className = 'becasseaux becasseaux-' + name;
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;';
      return c;
    }
    const cPrints = makeCanvas('traces'), cBirds = makeCanvas('oiseaux');
    if (stage && stage.parentNode === host) {
      host.insertBefore(cPrints, stage);
      host.insertBefore(cBirds, stage.nextSibling);
    } else { host.appendChild(cPrints); host.appendChild(cBirds); }
    const gP = cPrints.getContext('2d'), gB = cBirds.getContext('2d');

    let vw = 0, vh = 0, dpr = 1;
    function resize() {
      vw = host.clientWidth || innerWidth; vh = host.clientHeight || innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [cPrints, cBirds]) { c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr); }
      dirty = true;
    }

    // ---- État ----
    let cam = null, zoom = 1, last = 0, clock = 0;
    const camV = { x: 0, y: 0 };
    let travel = 0, calm = 0, wait = 0, seen = 0;
    let flock = null;          // un seul groupe à la fois : ils doivent rester rares
    const prints = [];         // empreintes : { x, y, a (angle), t (naissance) }
    let dirty = true;
    const ptr = { x: -1e4, y: -1e4, t: -1e4 };

    function onPtr(e) { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = clock; }
    addEventListener('pointermove', onPtr, { passive: true });
    addEventListener('pointerdown', onPtr, { passive: true });
    addEventListener('resize', resize);
    resize();

    // monde <-> écran (les oiseaux vivent dans le repère de la toile)
    const sx = b => b.x - cam.x, sy = b => b.y - cam.y;
    function offscreen(b, m) {
      const hw = vw / 2 / zoom + m, hh = vh / 2 / zoom + m;
      return Math.abs(sx(b) - vw / 2) > hw || Math.abs(sy(b) - vh / 2) > hh;
    }

    // ---- Obstacles : les blocs et photos du site, que les oiseaux contournent ----
    // o.obstacles() renvoie { w, h, rects:[{cx, cy, hw, hh}] } : des rectangles (centre + demi-tailles)
    // dans le repère de la toile, répétés tous les w × h comme la tuile du site.
    let OB = { w: 1, h: 1, rects: [] };
    const hit = { nx: 0, ny: 0, d: 0 };
    // distance signée au rectangle (négative = dedans) et direction pour s'en éloigner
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
    // l'eau (maree.js) : distance au bord de l'eau, positive = au sec
    let WA = null;
    function dry(x, y) {
      return WA ? WA.d - ((x - cam.x - vw / 2) * WA.x + (y - cam.y - vh / 2) * WA.y) : 1e9;
    }
    function free(x, y, m) {
      if (dry(x, y) < m + 30) return false;
      for (const r of OB.rects) if (probe(r, x, y) < m) return false;
      return true;
    }
    function clearPath(x0, y0, x1, y1) {
      const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / 10));
      for (let i = 1; i <= n; i++) if (!free(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, 9)) return false;
      return true;
    }
    // dévie une vitesse pour longer les obstacles au lieu de les traverser
    const vel = { x: 0, y: 0 };
    function steer(b, vx, vy, margin) {
      const sp = Math.hypot(vx, vy);
      const n = OB.rects.length + (WA ? 1 : 0);
      if (sp > 0) for (let i = 0; i < n; i++) {
        if (i < OB.rects.length) { if (probe(OB.rects[i], b.x, b.y) > margin) continue; }
        else { hit.d = dry(b.x, b.y); hit.nx = -WA.x; hit.ny = -WA.y; if (hit.d > margin + 10) continue; }
        const vn = vx * hit.nx + vy * hit.ny;
        if (vn >= 0) continue;
        vx -= hit.nx * vn; vy -= hit.ny * vn;                 // on retire ce qui fonce dedans
        if (Math.hypot(vx, vy) < sp * 0.2) { vx = -hit.ny * b.bias; vy = hit.nx * b.bias; }   // pile en face : on choisit un côté
        if (hit.d < 5) { vx += hit.nx * sp * 0.3; vy += hit.ny * sp * 0.3; }
        const k = sp / (Math.hypot(vx, vy) || 1); vx *= k; vy *= k;
      }
      vel.x = vx; vel.y = vy;
    }
    // filet de sécurité : jamais à l'intérieur d'un bloc
    function pushOut(b) {
      for (const r of OB.rects) {
        const d = probe(r, b.x, b.y);
        if (d < 2) { b.x += hit.nx * (2 - d); b.y += hit.ny * (2 - d); }
      }
      const w = dry(b.x, b.y);
      if (w < 2) { b.x -= WA.x * (2 - w); b.y -= WA.y * (2 - w); }
    }

    // ---- Apparition d'un groupe sur un bord de l'écran ----
    function makeBird(x, y, h) {
      return {
        x, y, tx: x, ty: y, h, v: 0,
        run: rand(o.runSpeed[0], o.runSpeed[1]),
        state: 'peck', t: rand(0.3, 2), runT: 0,
        phase: rand(0, TAU), anim: rand(0, TAU), step: 0, foot: 1,
        bias: Math.random() < 0.5 ? -1 : 1,
        fdx: 0, fdy: 0, fs: 0, ft: 0,
      };
    }

    function spawn() {
      for (let attempt = 0; attempt < 14; attempt++) {
        const edge = [0, 0, 0, 1, 1, 1, 3, 3, 3, 2][randInt(0, 9)]; // gauche, droite, bas, (haut plus rare)
        const horiz = edge < 2;
        const nx = edge === 0 ? 1 : edge === 1 ? -1 : 0;   // normale vers l'intérieur
        const ny = edge === 2 ? 1 : edge === 3 ? -1 : 0;
        const tx = horiz ? 0 : 1, ty = horiz ? 1 : 0;      // tangente le long du bord
        if (WA && -(nx * WA.x + ny * WA.y) > 0.3) continue; // jamais par le côté de l'océan
        const len = horiz ? vh : vw;
        const along = rand(0.2, 0.8) * len;
        const ex = cam.x + (horiz ? (edge === 0 ? 0 : vw) : along);
        const ey = cam.y + (horiz ? along : (edge === 2 ? 0 : vh));
        const n = randInt(o.flock[0], o.flock[1]);
        const spread = Math.min(150, len * 0.22);
        const f = {
          nx, ny, state: 'calm', hops: 0, lost: 0,
          hx: ex + nx * 60, hy: ey + ny * 60,       // "maison" du groupe
          life: rand(o.stay[0], o.stay[1]),
          birds: [],
        };
        for (let i = 0; i < n; i++) {
          const scout = i === 0;
          // on cherche un couloir de sable libre entre le hors-champ et le point d'arrivée
          for (let k = 0; k < 8; k++) {
            const depth = scout ? rand(95, 170) : rand(16, 80);
            const side = scout ? rand(-40, 40) : rand(-spread, spread);
            const out = rand(50, 110);
            const x0 = ex - nx * out + tx * side, y0 = ey - ny * out + ty * side;
            const x1 = ex + nx * depth + tx * side, y1 = ey + ny * depth + ty * side;
            if (!free(x1, y1, 16) || !clearPath(x0, y0, x1, y1)) continue;
            const b = makeBird(x0, y0, Math.atan2(ny, nx));
            b.tx = x1; b.ty = y1; b.state = 'wait'; b.t = scout ? rand(0, 0.3) : rand(0.7, 2.8);
            f.birds.push(b);
            break;
          }
          if (scout && !f.birds.length) break;   // pas de place pour l'éclaireur ici : autre bord
        }
        if (f.birds.length >= 2) { flock = f; seen++; return true; }
      }
      return false;
    }

    // Après une fuite : le groupe se repose plus loin, dans la direction où il est parti.
    // Si le visiteur continue par là, il les retrouve posés... jusqu'à ce qu'il s'approche.
    function settle(f) {
      let dx = 0, dy = 0;
      for (const b of f.birds) { dx += b.fdx; dy += b.fdy; }
      const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
      const reach = Math.abs(dx) * vw / 2 + Math.abs(dy) * vh / 2;
      for (let k = 0; k < 24; k++) {
        const far = reach / zoom + rand(o.refuge[0], o.refuge[1]) + k * 12, j = 30 + k * 12;
        const rx = cam.x + vw / 2 + dx * far + rand(-j, j), ry = cam.y + vh / 2 + dy * far + rand(-j, j);
        if (!free(rx, ry, 30)) continue;
        const birds = [];
        for (const b of f.birds) {
          for (let i = 0; i < 12; i++) {
            const x = rx + rand(-95, 95), y = ry + rand(-95, 95);
            if (!free(x, y, 12)) continue;
            birds.push(makeBird(x, y, rand(0, TAU)));
            break;
          }
        }
        if (!birds.length) continue;
        f.birds = birds; f.state = 'calm'; f.hops++; f.lost = 0;
        f.nx = -dx; f.ny = -dy; f.hx = rx; f.hy = ry;
        f.life = rand(o.stay[0], o.stay[1]);
        return true;
      }
      return false;
    }

    function newTarget(b, f) {
      for (let k = 0; k < 10; k++) {
        const a = rand(0, TAU), d = rand(35, 115);
        let x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
        const dx = x - f.hx, dy = y - f.hy, far = Math.hypot(dx, dy);
        if (far > 170) { x = f.hx + dx / far * rand(40, 150); y = f.hy + dy / far * rand(40, 150); }
        if (!free(x, y, 14) || !clearPath(b.x, b.y, x, y)) continue;
        b.tx = x; b.ty = y;
        return true;
      }
      return false;
    }

    function scare(f) {
      if (f.state === 'flee') return;
      f.state = 'flee';
      for (const b of f.birds) {
        if (b.state === 'gone') continue;
        // direction de fuite, à l'écran : à l'opposé du centre, plutôt vers là d'où ils viennent
        let dx = sx(b) - vw / 2, dy = sy(b) - vh / 2;
        const d = Math.hypot(dx, dy) || 1;
        dx = -f.nx + dx / d * 0.6; dy = -f.ny + dy / d * 0.6;
        const a = Math.atan2(dy, dx) + rand(-0.4, 0.4);
        b.fdx = Math.cos(a); b.fdy = Math.sin(a);
        if (WA) {   // jamais vers l'eau : on rabat la fuite vers la plage
          const s = b.fdx * WA.x + b.fdy * WA.y;
          if (s > -0.15) {
            b.fdx -= WA.x * (s + 0.4); b.fdy -= WA.y * (s + 0.4);
            const k = Math.hypot(b.fdx, b.fdy) || 1; b.fdx /= k; b.fdy /= k;
          }
        }
        b.fs = rand(o.fleeSpeed[0], o.fleeSpeed[1]);
        b.ft = 0;
        if (b.state === 'wait') { b.state = 'hidden'; continue; }   // pas encore entré : il file avec les autres
        b.state = 'alert'; b.t = rand(0.05, 0.32); b.v = 0;         // petit temps de réaction, en cascade
      }
    }

    function turn(h, want, max) {
      const d = ((want - h + Math.PI) % TAU + TAU) % TAU - Math.PI;
      return h + clamp(d, -max, max);
    }
    const angDiff = (a, b) => Math.abs(((a - b + Math.PI) % TAU + TAU) % TAU - Math.PI);

    function advance(b, vx, vy, dt, stride) {
      const d = Math.hypot(vx, vy) * dt;
      b.x += vx * dt; b.y += vy * dt;
      pushOut(b);
      b.phase += d / stride * Math.PI;
      b.step += d;
      if (b.step >= stride) {
        b.step %= stride; b.foot = -b.foot;
        const k = o.size, px = -Math.sin(b.h) * 2.3 * k * b.foot, py = Math.cos(b.h) * 2.3 * k * b.foot;
        prints.push({ x: b.x + px, y: b.y + py, a: b.h + b.foot * 0.12, t: clock });
        if (prints.length > o.maxPrints) prints.splice(0, prints.length - o.maxPrints);
      }
    }

    // course "à pied" : on vise une direction, on tourne sur place si besoin (jamais de cercles)
    function trot(b, dirX, dirY, speed, dt, stride) {
      steer(b, dirX * speed, dirY * speed, 16);
      const want = Math.atan2(vel.y, vel.x);
      b.h = turn(b.h, want, 16 * dt);
      const off = angDiff(want, b.h);
      b.v = speed * (off > 1.2 ? 0 : Math.cos(off));   // trop de travers : il pivote d'abord
      if (b.v > 1) advance(b, Math.cos(b.h) * b.v, Math.sin(b.h) * b.v, dt, stride);
    }

    function stepBird(b, f, dt) {
      switch (b.state) {
        case 'wait':
          if ((b.t -= dt) <= 0) { b.state = 'run'; b.runT = 0; }
          break;
        case 'run': {
          const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
          b.runT += dt;
          if (d < 7 || b.runT > 3) { b.state = 'peck'; b.t = rand(0.5, 1.9); b.v = 0; b.anim = 0; break; }
          trot(b, dx / d, dy / d, b.run * clamp(d / 40 + 0.3, 0.3, 1), dt, 9 * o.size);
          break;
        }
        case 'peck':
          b.anim += dt * 13;
          if ((b.t -= dt) <= 0) {
            if (f.state === 'leave') { b.state = 'exit'; b.ea = Math.atan2(-f.ny, -f.nx) + rand(-0.3, 0.3); }
            else if (newTarget(b, f)) { b.state = 'run'; b.runT = 0; }
            else b.t = rand(0.4, 1);
          }
          break;
        case 'exit':   // départ tranquille : tout droit jusqu'à sortir de l'écran
          trot(b, Math.cos(b.ea), Math.sin(b.ea), b.run * 1.5, dt, 10 * o.size);
          if (offscreen(b, 60)) b.state = 'gone';
          break;
        case 'alert':
          if ((b.t -= dt) <= 0) b.state = 'flee';
          break;
        case 'flee': {
          // vitesse de fuite + presque toute la vitesse de la toile : on s'en approche, on ne les rattrape pas
          b.ft += dt;
          const acc = clamp(b.ft / 0.1, 0.25, 1);
          const vx = camV.x * o.chase + b.fdx * b.fs * acc, vy = camV.y * o.chase + b.fdy * b.fs * acc;
          steer(b, vx, vy, 14 + Math.hypot(vx, vy) * 0.03);
          b.v = Math.hypot(vel.x, vel.y);
          b.h = turn(b.h, Math.atan2(vel.y, vel.x), 30 * dt);
          advance(b, vel.x, vel.y, dt, 17 * o.size);
          if (offscreen(b, 110)) b.state = 'hidden';
          break;
        }
      }
    }

    // ---- Rendu ----
    function setView(g) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, g.canvas.width, g.canvas.height);
      const z = dpr * zoom;   // même recul que la toile (scale autour du centre)
      g.setTransform(z, 0, 0, z, dpr * vw / 2 * (1 - zoom) - cam.x * z, dpr * vh / 2 * (1 - zoom) - cam.y * z);
    }

    function drawPrints() {
      const g = gP, k = o.size;
      setView(g);
      g.strokeStyle = mark; g.lineWidth = 0.95 * k; g.lineCap = 'round';
      const hw = vw / 2 / zoom + 10, hh = vh / 2 / zoom + 10;
      const cx = cam.x + vw / 2, cy = cam.y + vh / 2;
      for (const p of prints) {
        if (Math.abs(p.x - cx) > hw || Math.abs(p.y - cy) > hh) continue;
        const life = 1 - (clock - p.t) / o.printLife;
        g.globalAlpha = Math.pow(life, 1.4) * 0.62;
        // trois doigts écartés, pas de doigt arrière : la signature du sanderling
        g.beginPath();
        for (let i = -1; i <= 1; i++) {
          const a = p.a + i * 0.85, l = (i ? 3.1 : 3.8) * k;
          g.moveTo(p.x, p.y); g.lineTo(p.x + Math.cos(a) * l, p.y + Math.sin(a) * l);
        }
        g.stroke();
      }
      g.globalAlpha = 1;
    }

    function drawBirds() {
      setView(gB);
      if (!flock) return;
      for (const b of flock.birds) {
        if (b.state === 'gone' || b.state === 'wait' || b.state === 'hidden' || offscreen(b, 40)) continue;
        drawBird(gB, b, o.size, ink, paper, (o.shadow && o.shadow()) || FLAT);
      }
    }

    // ---- Boucle : à appeler une fois par image avec la caméra du site ----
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
      if (speed > 60) travel += Math.hypot(mx, my);   // la lente dérive automatique ne compte pas
      calm = speed < 80 ? calm + dt : 0;

      if (!flock) {
        wait -= dt;
        if (active && travel >= o.firstTravel && wait <= 0 && calm > 0.7 && !document.hidden && vw > 0 && !spawn()) wait = 1;
      } else {
        const f = flock;
        let drop = false;
        if (f.state !== 'flee') {
          // ils ne réagissent que quand on les voit : la toile vient-elle vers eux ?
          // (leur position à l'écran se rapproche du centre)
          let ax = 0, ay = 0, n = 0, near = false, inView = false;
          const fresh = clock - ptr.t < 0.4, r2 = o.scareRadius * o.scareRadius;
          for (const b of f.birds) {
            if (b.state === 'wait' || b.state === 'gone') continue;
            if (!offscreen(b, 200)) inView = true;
            if (dry(b.x, b.y) < 40 && !offscreen(b, 60)) near = true;   // la vague arrive : ils décampent
            if (offscreen(b, -25)) continue;
            ax += sx(b); ay += sy(b); n++;
            if (fresh) { const dx = sx(b) - ptr.x, dy = sy(b) - ptr.y; if (dx * dx + dy * dy < r2) near = true; }
          }
          if (n) {
            ax = ax / n - vw / 2; ay = ay / n - vh / 2;
            const toward = camV.x * ax + camV.y * ay > 0;
            if (speed > o.panicSpeed || (toward && speed > o.scareSpeed)) near = true;
          }
          if (near || !active) scare(f);
          // hors champ : on les garde un moment au cas où le visiteur revient, puis on les oublie
          f.lost = inView || f.birds.some(b => b.state === 'wait') ? 0 : f.lost + dt;
          const far = Math.hypot(f.hx - cam.x - vw / 2, f.hy - cam.y - vh / 2);
          if (f.lost > (f.hops ? o.patience : 8) || far > 2.6 * Math.max(vw, vh)) drop = true;
          if (f.state === 'calm' && (f.life -= dt) <= 0) { if (inView) f.state = 'leave'; else drop = true; }
        }
        let alive = 0, running = 0;
        for (const b of f.birds) {
          if (b.state === 'gone') continue;
          stepBird(b, f, dt);
          if (b.state !== 'gone') alive++;
          if (b.state === 'alert' || b.state === 'flee') running++;
        }
        // ils ne se traversent pas : deux oiseaux trop proches s'écartent
        for (let i = 0; i < f.birds.length; i++) for (let j = i + 1; j < f.birds.length; j++) {
          const a = f.birds[i], b = f.birds[j];
          if (a.state === 'gone' || a.state === 'hidden' || a.state === 'wait' || b.state === 'gone' || b.state === 'hidden' || b.state === 'wait') continue;
          let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          const min = 19 * o.size;
          if (d >= min) continue;
          if (d < 0.01) { dx = 1; dy = 0; d = 1; }
          const p = (min - d) / 2 / d;
          a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p;
          pushOut(a); pushOut(b);
        }
        // tous sortis de l'écran en fuyant : ils se reposent plus loin, quelques fois seulement
        if (f.state === 'flee' && alive && !running && !(f.hops < o.hops && settle(f))) drop = true;
        if (!alive || drop) {
          wait = rand(o.cooldown[0], o.cooldown[1]) * (f.hops || f.state === 'flee' ? 1.25 : 1);
          flock = null;
        }
      }

      while (prints.length && clock - prints[0].t > o.printLife) prints.shift();

      if (flock || prints.length || dirty) {
        drawPrints(); drawBirds();
        dirty = !!(flock || prints.length);   // un dernier passage pour tout effacer
      }
    }

    return {
      update,
      restyle() { restyle(); dirty = true; },
      /** false = plus aucune arrivée (la nuit, les crustacés prennent le relais). */
      get active() { return active; },
      set active(v) { active = !!v; },
      /** Force l'arrivée d'un groupe tout de suite (pratique pour régler l'effet). */
      spawn() { if (cam && !flock) spawn(); },
      /** Les fait fuir tout de suite. */
      scare() { if (flock) scare(flock); },
      get count() { return flock ? flock.birds.filter(b => b.state !== 'gone').length : 0; },
      get seen() { return seen; },
      /** Pour les tests : position et état de chaque oiseau, dans le repère de l'écran. */
      debug() {
        return flock ? { state: flock.state, hops: flock.hops, birds: flock.birds.map(b => ({ x: sx(b), y: sy(b), s: b.state, free: free(b.x, b.y, -30), dry: dry(b.x, b.y) > 0 })) } : null;
      },
      destroy() {
        removeEventListener('pointermove', onPtr); removeEventListener('pointerdown', onPtr);
        removeEventListener('resize', resize);
        cPrints.remove(); cBirds.remove();
      },
    };
  }

  window.Becasseaux = { init };
})();
