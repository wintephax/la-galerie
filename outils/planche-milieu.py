#!/usr/bin/env python3
"""
LA GALERIE — fabrique le morceau du milieu de la planche de surf, celui qui se répète.

Usage :  python3 outils/planche-milieu.py img/planche.webp
Produit img/planche-milieu.webp et affiche les réglages à recopier sur le bloc .planche (index.html).

Principe : on coupe la planche à sa partie la plus large. Entre le nez et la queue on insère
autant de fois que nécessaire une bande prise au milieu de la photo, « redressée » : pour chaque
ligne, les bords (et la latte centrale s'il y en a une) sont ramenés à la même position, donc les
bords sont parfaitement droits. Les bords (rails) gardent leur épaisseur ; seul l'intérieur
s'élargit un peu. Le haut et le bas de la bande sont fondus l'un dans l'autre : la répétition
n'a pas de raccord visible.

Image attendue : planche verticale, nez en haut, fond transparent, vue de dessus.
"""
import sys
import numpy as np
from PIL import Image

RAIL = 48      # px (dans l'image) : épaisseur du rail + filet, gardée telle quelle
FONDU = 140    # px : longueur du fondu qui rend la bande répétable
BANDE = 0.20   # la bande prise va de (coupe - BANDE) à (coupe + BANDE), en fraction de la hauteur


def bords(alpha):
    """Bord gauche et droit (au sous-pixel) de chaque ligne, lissés."""
    H, W = alpha.shape
    xl = np.full(H, np.nan); xr = np.full(H, np.nan)
    for y in range(H):
        row = alpha[y]
        idx = np.where(row > .5)[0]
        if len(idx) < 20:
            continue
        l, r = idx[0], idx[-1]
        xl[y] = l - 1 + (.5 - row[l - 1]) / max(1e-3, row[l] - row[l - 1]) if l > 0 else l
        xr[y] = r + (row[r] - .5) / max(1e-3, row[r] - row[r + 1]) if r < W - 1 else r
    ok = ~np.isnan(xl)
    k = np.ones(31) / 31
    for a in (xl, xr):
        v = a[ok]
        a[ok] = np.convolve(np.pad(v, 15, mode='edge'), k, mode='valid')
    return xl, xr


def latte(rgb, xl, xr, y0, y1):
    """Position de la latte centrale (ligne claire fine) : droite ajustée, ou None s'il n'y en a pas."""
    ys, xs = [], []
    lum = rgb.sum(axis=2)
    for y in range(y0, y1, 4):
        c = int((xl[y] + xr[y]) / 2)
        seg = lum[y, c - 40:c + 40]
        if len(seg) < 80:
            continue
        i = int(np.argmax(seg))
        if seg[i] - np.median(seg) > 0.6:      # nettement plus claire que le bois autour
            ys.append(y); xs.append(c - 40 + i)
    if len(ys) < (y1 - y0) / 4 * .6:
        return None
    a, b = np.polyfit(ys, xs, 1)
    return lambda y: a * y + b


def main(src, dst):
    im = Image.open(src).convert('RGBA')
    px = np.asarray(im).astype(np.float64) / 255
    H, W = px.shape[:2]
    alpha = px[..., 3]
    pre = px.copy(); pre[..., :3] *= alpha[..., None]           # couleurs prémultipliées (bords propres)
    xl, xr = bords(alpha)

    larg = xr - xl
    zone = slice(int(H * .3), int(H * .7))
    coupe = int(H * .3) + int(np.nanargmax(larg[zone]))        # la ligne la plus large
    y0, y1 = int(coupe - BANDE * H), int(coupe + BANDE * H)
    s = latte(px[..., :3], xl, xr, y0, y1)
    XL, XR = xl[coupe], xr[coupe]
    S = s(coupe) if s else None

    xs = np.arange(W, dtype=np.float64)
    out = np.zeros((y1 - y0, W, 4))
    for j, y in enumerate(range(y0, y1)):
        src_k = [xl[y] - 30, xl[y], xl[y] + RAIL]
        dst_k = [XL - 30, XL, XL + RAIL]
        if s:
            src_k.append(s(y)); dst_k.append(S)
        src_k += [xr[y] - RAIL, xr[y], xr[y] + 30]
        dst_k += [XR - RAIL, XR, XR + 30]
        sx = np.clip(np.interp(xs, dst_k, src_k), 0, W - 1.001)
        i0 = np.floor(sx).astype(int); f = (sx - i0)[:, None]
        out[j] = pre[y, i0] * (1 - f) + pre[y, i0 + 1] * f
        out[j, xs < XL - 30] = 0; out[j, xs > XR + 30] = 0

    # Égaliser la lumière ligne par ligne (le reflet de la photo varie du haut en bas de la bande) :
    # sinon chaque répétition ferait une bande plus claire. La ligne de coupe garde sa couleur exacte.
    # (un seul facteur de luminosité par ligne, appliqué à l'intérieur seulement : les rails ne changent pas)
    x0, x1 = int(XL + RAIL), int(XR - RAIL)
    inter = out[:, x0:x1, :3].mean(axis=(1, 2))
    k = np.ones(151) / 151
    lp = np.convolve(np.pad(inter, 75, mode='edge'), k, mode='valid')
    j = coupe - y0
    fac = np.clip(lp[j] / np.maximum(lp, 1e-4), .8, 1.25)
    masque = np.clip(np.minimum(xs - x0, x1 - xs) / 24 + .5, 0, 1)   # 1 à l'intérieur, fondu vers les rails
    out[..., :3] *= 1 + (fac[:, None] - 1)[..., None] * masque[None, :, None]

    L = len(out) - FONDU
    tuile = out[:L].copy()
    for i in range(FONDU):
        t = i / FONDU; w = t * t * (3 - 2 * t)                  # fondu doux
        tuile[i] = out[L + i] * (1 - w) + out[i] * w
    # La tuile commence par la ligne de coupe (identique à la dernière ligne du nez) et finit juste
    # avant elle (donc se raccorde à la queue) : aucun raccord visible si on en pose un nombre entier.
    tuile = np.roll(tuile, -j, axis=0)
    a = tuile[..., 3:4]
    rgb = np.where(a > 1e-4, tuile[..., :3] / np.maximum(a, 1e-4), 0)
    img = np.concatenate([rgb, a], axis=2)
    Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').save(dst, 'WEBP', quality=88, method=6)

    nez = coupe / H * 100
    print(f'{dst} : {W} x {L} px  (latte {"trouvée" if s else "absente"})')
    print(f'Sur le bloc .planche : data-nez="{nez:.3f}" data-queue="{100 - nez:.3f}" data-milieu="{dst}"')


if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else 'img/planche.webp'
    dst = sys.argv[2] if len(sys.argv) > 2 else src.rsplit('.', 1)[0] + '-milieu.webp'
    main(src, dst)
