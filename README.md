# 字形工坊 · 字体 Face 生成器

一个纯前端、可离线使用的 `.face` 字体安装包生成器：用户上传 TrueType 字体（`.ttf`），页面会生成一套带有**自动备份、中文提示、安装、恢复**逻辑的表盘字体安装文件。

**适用设备：小米手环 9 Pro**（336 × 480）。

界面已切换为小米 **Miuix / HyperOS** 视觉语言，并使用原生 Web 移植库 **Miuix Web `1.0.0rc5`**（Apache-2.0，基于 [Miuix](https://github.com/compose-miuix-ui/miuix) `0.9.5-rc07` 的非官方 HTML/CSS/JS 移植版）：

- **真正的 Miuix 运行时**：`src/vendor/miuix` 原样内置 Miuix Web 的 `miuix.css`、`miuix.js`、`symbols.js`、`miuix-symbol.js` 与 `LICENSE`，构建时全部内联进单文件页面。根容器使用 `.miuix`，主操作使用 `.mx-btn.mx-primary`，卡片使用 `.mx-card`，输入框使用带浮动标签的原生 `.mx-field`，图标使用 `<mx-symbol>`。
- **Miuix 色板**：使用官方 light roles 的非 Monet 模式：主色 `#3482ff`、主色容器 `#5d9bff`、onPrimary `#ffffff`、次级灰 `#e6e6e6`、onSecondaryVariant `#303030`、蓝色 tint `#eaf2ff`、surface `#f7f7f7`、卡片 `#ffffff`、error `#e94634`、outline `#d9d9d9` 等；运行时未暴露的少量官方角色（primaryContainer、onErrorContainer 等）也在样式顶部补齐。页面样式只引用 `--mx-*` 角色或它们的 `color-mix()` 派生色，不再包含 Material 令牌、Material Symbols 或旧紫色方案。
- **组件与排版**：以 MiSans / 系统无衬线字体为默认字体（基础 17px），大号黑色粗标题配单一亮蓝强调色；20px 圆角白色卡片与柔和阴影、蓝色圆角图标块、灰色胶囊芯片、16px 圆角蓝色渐变主按钮、白色或淡蓝色的分组面板。表单的灰色圆角输入框、浮动小标签与聚焦时的蓝色 2px 内描边由 Miuix Web 负责。
- **图标与动效**：17 处界面图标全部换成 Miuix 自带的可变线条符号（`XiaomiWatchSquare`、`UploadCloud`、`Backup`、`PhoneBackupRestore`、`Rocket`、`CheckmarkWithCircleBottom` 等），由完整的 Miuix symbols 集在本地解码为 SVG；过渡使用 Miuix Web 的 Folme 风格 `--mx-spring-60/95` 弹簧曲线，按压反馈为 `.mx-ripple`，并继续支持 `prefers-reduced-motion`。所有资源均离线内联，不加载 CDN、外部字体或远程脚本。

![网页预览](preview.png)

生成的表盘预览图（230 × 328，默认开发者署名、资源网址与中文提示）：

![生成的表盘预览图](face-preview.png)

## 两分钟 MP4 宣传片

**最终交付的独立成片：[font-face-studio-2min.mp4](font-face-studio-2min.mp4)** — `02:00.000 / 1920 × 1080 / 30 fps / H.264 High + AAC stereo`。它不依赖网页、浏览器、联网或本地服务，可以直接在手机、电脑、电视与剪辑软件中播放。主页面右上角的「观看宣传片」和页脚入口都指向这支 MP4。

![两分钟 MP4 宣传片封面](film-poster.png)

封面来自 **00:59.60**：使用用户提供的白色 9 Pro 透明渲染图，并把本项目真实生成的 230 × 328 表盘预览图透视贴合到黑屏上；不是手绘设备假图。

- **11 个分场 / 120 秒**：冷开场用 9 Pro 渲染图提问 → 主题「给时间，换一种字体。」→ 上传 → 即时解析 → 自由定制 → **表盘预览点亮真机** → 打包、自动备份与恢复 → 用一个 `.face` 的三层内容做技术解剖 → **AGPL-3.0 开源声明** → **风险与设备损坏免责声明** → 品牌片尾。
- **指定配乐**：全程使用用户指定的 **徐梦圆《China-P》**（截取前 120 秒，0.18s 淡入、最后 2.7s 淡出）。用 librosa 分析得约 99.384 BPM / 一拍 0.6037s，章节切点和转场落在拍网格上（详见 [film-src/FILM_NOTES.md](film-src/FILM_NOTES.md)）。音乐为第三方作品，不在项目 AGPL-3.0 授权范围内；对外分发前请自行确认音乐授权。
- **必须声明均已上屏**：
  - **01:26.45–01:39.13**：大字徽章 `AGPL-3.0`，「本项目以 **AGPL-3.0** 许可证开源」，附完整许可证名称、许可要点与仓库地址。
  - **01:39.13–01:50.00**：暖橙安全提示独立成章，清晰显示 **「如若造成设备损坏，与本人无关。」** 以及「按现状提供、修改系统字体有风险、请自行评估并做好备份、使用风险自行承担」的说明。
  - 片尾字幕再次标注 `OPEN SOURCE · AGPL-3.0`、`使用风险自负` 和 `MUSIC · 徐梦圆《China-P》`。
- **真实产品镜头**：上传、解析、定制、生成结果都来自无头 Chrome 对运行的 Miuix 页面真实操作后的 2× 截图；数据采用本次 `hywh.ttf` 实际结果（HYWHenHei / 85W / 10,316 字形、嵌入字体 3,283,784 bytes、安装脚本 5,392 bytes、`.face` 3.39 MB）。
- **确定性渲染**：193 个 Web Animations 被暂停后逐帧 `seek(i/30)`，Chrome CDP 截 JPEG → ffmpeg libx264 slow / CRF20 / yuv420p。3600 帧逐帧可复现，无随机画面；输出全片后再进行 25 个以上关键帧的视觉复核、ffprobe 时长/音轨检查和抽帧回看。制作细节与重现命令见 [film-src/FILM_NOTES.md](film-src/FILM_NOTES.md)。

## 交互式 HTML 短片（附赠版本）

另保留一支 **35 秒、1920 × 1080（16:9）的纯 HTML 交互式短片** [promo.html](promo.html)，可在线逐帧拖动。它是网页附赠体验，不是本次交付的两分钟 MP4 成片；主页面入口已改为指向 MP4。

![字形工坊 HTML 宣传片封面](promo-poster.png)

- **六章叙事**：冷开场以巨大的「字」与提问「如果时间，也能换一种样子？」定调；随后依次是拖入真实 `hywh.ttf` 的 **01 上传**、出现 HYWHenHei / 85W / 10,316 字形的 **02 解析**、修改表盘名称与提示语的 **03 定制**、深蓝镜头中展示 `.face`、自动备份与恢复的 **04 生成**，最后回到 HyperOS 蓝的品牌宣言「把喜欢的字体，装进表盘。」。
- **真实素材**：画面里的白色界面不是手绘仿制，而是用无头 Chrome 对正在运行的 Miuix 页面真实上传、真实生成后的 2× 截图；深蓝镜头里的屏幕是本次运行真正生成的 230 × 328 表盘预览图。所有截图与预览图都以 data URI 内联进成品，单独发送 `promo.html` 也能播放。
- **从产品生长的视觉**：沿用 Miuix 的亮蓝 `#3482ff` / `#5d9bff`、tint `#eaf2ff`、白卡、粗体中文标题、20–34px 圆角与玻璃质感；深蓝只作为冷开场和「打包与守护」段的电影化延伸。播放器是纯视觉短片，**没有音轨**，界面中的静音图标已作说明。
- **可交互的播放器**：点击海报按钮开始；底部有 6 个可点击章节、进度拖动、播放 / 暂停 / 重播、全屏按钮与时间码。键盘 `Space` 播放或暂停、`R` 重播、`←/→` 前后跳 2 秒、`F` 全屏；播放时控件自动淡出、移动鼠标后恢复。
- **确定性时间线**：整片是一条 35.000s CSS 动画时间轴（107 个 Web Animation），无 `Math.random()`，可通过 `promo.html?capture=1&t=18.55` 精确冻结任意帧；`?capture=1&poster=1` 可得到无播放器 UI 的海报。已逐帧检查 25 个关键帧，并用 Chrome CDP 实测播放、暂停、章节跳转、拖动、结束重播与键盘导航。

## 直接使用

双击打开 [index.html](index.html) 即可，不需要安装依赖、启动服务器或联网。推荐使用较新版本的 Chrome、Edge、Firefox 或 Safari（已在 Chrome 中完成真实上传与下载测试）。

1. 把 `.ttf` 字体拖入上传区域，或点击区域选择文件。
2. 确认字体家族、字重、字形数量、实时字样与生成后的表盘预览图。
3. 按需修改“表盘名称”；“表盘 ID”会生成一个 9 位纯数字字符串。
4. 在“预览图与中文提示”中调整以下内容，左侧预览图会实时重绘：
   - **开发者署名**：默认 `exefuer`，最多 18 个字符；只显示在生成的预览图标题下方，不会出现在手环安装界面中。
   - **资源网址**：默认 `https://exefuer.github.io/Xiaomi-Band-9-Pro-font-wacthface/`，最多 96 个字符；完整绘制在预览图底部的“更多资源请访问”下方并自动换行。
   - **中文提示**：默认 `安装前自动备份原字体，安装完成后自动重启。`，最多 36 个字符；同时显示在预览图中央和手环安装界面顶部。
5. 点击“生成 .face”，再点击“下载生成的 .face”。
6. 将 `<原字体名>_字体安装.face` 发送到小米手环 9 Pro 并安装。

## 生成的文件

生成器以当前定制的 `src/template.face` 为二进制基础，页面每次生成时都会重建字体、预览图与中文安装脚本：

- `lua/font.ttf` 是上传字体的**原始字节**，不做重编码或二次压缩；字体内容可以通过逐字节比较验证。
- **表盘预览图**会被重新渲染为 230 × 328 的 BGRA32 RLE 图像并写入 `.face` 的全局预览资源：包含开发者署名、自定义资源网址、中文提示，以及统一的下载图标和“字库安装表盘”标题。预览图不是 PNG，而是设备固件可解码的 `00 04 00 00` 头 + `E0 21 A5 5A` RLE 像素流；写入后已反解验证与页面 Canvas 像素逐字节一致。
- `lua/main.lua` 已中文化并动态生成：只显示 **“安装”** 和 **“恢复”** 两个按钮，两个按钮均为带胶囊背景的可点击控件。
  - “恢复”按钮使用淡紫胶囊背景 `#e9deff` 与深紫文字，“安装”按钮使用薄荷绿胶囊背景 `#89f8c7` 与深绿文字；通过 `radius = lvgl.RADIUS_CIRCLE`、不透明背景及对称内边距形成胶囊，并保留 `CLICKABLE` 与点击事件。
  - 标题为“小米手环 9 Pro 字体安装器”，顶部显示自定义中文提示。表盘界面底部的 `@xxxx` 开发者署名已移除，不再生成旧的 `@Velvetine` 或其他 `@<开发者署名>`；开发者署名仅保留在预览图中。
  - 点击 **“安装”**：若尚无完整备份，先提示“正在自动备份当前字体”，确认备份成功后再安装；已有备份不会被重复覆盖；备份失败会显示“自动备份失败，已取消安装”并取消操作。
  - 点击 **“恢复”**：恢复之前自动备份的字体；没有备份时提示“未找到备份，请先点击「安装」”。
  - 执行过程、完成与重启等状态均使用中文提示。
- 表盘标题可自定义；表盘 ID 是纯数字字符串（界面自动生成 9 位数字，且核心层只接受 1–19 位 ASCII 数字），由字体字节和标题确定性生成，避免不同字体的表盘互相覆盖。
- 字体、预览图或脚本长度发生变化时，核心会重新计算预览和脚本的绝对偏移、脚本长度、打包长度及填充，保证安装脚本仍位于文件尾部。
- 输出文件名为 `<上传文件名去掉扩展名>_字体安装.face`。

安装器沿用原模板的替换目标：`/systemrw/font/` 与 `/system/font/` 下的 `MiSans-Demibold.ttf`、`MiSans-Medium.ttf`、`MiSans-Regular.ttf`。上传的同一份字体会写入这三个字体文件名对应的位置，而不是自动拆成不同字重。

## 输入与自定义限制

- 仅支持单个、使用 TrueType 轮廓（`glyf` 表）的 `.ttf` 文件。
- 会明确拒绝 OpenType/CFF（`OTTO`）、字体合集（`TTC`）、WOFF/WOFF2、截断或缺少必要表结构的文件。
- 字体文件最大 `0xFFFFFF` 字节，即 **15.99 MB**：`.face` 的字体资源长度字段只有 24 位。超过限制时页面会提示先换用较小字体或裁剪字形。
- 开发者署名与资源网址只写入预览位图；中文提示会同时写入预览位图和 Lua 安装脚本，Lua 中的引号与反斜线会自动转义。开发者署名或中文提示空白时分别回退到默认值，资源网址空白时回退到项目默认地址。
- 解析、预览绘制、打包、下载全部在浏览器本地完成。页面没有外部 CDN、统计脚本或上传接口。

## 项目结构

```text
font-face-generator/
├─ index.html                 # 最终交付：单文件离线网页（CSS、JS、模板均已内联）
├─ font-face-studio-2min.mp4   # 最终交付：两分钟独立宣传片（H.264 + AAC，3600 帧）
├─ film-poster.png             # 宣传片 00:59.60 的 1920 × 1080 封面帧
├─ film-storyboard.jpg         # 从最终 MP4 抽出的 38 个关键帧总览
├─ film-src/
│  ├─ FILM_NOTES.md            # 120 秒分镜、China-P 节拍分析、法务文字与渲染记录
│  ├─ film.html                # 11 个分场的 1920 × 1080 舞台
│  ├─ film.css                 # 复用镜头按新节拍重定时（源自 35s 版）
│  ├─ film-extra.css           # 9 Pro 开场、真机预览、解剖、AGPL、风险提示、片尾
│  ├─ film.js                  # 暂停的 Web Animations 时间线，seek(t) 逐帧控制
│  ├─ build_film.py            # 内联 CSS/JS/真实截图/9 Pro 渲染图 → 自包含时间线
│  ├─ render-film.cjs          # Chrome CDP 逐帧截图 → ffmpeg H.264 的确定性渲染器
│  └─ assets/
│     ├─ band9pro-render.png   # 用户提供的透明背景 9 Pro 渲染原图
│     └─ band9pro-with-face.png# 将真实 230×328 预览透视贴合屏幕后的合成图
├─ promo.html                 # 35 秒 HTML 宣传片成品（CSS/JS/真实 2× 截图全部内联）
├─ promo-poster.png           # 1920 × 1080 宣传片封面 / 海报帧
├─ promo-assets/              # 宣传片使用的真实截图源（由 Chrome 对 Miuix 页面实拍）
├─ preview.png                # 已上传字体状态的界面截图（含自定义区域与实时预览）
├─ face-preview.png           # 页面渲染并嵌入 .face 的默认 230 × 328 表盘预览图
├─ README.md
├─ src/
│  ├─ build.py                # 把源文件与模板 base64 内联为 index.html
│  ├─ core.js                 # 纯 JS：TTF 校验、元数据读取、预览 RLE 编解码、中文 Lua 生成、.face 重打包
│  ├─ preview.js              # Canvas 绘制 230 × 328 表盘预览图（署名、中文提示、网址自动换行）
│  ├─ app.js                  # 上传、拖拽、实时预览、自定义项联动、生成与下载
│  ├─ styles.css              # Miuix 角色驱动的产品布局、蓝色 Hero 与响应式规则
│  ├─ page.html               # 页面骨架与构建占位符
│  ├─ template.face           # 基础 .face 二进制模板（保留原预览与英文脚本作为回退）
│  ├─ promo/
│  │  ├─ build_promo.py       # 将 CSS、JS、4 张真实截图的 data URI 内联为 promo.html
│  │  ├─ page.html            # 六章分镜、转场层、播放器与海报的语义结构
│  │  ├─ promo.css            # 35s 关键帧时间线、Miuix 蓝电影化视觉与响应式播放器
│  │  └─ promo.js             # Web Animations 时间线播放器、章节/拖动/键盘/全屏控制
│  └─ vendor/miuix/           # Miuix Web 1.0.0rc5 原样内置（Apache-2.0）
│     ├─ miuix.css            # Miuix 主题角色、控件、卡片与玻璃样式
│     ├─ miuix.js             # 主题、字段、控件交互与 Miuix.init
│     ├─ symbols.js           # 920 个 Miuix 可变线条图标的矢量数据
│     ├─ miuix-symbol.js      # <mx-symbol> 自定义元素与 SVG 解码
│     └─ LICENSE              # Apache License 2.0
└─ tests/
   ├─ core.test.cjs           # Node 单元测试：字体、预览编解码、中文脚本、偏移重算、错误输入
   └─ e2e.cjs                 # Chrome 真实上传、自定义预览、生成、下载与内容校验
```

## 重新构建

修改 `src/` 下的源码后，在项目根目录运行：

```powershell
python src/build.py
```

构建脚本只需要 Python 3 标准库，会重新生成自包含的 `index.html`。注意：`index.html` 是最终成品，直接修改它不会被保留到下一次构建。

宣传片同样由源码构建；修改 `src/promo/` 或 `promo-assets/` 后运行：

```powershell
python src/promo/build_promo.py
```

它只需要 Python 3 标准库，会重新生成自包含的 `promo.html`（35 秒 HTML 附赠版，左上角可返回生成器）。

两分钟 MP4 使用 `film-src/` 单独制作：`build_film.py` 生成自包含时间线，`render-film.cjs` 逐帧送 ffmpeg，最后把预先按 120 秒截断/淡化的 `China-P` AAC 混入；完整步骤、音频来源说明和法律字幕文本见 [film-src/FILM_NOTES.md](film-src/FILM_NOTES.md)。成片交付物是独立 MP4；`film-src/` 的 HTML 只是为离线逐帧光栅化提供视频帧，不能替代成片。

## 自动化验证

```powershell
node tests/core.test.cjs
node tests/e2e.cjs
```

- 核心测试覆盖：原模板逐字节回退、目标字体、Arial（更小）、SimHei（更大）、UTF-8 标题截断、表盘 ID 纯数字校验、OTTO/TTC/WOFF/截断/超限错误分支。
- 预览与脚本测试覆盖：BGRA32 RLE 预览的编码/解码往返、原模板预览反解、非法 RLE 拒绝、自定义 230 × 328 预览写入、中文安装脚本生成、薄荷绿/淡紫胶囊按钮样式、`RADIUS_CIRCLE` 圆角与内边距、自定义中文提示的 Lua 转义、底部 `@xxxx` 署名已移除、脚本长度对齐和主资源偏移重算。
- 浏览器测试会启动无头 Chrome，通过真实文件输入上传 `hywh.ttf`，检查实时字样与 Canvas 预览；依次修改开发者署名、资源网址、中文提示，确认每一项都会改变预览位图并使旧结果失效。
- 测试会点击生成并下载 `.face`，从下载文件中反解预览图并计算 RGBA 的 SHA-256，与页面 Canvas 像素哈希逐字节比对；同时验证字体字节、默认中文提示、`安装/恢复` 胶囊按钮样式及旧英文 UI、旧 `@署名` 已移除。
- 随后测试上传 Arial 并生成第二份已自定义开发者、网址与中文提示的文件，验证字体缩短后的全部偏移、嵌入脚本中的自定义中文提示、开发者署名不再写入安装脚本（只影响预览位图），以及嵌入预览与自定义 Canvas 像素一致；最后验证错误 OTF 的上传提示。
- 浏览器测试还校验 Miuix Web 运行时已生效：`window.Miuix.version = 1.0.0rc5`、`--mx-primary = #3482ff`、主题切到 `data-theme="light"`、17 个 `<mx-symbol>` 已解码为真实 SVG、卡片 20px 圆角、按钮 16px 圆角，以及 `.mx-ripple` 按压涟漪的创建与自动清理。
- 端到端测试默认使用本机 Chrome 与 Windows 字体路径，可用环境变量 `CHROME_PATH`、`FONT_PATH`、`FONT_TEST_DIR` 覆盖；设置 `E2E_ARTIFACT_DIR` 可保存测试生成的 `.face` 样本用于进一步分析。另使用 Python 对 DSH 真实下载的样本做了独立 RLE 解码、Lua 中文内容检查和字体校验。

## 输出文件校验摘要

- 基础模板：`src/template.face` 3,355,700 字节，保留自动备份/恢复逻辑、原 230 × 328 预览和原英文脚本，作为结构基线。
- 页面默认生成（上传 `hywh.ttf`）：`.face` 为 3,557,224 字节；内嵌字体 3,283,784 字节（SHA-256 `6c4f9aa1…fc3fa`）与上传文件完全一致；新预览块 251,886 字节，反解为 230 × 328 且与页面 Canvas 像素相同；中文脚本数据 5,392 字节（含 UTF-8 与对齐换行），主资源位于 `0x363238`。脚本中两个胶囊按钮均带 `radius = lvgl.RADIUS_CIRCLE`、`bg_opa = lvgl.OPA(100)` 和对称内边距，不再含任何底部署名标签。
- 页面自定义生成（上传 Arial，开发者 `测试开发者`、网址 `https://example.com/custom-face/`、中文提示 `这是自定义中文提示，安装前自动备份。`）：`.face` 为 1,319,240 字节；字体 1,045,956 字节；预览块 251,737 字节；预览偏移随字体缩短正确移动到 `0x1034C4`，主资源移动到 `0x140C20`；嵌入脚本包含自定义中文提示与胶囊按钮样式，开发者署名和网址只体现在自定义预览位图中。
