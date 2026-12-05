# Open Aletheia Plugins

将 `.json` 插件文件放入本目录，`server.js` 启动后会自动通过 `/api/plugins` 加载它们。你也可以直接在界面「设置 → 内核与自定义 → 插件管理」中在线新增、启停或编辑插件。

## 插件格式

```json
{
  "id": "translate-en",
  "name": "英汉互译",
  "desc": "使用 /tr <文本> 快速翻译",
  "enabled": true,
  "command": "/tr",
  "type": "prompt",
  "template": "请把下面这段话自然地翻译成中文（如果原本是中文则译成地道英文），只输出译文：\n{{args}}"
}
```

### 支持的插件类型 (`type`)
- `prompt`: 带有 `command` 时作为斜杠指令展开 `{{args}}` 发送给模型；不带 `command` 时自动注入系统提示词。
- `webhook`: 输入 `/cmd args` 时向 `webhookUrl` 发送 `POST` JSON 请求并将结果直接显示在对话中。
- `script`: 本地 JS 钩子（`onBeforePrompt` / `onCommand`）。
