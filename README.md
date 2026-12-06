# Open Aletheia

[![olud.ai](https://olud.ai/badge.php?tool=open-aletheia)](https://olud.ai/tool/open-aletheia.html)

**Open Aletheia** 是一个模块化、可编程、本地优先的开源数字生命伴侣。无需注册云端账号、无需配置数据库：下载后启动，在首次进入弹窗填入 API Key 即可使用。

## 为什么这样设计

- **可插拔的内核与认知模块 (`OpenKernel`)**：支持在「设置 → 内核与自定义」或通过斜杠指令动态启停认知模块（`/mod polish off`、`/mod mind off` 等），自由调整采样温度（`/temp`）、最大输出、以及选择 **追加系统指令** 或 **完全覆写系统提示词（纯净内核模式）**。
- **文件系统级插件 & 斜杠指令 (`plugins/`)**：把 `.json` 插件丢进 `plugins/` 目录即可自动加载（内置 `/tr` 互译、`/cr` 代码检视示例），也支持直接在 UI 里新增 **Prompt 模板插件**、**Webhook (POST) 插件** 或 **本地 JS 生命周期钩子 (`onBeforePrompt` / `onCommand`)**。
- **`/proc/mem` 式记忆与状态透明可控**：内置记忆浏览器与 `/mem <关键词>` 检索命令，可随时查看、搜索、删除或导出本地记忆与「灵魂核心」，一切数据只留在你自己的设备。
- **发行版级配置导入导出 (`open-aletheia.config.json`)**：一键导出你的内核参数、提示词与插件组合（不含明文 API Key），像分享 Linux Distro 一样把你调教好的数字生命形态分享给社区。
- **零账号开箱即用**：已彻底移除米柚 / Yomi ID 账号与 Bot 互通模块；首次进入自动弹出与原生 **Iris Daylight 2.0 / Iris Blue** 风格一致的引导窗口，支持 DeepSeek、OpenAI、OpenRouter、Google Gemini、硅基流动、智谱、阿里百炼、Groq 及任意 OpenAI 兼容接口。

## 快速开始

需要 **Node.js >= 18**（零第三方运行依赖）：

```bash
git clone <your-repo-url>
cd open-aletheia
npm start
```

浏览器打开 `http://127.0.0.1:3000`，在首次进入弹窗填入你的 API Key 即可开始。

### 内置内核斜杠指令

在聊天输入框输入以下指令即可直接调用内核能力：

- `/help` — 列出所有内置指令与已加载插件指令
- `/kernel` — 查看当前服务商、模型、温度、模块开关、插件与记忆统计
- `/mod <模块名> <on|off>` — 动态启停内核模块（`charter` / `polish` / `mind` / `proactive` / `briefing` / `reactions`）
- `/temp <0~2|auto>` — 动态调整采样温度
- `/prompt <指令|clear>` — 查看、设置或清空自定义内核指令
- `/mem [关键词]` — 检索本地记忆库
- `/export` — 导出 `open-aletheia.config.json` 发行版配置

## 部署到 Vercel

仓库已包含 `vercel.json` 与 `build.js`：
- Build Command: `node build.js`
- Output Directory: `.vercel/output`

## 开源许可

[MIT License](./LICENSE)
