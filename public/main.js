/* =========================================================
   LA GALERIE — moteur de toile infinie 2D (vanilla JS, zéro dépendance)

   Principe :
   1. Une caméra (camX, camY) se déplace sur une "tuile" de contenu.
      Molette / trackpad (X et Y), glisser à la souris ou au doigt, flèches.
   2. La position affichée rattrape la position cible avec un lissage (lerp),
      et un lâcher de glisser garde son élan (inertie).
   3. Chaque élément est replacé individuellement avec un modulo :
         x = mod(baseX - camX * profondeur, largeurTuile) - marge
      Quand un élément sort d'un côté, il revient de l'autre : la tuile se
      répète à l'infini dans toutes les directions, sans début ni fin.
   4. Profondeur (data-s) : les éléments "plus près" bougent plus vite → parallaxe.
   5. En mouvement rapide, la toile recule légèrement (zoom arrière) puis revient.
   ========================================================= */
{
  const viewport = document.getElementById('viewport');
  const stage = document.getElementById('stage');
  const cxEl = document.getElementById('cx');
  const cyEl = document.getElementById('cy');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Bécasseaux sanderling (becasseaux.js) : rien si le script est absent ou si l'utilisateur limite les animations
  // Les blocs et photos servent d'obstacles : les oiseaux les contournent (rectangles recalculés dans measure()).
  const obstacles = { w: 1, h: 1, rects: [] };
  const birds = !reduced && window.Becasseaux
    ? window.Becasseaux.init({ host: viewport, stage, obstacles: () => obstacles, water: () => tide && tide.water(), shadow: () => nuit && nuit.shadow }) : null;
  // La marée (maree.js) : l'océan est à l'ouest, ou là où la boussole du téléphone le place.
  const tide = !reduced && window.Maree ? window.Maree.init({ host: viewport }) : null;
  // Le petit surfeur (surfeur.js) : il fait la sieste au bord de l'eau et part surfer quand on avance vers l'océan.
  const surfer = tide && window.Surfeur ? window.Surfeur.init({
    host: viewport, shore: () => tide.shore,
    libre(x, y, r) {   // ce coin de l'écran est-il sur du sable nu ? (mêmes rectangles que les bécasseaux)
      return !obstacles.rects.some(o => Math.abs(mod(x + cur.x - o.cx + W / 2, W) - W / 2) < o.hw + r && Math.abs(mod(y + cur.y - o.cy + H / 2, H) - H / 2) < o.hh + r);
    },
  }) : null;
  // La nuit (crustaces.js) : crabes et bernard-l'ermite remplacent les bécasseaux.
  const crabs = !reduced && window.Crustaces
    ? window.Crustaces.init({ host: viewport, obstacles: () => obstacles, water: () => tide && tide.water() }) : null;
  // Le soleil de Montalivet (nuit.js) : couleurs du sable selon l'heure, nuit, ombres qui tournent.
  // Le bouton du menu permet d'essayer un moment : auto, aube, jour, couchant, nuit.
  const nuit = window.Nuit ? window.Nuit.init({
    heading: () => (tide ? tide.heading : 0),     // même boussole que l'océan
    onChange(night) {
      if (birds) birds.active = !night;
      if (crabs) crabs.active = night;
    },
    onLight() { for (const fx of [birds, tide, crabs, surfer]) if (fx) fx.restyle(); },
  }) : null;
  const modeBtn = document.getElementById('mode');
  if (modeBtn && nuit) modeBtn.addEventListener('click', () => {
    nuit.mode = { auto: 'aube', aube: 'jour', jour: 'couchant', couchant: 'nuit', nuit: 'auto' }[nuit.mode];
    modeBtn.textContent = nuit.mode;
  });
  else if (modeBtn) modeBtn.hidden = true;
  if (!nuit && crabs) crabs.active = false;

  // ---- Réglages ----
  const BASE_W = 2800, BASE_H = 2200;   // taille de la tuile de référence (coordonnées data-x / data-y)
  const PAD = 700;                      // marge > plus grand élément, pour qu'il sorte entièrement avant de reboucler
  const EASE = reduced ? 1 : 0.09;      // lissage
  const FRICTION = 0.92;                // inertie après un glisser (plus proche de 1 = glisse plus longtemps)
  const ZOOM_OUT = reduced ? 0 : 0.0012;// recul de la toile selon la vitesse, 0 = off
  const DRIFT = reduced ? 0 : 0.25;     // dérive auto quand inactif (px/frame), 0 = off
  const IDLE_MS = 4000;

  let W = BASE_W, H = BASE_H, vw = 0, vh = 0;
  const target = { x: 0, y: 0 }, cur = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
  let zoom = 1, lastInput = performance.now();

  const items = [...stage.querySelectorAll('.it')].map(el => ({
    el,
    bx: +el.dataset.x, by: +el.dataset.y,
    r: +(el.dataset.r || 0), s: +(el.dataset.s || 1),
    id: el.dataset.id, w: 0, h: 0,
    fixe: 'fixe' in el.dataset,   // data-fixe : n'existe qu'une fois, ne se répète pas (la planche de la carte)
  }));
  // La carte sur sa planche de surf (planche.js) : un seul exemplaire, aussi long que le menu
  const planche = items.find(i => i.fixe && i.id === 'carte') || null;

  const mod = (n, m) => ((n % m) + m) % m;

  function measure() {
    vw = innerWidth; vh = innerHeight;
    // La tuile doit être plus grande que l'écran + la marge, sinon on verrait des trous.
    W = Math.max(BASE_W, vw + PAD + 200);
    H = Math.max(BASE_H, vh + PAD + 200);
    for (const it of items) { it.w = it.el.offsetWidth; it.h = it.el.offsetHeight; }
    // Obstacles des bécasseaux : boîte englobante de chaque élément (rotation comprise), dans le repère de la tuile
    obstacles.w = W; obstacles.h = H;
    obstacles.base = obstacles.rects = items.filter(it => it.s === 1 && it.w && !it.fixe).map(it => {
      const a = it.r * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
      return {
        cx: it.bx * W / BASE_W + it.w / 2, cy: it.by * H / BASE_H + it.h / 2,
        hw: (it.w * c + it.h * s) / 2, hh: (it.w * s + it.h * c) / 2,
      };
    });
  }

  // Position écran d'un élément pour une caméra donnée
  function place(it, cx, cy) {
    if (it.fixe) return { x: it.bx - cx * it.s, y: it.by - cy * it.s };
    const sx = W / BASE_W, sy = H / BASE_H;
    return {
      x: mod(it.bx * sx - cx * it.s + PAD, W) - PAD,
      y: mod(it.by * sy - cy * it.s + PAD, H) - PAD,
    };
  }

  // ---- Entrées ----
  const touch = () => { lastInput = performance.now(); };

  addEventListener('wheel', e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? vh : 1;
    let dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; }   // Maj + molette = horizontal
    target.x += dx; target.y += dy; vel.x = vel.y = 0; touch();
  }, { passive: false });

  let drag = null, moved = false;
  viewport.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now() };
    moved = false; vel.x = vel.y = 0; touch();
  });
  viewport.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.abs(dx) + Math.abs(dy) > 4) {
      // On ne capture le pointeur qu'une fois le glisser commencé : un simple appui reste un clic
      // sur l'élément touché (lien Réserver, porte, boutons…).
      moved = true; viewport.classList.add('dragging');
      try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
    }
    const now = performance.now(), dt = Math.max(1, now - drag.t);
    target.x -= dx; target.y -= dy;
    vel.x = -dx / dt * 16; vel.y = -dy / dt * 16;   // vitesse en px/frame pour l'inertie
    drag = { x: e.clientX, y: e.clientY, t: now }; touch();
  });
  const endDrag = () => { drag = null; viewport.classList.remove('dragging'); };
  viewport.addEventListener('pointerup', endDrag);
  viewport.addEventListener('pointercancel', endDrag);
  // Un glisser ne doit pas déclencher de clic sur un lien
  viewport.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);

  addEventListener('keydown', e => {
    const step = 120;
    const k = { ArrowDown: [0, step], ArrowUp: [0, -step], ArrowRight: [step, 0], ArrowLeft: [-step, 0] }[e.key];
    if (k) { e.preventDefault(); target.x += k[0]; target.y += k[1]; touch(); }
  });

  // Un bloc plus haut que l'écran (la planche) se cale par le haut au lieu d'être centré
  const offsetY = it => it.h > vh * .9 ? vh / 2 - Math.min(90, vh * .1) : it.h / 2;

  // ---- Menu : centrer l'occurrence la plus proche de l'élément visé ----
  document.querySelectorAll('[data-goto]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    const it = items.find(i => i.id === a.dataset.goto);
    if (!it) return;
    const p = place(it, target.x, target.y);
    target.x += (p.x + it.w / 2 - vw / 2) / it.s;
    target.y += (p.y + offsetY(it) - vh / 2) / it.s;
    vel.x = vel.y = 0; touch();
  }));

  // ---- Boucle ----
  function tick(now) {
    // La porte (porte.js) : la toile s'arrête pendant qu'on entre, qu'on est dans la salle ou qu'on en sort
    if (window.Porte && window.Porte.busy) { requestAnimationFrame(tick); return; }
    // ---- La planche : où elle est à l'écran, et est-ce qu'on est en train de la lire ----
    let pb = null, lecture = false;
    if (planche) {
      const q = place(planche, cur.x, cur.y);
      pb = { x: q.x, y: q.y, w: planche.w, h: planche.h };
      const ecart = pb.x + pb.w / 2 - vw / 2;
      lecture = pb.y < vh * .55 && pb.y + pb.h > vh * .45 && Math.abs(ecart) < Math.max(170, pb.w * .38);
      // On descend (ou remonte) le long de la planche : elle se recentre doucement, on ne dérive pas sur le côté.
      // Un geste franchement horizontal la quitte normalement.
      const my = Math.abs(target.y - cur.y), mx = Math.abs(target.x - cur.x);
      if (lecture && my > 1 && my > mx * 1.5) target.x += ecart * .06;
      // À l'arrêt (ou après un petit écart au doigt), elle revient au milieu de l'écran.
      // Pour la quitter, il suffit d'un geste franc vers la gauche ou la droite.
      else if (lecture && !drag && Math.abs(vel.x) < .5 && Math.abs(ecart) > .5 && Math.abs(ecart) < pb.w * .3) target.x += ecart * .05;
    }
    if (!drag) {
      target.x += vel.x; target.y += vel.y;
      vel.x *= FRICTION; vel.y *= FRICTION;
      if (Math.abs(vel.x) < .05) vel.x = 0;
      if (Math.abs(vel.y) < .05) vel.y = 0;
      if (DRIFT && !lecture && !(surfer && surfer.present) && now - lastInput > IDLE_MS)   // pas de dérive pendant qu'on lit la carte ou qu'on regarde le surfeur
        { target.x += DRIFT * .6; target.y += DRIFT; }
    }
    const px = cur.x, py = cur.y;
    cur.x += (target.x - cur.x) * EASE;
    cur.y += (target.y - cur.y) * EASE;
    const speed = Math.hypot(cur.x - px, cur.y - py);

    const z = 1 - Math.min(0.12, speed * ZOOM_OUT);
    zoom += (z - zoom) * 0.12;
    stage.style.transform = `scale(${zoom.toFixed(4)})`;

    for (const it of items) {
      const p = place(it, cur.x, cur.y);
      if (pb && it !== planche) {
        // les objets qui tomberaient sous la planche s'effacent (ils réapparaissent une fois la planche passée)
        const sous = p.x < pb.x + pb.w + 20 && p.x + it.w > pb.x - 20 && p.y < pb.y + pb.h + 20 && p.y + it.h > pb.y - 20;
        if (sous !== !!it.sous) { it.sous = sous; it.el.classList.toggle('sous-planche', sous); }
      }
      it.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${it.r}deg)`;
    }

    // Les bêtes contournent la planche : on leur donne la partie visible, dans le repère de la tuile
    if (obstacles.base) {
      obstacles.rects = obstacles.base;
      if (pb) {
        const x0 = Math.max(pb.x, -250), x1 = Math.min(pb.x + pb.w, vw + 250);
        const y0 = Math.max(pb.y, -250), y1 = Math.min(pb.y + pb.h, vh + 250);
        if (x1 > x0 && y1 > y0) obstacles.rects = obstacles.base.concat({
          cx: mod((x0 + x1) / 2 + cur.x, W), cy: mod((y0 + y1) / 2 + cur.y, H), hw: (x1 - x0) / 2, hh: (y1 - y0) / 2,
        });
      }
    }

    if (tide) tide.update(cur.x, cur.y, now);
    if (surfer) surfer.update(now);
    if (nuit) nuit.update(now);
    if (birds) birds.update(cur.x, cur.y, zoom, now);
    if (crabs) crabs.update(cur.x, cur.y, zoom, now);

    if (cxEl) {
      cxEl.textContent = String(Math.round(mod(cur.x, W))).padStart(4, '0');
      cyEl.textContent = String(Math.round(mod(cur.y, H))).padStart(4, '0');
    }
    requestAnimationFrame(tick);
  }

  (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
    measure();
    // Démarrer centré sur le premier bloc (la carte en arche)
    const logo = items.find(i => i.id === 'carte');
    if (logo) {
      const p = place(logo, 0, 0);
      target.x = cur.x = p.x + logo.w / 2 - vw / 2;
      target.y = cur.y = p.y + offsetY(logo) - vh / 2;
    }
    requestAnimationFrame(tick);
  });
  addEventListener('resize', measure);
  addEventListener('load', measure);
}
