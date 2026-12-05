/* =========================================================
   LA GALERIE — le soleil de Montalivet (module autonome)

   Calcule la vraie position du soleil (hauteur et azimut) à Montalivet,
   à l'heure réelle, et en déduit :
   - la couleur du sable : nuit bleue, heure bleue, rose de l'aube ou
     orangé du couchant, heure dorée, plein jour. Tout glisse en continu.
   - la classe `night` sur <body> quand il fait sombre (textes clairs,
     crustacés à la place des bécasseaux). Voir style.css.
   - l'ombre portée des objets : elle part à l'opposé du soleil, longue
     quand il est bas, courte à midi. Avec la boussole du téléphone
     (la même que l'océan), elle tourne avec l'appareil.
     Variables CSS posées sur <body> : --shx, --shy (direction × longueur,
     sans unité) et --sha (opacité).

     const nuit = Nuit.init({ heading: () => capDuTelephone, onChange, onLight });
     nuit.update();                 // une fois par image (peu coûteux)
     nuit.mode = 'auto' | 'aube' | 'jour' | 'couchant' | 'nuit';   // pour essayer
     nuit.shadow                    // { x, y, a } pour les dessins sur canvas
   ========================================================= */
(function () {
  'use strict';
  const RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Position du soleil : hauteur au-dessus de l'horizon et azimut (0 = nord, 90 = est), en degrés.
  // Formule astronomique simplifiée, précise à environ un demi-degré.
  function sunPosition(date, lat, lon) {
    const d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
    const gm = (357.529 + 0.98560028 * d) * RAD;
    const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(gm) + 0.020 * Math.sin(2 * gm)) * RAD;
    const e = (23.439 - 0.00000036 * d) * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ha = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * RAD - ra;
    const la = lat * RAD;
    const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) + Math.PI;
    return { alt: alt / RAD, az: ((az / RAD) % 360 + 360) % 360 };
  }
  const sunAltitude = (date, lat, lon) => sunPosition(date, lat, lon).alt;

  // Couleur du sable selon la hauteur du soleil. Le matin tire sur le rose, le soir sur l'orangé.
  const NIGHT = '#0b1426', DAY = '#efe7d8';
  const SKY = {
    soir:  [[-10, NIGHT], [-6, '#1a1d3d'], [-3, '#41294f'], [-1, '#93566a'], [0.5, '#d98a6c'], [3, '#eeb07c'], [7, '#f3cf9c'], [14, '#f1e0c0'], [22, DAY]],
    matin: [[-10, NIGHT], [-6, '#1b2344'], [-3, '#4a3560'], [-1, '#a8708a'], [0.5, '#e3a39a'], [3, '#f2c0a4'], [7, '#f5d9b8'], [14, '#f1e3cb'], [22, DAY]],
  };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  function ramp(stops, alt) {
    if (alt <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) if (alt <= stops[i][0]) {
      const [a0, c0] = stops[i - 1], [a1, c1] = stops[i];
      return mix(c0, c1, (alt - a0) / (a1 - a0));
    }
    return stops[stops.length - 1][1];
  }

  // Moments tout faits pour essayer sans attendre l'heure
  const PRESETS = { aube: { alt: 1.2, az: 105 }, jour: { alt: 46, az: 170 }, couchant: { alt: 1.8, az: 252 }, nuit: { alt: -32, az: 330 } };

  function init(options) {
    const o = Object.assign({ lat: 45.378, lon: -1.157, below: -1.5, heading: null, onChange: null, onLight: null }, options || {});
    const body = document.body;
    let mode = 'auto', night = null, sun = { alt: 45, az: 180 }, lastSand = '', lastKey = '';
    const shadow = { x: 0.5, y: 0.8, a: 0.2 };

    function setShadow() {
      const head = (o.heading && o.heading()) || 0;
      let ang, len, a;
      if (sun.alt > -4) {
        ang = (sun.az - head + 90) * RAD;                             // à l'opposé du soleil, dans le repère de l'écran
        len = clamp(1 / Math.tan(Math.max(sun.alt, 3) * RAD) * 0.42, 0.35, 3.2);
        a = 0.26 * clamp((sun.alt + 4) / 6, 0, 1);
      }
      if (!(a > 0.05)) { ang = 58 * RAD; len = 0.55; a = 0.3; }       // la nuit : une ombre courte et fixe
      const x = Math.cos(ang) * len, y = Math.sin(ang) * len;
      const key = x.toFixed(2) + ',' + y.toFixed(2) + ',' + a.toFixed(2);
      shadow.x = x; shadow.y = y; shadow.a = a;
      if (key === lastKey) return;
      lastKey = key;
      body.style.setProperty('--shx', x.toFixed(2));
      body.style.setProperty('--shy', y.toFixed(2));
      body.style.setProperty('--sha', a.toFixed(2));
    }

    function apply() {
      sun = PRESETS[mode] || sunPosition(new Date(), o.lat, o.lon);
      const n = sun.alt < o.below;
      const sand = ramp(sun.az < 180 ? SKY.matin : SKY.soir, sun.alt);
      const changed = sand !== lastSand || n !== night;
      if (sand !== lastSand) {
        lastSand = sand;
        body.style.setProperty('--sand', sand);
        body.style.setProperty('--ph', mix(sand, n ? '#8fa0c8' : '#7a6a50', 0.16));
        // reflets sur la mer : pleins la nuit, ils apparaissent dès l'heure dorée
        body.style.setProperty('--sea-glint', (n ? 1 : 0.9 * clamp((9 - sun.alt) / 9, 0, 1)).toFixed(2));
      }
      if (n !== night) {
        night = n;
        body.classList.toggle('night', n);
        if (o.onChange) o.onChange(n);
      }
      setShadow();
      if (changed && o.onLight) o.onLight({ night: n, alt: sun.alt, az: sun.az, sand });
    }
    apply();
    const timer = setInterval(apply, 60000);
    let lastT = 0;

    return {
      /** À appeler une fois par image : fait tourner les ombres avec la boussole (5 fois par seconde au plus). */
      update(now) {
        if (now == null) now = performance.now();
        if (now - lastT < 200) return;
        lastT = now; setShadow();
      },
      shadow,
      get sun() { return sun; },
      get night() { return night; },
      get mode() { return mode; },
      set mode(m) { mode = m; apply(); },
      destroy() { clearInterval(timer); },
    };
  }

  window.Nuit = { init, sunPosition, sunAltitude };
})();
