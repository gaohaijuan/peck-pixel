# 手画关卡画(试样,还没进关卡数据)

按拼豆 / Color Ever 的做法手画的原创像素画,做法和标准见 `docs/art/level-art-standard.md`。
- `kit2.py`:分层画形状 → 自动一格纯黑外轮廓 → 按左上光上明暗 → 算同一张画里最近两色的 OKLab 差(要 ≥ 0.1,颜色盒才分得开)。
- `pix.py`:早一版的工具(草莓、甜甜圈、小猫用的)。
- 每张画一个脚本,`python3 chick.py` 输出同名 `.json`(art + palette)。

正式进游戏前(关卡量产阶段):尺寸按 `LEVEL_STANDARD.md` 的公式定,转成 `levels/src/` 的源文件,跑 `npm run levels`,并让游戏对手画的关卡按原配色显示(不走 `displayPalette()` 提鲜)。
