# Open Aletheia 插件

把 `.json` 文件放进这个目录就会自动加载：本地运行时由 `server.js` 的 `/api/plugins` 提供，部署时由 `build.js` 打包成静态的 `plugins.json`。

也可以不碰文件：

- 聊天框里 `/plugin add {...}`，或 `/plugin install https://…/plugin.json`（网址可以指向单个插件、插件数组，或带 `plugins` 字段的发行版配置）
- 设置 → 模型与内核 → 新增自定义指令

用 `/plugin ls` 查看，`/plugin off <id>` 停用，`/plugin show <id>` 看完整内容。

## 通用字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 唯一 ID。和目录里的插件同 ID 时，你在界面里的修改会覆盖它 |
| `type` | 否 | `prompt`（默认）、`webhook`、`script` |
| `name`、`desc` | 否 | 显示在 `/help` 和设置里 |
| `command` | 否 | 斜杠指令，如 `/tr` |
| `enabled` | 否 | 默认 `true` |

## `prompt`：提示词模板

带 `command`：输入 `/tr 你好` 时，`{{args}}` 换成「你好」，展开后的文字当作你的消息发出去。

```json
{
  "id": "translate",
  "name": "自然互译",
  "command": "/tr",
  "type": "prompt",
  "template": "把下面的内容翻译成地道的英文，只给译文：\n{{args}}"
}
```

不带 `command`：模板会作为系统指令，每一轮都追加进去，适合写长期生效的规则或角色设定。

## `webhook`：调用外部服务

输入 `/cmd 参数` 时向 `webhookUrl` 发一个 POST：

```json
{ "command": "/cmd", "args": "参数", "timestamp": 1765000000000 }
```

返回内容的处理方式：

- 返回 JSON `{"reply": "…"}`：直接显示 `reply`，不经过模型
- 返回 JSON `{"prompt": "…"}`：把 `prompt` 当成你的消息发给她
- 其他：原样显示（最多 4000 字）

可以用 `headers` 字段带上自己的请求头。

```json
{
  "id": "weather-hook",
  "command": "/wx",
  "type": "webhook",
  "webhookUrl": "https://example.com/my-hook",
  "headers": { "Authorization": "Bearer …" }
}
```

> 部署到 Vercel 时，页面的内容安全策略（`build.js` 里的 `connect-src`）会拦掉没列出的外部地址。用自己的 Webhook 要把域名加进去。本地运行没有这个限制。

## `script`：本地 JS 钩子

`script` 是一段函数体，参数是 `ctx`。它在你的浏览器里以页面权限运行。

所有钩子都能用：

- `ctx.hook`：当前钩子名
- `ctx.kernel`：整个 `OpenKernel`（可以调 `getCfg`、`setCfg`、`upsertPlugin`……）
- `ctx.fetch`：就是 `fetch`
- `ctx.plugin`：插件自己

用 `hooks` 字段说明挂在哪里。不写 `hooks` 时：有 `command` 的只当指令用，没有 `command` 的挂在 `beforePrompt`。

### 指令：`command`

`ctx.command`、`ctx.args` 是指令名和参数。返回字符串就直接显示；返回 `{ "handled": false, "prompt": "…" }` 就把 `prompt` 当成你的消息发出去。可以是异步的。

```json
{
  "id": "now",
  "command": "/now",
  "type": "script",
  "script": "return '现在是 ' + new Date().toLocaleString('zh-CN', { hour12: false });"
}
```

### 改写请求：`beforePrompt`

每次发给模型之前运行。`ctx.messages` 是消息数组，`ctx.tier` 是档位（`chat`、`deep`、`vision`、`quick`……），`ctx.payload` 是请求体。

返回新的消息数组就替换掉原来的；也可以返回 `{ messages, params }`，`params` 会合并进请求体。

```json
{
  "id": "always-short",
  "type": "script",
  "hooks": ["beforePrompt"],
  "script": "if (ctx.tier !== 'chat') return; const m = ctx.messages.slice(); m.push({ role: 'system', content: '这一轮回答不超过 50 字。' }); return m;"
}
```

### 过滤显示：`render`

她的每条消息显示之前运行，`ctx.text` 是要显示的文字。返回字符串就替换显示内容。只改显示，不改聊天记录。

```json
{
  "id": "cat-emoji",
  "type": "script",
  "hooks": ["render"],
  "script": "return ctx.text.replace(/喵/g, '🐱');"
}
```

## 安全提示

`script` 插件能读到页面里的所有数据，包括你填的 API Key。只装你看得懂、或者来源可信的脚本。`/plugin install` 装到带脚本的插件时会提醒你。
