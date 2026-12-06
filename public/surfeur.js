/* =========================================================
   LA GALERIE — le petit surfeur (module autonome, zéro dépendance)

   Un bonhomme en bâtons fait la sieste sur sa serviette, juste au-dessus
   de la ligne d'eau. Quand le visiteur continue d'avancer vers l'océan,
   il se lève, attrape sa planche, court, la lance sur l'eau façon
   skimboard, saute dessus et surfe le long du rivage.
   Pendant qu'il surfe, c'est un mini-jeu d'équilibre :
   - sur téléphone, on penche l'appareil à gauche / à droite ;
   - au clavier, flèches gauche / droite ;
   - sans capteur, on pose le doigt à gauche ou à droite du bonhomme.
   S'il penche trop, plouf : il ressort, retourne à sa serviette et
   recommence un peu plus tard. Le meilleur temps est gardé sur l'appareil.

   Branchement (voir main.js) :
     const surfer = Surfeur.init({ host: viewport, shore: () => tide.shore });
     surfer.update(now);      // une fois par image, après tide.update()
   ========================================================= */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  const DEFAULTS = {
    shore: null,        // () => tide.shore (maree.js)
    libre: null,        // (x, y, rayon) => true si ce coin de l'écran n'est sur aucun bloc ni photo
    seuil: 0.5,         // il part quand la ligne d'eau est à moins de seuil × (centre → bord de l'écran)
    serviette: 135,     // distance de la serviette à la ligne d'eau moyenne (px)
    repos: 5,           // secondes de sieste entre deux sessions
    difficulte: 1,      // 0.6 = tranquille, 1.5 = sportif
    penche: 18,         // degrés d'inclinaison du téléphone pour l'effort maximum
    planche: '#2f918d', // couleur de la planche (le bleu-vert de la planche du menu)
    rayures: '#d8492c', // rayures de la serviette
    cle: 'lg-surf-record',
  };

  function init(options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const host = o.host || document.body;

    const cv = document.createElement('canvas');
    cv.className = 'surfeur';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;';
    host.appendChild(cv);
    const g = cv.getContext('2d');

    let vw = 0, vh = 0, dpr = 1;
    function resize() {
      vw = host.clientWidth || innerWidth; vh = host.clientHeight || innerHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
    }
    addEventListener('resize', resize);
    resize();

    let ink, paper, line, dark;
    function readColors() {
      const css = getComputedStyle(host), v = n => css.getPropertyValue(n).trim();
      ink = v('--fx-mark') || v('--ink') || '#16202e';      // le trait du bonhomme (clair la nuit)
      line = v('--fx-line') || v('--ink') || '#16202e';     // contours des objets
      paper = v('--sea-foam') || v('--paper') || '#fbf7ef';
      dark = line === ink ? ink : '#0b1426';               // encre toujours foncée (ombres, texte, bonhomme sur la serviette)
    }
    readColors();

    // ---- Commandes d'équilibre ----
    let gamma = null, neutre = 0, hasTilt = false, touche = 0, doigt = null, forced = null, auto = false;
    function onTilt(e) {
      if (e.gamma == null || e.beta == null) return;
      const a = (screen.orientation && screen.orientation.angle) || 0;
      gamma = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma;   // penché vers la droite de l'écran = positif
      hasTilt = true;
    }
    // (sur iPhone, c'est maree.js qui demande l'autorisation des capteurs au premier toucher)
    addEventListener('deviceorientation', onTilt);
    function onKey(e) {
      const k = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!k || st !== 'ride' || !aLEcran(40)) return;   // hors champ, les flèches font défiler la toile comme d'habitude
      e.preventDefault(); e.stopImmediatePropagation();     // pendant le surf, ces flèches ne font pas défiler la toile
      touche = e.type === 'keydown' ? k : (touche === k ? 0 : touche);
    }
    addEventListener('keydown', onKey, true);
    addEventListener('keyup', onKey, true);
    const onDown = e => { doigt = { x: e.clientX, y: e.clientY }; };
    const onMove = e => { if (doigt) doigt = { x: e.clientX, y: e.clientY }; };
    const onUp = () => { doigt = null; };
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);

    function commande() {
      if (forced != null) return forced;
      if (auto) return clamp(-(theta * 3.5 + omega * 1.3), -1, 1);
      let c = touche;
      if (hasTilt && gamma != null) c += clamp((gamma - neutre) / o.penche, -1, 1);
      else if (doigt && !touche) { const dx = doigt.x - ecran(man.du, man.dv).x; if (Math.abs(dx) > 14) c += Math.sign(dx); }
      return clamp(c, -1, 1);
    }

    // ---- État ----
    // Repère du rivage : du = distance à la ligne d'eau moyenne (positif = vers le large),
    // dv = le long du rivage, à partir de la serviette.
    // La serviette est plantée dans le sable (repère du sol, A) : elle ne glisse ni avec la marée ni avec la boussole.
    // TU et G sont recalculés à chaque image : sa distance à la ligne d'eau, et sa place le long du rivage.
    const BV = 30;                               // la planche est posée à côté de la serviette
    let TU = -o.serviette, A = null, towelHeld = false, plouf = false, idle = null, idleT = 4;
    let st = 'lie', t = 0, last = 0, clock = 0;
    let G = null;                                // où est la serviette le long du rivage (repère du sol)
    let sh = null, face = 1, present = false;
    const man = { du: TU, dv: 0 };
    const board = { du: TU, dv: BV, vu: 0, rot: 0, held: false };
    let theta = 0, omega = 0, rideT = 0, ph1 = 0, ph2 = 0, dv0 = 0, du0 = 0, jump = null, lastScore = 0, fallDir = 1;
    let record = 0, newRecord = false, rides = 0;
    try { record = parseFloat(localStorage.getItem(o.cle)) || 0; } catch (_) {}
    const parts = [], trail = [], rings = [], prints = [], stars = [];
    let pas = 0, vRide = { u: 0, v: 1 };

    const set = s => { st = s; t = 0; };
    const aLEcran = marge => { if (!sh || !A) return false; const m = ecran(man.du, man.dv); return m.x > -marge && m.x < vw + marge && m.y > -marge && m.y < vh + marge; };
    const halfShore = () => (Math.abs(sh.x) * vh + Math.abs(sh.y) * vw) / 2;   // demi-longueur de rivage visible
    function ecran(du, dv) {
      const u = sh.d + du, v = G - sh.v + dv;
      return { x: vw / 2 + u * sh.x - v * sh.y, y: vh / 2 + u * sh.y + v * sh.x };
    }
    // (TU, G) de la serviette d'après sa place dans le sable et la caméra
    function repere() {
      const px = A.x - sh.cx, py = A.y - sh.cy;
      TU = px * sh.x + py * sh.y - sh.d; G = -px * sh.y + py * sh.x + sh.v;
    }
    // Pose la serviette à `du` de la ligne d'eau et `v` le long du rivage (depuis le centre de l'écran),
    // en se décalant le long de la plage s'il y a un bloc ou une photo à cet endroit.
    function poser(du, v) {
      const at = w => { const u = sh.d + du; return { x: u * sh.x - w * sh.y, y: u * sh.y + w * sh.x }; };
      const occupe = w => { const q = at(w + BV / 2); return o.libre ? !o.libre(vw / 2 + q.x, vh / 2 + q.y, 62) : false; };
      let k = 0;
      if (occupe(v)) for (let i = 1; i < 14 && !k; i++) k = !occupe(v + i * 50) ? i : !occupe(v - i * 50) ? -i : 0;
      const q = at(v + k * 50);
      A = { x: sh.cx + q.x, y: sh.cy + q.y };
    }
    function spray(du, dv, n, force) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, s = (20 + Math.random() * 60) * force;
        parts.push({ du, dv, vu: Math.cos(a) * s, vv: Math.sin(a) * s, z: 0, vz: (60 + Math.random() * 110) * force, r: 1.5 + Math.random() * 2.5, life: 1 });
      }
    }

    const ring = (du, dv, max, life) => rings.push({ du, dv, max, life: 1, k: 1 / (life || 0.8) });
    // gerbe dirigée : part vers (au, av) dans le repère du rivage
    function jet(du, dv, au, av, n, force) {
      for (let i = 0; i < n; i++) {
        const e = (Math.random() - 0.5) * 0.9, c = Math.cos(e), sn = Math.sin(e), s = (50 + Math.random() * 90) * force;
        parts.push({ du, dv, vu: (au * c - av * sn) * s, vv: (au * sn + av * c) * s, z: 2, vz: (50 + Math.random() * 120) * force, r: 1.3 + Math.random() * 2.6, life: 1 });
      }
    }
    function footprint(dt, rate) {   // traces de pas dans le sable, qui s'effacent
      pas += dt * rate;
      if (pas < 1) return;
      pas = 0; prints.push({ du: man.du, dv: man.dv + (prints.length % 2 ? 3.5 : -3.5), life: 1 });
    }

    function step(dt) {
      t += dt;
      const eau = sh.s - sh.d;                   // où est le bord de la vague par rapport à la ligne moyenne
      if (Math.abs(sh.x) > 0.25 && st !== 'ride' && st !== 'back') face = Math.sign(sh.x);

      if (st === 'lie' || st === 'rest') {
        man.du = TU; man.dv = 0; board.du = TU; board.dv = BV; board.held = false; board.rot = 0; towelHeld = false;
        // petites animations de sieste : il s'assoit pour regarder l'océan, s'étire, bat des pieds
        if (idle) { idle.t += dt; if (idle.t > idle.dur) { idle = null; idleT = 4 + Math.random() * 5; } }
        else if ((idleT -= dt) < 0) { const k = Math.floor(Math.random() * 3); idle = { type: ['sit', 'stretch', 'kick'][k], t: 0, dur: [3.2, 2.2, 2.4][k] }; }
        // la vague arrive sur sa serviette : il déménage plus haut. L'eau est partie trop loin : il se rapproche.
        const pret = sh.d < sh.reach * o.seuil;
        if ((TU > -96 || (TU < -300 && pret)) && t > 0.4) { idle = null; set('wake'); }
        else if (st === 'rest') { if (t > o.repos) set('lie'); }
        else if (pret) { idle = null; set('up'); }
      } else if (st === 'wake') {
        // il sursaute, ramasse serviette et planche, et remonte s'installer plus haut sur la plage
        if (TU > -96 && Math.random() < dt * 8) spray(TU + 30, (Math.random() - 0.5) * 30, 1, 0.4);
        if (t > 0.6) {
          const du = man.du, dv = man.dv, g0 = G;
          poser(TU > -96 ? -o.serviette - 60 : -o.serviette, G - sh.v); repere();
          man.du = du; man.dv = dv + g0 - G; towelHeld = board.held = true; plouf = false; set('back');
        }
      } else if (st === 'up') {
        if (t > 0.6) set('grab');
      } else if (st === 'grab') {
        man.dv = lerp(0, BV - 9, smooth(t / 0.35));
        if (t > 0.35) { board.held = true; set('run'); }
      } else if (st === 'run') {
        man.du += Math.min(250, 110 + t * 420) * dt;
        man.dv = lerp(man.dv, 12, dt * 3);
        if (man.du < eau - 6) footprint(dt, 7); else if (Math.random() < dt * 25) spray(man.du, man.dv, 1, 0.5);
        if (man.du > eau - 16) {                 // au bord de l'eau : il lance la planche devant lui
          board.held = false; board.du = man.du + 18; board.dv = man.dv; board.vu = 400; ring(board.du, board.dv, 16, 0.5); set('throw');
        }
      } else if (st === 'throw') {
        man.du += 250 * dt;
        if (Math.random() < dt * 30) spray(man.du, man.dv, 1, 0.5);
        if (Math.random() < dt * 14) ring(board.du - 14, board.dv, 12, 0.45);   // la planche ricoche
        if (t > 0.26) { jump = { du: man.du, dv: man.dv }; set('jump'); }
      } else if (st === 'jump') {
        const k = smooth(t / 0.36);
        man.du = lerp(jump.du, board.du, k); man.dv = lerp(jump.dv, board.dv, k);
        if (t > 0.36) {
          spray(board.du, board.dv, 16, 0.9); ring(board.du, board.dv, 34, 0.7);
          theta = 0; omega = 0; rideT = 0; rides++; newRecord = false;
          ph1 = Math.random() * TAU; ph2 = Math.random() * TAU;
          dv0 = board.dv; du0 = board.du; neutre = gamma || 0; touche = 0; trail.length = 0;
          set('ride');
        }
      } else if (st === 'ride') {
        rideT += dt;
        // il file le long du rivage en dessinant de grandes courbes
        const A = Math.min(halfShore() * 0.42, 260), k = smooth(rideT / 1.4);
        const du = lerp(du0, 62 + 26 * Math.sin(rideT * 0.9), k);
        const dv = dv0 + A * Math.sin(rideT * TAU / 11) * k;
        const a = ecran(man.du, man.dv), b = ecran(du, dv);
        if (Math.abs(b.x - a.x) > 0.4) face = Math.sign(b.x - a.x);
        board.rot = Math.atan2(b.y - a.y, b.x - a.x);
        { const eu = (du - man.du) / dt, ev = (dv - man.dv) / dt, n = Math.hypot(eu, ev) || 1; vRide = { u: eu / n, v: ev / n, s: n }; }
        man.du = board.du = du; man.dv = board.dv = dv;
        // équilibre : un pendule à l'envers, bousculé par les vagues, rattrapé par le joueur
        const D = o.difficulte;
        const kick = Math.min(1, rideT / 2.5) * (0.45 + 0.08 * rideT) * D * (Math.sin(rideT * 1.7 + ph1) + 0.7 * Math.sin(rideT * 3.1 + ph2));
        const acc = Math.min(13, 2.2 + 0.25 * rideT) * D * theta + kick + 9 * commande() - 1.3 * omega;
        omega += acc * dt; theta += omega * dt;
        // gerbe derrière la planche, plus forte quand il rattrape son équilibre de justesse
        const effort = 0.5 + Math.min(1.2, Math.abs(omega) * 0.6 + Math.abs(theta));
        if (Math.random() < dt * 70) jet(du - vRide.u * 14, dv - vRide.v * 14, -vRide.u, -vRide.v, 1, 0.55 * effort);
        if (Math.abs(theta) > 0.6 && Math.random() < dt * 30) jet(du, dv, vRide.v * Math.sign(theta), -vRide.u * Math.sign(theta), 1, 0.8);
        trail.push({ du, dv, nu: -vRide.v, nv: vRide.u, life: 1 });
        if (Math.abs(theta) >= 1) {
          lastScore = rideT; fallDir = Math.sign(theta) || 1;
          if (rideT > record) { record = rideT; newRecord = rides > 1 || rideT > 3; try { localStorage.setItem(o.cle, record.toFixed(1)); } catch (_) {} }
          board.vu = 60; if (newRecord) for (let i = 0; i < 14; i++) stars.push({ a: i / 14 * TAU, life: 1 }); set('fall');
        }
      } else if (st === 'fall') {
        if (t - dt < 0.3 && t >= 0.3) { spray(man.du, man.dv, 46, 1.5); ring(man.du, man.dv, 30, 0.6); ring(man.du, man.dv, 58, 1); ring(man.du, man.dv, 90, 1.5); }
        if (t > 0.9 && Math.random() < dt * 2.2) ring(man.du, man.dv, 20, 0.8);
        board.du += board.vu * dt; board.vu *= Math.pow(0.1, dt); board.rot += 5 * dt * Math.max(0, 1 - t);
        if (t > 1.5) { board.held = true; plouf = true; set('back'); }
      } else if (st === 'back') {
        // il ressort de l'eau, la planche sous le bras, et remonte jusqu'à sa serviette
        const tu = TU, tv = BV - 9, du = tu - man.du, dv = tv - man.dv, dist = Math.hypot(du, dv);
        const pas = (man.du > eau ? 85 : 150) * dt;
        if (dist <= pas) { man.du = tu; man.dv = tv; board.held = towelHeld = false; board.du = TU; board.dv = BV; board.rot = 0; set(plouf ? 'shake' : 'down'); if (!plouf && TU > -96) { set('wake'); t = 0.13; } }
        else {
          man.du += du / dist * pas; man.dv += dv / dist * pas;
          const sx = (du * sh.x - dv * sh.y);
          if (Math.abs(sx) > dist * 0.25) face = Math.sign(sx);
          if (man.du > eau && Math.random() < dt * 14) spray(man.du, man.dv, 1, 0.35);
          if (man.du > eau && Math.random() < dt * 3) ring(man.du, man.dv, 16, 0.7);
          if (man.du < eau - 6) footprint(dt, 4.5);
        }
      } else if (st === 'shake') {
        // il s'ébroue avant de se recoucher
        man.du = TU; man.dv = BV - 9; board.du = TU;
        if (t < 0.7 && Math.random() < dt * 40) parts.push({ du: man.du, dv: man.dv, vu: (Math.random() - 0.5) * 120, vv: (Math.random() - 0.5) * 120, z: 22 + Math.random() * 14, vz: 40 + Math.random() * 60, r: 1 + Math.random() * 1.5, life: 0.8 });
        if (t > 0.95) { set('down'); if (TU > -96) { set('wake'); t = 0.13; } }   // la mer a monté pendant sa session : il déménage tout de suite
      } else if (st === 'down') {
        man.du = TU; board.du = TU;
        man.dv = lerp(BV - 9, 0, smooth(t / 0.4));
        if (t > 0.9) { idle = null; idleT = 3 + Math.random() * 3; set('rest'); }
      }
      if (st === 'throw' || st === 'jump') { board.du += board.vu * dt; board.vu *= Math.pow(0.02, dt); }

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.du += p.vu * dt; p.dv += p.vv * dt; p.z += p.vz * dt; p.vz -= 420 * dt; p.life -= dt * 1.6;
        if (p.life <= 0 || p.z < 0) parts.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) { rings[i].life -= dt * rings[i].k; if (rings[i].life <= 0) rings.splice(i, 1); }
      for (let i = prints.length - 1; i >= 0; i--) { prints[i].life -= dt / 7; if (prints[i].life <= 0 || prints[i].du > eau) prints.splice(i, 1); }
      for (let i = stars.length - 1; i >= 0; i--) { stars[i].life -= dt * 0.9; if (stars[i].life <= 0) stars.splice(i, 1); }
      for (let i = trail.length - 1; i >= 0; i--) { trail[i].life -= dt * 0.9; if (trail[i].life <= 0) trail.splice(i, 1); }
    }

    // ---- Dessin ----
    function shadow(x, y, rx, a) {   // ombre posée au sol
      g.fillStyle = dark; g.globalAlpha = a == null ? 0.16 : a;
      g.beginPath(); g.ellipse(x, y, rx, rx * 0.32, 0, 0, TAU); g.fill(); g.globalAlpha = 1;
    }
    function drawBoard(x, y, rot, k) {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(k || 1, k || 1);
      g.beginPath(); g.ellipse(0, 0, 21, 6.5, 0, 0, TAU);
      g.fillStyle = o.planche; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = line; g.stroke();
      g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.lineWidth = 1; g.strokeStyle = paper; g.globalAlpha = 0.7; g.stroke();
      g.restore();
    }
    function seg() { g.beginPath(); g.moveTo(arguments[0], arguments[1]); for (let i = 2; i < arguments.length; i += 2) g.lineTo(arguments[i], arguments[i + 1]); g.stroke(); }

    // Bonhomme debout, vu de côté. p = { lean, run (phase), crouch 0..1, arms: 'run' | 'carry' | 'balance' | 'up', wide }
    function drawMan(x, y, p) {
      g.save(); g.translate(x, y); g.rotate(p.lean || 0); g.scale(face, 1);
      const c = p.crouch || 0, hipY = -19 + c * 7, shY = hipY - 15 + c * 3, hx = c * 2;
      g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round';
      // jambes
      if (p.run != null) {
        for (const s of [0, Math.PI]) {
          const a = Math.sin(p.run + s) * 0.85, lift = Math.max(0, Math.cos(p.run + s)) * 0.7;
          const kx = Math.sin(a + 0.35) * 9.5, ky = hipY + Math.cos(a + 0.35) * 9.5;
          seg(0, hipY, kx, ky, kx + Math.sin(a - 0.5 - lift) * 9.5, ky + Math.cos(a - 0.5 - lift) * 9.5);
        }
      } else {
        const w = p.wide ? 9 : 3.5;
        seg(hx, hipY, -w * 0.4 - 2 + c * 5, hipY / 2 + 1, -w, 0);
        seg(hx, hipY, w * 0.4 + 2 + c * 5, hipY / 2 + 1, w, 0);
      }
      // tronc et tête
      seg(hx, hipY, hx + 2, shY);
      g.beginPath(); g.arc(hx + 3, shY - 8.5, 5.6, 0, TAU); g.fill();
      // bras
      const sx = hx + 2, sy = shY + 2;
      if (p.arms === 'balance') {
        const w = Math.sin(clock * 9) * 0.12, l = (p.lean || 0) * face;
        for (const s of [-1, 1]) { const a = -0.35 + w * s - s * l * 1.1; seg(sx, sy, sx + s * Math.cos(a) * 8, sy + Math.sin(a) * 8 + 2, sx + s * Math.cos(a) * 15, sy + Math.sin(a * 1.6) * 15); }
      } else if (p.arms === 'up') {
        seg(sx, sy, sx - 8, sy - 10); seg(sx, sy, sx + 9, sy - 9);
      } else if (p.arms === 'carry') {
        seg(sx, sy, sx + 3, sy + 8, sx + 1, sy + 13);
        const a = p.run != null ? Math.sin(p.run) * 0.8 : 0.2;
        seg(sx, sy, sx - Math.sin(a) * 7, sy + 8, sx - Math.sin(a) * 12 + 2, sy + 13);
      } else {
        const a = p.run != null ? Math.sin(p.run) * 0.9 : 0.15;
        seg(sx, sy, sx + Math.sin(a) * 7, sy + 8, sx + Math.sin(a) * 11 + 3, sy + 12);
        seg(sx, sy, sx - Math.sin(a) * 7, sy + 8, sx - Math.sin(a) * 11 + 3, sy + 12);
      }
      g.restore();
      if (p.arms === 'carry') drawBoard(x + face * 2, y - 19 + (p.crouch || 0) * 7, face * -0.22, 0.95);
    }

    // Serviette et bonhomme allongé : vus du dessus, dans l'axe du rivage
    function drawTowel(lying) {
      if (towelHeld) return;
      const c = ecran(TU, 0);
      g.save(); g.translate(c.x, c.y); g.rotate(sh.ang);
      g.fillStyle = paper; g.strokeStyle = line; g.lineWidth = 1.4;
      g.beginPath(); g.rect(-33, -17, 66, 34); g.fill();
      g.fillStyle = o.rayures;
      for (let i = 0; i < 5; i++) g.fillRect(-33 + 5 + i * 13, -17, 6, 34);
      g.strokeRect(-33, -17, 66, 34);
      for (let i = 0; i < 9; i++) { seg(-33, -15 + i * 3.75, -37, -15 + i * 3.75); seg(33, -15 + i * 3.75, 37, -15 + i * 3.75); }   // franges
      if (lying) {
        const b = Math.sin(clock * 1.6) * 0.5;   // il respire
        g.strokeStyle = g.fillStyle = dark; g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round';
        const it = idle && idle.type, w = idle ? Math.sin(idle.t * 9) : 0, e = idle ? Math.sin(Math.min(1, idle.t / 0.4) * Math.PI / 2) * Math.min(1, (idle.dur - idle.t) / 0.4) : 0;
        seg(-15, 0, 6, 0);                                               // tronc
        if (it === 'kick') { seg(6, 0, 17, -4, 28 - 5 * e * (1 + w), -3.5 - 3 * e * w); seg(6, 0, 17, 4, 28 - 5 * e * (1 - w), 3.5 - 3 * e * w); }   // il bat des pieds
        else { seg(6, 0, 17, -4, 28, -3.5); seg(6, 0, 17, 4, 28, 3.5); }                                            // jambes vers l'océan
        if (it === 'stretch') { seg(-14, 0, -19 - 6 * e, -8 - b, -27 - 9 * e, -4 - 7 * e + w); seg(-14, 0, -19 - 6 * e, 8 + b, -27 - 9 * e, 4 + 7 * e - w); }   // il s'étire
        else { seg(-14, 0, -19, -8 - b, -27, -4); seg(-14, 0, -19, 8 + b, -27, 4); }                                   // mains sous la tête
        g.beginPath(); g.arc(-22.5, 0, 5.6, 0, TAU); g.fill();
      }
      g.restore();
    }

    function label(txt, x, y, size, font) {
      g.font = `${size}px ${font || 'Anton, Impact, sans-serif'}`;
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.lineWidth = 4; g.strokeStyle = paper; g.lineJoin = 'round'; g.strokeText(txt, x, y);
      g.fillStyle = dark; g.fillText(txt, x, y);
    }
    const fmt = s => s.toFixed(1).replace('.', ',') + ' s';
    const MONO = '"JetBrains Mono", ui-monospace, monospace';

    function draw() {
      const eau = sh.s - sh.d;
      const assis = (st === 'lie' || st === 'rest') && idle && idle.type === 'sit';
      const lying = !assis && (st === 'lie' || st === 'rest' || (st === 'up' && t < 0.25) || (st === 'down' && t > 0.65) || (st === 'wake' && t < 0.12));
      drawTowel(lying);

      // traces de pas dans le sable
      g.fillStyle = dark;
      for (const f of prints) {
        const q = ecran(f.du, f.dv);
        g.globalAlpha = 0.16 * Math.min(1, f.life * 3);
        g.beginPath(); g.ellipse(q.x, q.y, 3.6, 2, sh.ang, 0, TAU); g.fill();
      }
      // ronds dans l'eau
      g.strokeStyle = paper;
      for (const r of rings) {
        const q = ecran(r.du, r.dv), k = 1 - r.life;
        g.globalAlpha = r.life * 0.9; g.lineWidth = 1 + r.life * 2.5;
        g.beginPath(); g.ellipse(q.x, q.y, 4 + r.max * k, (4 + r.max * k) * 0.55, 0, 0, TAU); g.stroke();
      }
      // sillage : deux traits d'écume qui s'ouvrent en V derrière la planche
      g.lineCap = 'round'; g.strokeStyle = paper;
      for (const side of [-1, 1]) for (let i = 1; i < trail.length; i++) {
        const o1 = trail[i - 1], o2 = trail[i], w1 = (1 - o1.life) * 16 * side, w2 = (1 - o2.life) * 16 * side;
        const a = ecran(o1.du + o1.nu * w1, o1.dv + o1.nv * w1), b = ecran(o2.du + o2.nu * w2, o2.dv + o2.nv * w2);
        g.globalAlpha = o2.life * o2.life * 0.9; g.lineWidth = 1.2 + o2.life * 2.6;
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
      g.globalAlpha = 1;

      const m = ecran(man.du, man.dv);
      if (!board.held && st !== 'ride') {
        const b = ecran(board.du, board.dv);
        const rot = st === 'fall' ? board.rot : (st === 'throw' || st === 'jump') ? Math.atan2(sh.y, sh.x) : sh.ang + 0.1;
        drawBoard(b.x, b.y - (st === 'fall' ? Math.sin(Math.min(1, t / 0.6) * Math.PI) * 26 : 0), rot);
      }

      const auSol = assis || st === 'wake' || st === 'shake' || st === 'grab' || st === 'run' || st === 'throw' || st === 'down' || (st === 'up' && t >= 0.25) || (st === 'back' && man.du < eau);
      if (auSol) shadow(m.x, m.y + 1, 11);
      if (st === 'jump') shadow(m.x, m.y + 1, 11 - Math.sin(clamp(t / 0.36, 0, 1) * Math.PI) * 5, 0.12);
      if (assis) {   // assis sur sa serviette, la main en visière, il regarde l'océan
        const k = Math.min(1, idle.t / 0.35) * Math.min(1, (idle.dur - idle.t) / 0.35);
        drawMan(m.x, m.y + 3, { crouch: 1.5 - 0.2 * k, lean: face * 0.12 * Math.sin(idle.t * 1.5), arms: k > 0.6 ? 'up' : 'run' });
      } else if (st === 'wake' && t >= 0.12) {
        drawMan(m.x, m.y - Math.abs(Math.sin(t * 16)) * 5 * (1 - t / 0.6), { crouch: 0.3, arms: 'up' });
        label('!', m.x, m.y - 50, 24);
      } else if (st === 'shake') drawMan(m.x + Math.sin(t * 60) * 1.6 * (t < 0.7), m.y, { lean: Math.sin(t * 38) * 0.14 * (t < 0.7), crouch: 0.15, arms: t < 0.7 ? 'balance' : 'run' });
      else if (st === 'up' && t >= 0.25) drawMan(m.x, m.y, { crouch: 1 - smooth((t - 0.25) / 0.35), arms: 'run' });
      else if (st === 'grab') drawMan(m.x, m.y, { crouch: Math.sin(smooth(t / 0.35) * Math.PI) * 0.4 + (t > 0.25 ? 0.5 : 0), arms: 'run' });
      else if (st === 'run') drawMan(m.x, m.y, { run: t * 17, lean: face * 0.18, arms: 'carry' });
      else if (st === 'throw') drawMan(m.x, m.y, { run: t * 19, lean: face * 0.25, arms: 'up' });
      else if (st === 'jump') drawMan(m.x, m.y - Math.sin(clamp(t / 0.36, 0, 1) * Math.PI) * 24, { crouch: 0.5, wide: true, arms: 'up' });
      else if (st === 'ride') {
        const bob = Math.sin(clock * 5) * 1.5 + (Math.abs(theta) > 0.65 ? Math.sin(clock * 55) * 1.3 : 0);
        shadow(m.x, m.y + 5, 20, 0.22);
        drawBoard(m.x, m.y + bob, board.rot * 0.35 + theta * 0.25);
        drawMan(m.x, m.y - 3 + bob, { lean: theta * 0.75, crouch: 0.45 + 0.1 * Math.sin(clock * 3), wide: true, arms: 'balance' });
      } else if (st === 'fall') {
        if (t < 0.45) {
          const k = t / 0.45;
          drawMan(m.x + fallDir * k * 22, m.y - Math.sin(k * Math.PI) * 20 + k * 6, { lean: fallDir * (0.8 + k * 2.4), crouch: 0.3, wide: true, arms: 'up' });
        } else if (t > 0.9) {   // la tête qui ressort
          g.fillStyle = ink; g.beginPath(); g.arc(m.x + fallDir * 22, m.y - 2 + Math.sin(clock * 6) * 1.5, 5.6, 0, TAU); g.fill();
        }
      } else if (st === 'back') {
        const deep = clamp((man.du - eau) / 40, 0, 1) * 15;   // dans l'eau, on ne voit que le haut
        g.save(); g.beginPath(); g.rect(m.x - 60, m.y - 80, 120, 80 + (deep ? 0 : 6)); g.clip();
        drawMan(m.x, m.y + deep, { run: t * (deep ? 8 : 12), arms: 'carry' });
        if (towelHeld) {   // la serviette roulée sur l'épaule
          g.save(); g.translate(m.x - face * 5, m.y + deep - 33); g.rotate(face * 0.35);
          g.fillStyle = paper; g.fillRect(-9, -4, 18, 8); g.fillStyle = o.rayures; for (let i = 0; i < 3; i++) g.fillRect(-7 + i * 6, -4, 3, 8);
          g.strokeStyle = line; g.lineWidth = 1.2; g.strokeRect(-9, -4, 18, 8); g.restore();
        }
        g.restore();
      } else if (st === 'down' && t <= 0.65) drawMan(m.x, m.y, { crouch: smooth((t - 0.3) / 0.35), arms: 'run' });

      g.fillStyle = paper; g.strokeStyle = line; g.lineWidth = 0.8;
      for (const p of parts) {
        const q = ecran(p.du, p.dv);
        g.globalAlpha = clamp(p.life * 1.5, 0, 1);
        g.beginPath(); g.arc(q.x, q.y - p.z, p.r, 0, TAU); g.fill(); g.stroke();
      }
      g.globalAlpha = 1;

      // ---- Affichage arcade ----
      if ((st === 'lie' || (st === 'rest' && t > 1)) && !idle) {   // il dort
        const c = ecran(TU, 0);
        for (let i = 0; i < 3; i++) {
          const k = ((clock * 0.45 + i / 3) % 1);
          g.globalAlpha = Math.sin(k * Math.PI) * 0.75;
          label('z', c.x + 22 + k * 16 + Math.sin(k * 9) * 3, c.y - 22 - k * 30, 9 + k * 9);
        }
        g.globalAlpha = 1;
      }
      for (const s of stars) {   // record battu
        const k = 1 - s.life, x = m.x + Math.cos(s.a) * (20 + k * 70), y = m.y - 40 + Math.sin(s.a) * (20 + k * 70);
        g.globalAlpha = s.life; g.fillStyle = o.rayures; g.strokeStyle = dark; g.lineWidth = 1;
        g.beginPath();
        for (let j = 0; j < 10; j++) { const r = j % 2 ? 2.4 : 6, a = j / 10 * TAU + k * 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
        g.closePath(); g.fill(); g.stroke();
      }
      g.globalAlpha = 1;
      if (st === 'ride') {
        const y = m.y - 62;
        label(fmt(rideT), m.x, y, 20);
        // jauge d'équilibre : le point doit rester au milieu
        const w = 26;
        g.lineCap = 'round'; g.strokeStyle = paper; g.lineWidth = 7; seg(m.x - w, y + 10, m.x + w, y + 10);
        g.strokeStyle = dark; g.lineWidth = 2; seg(m.x - w, y + 10, m.x + w, y + 10); seg(m.x, y + 6, m.x, y + 14);
        g.fillStyle = Math.abs(theta) > 0.65 ? o.rayures : o.planche;
        g.beginPath(); g.arc(m.x + clamp(theta, -1, 1) * w, y + 10, 5, 0, TAU); g.fill(); g.lineWidth = 1.5; g.stroke();
        if (rideT < 4 && rides <= 2) {
          const tactile = matchMedia('(pointer: coarse)').matches;
          label(hasTilt ? 'penche le téléphone pour tenir' : tactile ? 'doigt à gauche / à droite pour tenir' : '← → pour tenir en équilibre', clamp(m.x, 135, vw - 135), y - 28, 11, MONO);
        }
      } else if (st === 'fall' || (st === 'back' && plouf && t < 1.6)) {
        const k = st === 'fall' ? smooth(t / 0.25) : 1 - smooth((t - 1.1) / 0.5);
        g.globalAlpha = k;
        const x = clamp(m.x, 90, vw - 90), y = m.y - 58 - (st === 'fall' ? k * 8 : 8);
        label('PLOUF !', x, y, 26);
        label(fmt(lastScore) + (newRecord ? ' · record !' : record > lastScore ? ' · record ' + fmt(record) : ''), x, y + 17, 11, MONO);
        g.globalAlpha = 1;
      }
    }

    function update(now) {
      if (now == null) now = performance.now();
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now; clock += dt;
      sh = o.shore && o.shore();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      if (!sh) { present = false; return; }
      const diag = Math.hypot(vw, vh) / 2, L = halfShore();
      const loin = sh.d - o.serviette - 80 > diag;                 // l'endroit où il s'installerait est hors champ
      const calme = st === 'lie' || st === 'rest';
      if (A) repere();
      const vu = marge => { const c = ecran(TU, 0); return c.x > -marge && c.x < vw + marge && c.y > -marge && c.y < vh + marge; };
      if (A && loin && !vu(120) && (calme || !aLEcran(320))) A = null;   // on a quitté la plage : il sera là au prochain passage
      if (!A) {
        if (st !== 'lie') { set('lie'); towelHeld = false; parts.length = trail.length = rings.length = prints.length = 0; }
        if (loin) { present = false; return; }
        poser(-o.serviette, 0);                                    // la serviette apparaît face au visiteur
      } else if (calme && !vu(100) && (TU < -430 || TU > -80 || Math.abs(G - sh.v) > L + 260)) {
        // hors champ et plus à sa place (on a longé la plage, ou l'océan a tourné avec la boussole) : on le retrouve plus loin
        poser(-o.serviette, (Math.abs(G - sh.v) > L + 260 ? -Math.sign(G - sh.v) : 1) * (L + 110));
      }
      repere();
      present = vu(20) || aLEcran(20);
      // On a longé la plage pendant sa session et il est sorti du champ : la session s'arrête, il retourne à sa sieste.
      if (!calme && !aLEcran(320)) { set('rest'); towelHeld = false; parts.length = trail.length = 0; touche = 0; }
      step(dt);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    return {
      update,
      restyle: readColors,
      get state() { return st; },
      /** Vrai tant que le surfeur ou sa serviette sont à l'écran : la toile ne dérive pas toute seule pendant ce temps (main.js). */
      get present() { return present; },
      /** Pour les tests : force la commande d'équilibre (-1..1, 'auto' = pilote automatique, null = rendre la main). */
      debug(v) {
        if (v && 'tilt' in v) { auto = v.tilt === 'auto'; forced = auto ? null : v.tilt; }
        return { st, t, theta, rideT, record, G: A ? G : null, TU, idle: idle && idle.type, serviette: A && sh ? ecran(TU, 0) : null };
      },
      destroy() {
        removeEventListener('resize', resize); removeEventListener('deviceorientation', onTilt);
        removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true);
        host.removeEventListener('pointerdown', onDown); host.removeEventListener('pointermove', onMove);
        removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
        cv.remove();
      },
    };
  }

  window.Surfeur = { init };
})();
