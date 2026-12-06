/* =========================================================
   LA GALERIE — la carte sur une planche de surf (module autonome)

   Le menu est du vrai texte (carte.js), posé par-dessus une image de planche.
   La planche s'allonge avec la carte : on la coupe à sa partie la plus large et on y insère
   autant de morceaux droits que nécessaire. Le nez et la queue gardent leurs proportions.

   Changer de planche (2 étapes) :
     1. mettre l'image dans img/ (verticale, nez en haut, fond transparent, vue de dessus)
     2. lancer  python3 outils/planche-milieu.py img/planche.webp
        il fabrique img/planche-milieu.webp et affiche data-nez / data-queue à recopier sur le bloc .planche.
   Réglages du bloc .planche (index.html) :
     data-img, data-milieu          les deux images
     data-nez, data-queue           où la planche est coupée, en % (donnés par l'outil)
     data-haut=".53" data-bas=".48" où le texte commence dans le nez et s'arrête dans la queue (fraction de leur hauteur)
     data-logo-resto                logo du restaurant tout en haut (sans lui, la place reste vide)
     data-marque, data-marque-alt   la marque posée sous le logo, au-dessus du titre de la carte
   ========================================================= */
(function () {
  'use strict';
  const el = document.querySelector('.planche');
  const C = window.CARTE;
  if (!el || !C) return;
  const d = el.dataset;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---- Le texte ----
  const tel = C.reserver && C.reserver.tel;
  // En haut de la planche : la place du logo du restaurant (data-logo-resto, vide pour l'instant),
  // puis la marque (data-marque).
  const logos = (d.logoResto || d.marque) ? `
    <div class="pl-logos">
      <div class="pl-logo-resto">${d.logoResto ? `<img src="${esc(d.logoResto)}" alt="La Galerie" draggable="false">` : ''}</div>
      ${d.marque ? `<img class="pl-marque" src="${esc(d.marque)}" alt="${esc(d.marqueAlt || '')}" draggable="false">` : ''}
    </div>` : '';
  el.querySelector('.planche-texte').innerHTML = `${logos}
    <h2>${esc(C.titre)}</h2>
    <p class="pl-sous">${esc(C.sousTitre)}</p>
    ${(C.rubriques || []).map(r => `
      <section class="pl-rub">
        <h3>${esc(r.titre)}</h3>
        ${r.note ? `<p class="pl-note">${esc(r.note)}</p>` : ''}
        ${(r.plats || []).filter(p => !p.cache).map(p => `
          <p class="pl-plat"><span class="pl-g"><span class="pl-ligne"><span class="pl-nom">${esc(p.plat)}</span><span class="pl-pts"></span></span>
          ${p.detail ? `<small>${esc(p.detail)}</small>` : ''}</span><b>${esc(p.prix)}</b></p>`).join('')}
      </section>`).join('')}
    ${tel ? `<a class="pl-cta" href="tel:${esc(tel.replace(/[^\d+]/g, ''))}">${esc(C.reserver.texte || 'Réserver')}</a>
             <p class="pl-tel">${esc(tel)}</p>` : ''}
    ${C.pied ? `<p class="pl-pied">${esc(C.pied)}</p>` : ''}`;

  // ---- L'image : le nez (haut de la photo) et la queue (bas de la photo) gardent leurs proportions.
  // Entre les deux, on empile le morceau du milieu (fabriqué par outils/planche-milieu.py) :
  // ses bords sont parfaitement droits et il se raccorde au nez, à lui-même et à la queue sans trace.
  // Il est très légèrement étiré pour qu'un nombre entier de morceaux tombe juste.
  const src = d.img || 'img/planche.webp';
  const srcMilieu = d.milieu || src.replace(/(\.\w+)$/, '-milieu$1');
  const nez = +(d.nez || 45) / 100, queue = +(d.queue || (100 - (d.nez || 45))) / 100;
  if (d.haut) el.style.setProperty('--pl-haut', d.haut);
  if (d.bas) el.style.setProperty('--pl-bas', d.bas);
  const fond = document.createElement('div');
  fond.className = 'planche-fond';
  fond.setAttribute('aria-hidden', 'true');
  el.prepend(fond);
  const url = u => `url('${u.replace(/['"()\\]/g, '')}')`;
  let ratio = 0, ratioM = 0, cle = '';
  function poser() {
    if (!ratio || !ratioM) return;
    const w = el.offsetWidth, H = w * ratio;              // hauteur de la photo à cette largeur
    const hn = H * nez, hq = H * queue, hm = w * ratioM;  // nez, queue, un morceau du milieu
    const reste = Math.max(0, el.offsetHeight - hn - hq);
    const c = [w, Math.round(reste)].join();
    if (c === cle) return;
    cle = c;
    const n = Math.max(1, Math.round(reste / hm)), h = reste / n;
    let html = '';
    for (let i = 0; i < n; i++) {
      html += `<i style="background-image:${url(srcMilieu)};top:${Math.floor(hn + i * h)}px;height:${Math.ceil(h) + 1}px;` +
              `background-size:100% 100%"></i>`;
    }
    html += `<i style="background-image:${url(src)};top:0;height:${hn}px;background-size:100% ${H}px"></i>`;
    html += `<i style="background-image:${url(src)};top:${hn + reste}px;height:${hq}px;background-size:100% ${H}px;background-position:0 100%"></i>`;
    fond.innerHTML = html;
    fond.style.height = Math.ceil(hn + reste + hq) + 'px';
  }
  const charge = (u, f) => { const im = new Image(); im.onload = () => f(im.naturalHeight / im.naturalWidth); im.src = u; };
  const pret = () => {
    if (!ratio || !ratioM) return;
    el.style.setProperty('--pl-rn', (ratio * nez).toFixed(4));   // hauteur du nez / largeur de la planche
    el.style.setProperty('--pl-rq', (ratio * queue).toFixed(4));
    poser();
    el.classList.add('prete');
    dispatchEvent(new Event('resize'));   // main.js remesure la planche
  };
  charge(src, r => { ratio = r; pret(); });
  charge(srcMilieu, r => { ratioM = r; pret(); });
  if (window.ResizeObserver) new ResizeObserver(poser).observe(el);
  addEventListener('resize', poser);
})();
