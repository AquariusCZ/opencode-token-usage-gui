<div align="center">

# OpenCode Token Usage

**每一轮到底花了多少，直接写在回复下面。**

给 **OpenCode Desktop 2.6+** 的零配置 GUI 插件（GUI 插件 API 契约 1.22；在 OpenCode Desktop 2.6.6 上开发和验证）：
按轮统计 token、缓存命中率和人民币费用，并在输入框上方显示会话汇总。仅支持桌面端，不适用于 TUI。

[![CI](https://github.com/AquariusCZ/opencode-token-usage-gui/actions/workflows/ci.yml/badge.svg)](https://github.com/AquariusCZ/opencode-token-usage-gui/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/AquariusCZ/opencode-token-usage-gui?label=release&color=111827)](https://github.com/AquariusCZ/opencode-token-usage-gui/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![OpenCode Desktop](https://img.shields.io/badge/OpenCode%20Desktop-2.6.6%2B-111827)](https://opencode.ai/)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/AquariusCZ/opencode-token-usage-gui/issues)

[安装](#安装) · [功能](#功能) · [配置](#配置) · [实现方式](#实现方式) · [常见问题](#常见问题) · [English](README.md)

</div>

```sh
opencode plugin add github:AquariusCZ/opencode-token-usage-gui
```

然后重载桌面窗口（`Ctrl/Cmd + R`），或使用 **设置 → 扩展 → 插件 → Reload** / 重启 OpenCode Desktop。
首次在 2.6 插件 API 下运行时，Desktop 会请求你确认启用插件（见[安装](#安装)）。

![OpenCode Desktop 的每轮 token footer](assets/screenshot-en.png)

*英文示意图，展示每轮 footer 和明细卡（图中没有会话胶囊），非真实会话截图。示意图使用
`popoverSide: "right"`；默认是左侧。*

> OpenCode Desktop 右上角显示的是「最近一次请求」和「整个会话累计」。
> 它不回答「这一轮花了多少」。这个插件补的就是这一行。

## 10 秒版

```text
本轮  输入 15,733 · 输出 6,250 · 缓存读 10,300,544 · 缓存命中 99.8% · 合计 10,332,638 · ¥0.288
```

鼠标悬停在行上可以打开明细卡片（由 Desktop 的 tooltip 承载）：

```text
本轮明细 · 10,332,638 tokens · ¥0.288（≈ $0.0431）
[■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■■] 99.7% 缓存读
输入 15,733      输出 6,250
推理 10,111      缓存读 10,300,544
缓存写 0         缓存命中 99.8%
21 次模型请求 · 2m 15s · 汇率 6.68 · 手动
```

点击行尾的 ⓘ 按钮可以把卡片钉住，方便阅读；再点一次 ⓘ 取消钉住。

## 为什么不直接用内置的上下文面板？

上下文面板回答的是**「现在上下文有多大」**；这个插件回答的是**「这一轮花了多少、钱花在哪」**。

| | 内置上下文面板 | 这个插件 | CLI `debug.turn_tokens` |
| --- | :---: | :---: | :---: |
| 最近一次请求 | ✅ | ❌（按轮） | — |
| 整轮合计 | ❌ | ✅ | ✅ |
| 缓存命中率 | ❌ | ✅ | — |
| 每轮费用 | ❌ | ✅ 人民币 / 美元 | ❌ |
| 每条回复下方常驻 | ❌ | ✅ | ✅ |
| 桌面 GUI 可用 | ✅ | ✅ | ❌ |

一轮不是一次请求。长任务里可能有 20 多次 assistant 请求和工具调用；只看最后一条 assistant 消息，会严重低估
这一轮的真实消耗。插件展示整轮的汇总，再把真正影响账单的几个数摆出来。

## 功能

- **按轮统计，不是按单条消息。** 一轮一个 footer，由 Desktop 渲染在 `session.message.footer` 插槽中。宿主
  按「同一用户输入 / note 边界」聚合这一轮里的所有 assistant 请求，把整轮汇总传给插槽；插件不再自己划分
  轮次，也不再监视时间线。
- **原生插槽，不注入 DOM。** footer 和卡片都是宿主的 UI 节点，跟随 Desktop 自己的主题和布局。没有选择器、
  没有注入节点、没有 body portal、没有 z-index 覆盖，应用更新时不会因为 DOM 变化而失效。
- **一张真正可读的明细卡。** 悬停 footer 打开宿主 tooltip：tokens 构成条、六格指标（输入、输出、推理、缓存读、
  缓存写、缓存命中）、请求次数、耗时和汇率来源。点行尾的 ⓘ 按钮钉住卡片，再点一次 ⓘ 取消钉住。
  `popoverSide` 选择 tooltip 的优先方向（默认 `"left"`，或 `"right"`）。
- **输入框上方是会话胶囊（composer pill）。** 会话一旦有用量，composer 上方就显示一个 `本次会话 · …`
  （英文界面为 `Session · …`）胶囊。token 总量来自会话账本——`GET /api/session/{id}` 的 `tokens` 加上全部
  后代会话的 `tokens`（任意深度的整个会话家族）——包含标题、压缩和子代理用量。后代会话是本地按 `parentID`
  从项目会话列表（`GET /api/session?project={projectID}`，没有 projectID 时用 `?directory={directory}`；
  回退：直接子会话）里找出来的。费用为会话自身的 `info.cost` 加上全部后代会话的 cost。点击胶囊在宿主的
  菜单浮层中打开会话明细卡片：构成条、六格指标、轮数/请求数/时长、`已加载`（loaded）标记和汇率行。没有
  用量时不显示胶囊。
- **对加载范围诚实。** 消息分页（每页 200 条、最多 5 页）、项目会话列表（每页 200 个、最多 5 页；回退为直接
  子会话，最多 6 页）不完整，或者会话账本不可用时，会话卡片会显示 `已加载`，提示这些计数只覆盖已加载的部分。
- **事件驱动刷新 + 退避重试。** 插件通过 v2 server HTTP API 读取数据，订阅 `session.*` 事件（白名单 +
  按会话节流）刷新；瞬时失败按 2s / 5s / 15s / 60s 退避重试，连接恢复时刷新所有已跟踪会话。插件没有轮询循环，
  也没有动画定时器——重绘由 Desktop 驱动。
- **缓存感知。** 显示缓存读和缓存命中率——DeepSeek / Anthropic 的费用差异主要在这里。
- **默认人民币。** 支持手动汇率或每日缓存汇率，原始美元放在明细卡；`"currency": "USD"` 切回美元，`"auto"`
  跟随界面语言。
- **中英双语。** 跟随应用语言自动切换。
- **紧凑 / 详细。** 默认只显示决策相关的数；`detailed` 会把推理 token 和缓存写也放到可见行；明细卡始终
  显示完整拆分。
- **零运行时依赖。** 一个提交进仓库的 CommonJS 产物（`gui/init.js`）；没有遥测、不读 API Key。插件为
  可选的汇率请求声明了 `network` 能力；使用默认手动汇率时完全不联网。
- **安静失败。** 服务端或 API 错误会被捕获，同一错误只记录一次日志（不包含消息内容），并按退避重试；
  屏幕上保留上一次正常的汇总。

## 安装

要求 **OpenCode Desktop 2.6+**，支持 GUI 插件 API（契约 1.22）。

### 30 秒版（GitHub）

```sh
opencode plugin add github:AquariusCZ/opencode-token-usage-gui
```

然后在桌面端按 `Ctrl/Cmd + R` 重载，或在 **设置 → 扩展 → 插件** 里点 **Reload**，或者重启服务：

```sh
opencode service restart
```

首次在新的 GUI 插件 API 下运行时，Desktop 会请求确认启用插件。确认框会列出插件声明能力（本插件声明了
`network`，仅在 `usdToCny: "auto"` 时使用），并按文件 SHA-256 绑定已启用的文件。由于这个哈希绑定，改动插件
目录里的任何文件都会让 Desktop 再次询问确认。

### 手动安装

```sh
git clone https://github.com/AquariusCZ/opencode-token-usage-gui.git \
  ~/.config/opencode/plugins/opencode-token-usage-gui
```

Windows PowerShell：

```powershell
git clone https://github.com/AquariusCZ/opencode-token-usage-gui.git `
  "$env:USERPROFILE\.config\opencode\plugins\opencode-token-usage-gui"
```

OpenCode 会自动发现 `~/.config/opencode/plugins/` 下的插件目录。仓库里已包含 `gui/plugin.toml` 和提交好的
`gui/init.js`，新 clone 不需要构建。如果 footer 没出现，打开 **设置 → 扩展 → 插件** 点 **Reload**，确认插件
已启用，或执行 `opencode service restart`。

### 从 0.3.x 升级

1. 更新或替换插件目录（例如 `git pull`，或重新执行 `opencode plugin add`）。
2. 删除旧的 `dist/` 目录。v0.4.0 使用 `gui/plugin.toml` + `gui/init.js`，不再发布 `dist/` 和 `assets/`。
3. 在 **设置 → 扩展 → 插件** 点 **Reload**（或重载 / 重启桌面窗口）。
4. Desktop 询问时确认启用插件——新 API 会按文件 SHA-256 绑定。

v0.4.0 不再包含也不再支持旧的 Electron `.cjs` 形态，Desktop 2.2.x 时代的版本也无法加载新插件；请使用
Desktop 2.6+。旧的动画选项（`animate`、`refreshMode`、`sampleMs`、`smoothMs`、`refreshMs`、`tweenMs`）已被
忽略，可以从配置里删掉。

### 确认安装成功

1. 确认启用后，每轮末尾出现 footer；会话有用量后，输入框上方出现 `本次会话 · …` 胶囊。
2. **设置 → 扩展 → 插件** 里有 `token-usage-gui`，开关是开的。
3. `opencode plugin list` 能看到 `token-usage-gui`。
4. 有问题时在 **设置 → 扩展 → 插件** 确认已启用 / 点 **Reload**，并检查
   `~/.local/share/opencode/log/opencode.log` 里有没有 `token-usage-gui`。

### 卸载

删掉目录并重载。只想关桌面 UI：在 **设置 → 扩展 → 插件** 里关掉开关。包安装可以用：

```sh
opencode plugin remove opencode-token-usage-gui
```

## 配置

在 `opencode.json(c)` 的插件条目里传 options：

```jsonc
{
  "plugins": [
    {
      "package": "opencode-token-usage-gui",
      "options": {
        "compact": false,
        "detailed": false,
        "showCost": true,
        "popoverSide": "left",
        "currency": "CNY",
        "usdToCny": 6.68
      }
    }
  ]
}
```

| 选项 | 默认值 | 说明 |
| --- | --- | --- |
| `compact` | `false` | 只显示输入、输出、合计、费用。 |
| `detailed` | `false` | 在可见行里额外显示推理 token 和缓存写。 |
| `showCost` | `true` | 显示每轮费用。 |
| `popoverSide` | `"left"` | 传给宿主 tooltip 的明细卡方向：`"left"` 或 `"right"`。 |
| `currency` | `"CNY"` | `"CNY"`、`"USD"` 或 `"auto"`；`auto` 在中文界面用人民币，其他语言用美元。 |
| `usdToCny` | `6.68` | 数字表示手动汇率（不联网）；`"auto"` 表示每日自动汇率（见下）。 |

0.4.0 起移除：`animate`、`refreshMode`、`sampleMs`、`smoothMs`、`refreshMs`、`tweenMs`。Desktop 现在自己
驱动重绘，插件不再有自定义的计数动画或采样循环；配置里留着这些键也会被忽略。

本地目录也可以用同样的方式配置：

```jsonc
{
  "plugins": [
    {
      "package": "./plugins/opencode-token-usage-gui",
      "options": { "compact": true }
    }
  ]
}
```

### 卡片方向

明细卡是 Desktop 的 tooltip，具体位置由宿主决定。`popoverSide` 选择传给宿主 tooltip 的方向：默认 `"left"`，
可选 `"right"`。

### 货币与汇率

应用上报的费用是美元；人民币只是**显示换算**，不是第二套计费。

- `currency: "CNY"`（默认）显示 `¥`。
- `currency: "USD"` 显示应用原始的 `$`。
- `currency: "auto"`：中文界面用人民币，其他语言用美元。
- `usdToCny: 6.68` 是手动汇率，**不联网**，结果确定。
- `usdToCny: "auto"` 时，插件通过宿主的 `Http` 服务（插件声明了 `network` 能力）从 `open.er-api.com`
  获取每日 USD→CNY 汇率，缓存在插件的 `fx` Store 里 24 小时；离线时回退到上次缓存或手动 `6.68`。
  只有这个显式选项会联网。

明细卡会明确告诉你用的是哪种汇率：

```text
汇率 6.68 · 手动
汇率 6.72 · 自动 (2026-10-30)
汇率 6.68 · 兜底
```

想让数字和账单完全一致，就把 `usdToCny` 改成你自己的计费汇率。

### 显示模式

| 模式 | 可见行 |
| --- | --- |
| 默认 | 输入 · 输出 · 缓存读 · 缓存命中 · 合计 · 费用 |
| `compact: true` | 输入 · 输出 · 合计 · 费用 |
| `detailed: true` | 输入 · 输出 · 推理 · 缓存读 · 缓存写 · 缓存命中 · 合计 · 费用 |

明细卡永远显示完整拆分，包括 tokens 构成条、请求次数和耗时。

## 数字口径

合计和 OpenCode 自己的口径一致：

```text
input + output + reasoning + cache.read + cache.write
```

- **一轮**：每个 footer 对应 Desktop 定义的一轮——同一用户输入 / note 边界内的 assistant 请求。Desktop 聚合
  这一轮的数据（input、output、reasoning、cache read、cache write、cost、steps，以及这一轮是否
  `completed`），传给 `session.message.footer` 插槽；插件只负责显示。插槽在轮次尾部渲染，位置由宿主决定。
  一轮里仍然可能包含很多次模型请求和工具调用。
- **会话**：composer 胶囊显示会话账本——`GET /api/session/{id}` 的 `tokens` 加上全部后代会话的 `tokens`
  （任意深度的整个会话家族）。后代会话通过项目会话列表按 `parentID` 本地查找
  （`GET /api/session?project={projectID}&limit=200&order=desc`，没有 projectID 时用
  `?directory={location.directory}`；回退为直接拉取的子会话）。这是整段会话的终身计费总量，包含标题/压缩、
  被 revert 的用量和子代理，因此可能大于各轮 footer 之和。费用为 `info.cost` + 每个后代会话的 `cost`；
  不再使用 Desktop 的实时会话 cost（它可能只算根会话）。轮数、请求数和时长来自已加载的对话，按用户消息
  边界划分；被 revert 边界隐藏的消息不计入这些对话统计。会话账本可用时，token 总量仍以账本为准。
- **缓存命中率**：`cache.read / (input + cache.read + cache.write)`，表示 prompt 里有多大比例来自缓存。
- **费用**：来自宿主的本轮汇总，以及会话汇总里的 `info.cost` 加后代会话 cost（美元）。人民币只是显示换算，
  不是第二套计费。
- **请求次数**：本轮 footer 显示宿主给出的 `steps`；会话卡片统计已加载对话里的 assistant 消息数。
- **耗时**：实际耗时（wall time）。本轮 footer 的耗时按已加载会话消息在该轮用户边界之间计算，消息未加载时
  省略；会话卡片的耗时是已加载对话中各轮耗时之和。
- **`已加载`（loaded）**：消息分页或会话家族列表未完成，或者会话账本不可用时，会话卡片会显示这个标记；此时
  可见计数只覆盖已加载的对话。

如果模型/供应商没有上报费用（免费模型、部分本地 provider），费用会隐藏，token 仍然显示。

## 实现方式

```text
user message
   │
   ├─ assistant request 1 ─┐
   ├─ tool call            │
   ├─ assistant request 2  ├─ 一轮（宿主插槽 props）
   ├─ tool call            │
   └─ assistant request 3 ─┘
                │
                ▼
   input + output + reasoning + cache.read + cache.write
```

1. Desktop 加载 `gui/plugin.toml`（id `token-usage-gui`、契约 1.22、`capabilities = ["network"]`、
   `[[stores]] name="fx"`），运行 `gui/init.js`——由 `src/desktop.ts` 经 esbuild 打包的单文件 CommonJS。
   插件是一个 `defineWindow` 应用，使用宿主服务 `Sessions`、`Server`、`I18n`、`Store` 和 `Http`。
2. **本轮 footer。** `ctx.AddSlot` 在 `session.message.footer` 注册 `turn-footer`（order 50）。Desktop
   每个 turn 调用一次渲染函数，传入 `sessionId`、`messageId` 和该轮汇总（`inputTokens`、`outputTokens`、
   `reasoningTokens`、`cacheReadTokens`、`cacheWriteTokens`、`cost`、`steps`、`completed`）。插件用这些
   props 生成可见行和宿主 `ui.tooltip` 明细卡；ⓘ 按钮切换钉住状态。全程不注入 DOM，也不测量 DOM。
3. **会话汇总。** 首次遇到某个会话时，插件读取它的数据并订阅 `session.*` 事件。白名单事件类型（以及
   `session.usage.*`、`session.revert.*`、`session.inbox.*`）触发按会话节流的刷新（400ms）；后代会话的事件
   会刷新所有家族成员包含该 id 的已跟踪会话，没有匹配到时 `session.created` / `session.forked` 会刷新已跟踪
   会话；`session.deleted` 清掉缓存状态并刷新家族包含该 id 的会话；服务端重连时刷新所有已跟踪会话。瞬时失败
   按 2s、5s、15s、60s 退避重试。
4. **数据来源。** 插件调用 v2 server HTTP API：`GET /api/session/{id}/message?limit=200&order=desc`，通过
   `cursor.next` 向前翻旧页（最多 5 页）；`GET /api/session/{id}` 取会话账本（`tokens`、`cost`、`revert`）；
   `GET /api/session?project={projectID}&limit=200&order=desc` 取项目会话列表（用 `cursor.next` 翻页，最多
   5 页；回退为 `?directory={directory}`，再回退为 `GET /api/session?parentID={id}&limit=200` 直接子会话，
   最多 6 页）。消息在聚合前会瘦身为 `id`、`type`、`time`、`tokens`、`cost`。
5. **聚合与胶囊。** `summarizeTranscript` 按用户消息边界折叠已加载消息，得到轮数、请求数和时长；
   `familyTotals` 从根会话出发按 `parentID` 遍历并累加全部后代会话的 tokens 和 cost；`buildSessionSummary`
   合并账本 tokens + 家族 tokens 以及 `info.cost` + 家族 cost；消息加载完成后用 `turnSpanFor` 计算本轮
   footer 的耗时。composer 胶囊（`ctx.AddComposerPill`，id `session-summary`，order 50）显示
   `本次会话 · …` 行，并通过宿主的菜单浮层打开会话明细卡片。数据不完整时卡片显示 `已加载`。
6. **汇率。** 默认手动汇率直接用常量 `6.68` 做显示换算，不发起任何请求。`usdToCny: "auto"` 且当前显示人民币
   时，插件读写插件 Store `fx`，通过宿主的 `Http` 服务（8 秒超时）请求 `open.er-api.com`；结果缓存 24 小时，
   失败时保留缓存汇率或回退到手动汇率。这是唯一的联网路径。

所有界面都用宿主的 UI 原语渲染（`ui.row`、`ui.text`、`ui.tooltip`、`ui.iconButton` 等）。没有 DOM 注入、
选择器、body portal、z-index 覆盖、`MutationObserver`、`requestAnimationFrame` 循环或 100ms 采样器；
布局、主题、焦点和重绘都由 Desktop 负责，插件只把数据变成视图节点。

## 兼容性

- 要求 **OpenCode Desktop 2.6+**，GUI 插件 API 契约 1.22。在 OpenCode Desktop **2.6.6** + Windows 11 上
  开发和验证。
- v0.4.0 取代旧的 Electron `.cjs` 形态；旧版 Desktop 无法加载，旧 Electron 构建也不再发布。
- macOS / Linux 未实测。
- OpenCode 官方仍把 GUI 插件 API 标为 experimental，契约可能随版本变化；首次启用确认按文件 SHA-256 绑定，
  改动插件文件会再次询问确认。
- 终端 TUI 不适用。

终端里请继续用 CLI 的 `debug.turn_tokens`，或者装 TUI 专用的 token 插件。

## 隐私

- 没有遥测，不读取 API Key。
- 只通过本地 v2 server API 和事件读取桌面端本就拥有的本地会话数据。
- 默认汇率是手动常量，不会在运行时请求汇率接口。
- `usdToCny: "auto"` 是唯一的联网路径：每天经宿主 `Http` 服务请求一次 `open.er-api.com`，缓存在插件 Store
  `fx` 里 24 小时。想完全离线就保持手动汇率。
- 日志只包含错误信息和状态警告，不包含消息内容。

## 常见问题

**为什么首次运行时 Desktop 要我确认启用插件？**
2.6 的 GUI 插件 API 要求运行插件前先确认。确认框会列出插件能力（本插件声明 `network`，仅在
`usdToCny: "auto"` 时使用），并按文件 SHA-256 绑定。确认后 footer 和会话胶囊才会启用；改动插件文件会再次
询问。

**会把我的 prompt 或会话数据发到哪里吗？**
不会发送会话数据。插件只通过本地 server API 读取本地会话数据。唯一的网络请求是显式开启
`usdToCny: "auto"` 时的每日 USD→CNY 汇率；默认完全离线。

**为什么按轮，不按每条消息？**
一轮里可能有很多 assistant 请求和工具循环；按单条消息显示会漏掉大部分消耗。想要更多指标可以开 `detailed`。

**整个会话的总量在哪看？**
输入框上方的会话胶囊（composer pill）就是。它是整个会话家族——会话自身加上全部后代会话（任意深度的子代理），
通过项目会话列表按 `parentID` 找出——的账本总量；点击它打开会话明细卡片，里面有构成条、六格指标、轮数、
请求数和时长。每一轮的 footer 展示该轮的份额。

**会话卡片里的 `已加载` 是什么意思？**
表示数字不完整：消息分页或会话家族列表达到页数上限，或者会话账本不可用。此时轮数、请求数和时长只覆盖
已加载的对话。

**能看到推理 token 吗？**
可以：`detailed: true`，或者直接打开明细卡。推理 token 永远在卡片里。

**能用美元吗？**
可以：`"currency": "USD"`。选择人民币时卡片仍会显示原始美元金额。

**怎么让卡片一直开着？**
点 footer 行尾的 ⓘ 按钮钉住卡片；再点一次 ⓘ 取消钉住。

**能选弹窗在左边还是右边吗？**
可以：`"popoverSide": "left"`（默认）或 `"right"`。它选择传给宿主 tooltip 的方向，具体位置由 Desktop 决定。

**为什么弹窗不会被下面的对话盖住？**
卡片是 Desktop 自己的 tooltip / 菜单浮层，不是注入到滚动时间线里的节点，层叠由宿主管理，时间线行裁不到它。
应用自身的 modal / 对话框仍可能盖在它上面。

**为什么费用是 0？**
该请求没有上报 cost。免费模型和部分本地 provider 会这样，token 统计不受影响。

**OpenCode 升级后还能用吗？**
插件使用契约 1.22 提供的宿主插槽和 composer 胶囊 API，不再依赖 DOM 选择器。但 GUI 插件 API 仍属
experimental：如果未来 Desktop 改了契约，插件需要更新。升级后 footer 或胶囊消失的话，带上 OpenCode 版本
和截图开 issue。

**汇率是怎么定的？**
默认用手动 `usdToCny`（`6.68`）。设成 `"usdToCny": "auto"` 会通过宿主 `Http` 服务每天拉一次汇率、缓存在
插件 Store `fx` 里 24 小时；失败时用上次缓存或 `6.68` 兜底。明细卡会显示汇率、来源和自动更新的日期。

**刷新频率能调吗？**
不能。0.4.0 起插件没有采样器或动画定时器——Desktop 根据自己的 turn 数据驱动重绘，会话汇总按事件节流刷新。
旧的 `animate`、`refreshMode`、`sampleMs`、`smoothMs`、`refreshMs`、`tweenMs` 选项都会被忽略。

**TUI 能用吗？**
不能。TUI 用 `debug.turn_tokens`；这个插件是给桌面 GUI 的。

**从 0.3.x 升级后插件没加载？**
确认 Desktop 是 2.6+、插件目录里有 `gui/plugin.toml` 和 `gui/init.js`、旧的 `dist/` 已删除，并在 Desktop 里
确认了启用提示。0.3.x 的 Electron 构建与 Desktop 2.6 不兼容。

## Roadmap

- 按单条 assistant 消息显示的模式。
- 明细卡里显示上下文使用率。
- 导出每轮 usage 为 CSV/JSON。
- 按供应商维护价格表，替代单一的 USD→CNY 汇率。
- 用设置面板代替 JSON options。

有想法或 PR 都欢迎。如果这个插件帮你省了一次滚动，点个 star 能让更多人找到它。

## 开发

```sh
npm install
npm run build      # src/desktop.ts -> gui/init.js（esbuild，cjs/es2021）
npm run typecheck  # tsc --noEmit -p tsconfig.json（类型来自 @opencode/plugin 2.6.6）
npm test           # 79 个测试，Node 内置 test runner
npm run check      # build + typecheck + test
```

构建把 `src/desktop.ts` 打成单个 CommonJS 文件 `gui/init.js`；`@opencode/*` 和 `@rune/*` 保持 external，
由宿主提供。`gui/init.js` 已提交。CI 运行 `npm run check`，并执行 `git diff --exit-code -- gui` 检查提交的
产物与源码同步。

目录：

```text
src/core.cjs               纯聚合 / 格式化逻辑（保留 buildTurns 等旧逻辑）
src/desktop-core.cjs       0.4.x 纯逻辑：消息分页/瘦身、summarizeTranscript、turnSpanFor、
                           buildSessionSummary、familyTotals、格式化、可见行/卡片模型
src/desktop.ts             新窗口半：defineWindow、AddSlot(session.message.footer)、AddComposerPill、
                           事件、分页、重试、汇率
gui/plugin.toml            新 GUI 插件清单（契约 1.22）
gui/init.js                构建产物（提交）
test/core.test.cjs         36 个测试
test/desktop-core.test.cjs 43 个测试
scripts/build.mjs          esbuild 打包
tsconfig.json              类型检查配置
assets/mock.html           可交互示意图
```

本地开发时，先跑 `npm run check`，再把整个插件目录同步到
`~/.config/opencode/plugins/opencode-token-usage-gui`（或者用 `opencode plugin add` / 把 `opencode.jsonc` 的
`plugins` 指到本地目录），然后在 **设置 → 扩展 → 插件** 点 **Reload**（或重载 / 重启窗口）。也可以用
`opencode-desktop --plugin-dir <folder>` 直接运行本地插件目录。由于启用决定按 SHA-256 绑定，改动插件文件后
Desktop 会再次请求确认。

## 参与贡献

- bug、兼容性报告、功能建议都可以开 issue。
- 改完 `src/` 记得重新 build 并提交 `gui/init.js`；CI 用 `git diff --exit-code -- gui` 检查。
- 提 PR 前跑一遍 `npm run check`。
- 如果是 OpenCode 升级导致 footer 或胶囊消失，请带上版本号和截图。

## License

MIT © [AquariusCZ](https://github.com/AquariusCZ)

---

[English README](README.md)
