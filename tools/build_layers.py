"""Build layered character rig art from the full-body sprites.

Usage: python3 -I build_layers.py <assets_src_dir> <out_dir>

Produces per character (all layers share the same canvas size/origin so the
runtime rig can draw them with identical rectangles and pivot transforms):
  torso.png    body without baked-in paws, legs, head (head region feathered)
  head.png     head only (feathered neck seam)
  legBack.png  rear leg, legFront.png front leg
  tail.png     (monkey only)
  portrait.png 192x192 face crop for HUD medallions
Both characters are normalised to FACE RIGHT in source space.
"""
import sys, os, json
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
SCALE = 0.42  # output resolution relative to source art

def poly_mask(size, polys, blur=0):
    m = Image.new('L', size, 0)
    d = ImageDraw.Draw(m)
    for p in polys:
        d.polygon(p, fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255.0

def band_mask(size, y0, y1):
    """1 above y0, 0 below y1, linear ramp between."""
    w, h = size
    ys = np.arange(h, dtype=np.float32)[:, None]
    m = np.clip((y1 - ys) / max(1, (y1 - y0)), 0, 1)
    return np.repeat(m, w, axis=1)

def inpaint(rgba, polys, radius=9):
    """Paint over regions with surrounding body texture (alpha kept)."""
    arr = rgba.copy()
    h, w = arr.shape[:2]
    mask = (poly_mask((w, h), polys) > 0.5).astype(np.uint8) * 255
    rgb = arr[:, :, :3].copy()
    a = arr[:, :, 3]
    # Avoid sampling garbage colours from fully transparent pixels.
    known = (a > 200).astype(np.uint8) * 255
    fillmask = cv2.bitwise_or(mask, cv2.bitwise_not(known))
    rgb_filled = cv2.inpaint(rgb, fillmask, radius, cv2.INPAINT_TELEA)
    # Soften the painted area so it reads as smooth fur at game scale.
    soft = cv2.GaussianBlur(rgb_filled, (0, 0), 6)
    mk = cv2.GaussianBlur(mask, (0, 0), 4).astype(np.float32)[:, :, None] / 255.0
    out = rgb * (1 - mk) + (soft * 0.55 + rgb_filled * 0.45) * mk
    arr[:, :, :3] = np.clip(out, 0, 255).astype(np.uint8)
    # Inside the painted region the body is opaque.
    arr[:, :, 3] = np.maximum(a, (mask > 0).astype(np.uint8) * a.max())
    return arr


def paint(rgba, region, layers, feather=3, noise=5, seed=1):
    """Paint a region with explicit fills (list of (polygon|ellipse, colorA, colorB, axis)).
    Each fill is a shape with a vertical gradient from colorA to colorB, clipped to region."""
    arr = rgba.copy()
    h, w = arr.shape[:2]
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    for shape, ca, cb in layers:
        m = Image.new('L', (w, h), 0); d = ImageDraw.Draw(m)
        if shape[0] == 'ellipse':
            d.ellipse(shape[1], fill=255); ys = (shape[1][1], shape[1][3])
        else:
            d.polygon(shape[1], fill=255); ys = (min(p[1] for p in shape[1]), max(p[1] for p in shape[1]))
        m = m.filter(ImageFilter.GaussianBlur(9 if shape[0] == 'ellipse' else 3))
        grad = np.zeros((h, w, 4), np.float32)
        t = np.clip((np.arange(h)[:, None] - ys[0]) / max(1, ys[1] - ys[0]), 0, 1)
        for c in range(3):
            grad[:, :, c] = ca[c] * (1 - t) + cb[c] * t
        grad[:, :, 3] = np.asarray(m)
        canvas.alpha_composite(Image.fromarray(grad.astype(np.uint8)))
    fill = np.asarray(canvas).astype(np.float32)
    rng = np.random.default_rng(seed)
    n = rng.normal(0, noise, (h, w, 1)).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), 1.2)[:, :, None]
    fill[:, :, :3] = np.clip(fill[:, :, :3] + n, 0, 255)
    rm = poly_mask((w, h), [region], feather)[:, :, None] * (fill[:, :, 3:4] / 255.0)
    out = arr.astype(np.float32)
    out[:, :, :3] = out[:, :, :3] * (1 - rm) + fill[:, :, :3] * rm
    hard = poly_mask((w, h), [region], 0)
    out[:, :, 3] = np.maximum(out[:, :, 3], hard * 253)
    return np.clip(out, 0, 255).astype(np.uint8)

def cut(rgba, polys, blur=3):
    arr = rgba.copy()
    h, w = arr.shape[:2]
    m = poly_mask((w, h), polys, blur)
    arr[:, :, 3] = (arr[:, :, 3].astype(np.float32) * (1 - m)).astype(np.uint8)
    return arr

def apply(rgba, m):
    arr = rgba.copy()
    arr[:, :, 3] = (arr[:, :, 3].astype(np.float32) * m).astype(np.uint8)
    return arr

def shade_line(rgba, pts, color, width):
    """Draw a soft outline stroke (used to re-close silhouettes after cuts)."""
    im = Image.fromarray(rgba)
    lay = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    d.line(pts, fill=color, width=width, joint='curve')
    lay = lay.filter(ImageFilter.GaussianBlur(1.2))
    im.alpha_composite(lay)
    return np.asarray(im).copy()

def save(arr, name, ch):
    im = Image.fromarray(arr)
    w, h = im.size
    im = im.resize((round(w * SCALE), round(h * SCALE)), Image.LANCZOS)
    os.makedirs(os.path.join(OUT, ch), exist_ok=True)
    im.save(os.path.join(OUT, ch, name + '.png'), optimize=True)
    return im.size

meta = {}

# ---------------------------------------------------------------- MONKEY
im = np.asarray(Image.open(os.path.join(SRC, 'monkey-clean-full.png')).convert('RGBA')).copy()
H, W = im.shape[:2]
# Remove the paws baked into the illustration.
near_arm = [(378, 588), (418, 562), (470, 568), (522, 594), (558, 626), (560, 690), (515, 708), (452, 703), (404, 684), (380, 644)]
far_arm_in = [(598, 590), (628, 566), (690, 560), (694, 690), (650, 698), (612, 660)]
BROWN_D, BROWN, BROWN_L = (140, 62, 22), (178, 88, 36), (214, 124, 58)
CREAM, CREAM_D = (246, 206, 156), (226, 160, 108)
body = paint(im, near_arm, [
    (('poly', [(360, 540), (600, 540), (600, 720), (360, 720)]), BROWN_L, BROWN),
    (('ellipse', (468, 600, 680, 790)), CREAM, CREAM_D),
], feather=4)
far_sil = [(600, 560), (640, 548), (676, 572), (690, 620), (688, 668), (682, 704), (600, 704)]
body = paint(body, far_arm_in + [], [
    (('poly', [(560, 540), (720, 540), (720, 720), (560, 720)]), BROWN_L, BROWN),
    (('ellipse', (468, 600, 680, 790)), CREAM, CREAM_D),
], feather=4)
# Remove the far paw outside the torso silhouette, re-closing it with a curved edge.
body = cut(body, [[(690, 520), (820, 520), (820, 712), (683, 712), (688, 668), (691, 620), (680, 576), (660, 540)]], 2)
body = shade_line(body, [(668, 556), (684, 590), (690, 630), (687, 672), (683, 706)], (96, 40, 12, 170), 6)

neck0, neck1 = 522, 556
tail_poly = [(0, 498), (150, 500), (188, 524), (250, 542), (262, 560), (250, 600), (238, 662), (300, 684), (348, 690), (350, 770), (180, 780), (0, 760)]
tail_m = poly_mask((W, H), [tail_poly], 2)
head_m = band_mask((W, H), neck0, neck1) * (1 - tail_m)
legB_poly = [(318, 702), (470, 700), (486, 760), (488, 852), (300, 852)]
legF_poly = [(540, 726), (650, 690), (760, 720), (760, 852), (482, 852), (486, 790), (520, 760)]
legB_m = poly_mask((W, H), [legB_poly], 2)
legF_m = poly_mask((W, H), [legF_poly], 2)
# Torso keeps the thigh tops (overlap band) so rotating legs never open a gap.
thigh_keep = band_mask((W, H), 735, 760)
torso_m = np.ones((H, W), np.float32)
torso_m *= (1 - band_mask((W, H), neck0 - 4, neck0 + 2))  # head region lives on the head layer
torso_m *= (1 - tail_m)
torso_m *= (1 - poly_mask((W, H), [[(0, 0), (338, 0), (338, 536), (0, 536)]], 2))  # no ear slivers on the torso
torso_m = torso_m * (1 - (legB_m + legF_m).clip(0, 1) * (1 - thigh_keep))
meta['monkey'] = {'size': save(apply(body, torso_m), 'torso', 'monkey')}
save(apply(body, head_m), 'head', 'monkey')
save(apply(body, tail_m), 'tail', 'monkey')
save(apply(body, legB_m), 'legBack', 'monkey')
save(apply(body, legF_m), 'legFront', 'monkey')
por = Image.fromarray(im).crop((300, 120, 820, 640)).resize((192, 192), Image.LANCZOS)
por.save(os.path.join(OUT, 'monkey', 'portrait.png'), optimize=True)
Image.fromarray(body).save('/home/claude/work/debug_monkey_body.png')

# ---------------------------------------------------------------- PANDA
im = np.asarray(Image.open(os.path.join(SRC, 'panda-clean-full.png')).convert('RGBA')).copy()
H, W = im.shape[:2]
left_paw_cut = [(30, 495), (150, 495), (172, 530), (168, 590), (160, 640), (148, 676), (30, 676)]
left_paw_in = [(146, 512), (208, 516), (214, 598), (178, 652), (150, 640)]
right_paw_in = [(328, 590), (366, 562), (452, 556), (508, 578), (518, 632), (502, 684), (452, 698), (382, 694), (338, 662)]
WHITE, WHITE_D = (247, 231, 216), (230, 206, 192)
TEAL, TEAL_D = (4, 156, 174), (1, 112, 132)
BLACK = (30, 24, 27)
body = paint(im, left_paw_in, [
    (('poly', [(140, 560), (230, 560), (230, 700), (140, 700)]), WHITE, WHITE_D),
    (('poly', [(140, 500), (230, 500), (230, 548), (196, 578), (140, 562)]), TEAL, TEAL_D),
], feather=4)
body = paint(body, right_paw_in, [
    (('poly', [(320, 560), (530, 560), (530, 700), (320, 700)]), WHITE, WHITE_D),
    (('poly', [(320, 540), (530, 540), (530, 566), (420, 584), (322, 604)]), TEAL, TEAL_D),
    (('ellipse', (366, 668, 560, 790)), BLACK, BLACK),
], feather=4)
body = cut(body, [left_paw_cut], 2)
body = shade_line(body, [(168, 560), (164, 600), (161, 640), (156, 676)], (150, 120, 112, 150), 5)
neck0, neck1 = 512, 548
head_m = band_mask((W, H), neck0, neck1)
legB_poly = [(470, 690), (560, 700), (560, 835), (380, 835), (386, 760), (400, 700)]  # becomes rear leg after flip
legF_poly = [(80, 700), (250, 680), (300, 760), (300, 835), (60, 835)]
legB_m = poly_mask((W, H), [legB_poly], 2)
legF_m = poly_mask((W, H), [legF_poly], 2)
thigh_keep = band_mask((W, H), 730, 756)
torso_m = np.ones((H, W), np.float32)
torso_m *= (1 - band_mask((W, H), neck0 - 4, neck0 + 2))
torso_m *= (1 - (legB_m + legF_m).clip(0, 1) * (1 - thigh_keep))
flip = lambda a: a[:, ::-1].copy()
meta['panda'] = {'size': save(flip(apply(body, torso_m)), 'torso', 'panda')}
save(flip(apply(body, head_m)), 'head', 'panda')
save(flip(apply(body, legB_m)), 'legBack', 'panda')
save(flip(apply(body, legF_m)), 'legFront', 'panda')
por = Image.fromarray(flip(im)).crop((150, 90, 720, 660)).resize((192, 192), Image.LANCZOS)
por.save(os.path.join(OUT, 'panda', 'portrait.png'), optimize=True)
Image.fromarray(flip(body)).save('/home/claude/work/debug_panda_body.png')
print(json.dumps(meta))
