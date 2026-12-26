# Draws the Android icons from the game's own web icons: py icons.py (needs Pillow)
# The middle 87% of the maskable icon fills the part of Android's icon that shows (72 of 108 dp), as on the web; a
# blurred copy fills the edge that only shows when a launcher moves the icon.
from pathlib import Path
import math, re
from PIL import Image, ImageChops, ImageFilter
here = Path(__file__).parent
res, game = here / 'android/app/src/main/res', here.parent
mask = Image.open(game / 'icon-maskable-v2-512.png').convert('RGBA')
plain = Image.open(game / 'icon-512.png').convert('RGBA')
def save(im, p):
    p.parent.mkdir(parents=True, exist_ok=True); im.save(p)
for d, m in [('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)]:
    s = round(108 * m)
    save(mask.resize((s, s), Image.LANCZOS).filter(ImageFilter.GaussianBlur(s / 30)), res / f'mipmap-{d}/ic_launcher_back.png')
    front, inner = Image.new('RGBA', (s, s)), round(72 * m / .87)   # the circle shows the middle 87%, as on the web
    front.paste(mask.resize((inner, inner), Image.LANCZOS), ((s - inner) // 2,) * 2)
    save(front, res / f'mipmap-{d}/ic_launcher_front.png')
    save(plain.resize((round(48 * m),) * 2, Image.LANCZOS), res / f'mipmap-{d}/ic_launcher.png')
s, inner = 864, 576   # 288 dp, of which Android shows a 192 dp circle
# The start screen: the logo fades out before Android's circle, onto a background of the colour at its edge, so no
# circle or box shows. The fade starts outside the maskable icon's safe zone (80%), where the picture itself ends.
logo = mask.resize((inner, inner), Image.LANCZOS)
c, r = inner / 2, inner / 2
ring = [logo.getpixel((round(c + r * .93 * math.cos(a * math.pi / 24)), round(c + r * .93 * math.sin(a * math.pi / 24)))) for a in range(48)]
edge = '#%02X%02X%02X' % tuple(round(sum(p[i] for p in ring) / len(ring)) for i in range(3))
fade = Image.new('L', (inner, inner))
fade.putdata([max(0, min(255, round(255 * (r * .98 - math.hypot(x + .5 - c, y + .5 - c)) / (r * .18)))) for y in range(inner) for x in range(inner)])
logo.putalpha(ImageChops.multiply(logo.getchannel('A'), fade))
splash = Image.new('RGBA', (s, s)); splash.paste(logo, ((s - inner) // 2,) * 2)
save(splash, res / 'drawable-xxhdpi/splash_icon.png')
colors = res / 'values/colors.xml'; x = colors.read_text(encoding='utf-8')
x = re.sub(r'\s*<color name="splash">[^<]*</color>', '', x).replace('</resources>', f'    <color name="splash">{edge}</color>\n</resources>')
colors.write_text(x, encoding='utf-8', newline='')
print('icons drawn from', game.name)
