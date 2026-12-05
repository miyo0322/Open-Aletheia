# 字体

全部是 Google 自己的字体，取自 [github.com/google/fonts](https://github.com/google/fonts)（提交 `47d54ca`），SIL Open Font License 1.1，许可证就在这个目录里。

| 文件 | 原字体 | 怎么处理的 |
|---|---|---|
| `google-sans.woff2` | `ofl/googlesans/GoogleSans[GRAD,opsz,wght].ttf` | 只留拉丁字母、拼音声调、常用标点和箭头；可变轴 opsz / wght / GRAD 全留；去掉 hinting |
| `google-sans-code.woff2` | `ofl/googlesanscode/GoogleSansCode[wght].ttf` | 只留拉丁、标点、箭头、制表符 |
| `noto-sans-sc/000–010.woff2` | `ofl/notosanssc/NotoSansSC[wght].ttf` | 字重轴收到 400–700；按 Google Fonts 自己的简体中文切法（[googlefonts/nam-files](https://github.com/googlefonts/nam-files) `slices/simplified-chinese_default.txt`）先按它的 120 片切，再按常用程度合成 11 个文件（000 最常用，005–010 是生僻字），文件少、好上传。字体里没有的码位、emoji 和带 emoji 外形的符号拿掉，留给系统的彩色 emoji |

页面里的 `@font-face`（`index.html` 的 `<style id="al-fonts">`）给每一片写了 `unicode-range`：浏览器只下载页面上真正出现的字所在的那几片。日常对话一般只用到前三四个文件。

在 CSS 里这几个字体用的别名是 `al-latin` / `al-latin-en` / `al-mono` / `al-cjk`，没有给字体改名。“Google” 和 “Google Sans” 是 Google LLC 的商标，见 `TRADEMARKS-GoogleSans.md`。
