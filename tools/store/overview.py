"""一种或几种语言的 5 张并排总览：python overview.py <输出.jpg> <目录>..."""
import sys, glob, os
from PIL import Image
out, dirs = sys.argv[1], sys.argv[2:]
W, H, G = 324, 576, 8
rows = [sorted(glob.glob(os.path.join(d, 'shot*_*.png'))) for d in dirs]
sheet = Image.new('RGB', (5 * W + 4 * G, len(rows) * (H + G) - G), (40, 40, 40))
for r, fs in enumerate(rows):
    for i, f in enumerate(fs[:5]):
        sheet.paste(Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS), (i * (W + G), r * (H + G)))
sheet.save(out, quality=86)
print(out, sheet.size)
