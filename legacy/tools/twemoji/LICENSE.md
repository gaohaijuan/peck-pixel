# 图案来源和授权

这个目录里的 SVG 来自 **Twemoji**(https://github.com/jdecked/twemoji ,版本 15.1.0,从 jsDelivr 下载)。

- 图案授权:**CC-BY 4.0**(https://creativecommons.org/licenses/by/4.0/ )。可以商用、可以改,条件是**署名**。
- 版权:Copyright 2020 Twitter, Inc and other contributors;2023 年起由 jdecked 维护的分支继续更新。
- 我们的改动:缩成 26–34 格的像素画,合并、替换了部分颜色,加了轮廓和明暗(`tools/emoji-art.ts`)。

**署名在哪里**:游戏暂停页底部(`src/app/strings.ts` 的 `credits`)。上架时商店页的“致谢/开源声明”里也要写上同样的一句。

文件名是表情的 Unicode 码位(例如 `1f353.svg` 是草莓)。加新图案:从
`https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/<码位>.svg` 下载放进来。
