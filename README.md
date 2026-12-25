# AI 协作台

> **一个总控，三家专长。只交文件，不背聊天记录。**

这是一个本地优先的**半自动多 AI 协作工作台**：

| 角色 | 负责 | 使用入口 |
|---|---|---|
| **Gemini** | 发散、研究、找方向、出备选方案 | 你的 Google Chrome Gemini 网页 |
| **GPT** | 结构化规划、写稿、审查、发布包 | ChatGPT 网页或客户端 |
| **Antigravity** | 工程主控、写代码、跑测试、整合 | 你的 Antigravity（浏览器 Remote 或桌面 App） |
| **你 · 总控** | 定目标和优先级、验收、最终对外发布 | 本地「AI 协作台」 |

它把原来在聊天窗口之间复制粘贴的“人肉协作”，变成了**任务包 → 交接提示词 → 收件 → 验收**四步。所有提示词自动生成，所有交付物自动落盘并保留版本。

**默认不调额外 API Key，不新增按 token 的账单**；使用的是你三家账号原本的会员/免费额度，以及本机文件和浏览器。等某类任务每天都要重复跑，再迁移到 n8n、LangGraph 等自动编排。

---

## 一、立即启动

环境要求：**Node.js 18+**。运行时零第三方依赖。

```powershell
git clone https://github.com/xiha589/ai-team-workbench.git ai-team-workbench
cd ai-team-workbench
node start.mjs
```

浏览器会自动打开 **http://127.0.0.1:8790/**；看到看板后点右上角 **「＋ 新建任务」**。

- Windows 也可以直接双击 `启动协作台.cmd`。
- 其他系统可运行 `node server.mjs`，再手动打开上面的地址。
- 仓库内附 `快捷入口/`，包含 Gemini、ChatGPT、Antigravity、本地协作台四个网址。
- 任务数据默认写入当前目录的 `.workbench/`、`tasks/`、`artifacts/`、`projects/`；可选择自己的私有工作目录。

---

## 二、四步跑通一次协作

### 第 1 步：新建任务（30 秒）

点「＋ 新建任务」，填写：

- **任务标题**：一句话说清要做什么
- **目标**：希望最终拿到什么结果
- **背景与已有材料**：受众、限制、素材路径、参考链接
- **验收标准**：每行一条，越具体越好
- **参与角色**：默认三家全选，可按需取消
- **优先级 / 截止日期**：可选

创建后，系统自动生成：

```text
tasks/T-001/brief.md
tasks/T-001/prompt-gemini.md
tasks/T-001/prompt-gpt.md
tasks/T-001/prompt-antigravity.md
```

### 第 2 步：把交接提示词交给对应 AI

点任务卡片 → **「交接提示词」**：

1. 选角色（Gemini / GPT / Antigravity）
2. 点 **「复制提示词」**（该角色自动标成“处理中”）
3. 点 **「打开 AI」**（会在新标签打开对应网页）
4. 在 AI 里新建对话，粘贴提示词，等它完成

> Antigravity 如果使用桌面版并能访问本机：把本仓库所在根目录或对应 `projects/T-xxx/` 路径给它，它可以直接写文件；如果使用浏览器 Remote，直接输出最终结果再由你贴回来即可。工作区根目录与规则也写在交接提示词里。

### 第 3 步：收件（把 AI 的最终回复带回来）

AI 在浏览器里完成后：

1. 用回答下方的「复制」按钮复制最终回复
2. 回到协作台的任务 → **「收件」**
3. 选角色，把内容粘贴进文本框，点 **「保存为交付物」**
4. 如果 AI 产出了图片、PDF、ZIP、代码文件，直接点 **「上传文件」**

也可以打开共享文件夹，把文件放进 `artifacts/任务编号/角色/`。

- 文本会自动存到 `artifacts/T-xxx/<角色>/时间戳-文件名.md`
- 每次提交都保留历史，不覆盖旧版本
- 所有参与角色都至少交付一份后，任务自动进入 **「待验收」**

### 第 4 步：验收或退回

任务 → **「验收」**：

- **✓ 通过验收**：任务进入「已完成」，自动向 `DECISIONS.md` 追加一条验收通过记录
- **↩ 退回修改**：必须写清缺什么、改哪里、怎样算通过；所有已交付角色自动变为“需返工”，**下一轮交接提示词顶部会自动出现「本轮返工意见」**

历史交付物仍然保留；重新提交后任务再次进入「待验收」。

---

## 三、界面里有什么

- **看板**：待分派 / 进行中 / 待验收 / 已完成四列；可按状态筛选、搜索任务
- **任务详情**：简报、验收标准、角色状态、交接提示词、收件、验收时间线
- **复制提示词**：一键复制到剪贴板，同时把等待中的角色自动置为“处理中”
- **打开 AI**：直达 Gemini / ChatGPT / Antigravity 网页
- **收件**：粘贴回复或上传任意文件（单文件 ≤ 20MB），全部版本落盘
- **验收**：通过 / 退回 + 文字意见，自动写决策记录
- **角色说明**：侧边栏点任意角色，看它适合做什么、交付标准与提醒
- **怎么用**：右上角随时打开四步教程
- **打开共享文件夹**：一键在资源管理器查看所有任务包与交付物

---

## 四、共享目录结构

```text
ai-team/
├── 启动协作台.cmd             双击启动本地协作台并打开浏览器
├── 查看任务板.cmd             在黑窗口看当前任务列表
├── 打开共享文件夹.cmd
├── 快捷入口/                  Gemini / ChatGPT / Antigravity / 本地协作台 .url
├── AGENTS.md                  给所有 AI 与工程 Agent 的工作守则（先读这个）
├── BRIEF.md                   团队总目标、原则与当前主项目
├── ROSTER.md                  分工、交接标准、好/坏交接示例
├── HANDOFF_TEMPLATE.md        手动复制版精简交接模板
├── TASKS.md                   自动生成的人类可读任务板
├── DECISIONS.md               已拍板事项与验收记录（追加式）
├── lib/
│   ├── roles.mjs              角色定义与提示词职责
│   └── workbench.mjs          核心：任务、提示词、收件、验收
├── public/                    协作台前端（原生 HTML/CSS/JS）
├── server.mjs                 本地 HTTP 服务（仅 127.0.0.1）
├── cli.mjs                    命令行工具
├── start.mjs                  一键启动器
├── tests/                     单元测试、HTTP 测试、浏览器端到端测试、截图
├── tasks/                     每个任务的 brief 与三份提示词
├── artifacts/                 每个角色的历史交付物
├── projects/                  需要工程实现的项目代码工作区
├── .workbench/tasks.json      看板数据源（不要手改）
└── archive/                   备用归档目录
```

> `TASKS.md` 与 `tasks/T-xxx/` 随看板动作自动刷新。不要手工同时改它们和看板，避免版本分叉。

---

## 五、命令行（可选）

在 `ai-team` 文件夹打开终端：

```powershell
# 新建任务
node cli.mjs new "做一条 30 秒科普短视频" `
  --goal "围绕为什么半夜更容易饿，做一条 30 秒竖屏科普视频" `
  --acceptance "1080×1920 竖屏\n前 3 秒出现钩子\n引用至少 2 条可靠来源" `
  --context "面向抖音年轻用户；不用真人出镜" `
  --roles gemini,gpt,antigravity --priority high

# 查看任务板
node cli.mjs list

# 打印某个角色的交接提示词
node cli.mjs prompt T-001 gemini

# 收件：从剪贴板收 Gemini 的回答
node cli.mjs intake T-001 gemini --clipboard --name research.md

# 收件：从本地文件收 Antigravity 的报告或任意文件
node cli.mjs intake T-001 antigravity --file "artifacts/T-001/antigravity/handoff.md"

# 验收
node cli.mjs review T-001 accept --note "三份交付齐全，可进入拍摄"

# 退回修改
node cli.mjs review T-001 changes --note "缺少来源链接和封面文案"

# 直接改状态
node cli.mjs status T-001 in_progress

# 打开入口
node cli.mjs open gemini
node cli.mjs open folder
node cli.mjs open dashboard

# 检查工作区完整性
node cli.mjs check
```

`intake --clipboard` 会读取 Windows 剪贴板文本；在浏览器版 AI 的回答下点「复制」后运行即可。

---

## 六、测试与验证

```powershell
npm test                         # 核心业务 + HTTP 接口（零依赖）
node tests/workbench.test.mjs    # 仅核心业务
node tests/http.test.mjs         # 仅 HTTP API 与文件存取
npm install                      # 可选：仅 UI 测试需要 Playwright Core
npx playwright install chromium  # 可选：首次安装浏览器
npm run test:ui                  # 可选：真实浏览器无头端到端
```

最近一次验证覆盖：

- 任务创建、brief/提示词文件生成、角色未分配时无提示词
- 文本收件、文件上传、历史版本保留、全部交付自动进“待验收”
- 退回意见进入下一轮提示词、再次交付、验收通过写入 `DECISIONS.md`
- 看板列表/搜索/筛选、使用说明弹窗
- 浏览器端复制提示词、上传 Markdown/TXT、验收/退回流程
- 390px 移动端宽度布局

测试临时数据不会污染正式看板（测试使用系统临时目录）。

---

## 七、备份与版本管理

- 整个 `ai-team` 文件夹就是你的数据：复制它即完成备份。
- 仓库只提交工具源码、通用模板和文档；`.workbench/`、`tasks/`、`artifacts/`、`projects/`、`archive/` 与测试截图默认被忽略，避免把私人任务内容推到 GitHub。
- 你可以在自己的私有工作目录里运行并自由版本管理任务结果。

---

## 八、边界与提醒

- 协作台只监听 `127.0.0.1`，页面与数据不对外网开放；如需局域网/远程访问，请自行加认证与 HTTPS，不要直接暴露端口。
- 任务包与交付物不记录密码、Cookie、API Key、验证码、身份证、手机号等敏感信息。
- 对外发布、付款、删除、权限变更仍由你确认；协作台只负责记录与提醒。
- 浏览器里的 AI 回复可能出错：验收时对照验收标准；事实类内容要来源，工程类交付要测试证据。



---

## 九、仓库范围

- **已包含**：本地 HTTP 服务、CLI、Web 看板、角色提示词生成、任务/收件/验收逻辑、通用协作规范模板、自动化测试与字体许可。
- **不包含**：个人任务记录、个人作品、聊天账号、密钥、生成的视频/图片/附件。
- 本地 UI 为纯原生 HTML/CSS/JS，无外部 CDN 依赖。
