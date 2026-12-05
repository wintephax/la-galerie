/* =========================================================
   LA GALERIE — pose sur la toile ce que le patron publie depuis le back-office

   Le contenu publié arrive dans window.CONTENU (script /contenu, servi par le serveur) :
     carte      → lue par planche.js (window.CARTE)
     galerie    → lue par porte.js (les cartes postales derrière la porte)
     affiches   → posées ici sur la toile, à l'endroit choisi dans le back-office
     infos      → horaires, accès, ardoise du jour, bandeau, fermeture exceptionnelle
   Doit être chargé AVANT main.js : main.js ramasse tous les .it de la toile au démarrage.
   Sans window.CONTENU (site ouvert sans serveur), rien ne change : la page garde ses textes d'exemple.
   ========================================================= */
(function () {
  'use strict';
  const C = window.CONTENU;
  const stage = document.getElementById('stage');
  if (!C || !stage) return;

  const TAILLES = { s: 220, m: 300, l: 400 };   // largeur des affiches (même valeurs que le back-office)
  const ARDOISE = { x: 2030, y: 900, r: 2 };     // place de l'ardoise du jour sur la tuile 2800 × 2200

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const d0 = new Date();
  const today = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  const fmtDate = (d, h) => {
    if (!d) return '';
    const [y, m, j] = d.split('-').map(Number);
    const s = new Date(y, m - 1, j).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    return s + (h ? ' · ' + h.replace(':', 'h') : '');
  };
  const lienSur = u => /^https?:\/\//i.test(u || '') ? u : '';
  const imgSure = u => /^(\/media\/|data:image\/|https?:\/\/|img\/)/.test(u || '') ? u : '';
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

  /* ---------- Affiches (concerts, soirées) ---------- */
  const affiches = (C.affiches || []).filter(a => a && a.actif && imgSure(a.image) && !(a.retrait && a.date && a.date < today));
  for (const a of affiches) {
    const w = TAILLES[a.taille] || 300;
    const quand = fmtDate(a.date, a.heure);
    const f = el(`<figure class="it affiche" data-id="affiche-${esc(a.id)}" data-x="${+a.x || 0}" data-y="${+a.y || 0}" data-r="${+a.r || 0}" data-s="1" style="--w:${w}px">
      <button type="button" class="affiche-btn" aria-label="${esc(a.titre || 'Affiche')}${quand ? ', ' + esc(quand) : ''}"><img src="${esc(a.image)}" alt="" loading="lazy" draggable="false"></button>
      ${a.titre || quand ? `<figcaption>${a.titre ? `<b>${esc(a.titre)}</b>` : ''}${quand ? `<span>${esc(quand)}</span>` : ''}</figcaption>` : ''}
    </figure>`);
    f.querySelector('button').addEventListener('click', () => ouvrirAffiche(a));
    stage.append(f);
  }

  // Une affiche touchée s'ouvre en grand, avec son texte et le lien billetterie
  let boite = null;
  function ouvrirAffiche(a) {
    fermerAffiche();
    const lien = lienSur(a.lien), quand = fmtDate(a.date, a.heure);
    boite = el(`<div class="affiche-boite" role="dialog" aria-modal="true" aria-label="${esc(a.titre || 'Affiche')}">
      <div class="affiche-carte">
        <img src="${esc(a.image)}" alt="">
        <div class="affiche-txt">
          ${a.titre ? `<h2>${esc(a.titre)}</h2>` : ''}
          ${quand ? `<p class="quand">${esc(quand)}</p>` : ''}
          ${a.texte ? `<p>${esc(a.texte)}</p>` : ''}
          ${lien ? `<a class="affiche-lien" href="${esc(lien)}" target="_blank" rel="noopener">Billetterie</a>` : ''}
        </div>
        <button type="button" class="affiche-fermer" aria-label="Fermer">×</button>
      </div></div>`);
    boite.addEventListener('click', e => { if (e.target === boite || e.target.closest('.affiche-fermer')) fermerAffiche(); });
    boite.addEventListener('wheel', e => e.stopPropagation());
    document.body.append(boite);
    boite.querySelector('.affiche-fermer').focus();
  }
  function fermerAffiche() { if (boite) { boite.remove(); boite = null; } }
  addEventListener('keydown', e => { if (e.key === 'Escape') fermerAffiche(); });

  const I = C.infos;
  if (!I) return;

  /* ---------- Horaires ---------- */
  const hor = document.querySelector('[data-id="horaires"] .arch-in');
  if (hor && Array.isArray(I.horaires) && I.horaires.length) {
    // les jours qui se suivent avec les mêmes horaires sont regroupés : « Lundi → Jeudi »
    const groupes = [];
    for (const [jour, txt, ouvert] of I.horaires) {
      const t = ouvert ? (txt || '').trim() : 'Fermé';
      const g = groupes[groupes.length - 1];
      if (g && g.t === t) g.fin = jour; else groupes.push({ debut: jour, fin: jour, t });
    }
    hor.innerHTML = `<h2>Horaires</h2>${I.saison ? `<p class="sub">${esc(I.saison)}</p>` : ''}` +
      groupes.map(g => `<p class="when">${esc(g.debut)}${g.fin !== g.debut ? ' → ' + esc(g.fin) : ''}</p><p class="big">${esc(g.t)}</p>`).join('');
  }

  /* ---------- Accès et contact ---------- */
  const acc = document.querySelector('[data-id="acces"] .arch-in');
  if (acc) {
    const tel = (I.tel || '').trim(), mail = (I.email || '').trim(), insta = (I.instagram || '').trim().replace(/^@/, '');
    const liens = [
      tel && `<a href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">${esc(tel)}</a>`,
      insta && `<a href="https://www.instagram.com/${esc(encodeURIComponent(insta))}/" target="_blank" rel="noopener">Instagram</a>`,
      mail && `<a href="mailto:${esc(mail)}">Email</a>`,
    ].filter(Boolean);
    const adr = (I.adresse || '').split(',').map(s => s.trim()).filter(Boolean);
    acc.innerHTML = `<h2>Accès</h2><p class="sub">Face à l'océan</p>` +
      (adr.length ? `<p class="big">${adr.map(esc).join('<br>')}</p>` : '') +
      (liens.length ? `<p class="when liens">${liens.join(' · ')}</p>` : '');
  }

  /* ---------- Ardoise du jour ---------- */
  const ar = I.ardoise;
  if (ar && ar.actif && (ar.texte || '').trim()) {
    const lignes = ar.texte.split('\n').map(s => s.trim()).filter(Boolean);
    stage.append(el(`<article class="it ardoise" data-id="ardoise" data-x="${ARDOISE.x}" data-y="${ARDOISE.y}" data-r="${ARDOISE.r}" data-s="1">
      <h2>L’ardoise du jour</h2>
      <ul>${lignes.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    </article>`));
  }

  /* ---------- Bandeau : fermeture exceptionnelle, sinon message du moment ---------- */
  const f = I.fermeture, b = I.bandeau;
  let msg = '', cls = '';
  if (f && f.actif && (f.message || '').trim() && (!f.jusqua || f.jusqua >= today)) {
    msg = f.message + (f.jusqua ? ` · jusqu’au ${fmtDate(f.jusqua)}` : ''); cls = 'fermeture';
  } else if (b && b.actif && (b.texte || '').trim()) {
    msg = b.texte; cls = 'info';
  }
  if (msg) document.body.append(el(`<p class="ui bandeau ${cls}" role="status">${esc(msg)}</p>`));
})();
