# Open Aletheia

[![olud.ai](https://olud.ai/badge.php?tool=open-aletheia)](https://olud.ai/tool/open-aletheia.html)

## 长谈之后

有些话，隔几天还想接着说；有些话，说过就好。Open Aletheia 是一款可以自行托管的开源 AI 聊天应用。做它的初衷很简单：让一场对话有前文，也让人能决定哪些前文可以放下。

**记忆可以翻阅，也可以删去。** 记忆保存在本地。隔一阵子回来，用关键词就能翻找先前记下的片段；不想再留的，可以逐条删除。不必把谈话的来龙去脉，每次都从头讲一遍。

**模型和相处方式，分开选择。** 可以切换模型及服务商，也可以调整系统提示词。主动问候、定时简报和回复润色各有开关。想要一个安静些的聊天窗口，关掉不需要的模块就好。

**常用的做法，可以留下来。** 比如把翻译或改写做成一条斜杠指令，或用插件接入自己的工具。调好的模块、别名和插件可以导出成 JSON 配置，下次重新搭建时不必再调一遍。导出的配置不包含应用保存的模型 API Key。

本地运行不需要账号或数据库。**本地保存记忆，不等于模型在本地运行**：使用云端模型时，发送给模型的内容会传给所选服务商。

## 快速开始

需要 **Node.js 18 或更高版本**，没有任何第三方运行依赖。

```bash
git clone https://github.com/miyo0322/Open-Aletheia.git
cd Open-Aletheia
npm start
```

浏览器打开 `http://127.0.0.1:3000`，在欢迎页选服务商、填 API Key。没有 Key 也可以先用免费的公共模型（OVHcloud）试一试，速度和质量一般。

支持：DeepSeek、OpenAI、OpenRouter、Google Gemini、硅基流动、智谱、阿里百炼、Groq，以及任意 OpenAI 兼容接口。

所有设置在 **设置 → 模型与内核**。

## 内核指令

在聊天框输入。指令的输出像终端一样显示在聊天里，但**不会写进聊天记录**，她和后台的任何环节都看不到。想发一条以 `/` 开头的普通消息，开头写 `//`。

| 指令 | 作用 |
|---|---|
| `/help [指令]` | 列出全部指令、插件指令和别名 |
| `/kernel` | 内核全貌：服务商、模型、参数、模块、插件、记忆 |
| `/mod [模块] [on\|off]` | 查看或启停模块，不带参数列出全部 |
| `/prompt [内容\|clear]` | 查看或设置你的系统指令 |
| `/mode <append\|override>` | 追加在宪章之后，还是完全覆写 |
| `/temp <0~2\|auto>` | 采样温度 |
| `/tokens <数字\|auto>` | 最大输出长度 |
| `/param [名字] [值\|unset]` | 任意请求参数，值按 JSON 解析，如 `/param stop ["\n\n"]` |
| `/model [名字]` | 查看或切换模型 |
| `/provider [服务商] [接口地址]` | 查看或切换服务商，如 `/provider custom https://你的地址/v1` |
| `/plugin ls\|show\|on\|off\|rm\|add\|install` | 管理插件 |
| `/alias [/名字] [内容]`、`/unalias /名字` | 命令别名，内容里可以用 `{{args}}`，也可以指向另一条指令 |
| `/mem [关键词]`、`/mem rm <序号>` | 检索、删除本地记忆 |
| `/export`、`/import <网址>` | 导出、导入发行版配置 |
| `/reset` | 内核配置恢复默认（插件和记忆不动） |

## 模块

| 模块 | 关掉以后 |
|---|---|
| `charter` | 不再发送数字生命宪章（人设、性格、说话原则），只留安全、诚实、边界三段底线；性格完全由你的系统指令决定 |
| `identity` | 不再每轮提醒她「我是 Aletheia」，可以自由改名、换角色 |
| `polish` | 不再口语化收尾，保留模型原话和 Markdown |
| `mind` | 不聊天时她不再自己琢磨、写日记、找歌 |
| `proactive` | 她不再主动开口 |
| `briefing` | 不再自动生成早中晚播报 |
| `reactions` | 不再给你的消息点表情 |

想连安全底线一起自己写：`/mode override` + `/prompt <你的完整系统提示词>`。这时模型只会收到你写的这段。

## 插件

三种类型：Prompt 模板、Webhook、本地 JS 钩子。写法和例子见 [`plugins/README.md`](./plugins/README.md)。

装插件的三种方式：

1. 把 `.json` 放进 `plugins/` 目录（本地运行和部署都会自动加载）
2. 聊天框里 `/plugin add {...}` 或 `/plugin install https://…/plugin.json`
3. 设置 → 模型与内核 → 新增自定义指令

> 本地 JS 钩子会在你的浏览器里以页面权限运行，能读到页面里的所有数据。只装你看得懂、或者来源可信的脚本。

## 发行版配置

`/export` 导出的 `open-aletheia.config.json` 包含内核参数、系统指令、模块开关、别名和插件，**不含 API Key**。

把它放在项目根目录，新用户第一次打开时会自动套用；也可以发给别人，对方用 `/import <网址>` 或设置里的「导入」装上。

## 部署到 Vercel

仓库已经带好 `vercel.json` 和 `build.js`：

- Build Command：`node build.js`
- Output Directory：`.vercel/output`

可以在 Vercel 环境变量里放服务端密钥（如 `DEEPSEEK_API_KEY`），用户就不用自己填。用户自己填的 Key 优先。

## 向开源致敬

Open Aletheia 站在这些开源项目的肩膀上：

- [Material Web](https://github.com/material-components/material-web) 与 [Lit](https://lit.dev)：对话框、开关、输入框等界面组件（Apache-2.0 / BSD-3-Clause）
- [chrono](https://github.com/wanasit/chrono)：中文时间表达式解析（MIT）
- [pinyin-pro](https://github.com/zh-lx/pinyin-pro)：拼音数据（MIT）
- [Fuse.js](https://github.com/krisk/Fuse)：模糊匹配（Apache-2.0）
- [Google Sans、Google Sans Code、Noto Sans SC](https://github.com/google/fonts)：字体（SIL OFL 1.1）

许可证全文见 [`vendor/LICENSES.md`](./vendor/LICENSES.md) 和 [`fonts/`](./fonts)。

## 反馈与贡献

普通问题走 [GitHub Issues](https://github.com/miyo0322/Open-Aletheia/issues)，贡献流程及发布前检查见 [CONTRIBUTING.md](./CONTRIBUTING.md)，请按 [SECURITY.md](./SECURITY.md) 私下报告安全问题。

## 开源许可

[MIT License](./LICENSE)
