# Contributing to Open Aletheia

Use [GitHub Issues](https://github.com/miyo0322/Open-Aletheia/issues) for bugs and feature ideas. For security concerns, follow [SECURITY.md](SECURITY.md) instead. English and Chinese descriptions are welcome.

1. Fork the repository, make a focused change on a branch, and open a pull request against `main`.
2. Describe the behavior change and reproduction steps without private chats, credentials, or other personal data.
3. Run `npm test` and `npm run build` using Node.js 18 or newer. For major new functionality and regressions, add a test for the behavior you changed. Keep tests deterministic and do not require a live model or API key.
4. Note any checks you could not run. For changes that affect data handling, external requests, or plugin permissions, describe those effects in the pull request.

中文：普通反馈走 Issues，安全问题按 SECURITY.md 私下报告。提交 PR 前运行测试和构建；重要功能或回归修复要补测试，不要提交密钥或私人聊天。

## Release checks

Before publishing a major production release, run the same checks shown in [the CI workflow](.github/workflows/checks.yml) against that release candidate and keep a link to the passing run. The ESLint configuration checks selected first-party JavaScript for common correctness errors; it is not a vulnerability audit.
