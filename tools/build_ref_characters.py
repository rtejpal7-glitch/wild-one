"""Cut rig layers for Tuck, Rocco, Ozzie and Kira from the reference sheet.

Usage: python3 -I tools/build_ref_characters.py assets/source/new-roster-reference.png assets/characters
The sheet has a white background; it is removed by flood fill from the borders
(the thick black outlines keep interior whites such as eyes intact).
All coordinates below are in each character's crop space (crop box + 12 px padding).
"""
import os, sys
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
PAD = 12
BOXES = {'kira': (779, 8, 422, 487), 'tuck': (241, 65, 415, 426), 'ozzie': (851, 517, 344, 497), 'rocco': (178, 531, 564, 474)}
SCALE = 1.0  # crops are already small; keep native resolution


def remove_bg(path):
    im = np.asarray(Image.open(path).convert('RGB')).copy()
    h, w = im.shape[:2]
    white = (im.min(axis=2) > 232).astype(np.uint8)
    mask = np.zeros((h + 2, w + 2), np.uint8)
    for x, y in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if white[y, x] == 1:
            cv2.floodFill(white, mask, (x, y), 2)
    bg = (white == 2)
    # Soft edge: fade the 1px rim between background and the black outline.
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    rim = cv2.dilate(bg.astype(np.uint8), np.ones((3, 3), np.uint8)) & (~bg).astype(np.uint8)
    alpha[rim == 1] = 200
    return np.dstack([im, alpha])


def poly_mask(size, polys, blur=0):
    m = Image.new('L', size, 0)
    d = ImageDraw.Draw(m)
    for p in polys:
        d.polygon(p, fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255.0


def apply(rgba, m):
    a = rgba.copy()
    a[:, :, 3] = (a[:, :, 3].astype(np.float32) * m).astype(np.uint8)
    return a


def paint(rgba, region, fills, feather=1.5):
    """Fill a region with flat cartoon colours (matches the cel-shaded reference)."""
    h, w = rgba.shape[:2]
    lay = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    for kind, geom, col in fills:
        (d.ellipse if kind == 'ellipse' else d.polygon)(geom, fill=col)
    lay = np.asarray(lay).astype(np.float32)
    rm = poly_mask((w, h), [region], feather)[:, :, None] * (lay[:, :, 3:4] / 255.0)
    out = rgba.astype(np.float32)
    out[:, :, :3] = out[:, :, :3] * (1 - rm) + lay[:, :, :3] * rm
    out[:, :, 3] = np.maximum(out[:, :, 3], poly_mask((w, h), [region]) * 255)
    return np.clip(out, 0, 255).astype(np.uint8)


def stroke(rgba, pts, width=6, color=(5, 5, 8, 255)):
    im = Image.fromarray(rgba)
    lay = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(lay).line(pts, fill=color, width=width, joint='curve')
    im.alpha_composite(lay.filter(ImageFilter.GaussianBlur(0.6)))
    return np.asarray(im).copy()


def save(arr, ch, name):
    os.makedirs(os.path.join(OUT, ch), exist_ok=True)
    Image.fromarray(arr).save(os.path.join(OUT, ch, name + '.png'), optimize=True)


sheet = np.pad(remove_bg(SRC), ((PAD, PAD), (PAD, PAD), (0, 0)))  # transparent margin
crops = {}
for k, (x, y, w, h) in BOXES.items():
    crops[k] = sheet[y:y + h + 2 * PAD, x:x + w + 2 * PAD].copy()


def build(ch, art, layers, portrait):
    H, W = art.shape[:2]
    masks = {name: poly_mask((W, H), polys, 1.2) for name, polys in layers.items() if name != 'torso'}
    used = np.zeros((H, W), np.float32)
    for name, m in masks.items():
        save(apply(art, m), ch, name)
    # Torso = everything that is not an exclusive layer (keep overlap bands).
    torso_m = np.ones((H, W), np.float32)
    for name, polys in layers.get('torso_exclude', {}).items():
        pass
    for poly in layers['torso']:
        torso_m *= 1 - poly_mask((W, H), [poly], 1.2)
    save(apply(art, torso_m), ch, 'torso')
    x0, y0, x1, y1 = portrait
    Image.fromarray(art).crop((x0, y0, x1, y1)).resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, ch, 'portrait.png'), optimize=True)
    print(ch, (W, H))


# ---------------------------------------------------------------- KIRA (kangaroo, upright: rig arms)
k = crops['kira']
ORANGE, CREAM = (236, 140, 52, 255), (253, 222, 176, 255)
# Paint out the near arm + fist over the chest, cut the far fist outside the body.
k = paint(k, [(196, 270), (250, 262), (300, 268), (304, 300), (300, 345), (262, 352), (220, 345), (196, 318)],
          [('poly', [(180, 250), (320, 250), (320, 360), (180, 360)], ORANGE), ('ellipse', (252, 300, 336, 470), CREAM)])
k[:, :, 3] = (k[:, :, 3] * (1 - poly_mask((k.shape[1], k.shape[0]), [[(334, 262), (446, 262), (446, 356), (338, 356), (336, 320)]], 1))).astype(np.uint8)
k = stroke(k, [(333, 268), (336, 300), (337, 330), (336, 356)], 6)
k = stroke(k, [(198, 272), (196, 300), (198, 330)], 6)
build('kira', k, {
    'head': [[(70, 0), (446, 0), (446, 250), (330, 252), (280, 246), (210, 236), (150, 200), (150, 150), (70, 150)]],
    'tail': [[(0, 318), (90, 318), (130, 398), (172, 412), (176, 470), (0, 470)]],
    'legBack': [[(118, 336), (250, 336), (262, 440), (220, 446), (222, 511), (100, 511), (100, 440)]],
    'legFront': [[(268, 404), (330, 380), (380, 420), (446, 450), (446, 511), (270, 511), (262, 440)]],
    'torso': [[(70, 0), (446, 0), (446, 236), (330, 238), (280, 232), (210, 226), (150, 190), (150, 140), (70, 140)],
              [(0, 318), (90, 318), (130, 398), (172, 412), (176, 470), (0, 470)],
              [(100, 446), (222, 446), (222, 511), (100, 511)],
              [(270, 446), (446, 446), (446, 511), (270, 511)]],
}, (140, 20, 410, 290))

# ---------------------------------------------------------------- TUCK (tortoise, harness-mounted weapon)
t = crops['tuck']
build('tuck', t, {
    'head': [[(170, 0), (439, 0), (439, 252), (340, 262), (250, 252), (200, 232), (172, 175)]],
    'legBack': [[(30, 352), (122, 352), (122, 450), (30, 450)]],
    'legFront': [[(278, 330), (385, 330), (385, 450), (278, 450)]],
    'torso': [[(170, 0), (439, 0), (439, 238), (340, 248), (250, 238), (200, 218), (172, 165)],
              [(30, 370), (122, 370), (122, 450), (30, 450)],
              [(278, 360), (385, 360), (385, 450), (278, 450)]],
}, (170, 15, 440, 285))

# ---------------------------------------------------------------- ROCCO (rhino, harness-mounted weapon)
r = crops['rocco']
build('rocco', r, {
    'head': [[(228, 40), (300, 0), (588, 0), (588, 330), (470, 326), (380, 300), (300, 250), (238, 200)]],
    'tail': [[(0, 262), (112, 262), (118, 300), (60, 400), (0, 400)]],
    'legBack': [[(52, 380), (200, 380), (200, 498), (52, 498)]],
    'legFront': [[(352, 392), (488, 392), (488, 498), (352, 498)]],
    'torso': [[(228, 40), (300, 0), (588, 0), (588, 316), (470, 312), (380, 286), (300, 236), (238, 186)],
              [(0, 262), (112, 262), (118, 300), (60, 400), (0, 400)],
              [(52, 410), (200, 410), (200, 498), (52, 498)],
              [(352, 420), (488, 420), (488, 498), (352, 498)]],
}, (250, 30, 570, 350))

# ---------------------------------------------------------------- OZZIE (ostrich, wing-arms)
o = crops['ozzie']
build('ozzie', o, {
    'head': [[(140, 0), (368, 0), (368, 175), (312, 182), (306, 240), (252, 240), (244, 175), (150, 150)]],
    'tail': [[(0, 188), (160, 188), (172, 248), (118, 266), (108, 352), (0, 352)]],
    'legBack': [[(56, 368), (196, 368), (198, 521), (40, 521)]],
    'legFront': [[(186, 368), (320, 368), (330, 521), (200, 521)]],
    'torso': [[(140, 0), (368, 0), (368, 165), (312, 172), (306, 226), (252, 226), (244, 165), (150, 140)],
              [(0, 188), (160, 188), (172, 248), (118, 266), (108, 352), (0, 352)],
              [(40, 400), (330, 400), (330, 521), (40, 521)]],
}, (130, 0, 368, 238))
