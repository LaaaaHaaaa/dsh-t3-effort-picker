# dsh-t3-effort-picker

DeepSeek Harness（DSH）的模型选择器增强：**T3 风格的双栏模型选择器，加上 Codex 风格的推理强度连续滑条，以及输入框模型名右侧随强度分色的毛玻璃思考强度标签**。渠道商在左，模型在右，推理强度紧贴列表底部，不必在两层菜单间来回切换。

![DSH 实机截图：左侧渠道商栏、右侧模型列表、底部推理强度滑条](docs/picker-open.png)

输入框触发器，排列为「模型名称」+「模型名称 + 思考强度」——不再显示渠道/供应商名：

![输入框模型按钮只显示模型名 DeepSeek-V4.1-Flash，其后是琥珀暖金的毛玻璃思考强度标签 Max](docs/trigger-provider.png)

毛玻璃思考强度标签近景（浅色主题，当前档位 Max）：

![毛玻璃思考强度标签近景：Max](docs/trigger-effort-tag.png)

各强度档位使用不同色相的毛玻璃质感（从低到高由冷到暖）：`Off` 中性雾灰、`Low` 青碧、`Medium` 天蓝、`High` 紫罗兰、`Extra High / xhigh` 洋红粉、`Max` 琥珀暖金、`Auto` 青紫极光。未识别的自定义强度会按它在当前模型档位列表里的位置，从同一色阶中取不同颜色。

截图来自真实 DSH Web 会话，不是原型或合成图。图中为当时会话的实时渠道商与模型；不同账号的目录会不同。

深色主题下的面板（左侧当前选中的 `DeepSeek 账号` 以通透玻璃胶囊突出显示，无左侧彩色竖条）：

![DSH 深色主题下的模型与推理强度选择器，左侧选中 DeepSeek 账号以通透玻璃胶囊显示](docs/picker-dark.png)

底栏（`缓存命中`、上下文占用那一行）最右侧同步显示当前渠道商名称，颜色字体与缓存命中一致：

![底栏最右侧显示当前渠道商 DeepSeek 账号，与缓存命中同色](docs/dock-provider.png)

## 功能

- **输入框触发器不再堆渠道名**：按钮只保留「模型名称」+「模型名称 + 思考强度」两段信息（如 `DeepSeek-V4.1-Flash  [Max]`），渠道商只在打开面板后的左侧栏查看。模型名过长时可省略，强度标签保持完整可读。
- **模型名右侧的毛玻璃强度标签（按档位分色）**：在模型名称与下拉箭头之间显示当前生效的思考强度，每个档位有独立色相（`Off` 雾灰、`Low` 青碧、`Medium` 天蓝、`High` 紫罗兰、`Extra High` 洋红、`Max` 琥珀金、`Auto` 青紫），由半透色调折射底、`backdrop-filter` 模糊、内外高光描边、柔和光晕投影与左侧状态光点组成；浅色/深色主题分别调校，文字对比达到 AA。没有推理档位元数据的模型不显示标签，不编造档位。切换模型或用滑条调档后标签与色调实时同步。DSH 行宽不足收起模型名时，标签也一并收起。
- **左侧渠道商栏（纯名称列表）**：只列出渠道商名称（外加「收藏」一项及小星标），不显示缩写方块、数量角标等装饰。侧栏底色比面板略沉一档（浅色主题是冷调微灰，深色主题是深一档的炭黑），选中项是一枚**通透的中性玻璃胶囊**：纯白/浅灰三段微渐变 + 1px 遮罩描边（左上亮、中间微暗、右下回亮）+ 细微接触阴影 + `backdrop-filter: blur(14px) saturate(135%)`，浅色与深色主题各自独立调色；不含蓝紫/粉色色散，也不带左侧彩色竖条，文字加粗对比清晰。按 DSH 当前会话目录展示，没有硬编码渠道清单。
- **底栏显示当前渠道商**：在输入框下方状态栏（`conversation.composer.dock`，与「缓存命中」「上下文占用」同一行）的最右侧，以与「缓存命中」完全相同的三级文字色（`--dsw-alias-label-tertiary`）和字号显示当前所选渠道商名称，随切换渠道/模型实时更新；纯文字无图标、无背景胶囊，悬停时才出现轻微高亮。没选模型时不显示。
- **右侧模型列表**：无边框搜索框、渠道分组的搜索结果、模型名称和说明、当前选中勾选。按渠道查看时，已收藏模型排在前面。**用鼠标点开面板时不会自动聚焦搜索框**（不弹光标、不出焦点框），需要搜索时点一下搜索框即可；用键盘快捷键（`⌘⇧M` / `Ctrl+Shift+M`）打开时才会自动聚焦搜索框，方便直接输入。
- **收藏**：点击模型行右侧星标，固定到「收藏」视图；保存于当前浏览器的 `localStorage`，按 `provider + model id` 去重，重新打开仍保留。
- **快捷选择**：可见列表前 9 行带 `⌘1…9`（Windows/Linux 为 `Ctrl+1…9`）提示，可直接切换。`⌘⇧M` / `Ctrl+Shift+M` 在输入框聚焦时也能打开或收起面板。
- **推理强度滑条**：只在当前模型的目录元数据提供档位时出现，刻度、顺序、默认值和可选档位全部来自 DSH。拖动时实时预览，松手后才调用该会话的模型选择，写入成功才最终确认；按 `Esc`、指针取消或切换路线都不会提交草稿。
- **键盘可操作**：滑条聚焦后，`←/→/↑/↓` 逐档切换，`Home/End` 到两端；每档只提交一次，已在端点时不重复写入。输入框内 `↑/↓` 移动结果高亮，`Enter` 选择。
- **状态诚实**：目录加载、切换中、失败和安全恢复均有对应状态。失败时保留原值、面板不关闭、给出错误提示，可重试；并发切换不会让旧响应覆盖新操作。界面文字支持中文/英文，颜色取 DSH 主题 token。
- **悬浮样式不粘连**：常驻底色只属于当前正在使用的模型行（带勾选）；其他模型只在鼠标真实悬浮时短暂变色，鼠标离开即恢复。方向键选中行用描边提示，不占用底色，鼠标一动即清除。

## 从 GitHub 安装

仓库：<https://github.com/LaaaaHaaaa/dsh-t3-effort-picker>

```sh
# DSH 插件面板里直接填
github:LaaaaHaaaa/dsh-t3-effort-picker
# 或命令行
dsh plugin --profile web add github:LaaaaHaaaa/dsh-t3-effort-picker
```

## 在当前 workspace 的安装状态

已安装到当前 Web profile：

```sh
dsh plugin --profile web add link:/Users/lmy/Documents/deepseek-harness/default-workspace/dsh-t3-effort-picker
```

`~/.dsh/profiles/web/package.json` 的 `dependencies` 和 `dsh.profile.bundles` 已包含 `dsh-t3-effort-picker`，指向本目录的链接。安装后刷新 DSH Web 页面即可生效。模块清单 `engines.dsh` 为 `^0.3.0-rc.2 || ^0.4.0-alpha.1`，同时兼容 DSH `0.3.0-rc.2` 及以上 `0.3` 版本和整个 `0.4.0` 系列（含 `0.4.0-alpha.1`、`0.4.0-rc.2`、正式版 `0.4.0` 与 `0.4.1-alpha` 预发布版）；已分别在隔离的 DSH `0.3.0-rc.2` 与 `0.4.0-rc.2` 实例中实机验证。

卸载：

```sh
dsh plugin --profile web remove dsh-t3-effort-picker
```

> 替换 `conversation.input.model` 这个 composer 插槽（优先级 `-1`，覆盖内置外观），并在 `conversation.composer.dock` 追加一项当前渠道商文字（`order: 2` + `order: 1` 排到最右）。Real 目录、`/model` 命令入口和其他内置功能都保留；不修改会话日志，不改 provider 配置，不追加消息。选择结果直接走宿主 `modelDirectories.directoryFor(sessionId).select(...)`，因此与官方 `/model` 入口共享状态。

## 操作

| 位置 | 操作 | 结果 |
|---|---|---|
| 输入框模型按钮 | 点击 / `⌘⇧M` | 打开选择器 |
| 左侧栏 | 点击渠道商 | 右侧仅列出该渠道的模型 |
| 左栏「收藏」 | 点击模型星标后进入 | 查看已收藏模型，按渠道分组 |
| 搜索框 | 点击聚焦后输入模型名、模型 id、说明或渠道名 | 跨全部渠道搜索并分组；方向键 + Enter 选择；鼠标打开面板时不自动聚焦 |
| 模型行 | 点击或 `⌘1…9` | 切换模型并保留面板，便于紧接着调节强度；点击已选中的行只关闭面板。未选中的行不会残留悬浮底色 |
| 推理强度滑条 | 拖动后松手 | 预览依指针变化，松手提交一个档位 |
| 推理强度滑条 | 聚焦后方向键 / Home / End | 立即逐档提交，适合键盘和读屏 |
| `Esc` | 在滑条上第一次按，把焦点还给触发器；在面板其他位置关闭并还焦点 | 不提交草稿或未完成选择 |

### 推理强度的语义

- 当前模型必须返回 `reasoning.efforts`。如果模型没有这类元数据（如图中部分 Kimi/MiniMax 渠道条目），底部不显示滑条，UDP 不会发送虚构档位。
- `Auto` 只有在当前模型确实提供 Auto 档位时才出现为单独小按钮；进入 Auto 后拖动仅作视觉反馈，不会提交手选档位。
- DeepSeek 官方/账号路由的 `Off` 与宿主展示规则一致：默认隐藏，当前已是 Off 或元数据默认 Off 时仍显示，方便如实显示和退出。本次没有实现额外的「强制显示 Off」开关。
- 切换模型时，如果旧的手选强度在新模型同样存在（id 或规范化名称匹配）则跟随，否则用新模型自己的默认档；Auto 与无明确手动选择时直接用新模型默认档。
- 提交期间与该路线相关的操作会暂时禁用，避免连点并发；目录通知新路线后会丢弃旧请求的视觉意图，宿主值始终优先。

## 开发与验证

```sh
node --check index.js
node --check client.js
npm test                      # 在 workspace 中，测试依赖位于 ../model-picker-work/tooling
# 其他位置：先按 test/README.md 安装测试依赖并设置 T3EP_TEST_DEPS
```

- **运行时零构建、零依赖**：`client.js` 通过 `window.__ModuleLoader__.load` 注册，只用浏览器模块表提供的 `react` 与 `react-dom`；CSS 和 SVG 图标自包含。不会在运行时 `import @deepseek-ai/...` 客户端包。
- `index.js` 为满足 bundle Host 入口的 no-op；全部行为在 Web Client。
- 离线组件测试（jsdom + React 19）覆盖模型检索、收藏、推理强度滑条、强度标签联动与回滚、左侧渠道栏纯名称渲染与中性通透玻璃选中态、鼠标打开不自动聚焦搜索框、`engines.dsh` 版本区间、底栏渠道商显示（含切换同步与样式对齐）等 30 项，详见 `test/README.md`。测试工具不在插件运行时依赖中。
- 已在隔离的真实 DSH Web 实例中验证：DSH `0.3.0-rc.2` 与 `0.4.0-rc.2` 均能加载并挂载本选择器（优先级 `-1` 覆盖 `conversation.input.model`）；切换模型后右侧强度标签同步更新；在滑条上用键盘 `End`/`Home` 切档时标签与 `aria-label` 一起更新，控制台无报错；浅色与深色主题下毛玻璃标签、渠道栏中性玻璃选中态均截图自检过（DSH 0.3 与 0.4 两个实例一致）；真实鼠标打开面板后确认 `activeElement` 仍为触发器（搜索框未聚焦），点击搜索框后也无外露焦点方框。

## 边界与设计取舍

- 不提供自己的一套模型表、模型排序规则或任意强度值；所有选择都来自当前会话和当前 adapter 的目录。
- 列表内容较长时仅右侧滚动，左侧渠道栏独立滚动；面板高度受限。窄屏（<640px）从右下浮层降级为底部圆角面板，渠道栏变横向可滑条。
- 收藏只存在浏览器本地，不跨浏览器同步；不新增远端存储。
- 本次借鉴了两项目的布局和交互，没有搬运它们的右键配色面板、星尘设置菜单等与本需求无关的附加功能。
- 面板与触发器外框沿用宿主变量 `--dsw-alias-*`、`--dsw-specific-*` 跟随 DSH 明暗主题；强度标签的 7 档色相在浅色/深色下分别用专门的提亮与投影版本。注意 DSH 的 `--dsw-alias-brand-primary` 实际是中性文字色（浅色为近黑 / 深色为近白），不是蓝色；需要蓝色强调时应使用 `--dsw-alias-state-business-primary`（用于搜索框聚焦下划线与少量点缀，渠道栏选中态本身为中性通透玻璃，不使用蓝色竖条或彩色色散）。

## 目录

```text
dsh-t3-effort-picker/
├── client.js           # 唯一运行时逻辑（UI、模型检索、滑条、ARIA、状态）
├── index.js            # Host 占位入口
├── cordis.patch.yml    # bundle 插入一行
├── package.json
├── locale/{zh,en}.json # 插件元数据的双语描述
├── icon.svg            # 原创插件图标
├── docs/picker-open.png
├── docs/picker-dark.png
├── docs/dock-provider.png
├── licenses/           # 两个上游项目的 MIT 许可保留
├── test/               # 真实 React + jsdom 的组件回归测试
├── LICENSE             # MIT
└── README.md
```

## 致谢与许可

- 布局、搜索/收藏/快捷键思路来自 [yusufameri/dsh-t3-model-picker](https://github.com/yusufameri/dsh-t3-model-picker)（MIT）。
- 推理档位滑条的连续拖动、松手应用、键盘和星尘手感来自 [Microqian2th/dsh-codex-effort-slider](https://github.com/Microqian2th/dsh-codex-effort-slider)（MIT）。
- 两个项目的许可原文保留在 `licenses/`；本插件自身以 MIT 发布。DSH 及上述项目名称和商标归各自权利人所有。
