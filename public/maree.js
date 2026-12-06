/* =========================================================
   LA GALERIE — la marée (module autonome, zéro dépendance)

   L'océan est toujours quelque part, dans une direction donnée :
   - par défaut à gauche (l'ouest, comme l'Atlantique à Montalivet) ;
   - sur téléphone, si la boussole est disponible et autorisée, dans la
     vraie direction de l'ouest par rapport à l'écran.
   La toile reste infinie : où qu'on soit, en avançant d'environ
   `distance` px vers l'océan on tombe sur l'eau. Les vagues montent et
   redescendent, la marée gagne petit à petit tant qu'on la regarde, et
   recouvre les blocs et photos. On ne peut pas entrer dans l'eau : au-delà
   d'une certaine couverture de l'écran, le rivage recule avec le visiteur.

   Branchement (voir main.js) :
     const tide = Maree.init({ host: viewport });
     tide.update(camX, camY, now);      // une fois par image
     tide.water();                      // { x, y, d } : demi-plan mouillé, pour les bécasseaux
   ========================================================= */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const DEFAULTS = {
    bearing: 270,     // cap de l'océan en degrés (270 = plein ouest)
    compass: true,    // utiliser la boussole du téléphone quand elle existe
    distance: 1400,   // px à parcourir vers l'océan avant de voir l'eau au bord de l'écran
    cover: 0.36,      // part maximale de l'écran que l'eau peut recouvrir
    rise: 9,          // vitesse de la marée montante quand l'eau est visible (px/s)
    swash: 85,        // amplitude du va-et-vient des vagues (px)
    period: 6.5,      // durée d'une vague (s)
    ink: null, paper: null, sand: null,   // par défaut --ink, --paper, --sand du site
  };

  function init(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const host = o.host || document.body;
    let ink, paper, sand, glint = 0;
    function readColors() {   // couleurs du site (elles changent entre le jour et la nuit)
      const css = getComputedStyle(host), v = n => css.getPropertyValue(n).trim();
      ink = o.ink || v('--sea-dot') || v('--ink') || '#16202e';
      paper = o.paper || v('--sea-foam') || v('--paper') || '#fbf7ef';
      sand = o.sand || v('--sand') || '#efe7d8';
      glint = parseFloat(v('--sea-glint')) || 0;   // reflets de lune sur l'eau, la nuit
    }
    readColors();

    const cv = document.createElement('canvas');
    cv.className = 'maree';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;';
    host.appendChild(cv);
    const g = cv.getContext('2d');

    let vw = 0, vh = 0, dpr = 1, patterns = [];
    function makePattern(r) {   // trame de points, comme une photo imprimée
      const s = 7, c = document.createElement('canvas');
      c.width = c.height = Math.round(s * 2 * dpr);
      const k = c.getContext('2d');
      k.scale(dpr, dpr); k.fillStyle = ink;
      for (const [x, y] of [[0, 0], [s * 2, 0], [0, s * 2], [s * 2, s * 2], [s, s]]) {
        k.beginPath(); k.arc(x, y, r, 0, TAU); k.fill();
      }
      const p = g.createPattern(c, 'repeat');
      if (p.setTransform) p.setTransform(new DOMMatrix().scale(1 / dpr));
      return p;
    }
    function resize() {
      vw = host.clientWidth || innerWidth; vh = host.clientHeight || innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
      patterns = [1.3, 2.5, 3.7, 4.9].map(makePattern);
      dirty = true;
    }

    // ---- Direction de l'océan ----
    // angle à l'écran, en radians, 0 = vers la droite, sens horaire (repère du canvas)
    const toScreen = heading => ((o.bearing - heading - 90) * Math.PI) / 180;
    let ang = toScreen(0), angTarget = ang, hasCompass = false;
    const sea = { x: Math.cos(ang), y: Math.sin(ang) };

    function onOrientation(e) {
      let h = null;
      if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;       // iOS
      else if (e.absolute && e.alpha != null) h = 360 - e.alpha;                        // Android
      if (h == null || isNaN(h)) return;
      h += (screen.orientation && screen.orientation.angle) || 0;                       // téléphone tourné
      hasCompass = true;
      angTarget = toScreen(h);
    }
    function listen() {
      addEventListener('deviceorientationabsolute', onOrientation);
      addEventListener('deviceorientation', onOrientation);
    }
    function askCompass() {   // iOS exige un geste de l'utilisateur avant de donner la boussole
      removeEventListener('pointerup', askCompass);
      try {
        DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') listen(); }).catch(() => {});
      } catch (err) { /* pas de boussole : l'océan reste à l'ouest de l'écran */ }
    }
    if (o.compass && 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches) {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') addEventListener('pointerup', askCompass);
      else listen();
    }

    // ---- État ----
    let cam = null, last = 0, clock = 0, dirty = true;
    let d = Infinity;        // distance du centre de l'écran à la ligne d'eau moyenne, le long de `sea`
    let wet = 0;             // jusqu'où la dernière vague a mouillé le sable (décalage par rapport à d)
    let shoreV = 0;          // défilement le long du rivage, pour que l'écume reste accrochée au sol
    let swashNow = 0;

    addEventListener('resize', resize);
    resize();

    const reach = () => Math.abs(sea.x) * vw / 2 + Math.abs(sea.y) * vh / 2;   // du centre au bord, vers l'océan

    // va-et-vient d'une vague : montée rapide, retrait lent ; chaque vague a sa force
    function swashAt(t) {
      const c = t / o.period, i = Math.floor(c), p = c - i;
      const force = 0.55 + 0.45 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1);
      const up = p < 0.32 ? 1 - Math.pow(1 - p / 0.32, 2.2) : 0.5 + 0.5 * Math.cos((p - 0.32) / 0.68 * Math.PI);
      return (0.45 - up * force) * o.swash;   // négatif = l'eau avance sur le sable
    }
    const ripple = (v, t, k) =>
      (13 * Math.sin(v * 0.011 + t * 0.5) + 8 * Math.sin(v * 0.023 - t * 0.8 + 1.3) + 4 * Math.sin(v * 0.051 + t * 1.3)) * k;

    function trace(L, fn) {   // polygone : de la courbe fn(v) jusqu'au large
      g.beginPath();
      g.moveTo(fn(-L), -L);
      for (let v = -L + 14; v <= L; v += 14) g.lineTo(fn(v), v);
      g.lineTo(3 * L, L); g.lineTo(3 * L, -L); g.closePath();
    }

    function draw() {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      const L = Math.hypot(vw, vh) / 2 + 30;
      if (d + wet - 40 > L) return false;   // l'eau est hors champ
      g.setTransform(dpr, 0, 0, dpr, dpr * vw / 2, dpr * vh / 2);
      g.rotate(ang);   // x = vers le large, y = le long du rivage
      const t = clock, s = d + swashNow;
      const shore = v => s + ripple(v + shoreV, t, 1);
      const foamW = 9 + 14 * clamp(-swashNow / o.swash + 0.5, 0, 1);

      // sable mouillé laissé par la vague précédente
      g.fillStyle = ink; g.globalAlpha = 0.09;
      trace(L, v => d + wet + ripple(v + shoreV, 0.35 * t, 0.7)); g.fill();
      g.globalAlpha = 1;

      // l'eau efface ce qu'elle recouvre
      g.fillStyle = sand; trace(L, shore); g.fill();
      // écume
      g.fillStyle = paper; trace(L, shore); g.fill();
      // puis des trames de plus en plus denses vers le large
      const lace = v => 3 * Math.sin((v + shoreV) * 0.09 + t * 2);
      g.fillStyle = sand; trace(L, v => shore(v) + foamW + lace(v)); g.fill();
      [0, 60, 150, 270].forEach((off, k) => {
        g.fillStyle = patterns[k];
        trace(L, k === 0
          ? v => shore(v) + foamW + lace(v)
          : v => s + ripple(v + shoreV, t, 0.7) + foamW + off + 12 * Math.sin((v + shoreV) * 0.007 + t * 0.55 + k * 2));
        g.fill();
      });

      // bulles d'écume sur le bord, et un filet d'encre pour l'effet découpé
      g.fillStyle = paper;
      g.beginPath();
      const v0 = Math.ceil((-L + shoreV) / 11) * 11 - shoreV;
      for (let v = v0; v <= L; v += 11) {
        const id = Math.round((v + shoreV) / 11), h = Math.abs(Math.sin(id * 78.233) * 43758.5453) % 1;
        const r = 2 + h * 4.5, x = shore(v) + foamW + (h - 0.5) * 9 + 3 * Math.sin(t * 1.7 + id);
        g.moveTo(x + r, v); g.arc(x, v, r, 0, TAU);
      }
      g.fill();
      g.strokeStyle = ink; g.lineWidth = 1.1; g.globalAlpha = 0.55;
      g.beginPath(); g.moveTo(shore(-L), -L);
      for (let v = -L + 14; v <= L; v += 14) g.lineTo(shore(v), v);
      g.stroke();

      // crêtes qui avancent vers la plage
      g.strokeStyle = paper; g.lineWidth = 2; g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const ph = ((k / 3 - t / (o.period * 1.6)) % 1 + 1) % 1;
        g.globalAlpha = Math.sin(ph * Math.PI) * 0.8;
        g.setLineDash([60 + k * 25, 26 + k * 9]); g.lineDashOffset = k * 70 + shoreV;
        g.beginPath();
        const base = s + foamW + 70 + ph * 330;
        g.moveTo(base + ripple(-L + shoreV, t * 0.6 + k, 0.9), -L);
        for (let v = -L + 14; v <= L; v += 14) g.lineTo(base + ripple(v + shoreV, t * 0.6 + k, 0.9), v);
        g.stroke();
      }
      g.setLineDash([]);

      // la nuit : reflets qui scintillent au large
      if (glint > 0) {
        g.lineWidth = 1.6;
        g.beginPath();
        for (let i = 0; i < 70; i++) {
          const h1 = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, h2 = Math.abs(Math.sin(i * 78.233) * 43758.5453) % 1;
          const tw = Math.sin(t * (0.7 + h1 * 1.6) + i * 2.4);
          if (tw < 0.25) continue;
          const u = s + foamW + 50 + h2 * h2 * 520 + ripple(i * 40, t * 0.5, 0.4);
          const v = (((h1 * 2 - 1) * L * 1.2 - shoreV * 0.999) % (2 * L) + 3 * L) % (2 * L) - L;
          const len = (5 + h2 * 13) * tw;
          g.moveTo(u, v - len); g.lineTo(u, v + len);
        }
        g.globalAlpha = 0.8 * glint; g.stroke();
      }
      g.globalAlpha = 1;
      return true;
    }

    // ---- Boucle : à appeler une fois par image avec la caméra du site ----
    function update(camX, camY, now) {
      if (now == null) now = performance.now();
      if (!cam) { cam = { x: camX, y: camY }; last = now; d = reach() + o.distance; return; }
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now; clock += dt;
      const mx = camX - cam.x, my = camY - cam.y;
      cam.x = camX; cam.y = camY;

      // la boussole fait tourner l'océan en douceur
      const da = ((angTarget - ang + Math.PI) % TAU + TAU) % TAU - Math.PI;
      if (Math.abs(da) > 0.001) { ang += da * Math.min(1, dt * 2.5); sea.x = Math.cos(ang); sea.y = Math.sin(ang); }

      const R = reach();
      d -= mx * sea.x + my * sea.y;               // avancer vers l'océan rapproche le rivage
      shoreV += -mx * sea.y + my * sea.x;
      if (d < R + o.swash) d -= o.rise * dt;      // visible : la marée monte petit à petit
      d = clamp(d, R * (1 - 2 * o.cover), R + o.distance);

      swashNow = swashAt(clock);
      wet = Math.min(wet + 16 * dt, swashNow);    // le sable sèche lentement entre deux vagues

      if (d + wet - 40 < Math.hypot(vw, vh) / 2 + 30 || dirty) dirty = draw();
    }

    return {
      update,
      restyle() { readColors(); patterns = [1.3, 2.5, 3.7, 4.9].map(makePattern); dirty = true; },
      /** Demi-plan mouillé, en pixels écran : un point p est dans l'eau si (p - centre)·(x, y) > d. */
      water() { return { x: sea.x, y: sea.y, d: d - 0.55 * o.swash - 26 }; },
      /** Pour le surfeur (surfeur.js) : repère du rivage. (x, y) = direction du large, ang = son angle,
          d = ligne d'eau moyenne et s = bord de la vague (distances depuis le centre de l'écran),
          v = défilement le long du rivage, reach = du centre au bord de l'écran vers le large, (cx, cy) = la caméra. */
      get shore() { return cam ? { x: sea.x, y: sea.y, ang, d, s: d + swashNow, v: shoreV, reach: reach(), cx: cam.x, cy: cam.y } : null; },
      get compass() { return hasCompass; },
      /** Cap du téléphone en degrés (0 = le haut de l'écran pointe au nord), lissé. 0 sans boussole. */
      get heading() { return o.bearing - 90 - ang * 180 / Math.PI; },
      /** Pour les tests : force le cap du téléphone (degrés) ou la distance au rivage. */
      debug(v) {
        if (v && v.heading != null) { angTarget = toScreen(v.heading); }   // simule la boussole
        if (v && v.d != null) d = v.d;
        return { d, reach: reach(), sea: { x: sea.x, y: sea.y } };
      },
      destroy() {
        removeEventListener('resize', resize); removeEventListener('pointerup', askCompass);
        removeEventListener('deviceorientationabsolute', onOrientation);
        removeEventListener('deviceorientation', onOrientation);
        cv.remove();
      },
    };
  }

  window.Maree = { init };
})();
