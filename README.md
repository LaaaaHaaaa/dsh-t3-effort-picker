# dsh-t3-effort-picker

DeepSeek Harness（DSH）的模型选择器增强：**T3 风格的双栏模型选择器，加上 Codex 风格的推理强度连续滑条**。渠道商在左，模型在右，推理强度紧贴列表底部，不必在两层菜单间来回切换。

![DSH 实机截图：左侧渠道商栏、右侧模型列表、底部推理强度滑条](docs/picker-open.png)

输入框胶囊（供应商全名 + 当前模型）：

![输入框模型按钮显示供应商全名 QwenWork](docs/trigger-provider.png)

截图来自真实 DSH Web 会话，不是原型或合成图。图中为当时会话的实时渠道商与模型；不同账号的目录会不同。

## 功能

- **输入框胶囊显示供应商全名**：模型按钮左侧的胶囊直接写出供应商全名（如 `QwenWork`、`officeace`、`DeepSeek 账号`），不再是 `QW`、`OF` 这类缩写。空间紧张时先压缩后面的模型名，供应商名保持完整可读。
- **左侧渠道商栏**：按 DSH 当前会话目录展示渠道商及各自的模型数量，点击只显示该渠道的模型。没有硬编码渠道清单。
- **右侧模型列表**：无边框搜索框、渠道分组的搜索结果、模型名称和说明、当前选中勾选。按渠道查看时，已收藏模型排在前面。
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

`~/.dsh/profiles/web/package.json` 的 `dependencies` 和 `dsh.profile.bundles` 已包含 `dsh-t3-effort-picker`，指向本目录的链接。安装后刷新 DSH Web 页面即可生效。模块清单支持 DSH `^0.3.0-rc.2`，开发时运行于 `0.3.0-rc.2`。

卸载：

```sh
dsh plugin --profile web remove dsh-t3-effort-picker
```

> 只替换 `conversation.input.model` 这个 composer 插槽（优先级 `-1`，覆盖内置外观）。Real 目录、`/model` 命令入口和其他内置功能都保留；不修改会话日志，不改 provider 配置，不追加消息。选择结果直接走宿主 `modelDirectories.directoryFor(sessionId).select(...)`，因此与官方 `/model` 入口共享状态。

## 操作

| 位置 | 操作 | 结果 |
|---|---|---|
| 输入框模型按钮 | 点击 / `⌘⇧M` | 打开选择器 |
| 左侧栏 | 点击渠道商 | 右侧仅列出该渠道的模型 |
| 左栏「收藏」 | 点击模型星标后进入 | 查看已收藏模型，按渠道分组 |
| 搜索框 | 输入模型名、模型 id、说明或渠道名 | 跨全部渠道搜索并分组；方向键 + Enter 选择 |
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
- 离线组件测试（jsdom + React 19）覆盖 15 项，详见 `test/README.md`。测试工具不在插件运行时依赖中。
- 已在真实 DSH Web 页面验证：插件加载；渠道栏与模型数量；搜索 `kimi` 跨渠道分组；切到 DeepSeek 账号只显示两个模型；键盘把强度 `high → xhigh` 并回写触发器和持久状态；点击切换到 `DeepSeek-V4.1-Flash 1017` 后面板继续打开并显示该模型自己的 3 个档位（另一个模型为 6 个），说明目录是动态的。真实窗口的 panel 背景不透明度和布局问题也在实机发现并修复。
- **交由你实机验证的项目**：一次真实鼠标拖拽提交（`high → xhigh/max`）、收藏 / 搜索的实机交互，以及把测试中切到的 `DeepSeek-V4.1-Flash 1017 · high` 恢复为测试前的 `DeepSeek-V4.1-Flash 1214 · high`。拖拽提交 / 取消已有 jsdom 真实 pointer 事件覆盖，但不能代替真实浏览器结论；操作步骤和边界见 workspace `model-picker-work/HANDOFF.md`。

## 边界与设计取舍

- 不提供自己的一套模型表、模型排序规则或任意强度值；所有选择都来自当前会话和当前 adapter 的目录。
- 列表内容较长时仅右侧滚动，左侧渠道栏独立滚动；面板高度受限。窄屏（<640px）从右下浮层降级为底部圆角面板，渠道栏变横向可滑条。
- 收藏只存在浏览器本地，不跨浏览器同步；不新增远端存储。
- 本次借鉴了两项目的布局和交互，没有搬运它们的右键配色面板、星尘设置菜单等与本需求无关的附加功能。
- 使用宿主变量 `--dsw-alias-*`、`--dsw-specific-*`，因此跟随 DSH 明暗主题；实机仅检查了默认深色会话，未单独跑全主题矩阵。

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
├── licenses/           # 两个上游项目的 MIT 许可保留
├── test/               # 真实 React + jsdom 的组件回归测试
├── LICENSE             # MIT
└── README.md
```

## 致谢与许可

- 布局、搜索/收藏/快捷键思路来自 [yusufameri/dsh-t3-model-picker](https://github.com/yusufameri/dsh-t3-model-picker)（MIT）。
- 推理档位滑条的连续拖动、松手应用、键盘和星尘手感来自 [Microqian2th/dsh-codex-effort-slider](https://github.com/Microqian2th/dsh-codex-effort-slider)（MIT）。
- 两个项目的许可原文保留在 `licenses/`；本插件自身以 MIT 发布。DSH 及上述项目名称和商标归各自权利人所有。
