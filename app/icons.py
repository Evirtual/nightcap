# Draws the Android icons from the game's own web icons: py icons.py (needs Pillow)
# The maskable icon fills the part of Android's icon that shows (72 of 108 dp); a blurred copy fills the edge that
# only shows when a launcher moves the icon. The start screen shows the maskable icon in Android's circle.
from pathlib import Path
from PIL import Image, ImageFilter
here = Path(__file__).parent
res, game = here / 'android/app/src/main/res', here.parent
mask = Image.open(game / 'icon-maskable-512.png').convert('RGBA')
plain = Image.open(game / 'icon-512.png').convert('RGBA')
def save(im, p):
    p.parent.mkdir(parents=True, exist_ok=True); im.save(p)
for d, m in [('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)]:
    s = round(108 * m)
    save(mask.resize((s, s), Image.LANCZOS).filter(ImageFilter.GaussianBlur(s / 30)), res / f'mipmap-{d}/ic_launcher_back.png')
    front, inner = Image.new('RGBA', (s, s)), round(72 * m)
    front.paste(mask.resize((inner, inner), Image.LANCZOS), ((s - inner) // 2,) * 2)
    save(front, res / f'mipmap-{d}/ic_launcher_front.png')
    save(plain.resize((round(48 * m),) * 2, Image.LANCZOS), res / f'mipmap-{d}/ic_launcher.png')
s, inner = 864, 576   # 288 dp, of which Android shows a 192 dp circle
splash = Image.new('RGBA', (s, s)); splash.paste(mask.resize((inner, inner), Image.LANCZOS), ((s - inner) // 2,) * 2)
save(splash, res / 'drawable-xxhdpi/splash_icon.png')
print('icons drawn from', game.name)
