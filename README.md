<div align="center">

# Infinite Todo

一个可以钉在桌面上的极简暗色月历 —— 流动星空、沉浸翻页时钟、九个「一件事」小工具。

[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0a84ff)](#)
[![Electron](https://img.shields.io/badge/Electron-45-2b2e3a)](#)
[![License](https://img.shields.io/badge/license-MIT-30d158)](LICENSE)

</div>

![主界面](docs/screenshot-calendar.png)

> 当前版本：**1.0.0** · [更新记录](CHANGELOG.md)

## 它是什么

Infinite Todo 是一枚可以钉在桌面上的月历。把「今天做什么」压缩成一页：
流动的宇宙星空、偶尔划过的流星，原生深色窗口，可选自定义背景。
桌面看日期，沉浸看时间，小步把太大的事拆成能开始的一小步。

| 主界面 | 设置 | 沉浸时钟 |
| --- | --- | --- |
| ![](docs/screenshot-calendar.png) | ![](docs/screenshot-settings.png) | ![](docs/screenshot-clock.png) |

## 功能

- **月历首页**：农历 / 节气 / 节日，日程与待办圆点，点日期看当天详情
- **流动星空**：Canvas 多层视差星空 + 随机流星，跟随窗口尺寸自适应
- **自定义背景**：上传图片，可调适配方式 / 缩放 / 模糊 / 透明度 / 暗角，可叠加星空
- **沉浸翻页时钟**：黑底星空白字，与系统时间同步，数字翻转动画
- **倒计时**：0–99 小时任意设定，快捷 1 / 5 / 10 / 25 / 60 分钟，可暂停继续
- **小纸条模式**：一键缩成置顶窄版便签，随时写今天的事
- **小步（九个小工具）**：拆解、换个语气、读语气、估时间、倒脑子、讲明白、权衡、只做一件、冰箱出菜
- **可选 AI**：任意 OpenAI 兼容接口；未配置时全部工具有本地基础模式
- **在线日历**：只读同步 ICS 订阅（Google / Outlook / Apple / 飞书）

## 下载 & 运行

到 [Releases](https://github.com/zlhdsg/Infinite-todo/releases) 下载最新的
`Infinite-Todo-<version>-win64.zip`，解压后双击 `Infinite Todo.exe`，无需安装。

- 绿色免安装目录版；数据写入 `%LOCALAPPDATA%\InfiniteProgress\`
- 请保持解压目录完整，不要只把 exe 单独拿出来
- 未做代码签名，首次运行 SmartScreen 可能提示「未知发布者」→ 更多信息 → 仍要运行

## 从源码运行

```powershell
npm install
npm start
```

## 构建

```powershell
npm install
npm run build
```

产物在 `dist/win-unpacked/`，双击 `Infinite Todo.exe` 即可。
如果确实需要单文件便携版，可运行 `npm run build:portable`；部分 Windows /
安全软件环境会对 NSIS 自解压壳报 “NSIS Error”，此时使用目录版即可。

## 数据位置

```
%LOCALAPPDATA%\InfiniteProgress\
├── todos.json            待办
├── settings.json         窗口、模式、日历地址、AI 配置（Key 加密）
├── calendar-events.json  最近一次同步的 ICS 缓存
└── backdrop/             自定义背景图片副本
```

删除这个目录即可恢复初始状态。

## AI 配置（可选）

设置 → AI，填写任意 OpenAI 兼容服务：

| 字段 | 示例 |
| --- | --- |
| 模型地址 | `https://api.deepseek.com/v1` / `https://api.openai.com/v1` |
| 模型名 | `deepseek-chat` / `gpt-4.1-mini` |
| API Key | 只存本机，Windows 下用 DPAPI 加密 |

请求由主进程发出，渲染页面拿不到 Key。超时 30 秒，结构化校验失败自动重试一次，失败也不会白屏。

## 小步 · 九个小工具

点左上角「小步」进入。每个工具都是「填一个输入框 → 点一个按钮 → 出一块结果」，
没有聊天窗、不需要登录：

| 工具 | 做什么 |
| --- | --- |
| 拆一下 | 把一件大到不敢开始的事拆成可下钻、可勾选、可排序的步骤树 |
| 换个语气 | 同一段话换一种说法，保留事实、数字和承诺边界 |
| 读读语气 | 读一条消息的整体语气、原文依据，并给一条得体回复 |
| 估个时间 | 给「最短 — 最可能 — 最长」的区间，而不是假精确的单点 |
| 倒倒脑子 | 把脑内倾倒分成现在能做 / 先准备 / 以后再说 / 只是情绪 |
| 讲明白 | 用一句话、展开、例子和反例解释一个概念，复杂度 0–5 可调 |
| 帮我权衡 | 列出每个选项的好处、代价和适用条件，不替你做决定 |
| 只做一件 | 一次只显示一条任务，正计时、完成、拆小一点、换一条 |
| 冰箱出菜 | 用现有食材给 2–3 个方案，缺主料会直说 |

## 项目结构

```
src/
  main.js       主进程、窗口、托盘、自定义背景协议
  store.js      本地 JSON 持久化
  preload.js    contextBridge 暴露的 IPC
  ai.js         OpenAI 兼容调用与结构化校验
  tools.js      九工具逻辑与本地回退
  calendar.js   ICS 抓取与解析
  desktop.js    Win32 置底（koffi）
renderer/
  index.html    主界面
  app.js        月历与设置
  cosmos.js     星空与流星
  clock.js      沉浸时钟 / 倒计时
  tools.js      小步
  backdrop.js   自定义背景
  *.css         样式
assets/         icon / tray
tools/          图标与农历数据生成脚本
scripts/        打包后精简脚本
```

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `← → ↑ ↓` | 在日期之间移动 |
| `Home` / `End` | 本周首尾 |
| `Enter` | 打开选中日期 |
| `Esc` | 关闭详情 / 设置 / 倒计时 |
| `Ctrl + T` | 回到今天 |
| `Ctrl + ,` | 打开设置 |
| `Alt + Shift + M` | 显示 / 隐藏窗口 |

## 已知限制

- 仅 Windows 的「钉在桌面」使用原生 `SetWindowPos`，其他平台降级为普通窗口
- 在线日历是 ICS 只读订阅，不支持 OAuth 双向同步
- 未做代码签名
- 自定义背景仅支持图片（PNG / JPG / WebP / GIF / AVIF / BMP）

## License

[MIT](LICENSE)
