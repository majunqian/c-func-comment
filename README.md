# C 函数注释生成

为 C 函数生成内核风格的中文注释。

## 用法
- 光标放在函数内或函数正上方，按 `Ctrl+Alt+D`（macOS `Cmd+Alt+D`），或用右键菜单“生成函数注释”。
- 或在函数上方一行输入 `/*`，选择补全项“/* 函数注释 */”。
- 按 Tab 依次填写占位符。

## 自动推断
| 内容 | 依据 |
| --- | --- |
| 参数名 | 函数签名（含函数指针、数组、`SYSCALL_DEFINEn`） |
| 返回值 | 返回类型、`return NULL`、`ERR_PTR`、`-Exxx` |
| 持有锁 | `lockdep_assert_held*()` |
| 关中断 | `lockdep_assert_irqs_disabled()` |
| RCU | 使用 `rcu_dereference()` 但函数内无 `rcu_read_lock()` |
| 可能睡眠 | `mutex_lock`、`GFP_KERNEL`、`copy_from_user` 等 |

推断只看函数体本身，不跟踪调用链，结果需要人工核对。功能和参数描述需手工填写。

## 安装
    npx @vscode/vsce package
    code --install-extension c-func-comment-0.1.0.vsix

## 自动构建
推送到 `main`、推送 `v*` 标签、提交 PR 时，GitHub Actions 会运行测试并打包；也可在 Actions 页面选择 build 后点 “Run workflow” 手动触发。产物在对应运行记录的 Artifacts 中，名为 `vsix`（下载后是 zip，解压得到 `.vsix`）。

发布 Release 时会自动把 `.vsix` 附到 Assets。给已有的 Release 补传：Actions → build → “Run workflow”，在 tag 中填标签名。
