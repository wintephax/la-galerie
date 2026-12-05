/* =========================================================
   LA GALERIE — la porte ancienne et la salle intime (module autonome)

   Sur la toile, un bloc .porte (dans index.html). Au clic :
     1. la caméra s'approche et centre la porte, l'extérieur s'assombrit ;
     2. les deux battants s'ouvrent vers l'intérieur, une lumière chaude sort ;
     3. on passe la porte (la toile grossit jusqu'à ce que la baie remplisse l'écran)
        et la salle apparaît : une galerie photo à la lumière tamisée.
   Pour ressortir : bouton « Sortir », touche Échap, ou retour du téléphone.
   Le chemin inverse est joué à la sortie : on se retrouve devant la porte.

   main.js n'a besoin que d'une ligne : ne rien faire tant que Porte.busy est vrai.

   Vrai asset de la porte : ajouter data-img="img/porte.webp" sur le bloc .porte.
   Une photo de face, détourée : chaque battant en affiche une moitié.
   Dans la salle : des cartes postales (window.GALERIE_PHOTOS) qu'on déplace partout et qu'on retourne.
   ========================================================= */
(function () {
  'use strict';

  // ---- Réglages ----
  // Photos de la salle : celles de l'onglet Galerie du back-office (S.galerie), publiées sur le site
  // dans window.GALERIE_PHOTOS. Lu à chaque entrée, donc l'ordre des scripts n'a pas d'importance.
  // Format, tout en texte brut :  [{ id, image, legende, actif }]  ; seules les photos actif: true sont posées.
  // date est facultatif (écrit au dos). Sans photo active, des cartes d'exemple sont posées.
  const EXEMPLES = ['La salle, un soir', 'Le comptoir', 'Les lanternes', 'Le chef', 'La mer, derrière',
    'Les tonneaux', 'Une table', 'Fin de service', 'La terrasse', 'Les copains'].map((legende, i) => ({ id: 'ex' + i, legende, date: 'Photo à venir' }));
  // Les antiquités posées sur la table avec les cartes : plus grandes, on les déplace pareil,
  // et retournées on voit le dos du cadre (papier kraft, étiquette). ratio = largeur / hauteur de l'image.
  const ANTIQUITES = [
    { objet: 'img/affiche-canyon.webp', ratio: 491 / 640, legende: 'The Man of the Canyon', date: 'Affiche de cinéma · trouvée au grenier' },
    { objet: 'img/portrait-couple.webp', ratio: 510 / 640, legende: 'Portrait de famille', date: 'Far West · tirage d’époque (ou presque)' },
  ];
  const T_APPROCHE = 1150;   // ms : la caméra vient devant la porte
  const T_ATTENTE = 1050;    // ms : les battants s'ouvrent (après l'approche)
  const T_PASSAGE = 1300;    // ms : on traverse
  const T_SORTIE = 900;      // ms : on recule hors de la salle

  const porte = document.querySelector('.porte');
  const viewport = document.getElementById('viewport');
  if (!porte || !viewport) { window.Porte = { busy: false }; return; }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cadre = porte.querySelector('.porte-cadre');
  const baie = porte.querySelector('.porte-baie');

  if (porte.dataset.img) {
    porte.querySelectorAll('.porte-battant').forEach(b => { b.style.backgroundImage = `url("${porte.dataset.img}")`; });
  }

  // ---- La salle ----
  const voile = document.createElement('div');
  voile.className = 'porte-voile';
  const salle = document.createElement('section');
  salle.className = 'salle';
  salle.setAttribute('aria-label', 'La galerie, l’intérieur');
  salle.setAttribute('aria-hidden', 'true');
  const n2 = i => String(i + 1).padStart(2, '0');
  salle.innerHTML = `
    <div class="salle-table"></div>
    <div class="salle-mot"><p>La Galerie · l’intérieur</p><h2>Entrez,<br>c’est ouvert.</h2></div>
    <button class="salle-sortir" type="button">← Sortir</button>
    <p class="salle-aide">Déplacer les cartes · toucher pour retourner</p>`;
  document.body.append(voile, salle);
  const table = salle.querySelector('.salle-table');
  const aide = salle.querySelector('.salle-aide');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---- Les cartes postales ----
  let cartes = [], zTop = 1, signature = '';
  function poserCartes() {
    const source = window.GALERIE_PHOTOS || (window.CONTENU && window.CONTENU.galerie);
    const actives = Array.isArray(source) ? source.filter(p => p && p.actif && p.image) : [];
    const liste = (actives.length ? actives : EXEMPLES).concat(ANTIQUITES);
    const sig = JSON.stringify(liste);
    if (sig === signature) return;            // mêmes photos : on garde les cartes où le visiteur les a laissées
    signature = sig;
    const vw = innerWidth, vh = innerHeight, n = liste.length;
    const cw = Math.round(Math.min(300, Math.max(140, vw * (vw < 600 ? .42 : .2))));
    // grille lâche + hasard : les cartes couvrent l'écran sans s'empiler toutes au même endroit
    const cols = Math.max(2, Math.round(Math.sqrt(n * vw / vh))), rows = Math.ceil(n / cols);
    table.innerHTML = liste.map((p, i) => p.objet ? `
      <div class="carte objet-salle" data-i="${i}" style="aspect-ratio:${p.ratio}">
        <div class="carte-face"><img src="${esc(p.objet)}" alt="${esc(p.legende)}" draggable="false"></div>
        <div class="carte-dos">
          <span class="etiquette"><b>${esc(p.legende)}</b>${esc(p.date)}</span>
          <span class="fil"></span>
        </div>
      </div>` : `
      <div class="carte${p.image ? '' : ' vide'}" data-i="${i}">
        <div class="carte-face">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.legende)}" draggable="false">` : `<span>PHOTO ${String(i + 1).padStart(2, '0')}</span>`}</div>
        <div class="carte-dos">
          <span class="timbre">La Galerie<br>Montalivet</span>
          <p class="mot">${esc(p.legende)}</p>
          <p class="quand">${esc(p.date)}</p>
          <span class="lignes"></span>
        </div>
      </div>`).join('');
    cartes = [...table.children].map((el, i) => {
      const p = liste[i];
      const w = p.objet ? Math.round(Math.min(cw * 1.35, vh * .42 * p.ratio)) : cw;
      el.style.width = w + 'px';
      const c = i % cols, r = Math.floor(i / cols);
      const h = p.objet ? w / p.ratio : cw * .68;
      const x = (c + .5) / cols * vw - w / 2 + (Math.random() - .5) * vw / cols * .7;
      const y = (r + .5) / rows * vh - h / 2 + (Math.random() - .5) * vh / rows * .6;
      if (p.objet) {   // les antiquités au premier plan, vers le milieu de la table (pas coupées au bord)
        const k = i - (n - ANTIQUITES.length);
        const ax = vw * (k % 2 ? .6 : .2) + (Math.random() - .5) * vw * .08, ay = vh * (.22 + .1 * k) ;
        return { el, x: Math.max(8, Math.min(vw - w - 8, ax)), y: Math.max(8, Math.min(vh - h - 8, ay)), r: (Math.random() - .5) * 12, vx: 0, vy: 0, vr: 0, flip: false, z: n + 1 + k };
      }
      return { el, x: Math.max(8, Math.min(vw - w - 8, x)), y: Math.max(8, Math.min(vh - h - 8, y)), r: (Math.random() - .5) * (p.objet ? 12 : 24), vx: 0, vy: 0, vr: 0, flip: false, z: i + 1 };
    });
    zTop = n + ANTIQUITES.length + 1;
    cartes.forEach(dessiner);
  }
  function dessiner(c) {
    c.el.style.zIndex = c.z;
    c.el.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(1)}px, 0) rotate(${c.r.toFixed(2)}deg)`;
  }
  function borner(c) {   // une carte ne quitte jamais complètement l'écran
    const w = c.el.offsetWidth, h = c.el.offsetHeight, m = 60;
    if (c.x < m - w) { c.x = m - w; c.vx = Math.abs(c.vx) * .4; }
    if (c.x > innerWidth - m) { c.x = innerWidth - m; c.vx = -Math.abs(c.vx) * .4; }
    if (c.y < m - h) { c.y = m - h; c.vy = Math.abs(c.vy) * .4; }
    if (c.y > innerHeight - m) { c.y = innerHeight - m; c.vy = -Math.abs(c.vy) * .4; }
  }
  // Arrivée : les cartes sont posées une à une sur la table
  function distribuer() {
    cartes.forEach((c, i) => {
      c.el.classList.remove('posee');
      c.el.style.transitionDelay = reduced ? '0s' : `${.15 + i * .07}s`;
      requestAnimationFrame(() => requestAnimationFrame(() => c.el.classList.add('posee')));
    });
  }

  // Glisser une carte (souris ou doigt), la lancer, la toucher pour la retourner
  let tenue = null, elan = false;
  table.addEventListener('pointerdown', e => {
    const el = e.target.closest('.carte');
    if (!el || etat !== 'dedans') return;
    const c = cartes[+el.dataset.i];
    c.z = ++zTop; c.vx = c.vy = c.vr = 0;
    el.classList.add('tenue'); el.style.transitionDelay = '0s';
    el.setPointerCapture(e.pointerId);
    tenue = { c, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), bouge: false };
    dessiner(c);
    aide.classList.add('cache');
  });
  table.addEventListener('pointermove', e => {
    if (!tenue || e.pointerId !== tenue.id) return;
    const { c } = tenue, dx = e.clientX - tenue.x, dy = e.clientY - tenue.y;
    const now = performance.now(), dt = Math.max(8, now - tenue.t);
    if (Math.hypot(e.clientX - tenue.x0, e.clientY - tenue.y0) > 5) tenue.bouge = true;
    c.x += dx; c.y += dy;
    c.vx = c.vx * .5 + dx / dt * 16 * .5; c.vy = c.vy * .5 + dy / dt * 16 * .5;
    c.r += dx * .04;                           // la carte pivote un peu dans le sens du geste, comme du papier
    tenue.x = e.clientX; tenue.y = e.clientY; tenue.t = now;
    dessiner(c);
  });
  function lacher(e) {
    if (!tenue || e.pointerId !== tenue.id) return;
    const { c, bouge, t } = tenue;
    tenue = null;
    c.el.classList.remove('tenue');
    if (!bouge) { c.flip = !c.flip; c.el.classList.toggle('retournee', c.flip); c.vx = c.vy = 0; return; }
    if (performance.now() - t > 90) c.vx = c.vy = 0;   // doigt immobile avant de lâcher : pas d'élan
    c.vr = c.vx * .08;
    if (!elan) { elan = true; requestAnimationFrame(glisser); }
  }
  table.addEventListener('pointerup', lacher);
  table.addEventListener('pointercancel', lacher);
  function glisser() {   // élan après un lancer, freiné comme sur une table en bois
    let encore = false;
    for (const c of cartes) {
      if (tenue && tenue.c === c) continue;
      if (Math.abs(c.vx) + Math.abs(c.vy) < .1) continue;
      c.x += c.vx; c.y += c.vy; c.r += c.vr;
      c.vx *= .9; c.vy *= .9; c.vr *= .85;
      borner(c); dessiner(c); encore = true;
    }
    if (encore) requestAnimationFrame(glisser); else elan = false;
  }
  addEventListener('resize', () => { for (const c of cartes) { borner(c); dessiner(c); } });

  // ---- Petit moteur d'animation ----
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // entrée/sortie douces
  const easeIn = t => t * t * t;
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const lerp = (a, b, t) => a + (b - a) * t;
  function anim(ms, fn) {
    return new Promise(done => {
      if (reduced || ms <= 0) { fn(1); done(); return; }
      const t0 = performance.now();
      (function f(now) {
        const t = Math.min(1, (now - t0) / ms);
        fn(t);
        if (t < 1) requestAnimationFrame(f); else done();
      })(t0);
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, reduced ? 0 : ms));

  // ---- Caméra : on agrandit tout le viewport autour d'un point (la baie) ----
  let etat = 'dehors';      // dehors | entree | dedans | sortie
  let cam = null;           // { px, py, s1, s2 }
  let pousse = false;       // une entrée dans l'historique a été ajoutée
  function poser(s, ux) {   // ux : 0 = la baie à sa place, 1 = la baie au centre de l'écran
    const cx = lerp(cam.px, innerWidth / 2, ux), cy = lerp(cam.py, innerHeight / 2, ux);
    viewport.style.transformOrigin = '0 0';
    viewport.style.transform = `translate(${(cx - s * cam.px).toFixed(2)}px, ${(cy - s * cam.py).toFixed(2)}px) scale(${s.toFixed(4)})`;
  }

  async function entrer() {
    if (etat !== 'dehors') return;
    etat = 'entree';
    const r = baie.getBoundingClientRect(), f = cadre.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight;
    cam = {
      px: r.left + r.width / 2, py: r.top + r.height * .58,
      s1: Math.max(1.1, Math.min(2.6, .72 * vh / f.height, .8 * vw / f.width)),
      s2: 1.3 * Math.max(vw / (r.width * .8), vh / (r.height * .6)),
    };
    document.body.classList.add('porte-passage');
    voile.classList.add('actif');

    // 1. on s'approche, l'extérieur s'éteint doucement
    const ouvrir = wait(T_APPROCHE * .55).then(() => porte.classList.add('ouverte'));
    await anim(T_APPROCHE, t => { const e = ease(t); poser(lerp(1, cam.s1, e), e); voile.style.opacity = (.75 * e).toFixed(3); });
    await ouvrir;
    // 2. les battants finissent de s'ouvrir
    await wait(T_ATTENTE);
    // 3. on passe la porte ; la salle prend le relais à mi-chemin
    poserCartes();
    salle.classList.add('visible');
    distribuer();
    await anim(T_PASSAGE, t => {
      poser(lerp(cam.s1, cam.s2, easeIn(t)), 1);
      voile.style.opacity = (.75 + .25 * t).toFixed(3);
      const u = Math.max(0, (t - .45) / .55);
      salle.style.opacity = easeOut(u).toFixed(3);
      salle.style.transform = `scale(${lerp(1.08, 1, easeOut(u)).toFixed(4)})`;
    });
    viewport.style.visibility = 'hidden';
    salle.removeAttribute('aria-hidden');
    salle.classList.add('allumee');
    etat = 'dedans';
    salle.querySelector('.salle-sortir').focus({ preventScroll: true });
    if (!pousse) { history.pushState({ porte: 1 }, '', '#interieur'); pousse = true; }
  }

  async function sortir() {
    if (etat !== 'dedans') return;
    etat = 'sortie';
    pousse = false;
    if (location.hash === '#interieur') history.replaceState(null, '', location.pathname + location.search);
    salle.setAttribute('aria-hidden', 'true');
    salle.classList.remove('allumee');
    viewport.style.visibility = '';
    if (!cam) {   // arrivé directement par #interieur : pas de chemin à rejouer
      await anim(500, t => { salle.style.opacity = (1 - t).toFixed(3); });
      return fini();
    }
    // on recule : la salle s'efface, la porte réapparaît autour de nous
    await anim(T_SORTIE, t => {
      const e = easeOut(t);
      poser(lerp(cam.s2, cam.s1, e), 1);
      salle.style.opacity = (1 - Math.min(1, t * 1.8)).toFixed(3);
      salle.style.transform = `scale(${lerp(1, 1.06, e).toFixed(4)})`;
    });
    salle.classList.remove('visible');
    porte.classList.remove('ouverte');          // les battants se referment
    await wait(500);
    await anim(T_APPROCHE, t => { const e = ease(t); poser(lerp(cam.s1, 1, e), 1 - e); voile.style.opacity = (.75 * (1 - e)).toFixed(3); });
    fini();
  }

  function fini() {
    viewport.style.transform = viewport.style.transformOrigin = '';
    voile.style.opacity = 0; voile.classList.remove('actif');
    salle.classList.remove('visible'); salle.style.opacity = salle.style.transform = '';
    document.body.classList.remove('porte-passage');
    etat = 'dehors';
    cadre.focus({ preventScroll: true });
  }

  function ouvrirDirect() {    // lien direct vers #interieur
    etat = 'dedans';
    document.body.classList.add('porte-passage');
    voile.classList.add('actif'); voile.style.opacity = 1;
    viewport.style.visibility = 'hidden';
    poserCartes();
    salle.classList.add('visible', 'allumee'); salle.style.opacity = 1;
    distribuer();
    salle.removeAttribute('aria-hidden');
  }

  // ---- Entrées ----
  // main.js capture le pointeur sur la toile (pour le glisser), donc le clic n'arrive pas jusqu'à la porte :
  // on reconnaît nous-mêmes un appui sans glisser. Le clic reste pour le clavier (Entrée, Espace).
  let appui = null;
  cadre.addEventListener('pointerdown', e => { if (e.button === 0) appui = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointerup', e => {
    if (appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) < 6) entrer();
    appui = null;
  }, true);
  cadre.addEventListener('click', e => { if (e.detail === 0) entrer(); });
  salle.querySelector('.salle-sortir').addEventListener('click', () => (pousse ? history.back() : sortir()));
  addEventListener('popstate', () => { if (etat === 'dedans') sortir(); });

  // Tant qu'on est dans la porte ou dans la salle, la toile ne reçoit plus rien.
  // (écouteurs en capture sur window, posés avant ceux de main.js : ils passent en premier)
  addEventListener('wheel', e => {
    if (etat === 'dehors') return;
    e.stopImmediatePropagation(); e.preventDefault();
  }, { capture: true, passive: false });
  addEventListener('keydown', e => {
    if (etat === 'dehors') return;
    e.stopImmediatePropagation();
    if (etat !== 'dedans') return;
    if (e.key === 'Escape') { pousse ? history.back() : sortir(); }
  }, true);

  if (location.hash === '#interieur') ouvrirDirect();

  window.Porte = {
    get busy() { return etat !== 'dehors'; },
    get etat() { return etat; },
    entrer, sortir,
  };
})();
