"""每种语言的第 2 张：从连拍 s2_XX.jpg 里挑和英文定稿（src/s2.jpg）最接近的一帧（比盘面区域，文字不同不影响），存成 src/<lang>/s2.jpg。"""
import sys, glob, shutil, os
import numpy as np
from PIL import Image
SRC = sys.argv[1]
ref = np.asarray(Image.open(os.path.join(SRC, 's2.jpg')).convert('RGB').resize((270, 480))).astype(float)
for lang in sys.argv[2:]:
    best = None
    for f in sorted(glob.glob(os.path.join(SRC, lang, 's2_*.jpg'))):
        a = np.asarray(Image.open(f).convert('RGB').resize((270, 480))).astype(float)
        d = np.abs(a[100:390] - ref[100:390]).mean()
        if best is None or d < best[0]:
            best = (d, f)
    if best:
        shutil.copy(best[1], os.path.join(SRC, lang, 's2.jpg'))
        print(lang, os.path.basename(best[1]), round(best[0], 1))
    else:
        print(lang, 'NO BURST')
