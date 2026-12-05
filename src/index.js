/* =========================================================
   LA GALERIE — le serveur (Cloudflare Worker)

   Tout le site (public/) est servi tel quel par Cloudflare. Ce fichier ne répond
   qu'à quelques adresses :

     GET  /contenu          le contenu publié, sous forme de script : window.CONTENU = {...}
                            (la carte, les affiches, les infos, la galerie, la boutique)
     GET  /api/contenu      le même contenu en JSON (pour le back-office)
     PUT  /api/contenu      publier (mot de passe requis)
     POST /api/image        envoyer une photo (mot de passe requis) → { url: "/media/xxxx" }
     GET  /media/xxxx       une photo envoyée
     POST /api/connexion    { motDePasse } → cookie de connexion (60 jours)
     POST /api/deconnexion
     GET  /api/moi          200 si connecté, 401 sinon

   Stockage : un seul espace KV (binding LAGALERIE) : la clé "contenu", la clé
   "contenu:precedent" (la version d'avant, au cas où) et une clé "media:xxxx" par photo.
   Mot de passe : le secret MOT_DE_PASSE (réglages du Worker sur Cloudflare).
   ========================================================= */
import DEFAUT from './defaut.js';

const JOURS_CONNEXION = 60;
const MAX_CONTENU = 5 * 1024 * 1024;   // 5 Mo de texte, très large
const MAX_IMAGE = 6 * 1024 * 1024;     // le back-office réduit déjà les photos à 1600 px
const TYPES_IMAGE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname, m = req.method;
    try {
      if (p === '/contenu' && m === 'GET') return script(await lire(env));
      if (p.startsWith('/media/') && m === 'GET') return media(env, p.slice(7));
      if (p === '/api/contenu' && m === 'GET') return json(await lire(env), 200, { 'cache-control': 'no-store' });
      if (p === '/api/connexion' && m === 'POST') return connexion(req, env);
      if (p === '/api/deconnexion' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
      if (p === '/api/moi' && m === 'GET') return (await connecte(req, env)) ? json({ ok: true }) : json({ erreur: 'non connecté' }, 401);
      if (p === '/api/contenu' && m === 'PUT') return publier(req, env);
      if (p === '/api/image' && m === 'POST') return image(req, env);
      if (p.startsWith('/api/')) return json({ erreur: 'adresse inconnue' }, 404);
      return env.ASSETS.fetch(req);
    } catch (e) {
      return json({ erreur: 'problème sur le serveur', detail: String(e && e.message || e) }, 500);
    }
  },
};

/* ---------- contenu ---------- */
async function lire(env) {
  const v = env.LAGALERIE && await env.LAGALERIE.get('contenu', 'json');
  return v || DEFAUT;
}

function script(c) {
  // JSON dans un <script> : on échappe < pour qu'un texte « </script> » ne casse rien
  const j = JSON.stringify(c).replace(/</g, '\\u003c');
  return new Response(
    `window.CONTENU=${j};\nif(window.CONTENU.carte)window.CARTE=window.CONTENU.carte;\n`,
    { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate' } });
}

async function publier(req, env) {
  if (!(await connecte(req, env))) return json({ erreur: 'non connecté' }, 401);
  const txt = await req.text();
  if (txt.length > MAX_CONTENU) return json({ erreur: 'trop lourd' }, 413);
  let c;
  try { c = JSON.parse(txt); } catch (_) { return json({ erreur: 'contenu illisible' }, 400); }
  const pb = verifier(c);
  if (pb) return json({ erreur: pb }, 400);
  c.publieLe = new Date().toISOString();
  const avant = await env.LAGALERIE.get('contenu');
  if (avant) await env.LAGALERIE.put('contenu:precedent', avant);
  await env.LAGALERIE.put('contenu', JSON.stringify(c));
  return json({ ok: true, publieLe: c.publieLe });
}

// Contrôle léger : la forme générale, pour qu'une erreur ne casse jamais le site
function verifier(c) {
  if (!c || typeof c !== 'object') return 'contenu vide';
  if (!c.carte || !Array.isArray(c.carte.rubriques)) return 'la carte est manquante';
  for (const r of c.carte.rubriques) if (!r || !Array.isArray(r.plats)) return 'une rubrique de la carte est abîmée';
  for (const k of ['affiches', 'galerie', 'boutique']) if (c[k] != null && !Array.isArray(c[k])) return k + ' abîmé';
  if (c.infos != null && typeof c.infos !== 'object') return 'infos abîmées';
  return '';
}

/* ---------- photos ---------- */
async function image(req, env) {
  if (!(await connecte(req, env))) return json({ erreur: 'non connecté' }, 401);
  const type = (req.headers.get('content-type') || '').split(';')[0].trim();
  const ext = TYPES_IMAGE[type];
  if (!ext) return json({ erreur: 'ce n’est pas une image' }, 415);
  const buf = await req.arrayBuffer();
  if (!buf.byteLength) return json({ erreur: 'image vide' }, 400);
  if (buf.byteLength > MAX_IMAGE) return json({ erreur: 'image trop lourde' }, 413);
  const id = hex(crypto.getRandomValues(new Uint8Array(10))) + '.' + ext;
  await env.LAGALERIE.put('media:' + id, buf, { metadata: { type } });
  return json({ ok: true, url: '/media/' + id });
}

async function media(env, id) {
  if (!/^[a-f0-9]{20}\.(jpg|png|webp|gif)$/.test(id)) return new Response('Introuvable', { status: 404 });
  const { value, metadata } = await env.LAGALERIE.getWithMetadata('media:' + id, 'arrayBuffer');
  if (!value) return new Response('Introuvable', { status: 404 });
  return new Response(value, {
    headers: {
      'content-type': (metadata && metadata.type) || 'image/jpeg',
      // une photo ne change jamais (une nouvelle photo = une nouvelle adresse)
      'cache-control': 'public, max-age=31536000, immutable',
    },
  });
}

/* ---------- connexion : un seul mot de passe, pour la patronne / le patron ---------- */
async function connexion(req, env) {
  if (!env.MOT_DE_PASSE) return json({ erreur: 'Aucun mot de passe n’est réglé sur le serveur (secret MOT_DE_PASSE).' }, 500);
  let mdp = '';
  try { mdp = String((await req.json()).motDePasse || ''); } catch (_) {}
  if (!(await egal(mdp, env.MOT_DE_PASSE))) {
    await new Promise(r => setTimeout(r, 800));   // freine les essais à la chaîne
    return json({ erreur: 'mauvais mot de passe' }, 401);
  }
  const exp = Date.now() + JOURS_CONNEXION * 86400000;
  const jeton = exp + '.' + await signer(String(exp), env.MOT_DE_PASSE);
  return json({ ok: true }, 200, { 'set-cookie': cookie(jeton, JOURS_CONNEXION * 86400) });
}

async function connecte(req, env) {
  if (!env.MOT_DE_PASSE) return false;
  const m = /(?:^|;\s*)lg_session=([^;]+)/.exec(req.headers.get('cookie') || '');
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || !sig || +exp < Date.now()) return false;
  return egal(sig, await signer(exp, env.MOT_DE_PASSE));
}

// Changer le mot de passe déconnecte tous les téléphones : la signature en dépend.
async function signer(txt, secret) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(txt))));
}

async function egal(a, b) {   // comparaison à temps constant
  const ha = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(a));
  const hb = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(b));
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

const cookie = (v, age) => `lg_session=${encodeURIComponent(v)}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
const hex = a => [...a].map(b => b.toString(16).padStart(2, '0')).join('');
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...h } });
