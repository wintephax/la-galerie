/* =========================================================
   LA GALERIE — les objets en couleur de la toile (module autonome)

   Un élément avec data-jeu réagit quand on le touche (un glisser de la toile ne compte pas,
   main.js annule le clic). Les animations sont en CSS (bas de style.css) :
     trinquer → les deux bouteilles se cognent, « Tchin ! »
     rebond   → le burger s'écrase et rebondit, « Miam. »
     roulis   → le voilier, qui se balance déjà tout seul, prend une vague
     balance  → le crâne au-dessus de la porte et les cadres se balancent sur leur clou
   Ajouter un objet : <figure class="it objet" data-jeu="rebond"> avec une <img> détourée dedans.
   ========================================================= */
(function () {
  'use strict';
  const DUREE = { trinquer: 900, rebond: 700, roulis: 1600, balance: 1800 };
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-jeu]');
    if (!el) return;
    const jeu = el.dataset.jeu;
    el.classList.remove('joue');
    void el.offsetWidth;                       // relancer l'animation si on retouche vite
    el.classList.add('joue');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('joue'), DUREE[jeu] || 900);
  });   // phase de bulle : un clic annulé par main.js (fin de glisser) n'arrive jamais ici
})();
