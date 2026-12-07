# Open Aletheia

[![olud.ai](https://olud.ai/badge.php?tool=open-aletheia)](https://olud.ai/tool/open-aletheia.html)

**数字生命里的 Linux。** 本地优先、模块化、一切皆可配置的开源数字生命伴侣。

不用注册账号，不用配数据库：下载、`npm start`、在欢迎页填一个 API Key，就能开始。

---

## 「像 Linux 一样自由」具体指什么

| Linux | Open Aletheia |
|---|---|
| 内核模块可以 `modprobe` / `rmmod` | 7 个模块都能单独关掉：`/mod charter off`，关了就真的不跑 |
| 可以换掉 init，自己决定开机跑什么 | 系统提示词可以「追加」，也可以「完全覆写」：覆写后模型只收到你写的那段，程序不再塞任何东西 |
| `sysctl` 调内核参数 | `/temp` `/tokens` 之外，`/param` 可以设任意请求参数（`top_p`、`presence_penalty`、`stop`……） |
| 包管理器装软件 | `/plugin install <网址>` 装插件，或者把 `.json` 丢进 `plugins/` |
| shell 脚本、管道、过滤器 | 本地 JS 钩子：改写发给模型的消息（`beforePrompt`），过滤显示出来的回复（`render`），或者写成一条新指令 |
| `alias` | `/alias /gm 早安，{{args}}` |
| `/proc` 随时看 | `/kernel` 看全貌，`/mem` 查记忆、`/mem rm 3` 删记忆 |
| 发行版：把一套配置打包分享 | `/export` 导出 `open-aletheia.config.json`（不含 API Key），别人 `/import <网址>` 一键装上 |
| 换硬件 | 9 家预设服务商 + 任意 OpenAI 兼容接口，`/provider`、`/model` 随时切 |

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
