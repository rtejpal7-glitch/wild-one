"""Generate rig layers for the vector-drawn characters (tortoise, rhino, ostrich, kangaroo).

Usage: python3 -I tools/build_new_characters.py <out_assets_characters_dir>
Requires rsvg-convert. Every character is drawn facing right on an 800x840 canvas
(feet at y~830) and split into the same layers the rig uses for Milo and Bao:
tail, legBack, legFront, torso, head (+ portrait). Style cues copied from the
originals: oversized round heads, big glossy brown eyes with two highlights,
rosy blush, open happy mouth, soft gradient shading with darker rims, bandana.
"""
import os, sys, subprocess, tempfile
from PIL import Image

OUT = sys.argv[1]
CW, CH = 800, 840
SCALE = 0.42

DEFS_COMMON = '''
<filter id="blur8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
<filter id="blur3" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
<filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="1.2"/></filter>
<radialGradient id="iris" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#9a5a2a"/><stop offset=".55" stop-color="#5a3015"/><stop offset="1" stop-color="#24120a"/></radialGradient>
<linearGradient id="tongue" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8f95"/><stop offset="1" stop-color="#e2545f"/></linearGradient>
'''

def rg(id_, c0, c1, c2, cx=.38, cy=.32, r=.75):
    return f'<radialGradient id="{id_}" cx="{cx}" cy="{cy}" r="{r}"><stop offset="0" stop-color="{c0}"/><stop offset=".6" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></radialGradient>'

def lg(id_, c0, c1, vertical=True):
    xy = 'x1="0" y1="0" x2="0" y2="1"' if vertical else 'x1="0" y1="0" x2="1" y2="0"'
    return f'<linearGradient id="{id_}" {xy}><stop offset="0" stop-color="{c0}"/><stop offset="1" stop-color="{c1}"/></linearGradient>'

def eye(cx, cy, r, look=0.18):
    """Big glossy cartoon eye in the style of Milo/Bao (looking slightly toward facing)."""
    ix = cx + r * look
    return f'''
<ellipse cx="{cx}" cy="{cy}" rx="{r*1.04}" ry="{r*1.16}" fill="#fffaf4" stroke="#2a160c" stroke-width="{r*0.09}"/>
<ellipse cx="{ix}" cy="{cy+r*0.08}" rx="{r*0.82}" ry="{r*0.95}" fill="url(#iris)"/>
<ellipse cx="{ix+r*0.05}" cy="{cy+r*0.12}" rx="{r*0.45}" ry="{r*0.53}" fill="#140804"/>
<circle cx="{ix+r*0.28}" cy="{cy-r*0.3}" r="{r*0.27}" fill="#fff"/>
<circle cx="{ix-r*0.28}" cy="{cy+r*0.42}" r="{r*0.12}" fill="#fff" opacity=".9"/>
<path d="M{cx-r*0.95} {cy-r*0.55} Q{cx} {cy-r*1.35} {cx+r*0.95} {cy-r*0.55}" fill="none" stroke="#2a160c" stroke-width="{r*0.16}" stroke-linecap="round"/>'''

def brow(x, y, w, tilt=0):
    return f'<path d="M{x-w/2} {y+tilt} Q{x} {y-w*0.35} {x+w/2} {y-tilt}" fill="none" stroke="#3a2214" stroke-width="{w*0.16}" stroke-linecap="round"/>'

def blush(x, y, rx, ry):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="#ff8f8f" opacity=".55" filter="url(#blur8)"/>'

def mouth(x, y, w):
    """Open happy mouth with tongue (D-shape like the originals)."""
    h = w * 0.7
    return f'''
<path d="M{x-w/2} {y} Q{x} {y+h*0.15} {x+w/2} {y-w*0.05} Q{x+w*0.35} {y+h} {x} {y+h} Q{x-w*0.42} {y+h*0.95} {x-w/2} {y}Z" fill="#6e1b24" stroke="#3a1010" stroke-width="5" stroke-linejoin="round"/>
<path d="M{x-w*0.28} {y+h*0.75} Q{x} {y+h*0.38} {x+w*0.3} {y+h*0.7} Q{x+w*0.1} {y+h*1.0} {x-w*0.05} {y+h*0.98} Q{x-w*0.22} {y+h*0.95} {x-w*0.28} {y+h*0.75}Z" fill="url(#tongue)"/>
<path d="M{x-w*0.4} {y+h*0.06} Q{x} {y+h*0.2} {x+w*0.42} {y+h*0.0}" fill="none" stroke="#fff" stroke-width="{w*0.1}" stroke-linecap="round" opacity=".95"/>'''

def bandana(cx, y, w, c0, c1, knotx):
    """Neck bandana: front triangle + side knot with two tails (like Milo/Bao)."""
    return f'''
<path d="M{cx-w/2} {y} Q{cx} {y+28} {cx+w/2} {y-6} L{cx+w*0.18} {y+w*0.38} Q{cx+w*0.05} {y+w*0.46} {cx-w*0.06} {y+w*0.36}Z" fill="url(#band)" stroke="{c1}" stroke-width="5" stroke-linejoin="round"/>
<path d="M{knotx} {y+6} q-70 -20 -105 18 q40 -6 62 18 q-45 22 -48 60 q40 -40 92 -50Z" fill="url(#band)" stroke="{c1}" stroke-width="5" stroke-linejoin="round"/>
<ellipse cx="{knotx}" cy="{y+12}" rx="20" ry="17" fill="url(#band)" stroke="{c1}" stroke-width="5"/>
<path d="M{cx-w*0.3} {y+12} Q{cx} {y+30} {cx+w*0.3} {y+8}" fill="none" stroke="#fff" stroke-width="6" opacity=".35" stroke-linecap="round"/>'''

def svg(defs, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{CW}" height="{CH}" viewBox="0 0 {CW} {CH}"><defs>{DEFS_COMMON}{defs}</defs>{body}</svg>'


# ---------------------------------------------------------------- characters
CHARS = {}

# ---- TUCK the tortoise
def tortoise():
    defs = rg('skin', '#b9ec7a', '#79c447', '#3f8a2a') + rg('shell', '#e8b25a', '#b9772f', '#7a4a1c', .35, .3, .8) + \
        lg('belly', '#fbf3c4', '#e3d48c') + lg('band', '#ffb347', '#e8741c') + rg('legg', '#a6e06a', '#6db541', '#3f8a2a')
    ol = '#2f6a1e'
    tail = f'<path d="M190 690 Q120 700 110 735 Q150 730 205 722Z" fill="url(#skin)" stroke="{ol}" stroke-width="7" stroke-linejoin="round"/>'
    def leg(x, y, w):
        return f'''<path d="M{x-w/2} {y} Q{x-w/2-6} {y+70} {x-w/2-10} {y+92} Q{x} {y+108} {x+w/2+12} {y+92} Q{x+w/2+6} {y+70} {x+w/2} {y}Z" fill="url(#legg)" stroke="{ol}" stroke-width="7" stroke-linejoin="round"/>
<g fill="#f6f0d2" stroke="{ol}" stroke-width="4">{''.join(f'<ellipse cx="{x-w/2+8+i*(w+4)/3}" cy="{y+97}" rx="11" ry="8"/>' for i in range(3))}</g>'''
    legB = leg(320, 712, 92)
    legF = leg(510, 718, 100)
    hexes = ''.join(f'<path d="M{x} {y} l34 -20 l34 20 l0 38 l-34 20 l-34 -20Z" fill="none" stroke="#7a4a1c" stroke-width="7" opacity=".7"/>' for x, y in [(200, 590), (268, 552), (336, 548), (234, 650), (302, 618), (170, 670), (380, 600)])
    torso = f'''
<path d="M160 760 Q120 600 260 520 Q400 470 470 560 Q470 700 420 760Z" fill="url(#shell)" stroke="#5e3612" stroke-width="9" stroke-linejoin="round"/>
{hexes}
<path d="M190 600 Q230 540 300 528" fill="none" stroke="#ffe0a0" stroke-width="10" stroke-linecap="round" opacity=".6"/>
<path d="M160 760 Q290 790 430 760" fill="none" stroke="#c98b3f" stroke-width="16" stroke-linecap="round"/>
<path d="M330 560 Q560 520 600 640 Q610 740 520 770 Q400 790 330 760 Q300 660 330 560Z" fill="url(#skin)" stroke="{ol}" stroke-width="8" stroke-linejoin="round"/>
<path d="M380 585 Q545 560 565 655 Q570 735 505 752 Q420 770 385 745 Q360 665 380 585Z" fill="url(#belly)" stroke="#c9b45a" stroke-width="5"/>
<path d="M378 640 Q470 628 566 650 M384 700 Q470 690 560 705" fill="none" stroke="#c9b45a" stroke-width="5"/>
<ellipse cx="430" cy="535" rx="190" ry="40" fill="#000" opacity=".22" filter="url(#blur8)"/>
{bandana(450, 548, 250, '#ffb347', '#a8460c', 330)}'''
    head = f'''
<ellipse cx="420" cy="345" rx="262" ry="225" fill="url(#skin)" stroke="{ol}" stroke-width="10"/>
<g fill="#5aa335" opacity=".55"><ellipse cx="300" cy="190" rx="34" ry="22"/><ellipse cx="380" cy="160" rx="26" ry="18"/><ellipse cx="250" cy="260" rx="22" ry="16"/><ellipse cx="465" cy="168" rx="20" ry="14"/></g>
<path d="M330 410 Q470 330 640 400 Q660 520 520 548 Q380 560 330 470Z" fill="#e9f7b9" opacity=".85"/>
<ellipse cx="300" cy="190" rx="90" ry="40" fill="#fff" opacity=".18" filter="url(#blur8)"/>
{eye(355, 330, 78)}{eye(540, 318, 68)}
{brow(350, 228, 70, 6)}{brow(545, 222, 60, 4)}
<ellipse cx="610" cy="410" rx="9" ry="6" fill="#2f5a1c"/><ellipse cx="636" cy="402" rx="8" ry="5.5" fill="#2f5a1c"/>
{blush(270, 430, 46, 26)}{blush(612, 455, 38, 22)}
{mouth(470, 445, 120)}'''
    return dict(tail=tail, legBack=legB, legFront=legF, torso=torso, head=head, defs=defs, portrait=(170, 110, 690, 630))
CHARS['tuck'] = tortoise

# ---- ROCCO the rhino
def rhino():
    defs = rg('skin', '#dcd6ea', '#a9a2bf', '#6f6888') + lg('belly', '#ece8f4', '#c8c1d8') + lg('band', '#ffe066', '#f2b51c') + \
        lg('horn', '#fffaf0', '#d8c39a') + rg('legg', '#cfc8e0', '#9a93b2', '#6a6383')
    ol = '#4c4562'
    tail = f'''<path d="M200 680 Q150 690 140 740" fill="none" stroke="#8d86a6" stroke-width="16" stroke-linecap="round"/>
<path d="M140 735 q-18 20 -6 38 q18 -8 22 -30Z" fill="#3c3550"/>'''
    def leg(x, y, w):
        return f'''<path d="M{x-w/2} {y} L{x-w/2-4} {y+96} Q{x} {y+112} {x+w/2+4} {y+96} L{x+w/2} {y}Z" fill="url(#legg)" stroke="{ol}" stroke-width="8" stroke-linejoin="round"/>
<g fill="#f0e8d6" stroke="{ol}" stroke-width="4">{''.join(f'<path d="M{x-w/2+6+i*(w-4)/3} {y+101} q{(w-4)/6} -18 {(w-4)/3} 0Z"/>' for i in range(3))}</g>'''
    legB = leg(320, 712, 104)
    legF = leg(520, 716, 110)
    torso = f'''
<path d="M215 585 Q260 515 420 515 Q600 520 615 640 Q622 760 520 778 Q330 795 230 760 Q180 690 215 585Z" fill="url(#skin)" stroke="{ol}" stroke-width="9" stroke-linejoin="round"/>
<path d="M380 590 Q560 570 575 670 Q575 745 500 758 Q420 770 385 740 Q360 670 380 590Z" fill="url(#belly)" opacity=".9"/>
<path d="M250 610 Q300 560 380 548" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".3"/>
<path d="M245 660 q20 10 18 30 M268 610 q18 12 14 30" fill="none" stroke="#8d86a6" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="430" cy="535" rx="190" ry="40" fill="#000" opacity=".22" filter="url(#blur8)"/>
{bandana(445, 545, 280, '#ffe066', '#a87a08', 315)}'''
    head = f'''
<ellipse cx="248" cy="140" rx="46" ry="62" transform="rotate(-25 248 140)" fill="url(#skin)" stroke="{ol}" stroke-width="9"/>
<ellipse cx="252" cy="148" rx="24" ry="38" transform="rotate(-25 252 148)" fill="#f4b7c4"/>
<ellipse cx="455" cy="118" rx="44" ry="58" transform="rotate(18 455 118)" fill="url(#skin)" stroke="{ol}" stroke-width="9"/>
<ellipse cx="452" cy="126" rx="22" ry="34" transform="rotate(18 452 126)" fill="#f4b7c4"/>
<path d="M150 330 Q150 135 380 128 Q600 130 640 300 Q720 340 700 450 Q680 555 520 560 Q260 570 180 480 Q150 420 150 330Z" fill="url(#skin)" stroke="{ol}" stroke-width="10" stroke-linejoin="round"/>
<path d="M430 400 Q560 330 690 395 Q705 520 560 545 Q450 552 430 470Z" fill="#e7e1f2"/>
<path d="M600 330 Q640 215 700 160 Q700 260 676 350Z" fill="url(#horn)" stroke="#9a8460" stroke-width="7" stroke-linejoin="round"/>
<path d="M560 340 Q580 290 612 268 Q614 320 600 352Z" fill="url(#horn)" stroke="#9a8460" stroke-width="6" stroke-linejoin="round"/>
<ellipse cx="300" cy="200" rx="100" ry="40" fill="#fff" opacity=".2" filter="url(#blur8)"/>
{eye(320, 320, 73)}{eye(495, 305, 61)}
{brow(315, 222, 66, 8)}{brow(500, 222, 54, 4)}
<ellipse cx="640" cy="440" rx="11" ry="8" fill="#4c4562"/><ellipse cx="672" cy="428" rx="9" ry="7" fill="#4c4562"/>
{blush(235, 420, 46, 26)}{blush(560, 470, 36, 20)}
{mouth(510, 470, 110)}'''
    return dict(tail=tail, legBack=legB, legFront=legF, torso=torso, head=head, defs=defs, portrait=(150, 100, 710, 660))
CHARS['rocco'] = rhino

# ---- OZZIE the ostrich
def ostrich():
    defs = rg('skin', '#fbe3d6', '#efbfa8', '#c98d76') + rg('feath', '#5c5566', '#36303f', '#1d1924') + lg('beak', '#ffd27a', '#f08c1c') + \
        lg('leg', '#ffc2b8', '#e98c80') + lg('band', '#c79bff', '#7a45e6') + rg('plume', '#ffffff', '#ece8f2', '#c8c2d6')
    ol = '#2a2430'
    tail = f'''<g stroke="#a69eb8" stroke-width="5" stroke-linejoin="round">
<path d="M220 600 Q110 520 90 600 Q150 590 200 640Z" fill="url(#plume)"/>
<path d="M215 640 Q100 620 100 690 Q160 660 215 680Z" fill="url(#plume)"/>
<path d="M225 585 Q170 480 120 520 Q175 540 215 610Z" fill="url(#plume)"/></g>'''
    def leg(x, y, kx):
        return f'''<path d="M{x} {y} L{kx} {y+60} L{x+6} {y+108}" fill="none" stroke="{ol}" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M{x} {y} L{kx} {y+60} L{x+6} {y+108}" fill="none" stroke="url(#leg)" stroke-width="21" stroke-linecap="round" stroke-linejoin="round"/>
<ellipse cx="{kx}" cy="{y+60}" rx="16" ry="14" fill="#f4a59a" stroke="{ol}" stroke-width="5"/>
<path d="M{x-30} {y+116} Q{x+10} {y+96} {x+64} {y+110} Q{x+70} {y+124} {x+40} {y+124} L{x-24} {y+124} Q{x-38} {y+122} {x-30} {y+116}Z" fill="url(#leg)" stroke="{ol}" stroke-width="6" stroke-linejoin="round"/>
<path d="M{x+8} {y+118} L{x+12} {y+124}" stroke="{ol}" stroke-width="4"/>'''
    legB = leg(345, 700, 310)
    legF = leg(495, 700, 470)
    torso = f'''
<path d="M215 615 Q215 515 380 500 Q590 495 620 610 Q640 730 470 742 Q300 752 240 700 Q205 668 215 615Z" fill="url(#feath)" stroke="#120e16" stroke-width="9" stroke-linejoin="round"/>
<g fill="none" stroke="#6c6578" stroke-width="5" stroke-linecap="round" opacity=".8">
<path d="M270 600 q20 -18 42 0 M330 570 q20 -18 42 0 M300 650 q20 -18 42 0 M380 620 q20 -18 42 0 M450 590 q20 -18 42 0 M430 670 q20 -18 42 0 M510 640 q20 -18 42 0"/></g>
<path d="M265 560 Q330 520 420 515" fill="none" stroke="#8d859c" stroke-width="12" stroke-linecap="round" opacity=".5"/>
<path d="M410 498 Q430 450 470 430 Q520 460 512 510Z" fill="url(#skin)" stroke="#a87060" stroke-width="6"/>
<ellipse cx="430" cy="535" rx="190" ry="40" fill="#000" opacity=".22" filter="url(#blur8)"/>
{bandana(455, 505, 230, '#c79bff', '#4a1fa8', 345)}'''
    head = f'''
<g fill="url(#plume)" stroke="#a69eb8" stroke-width="5">
<ellipse cx="340" cy="105" rx="34" ry="62" transform="rotate(-20 340 105)"/><ellipse cx="405" cy="88" rx="32" ry="64"/><ellipse cx="465" cy="105" rx="30" ry="58" transform="rotate(22 465 105)"/></g>
<ellipse cx="410" cy="320" rx="245" ry="210" fill="url(#skin)" stroke="#a87060" stroke-width="10"/>
<g fill="#f7d4c4" opacity=".7"><circle cx="230" cy="250" r="16"/><circle cx="260" cy="210" r="12"/><circle cx="215" cy="300" r="10"/><circle cx="560" cy="200" r="12"/></g>
<ellipse cx="300" cy="180" rx="100" ry="40" fill="#fff" opacity=".3" filter="url(#blur8)"/>
{eye(345, 300, 87)}{eye(530, 290, 76)}
<g stroke="#2a160c" stroke-width="7" stroke-linecap="round"><path d="M290 222 l-12 -16 M318 212 l-5 -18 M488 218 l-9 -16 M512 210 l-3 -18"/></g>
{blush(265, 395, 44, 26)}{blush(585, 405, 34, 20)}
<path d="M455 395 Q560 360 700 392 Q718 410 698 428 Q590 470 470 460 Q440 430 455 395Z" fill="url(#beak)" stroke="#a85a08" stroke-width="8" stroke-linejoin="round"/>
<path d="M470 428 Q590 418 700 410" fill="none" stroke="#a85a08" stroke-width="6" stroke-linecap="round"/>
<path d="M480 405 Q560 385 640 392" fill="none" stroke="#fff3c4" stroke-width="7" stroke-linecap="round" opacity=".8"/>
<ellipse cx="640" cy="398" rx="7" ry="4" fill="#a85a08"/>'''
    return dict(tail=tail, legBack=legB, legFront=legF, torso=torso, head=head, defs=defs, portrait=(155, 60, 715, 620))
CHARS['ozzie'] = ostrich

# ---- KIRA the kangaroo
def kangaroo():
    defs = rg('skin', '#f2bf83', '#d38c4c', '#9a5a26') + lg('belly', '#fbe7c6', '#efcf9c') + lg('band', '#5be08a', '#1fa556') + \
        rg('legg', '#e9ac6c', '#c67d3e', '#8e5022')
    ol = '#6b3810'
    tail = f'''<path d="M260 700 Q120 720 60 805 Q50 828 82 826 Q150 790 270 760Z" fill="url(#skin)" stroke="{ol}" stroke-width="9" stroke-linejoin="round"/>
<path d="M240 712 Q150 732 90 800" fill="none" stroke="#f6c992" stroke-width="10" stroke-linecap="round" opacity=".6"/>'''
    def leg(x, y, flip=1):
        return f'''<ellipse cx="{x}" cy="{y+40}" rx="62" ry="58" fill="url(#legg)" stroke="{ol}" stroke-width="8"/>
<path d="M{x-40} {y+78} Q{x-50} {y+124} {x-20} {y+126} L{x+130} {y+126} Q{x+152} {y+118} {x+130} {y+102} Q{x+60} {y+92} {x+20} {y+80}Z" fill="url(#legg)" stroke="{ol}" stroke-width="8" stroke-linejoin="round"/>
<path d="M{x+80} {y+112} l0 12 M{x+105} {y+110} l0 14" stroke="{ol}" stroke-width="5" stroke-linecap="round"/>
<path d="M{x-30} {y+10} Q{x} {y-4} {x+30} {y+12}" fill="none" stroke="#ffe0b0" stroke-width="8" stroke-linecap="round" opacity=".5"/>'''
    legB = leg(320, 700)
    legF = leg(470, 702)
    torso = f'''
<path d="M250 600 Q260 505 410 500 Q580 505 590 630 Q600 750 470 770 Q320 785 268 730 Q240 680 250 600Z" fill="url(#skin)" stroke="{ol}" stroke-width="9" stroke-linejoin="round"/>
<path d="M360 580 Q530 560 545 660 Q550 740 470 752 Q390 762 365 720 Q345 650 360 580Z" fill="url(#belly)"/>
<path d="M378 690 Q455 720 535 690" fill="none" stroke="#c9934f" stroke-width="7" stroke-linecap="round"/>
<path d="M285 600 Q320 545 390 530" fill="none" stroke="#ffe0b0" stroke-width="12" stroke-linecap="round" opacity=".45"/>
<ellipse cx="430" cy="535" rx="190" ry="40" fill="#000" opacity=".22" filter="url(#blur8)"/>
{bandana(440, 535, 250, '#5be08a', '#0b6a32', 320)}'''
    head = f'''
<path d="M300 210 Q230 40 280 10 Q350 40 365 205Z" fill="url(#skin)" stroke="{ol}" stroke-width="9" stroke-linejoin="round"/>
<path d="M310 190 Q270 70 290 40 Q330 80 345 190Z" fill="#f6b0a4"/>
<path d="M440 195 Q470 30 530 20 Q560 70 500 215Z" fill="url(#skin)" stroke="{ol}" stroke-width="9" stroke-linejoin="round"/>
<path d="M458 190 Q480 70 520 50 Q530 100 490 200Z" fill="#f6b0a4"/>
<path d="M160 350 Q160 175 380 170 Q590 172 620 300 Q720 330 712 420 Q700 520 560 540 Q300 575 200 480 Q160 430 160 350Z" fill="url(#skin)" stroke="{ol}" stroke-width="10" stroke-linejoin="round"/>
<path d="M420 400 Q560 330 700 380 Q712 500 570 525 Q450 540 420 470Z" fill="#fbe2c0"/>
<ellipse cx="300" cy="230" rx="100" ry="38" fill="#fff" opacity=".22" filter="url(#blur8)"/>
{eye(320, 340, 76)}{eye(500, 325, 65)}
{brow(318, 240, 66, 8)}{brow(505, 238, 56, 4)}
<path d="M668 368 Q700 362 708 384 Q700 404 676 400 Q656 392 668 368Z" fill="#3a1f10"/>
<ellipse cx="686" cy="376" rx="7" ry="4" fill="#fff" opacity=".7"/>
{blush(240, 440, 44, 26)}{blush(560, 470, 36, 20)}
{mouth(540, 450, 104)}'''
    return dict(tail=tail, legBack=legB, legFront=legF, torso=torso, head=head, defs=defs, portrait=(160, 90, 720, 650))
CHARS['kira'] = kangaroo


def render(svg_text, path):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(svg_text)
    subprocess.run(['rsvg-convert', '-w', str(round(CW * SCALE)), '-h', str(round(CH * SCALE)), f.name, '-o', path], check=True)
    os.unlink(f.name)

for cid, fn in CHARS.items():
    c = fn()
    d = os.path.join(OUT, cid)
    os.makedirs(d, exist_ok=True)
    for layer in ['tail', 'legBack', 'legFront', 'torso', 'head']:
        render(svg(c['defs'], c[layer]), os.path.join(d, layer + '.png'))
    # Full composite (for previews) and portrait.
    full = svg(c['defs'], c['tail'] + c['legBack'] + c['legFront'] + c['torso'] + c['head'])
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(full)
    big = f.name.replace('.svg', '.png')
    subprocess.run(['rsvg-convert', '-w', str(CW), '-h', str(CH), f.name, '-o', big], check=True)
    Image.open(big).crop(c['portrait']).resize((192, 192), Image.LANCZOS).save(os.path.join(d, 'portrait.png'), optimize=True)
    Image.open(big).save(os.path.join('/tmp', cid + '_full.png'))
    print('built', cid)
