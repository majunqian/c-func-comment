'use strict';

const vscode = require('vscode');
const { findFunctionAt } = require('./parser');
const { generate } = require('./generator');

function build(document, func) {
    const cfg = vscode.workspace.getConfiguration('cFuncComment', document.uri);
    const snippet = new vscode.SnippetString();
    for (const part of generate(func, { style: cfg.get('style'), constraints: cfg.get('constraints') })) {
        if (typeof part === 'string')
            snippet.appendText(part);
        else
            snippet.appendPlaceholder(part.hint);
    }
    return snippet;
}

async function insertComment() {
    const editor = vscode.window.activeTextEditor;
    if (!editor)
        return;

    const { document } = editor;
    const func = findFunctionAt(document.getText(), editor.selection.active.line);
    if (!func) {
        vscode.window.showWarningMessage('光标处没有找到函数');
        return;
    }

    let prev = func.startLine - 1;
    if (prev >= 0 && document.lineAt(prev).text.trim().endsWith('*/')) {
        vscode.window.showWarningMessage(`${func.name} 上方已有注释`);
        return;
    }

    const snippet = build(document, func);
    snippet.appendText('\n');
    await editor.insertSnippet(snippet, new vscode.Position(func.startLine, 0));
}

/* 在函数上方输入 /* 或 /** 时给出补全项 */
const provider = {
    provideCompletionItems(document, position) {
        const line = document.lineAt(position.line);
        const typed = line.text.slice(0, position.character);
        if (!/^\s*\/\*\*?$/.test(typed) || !/^\s*(\*\/)?\s*$/.test(line.text.slice(position.character)))
            return [];

        /* 当前行是未写完的注释，解析前先清空，否则会吞掉后面的代码 */
        const lines = document.getText().split(/\r?\n/);
        lines[position.line] = '';
        const func = findFunctionAt(lines.join('\n'), position.line);
        if (!func || func.startLine <= position.line)
            return [];

        const item = new vscode.CompletionItem('/* 函数注释 */', vscode.CompletionItemKind.Snippet);
        item.detail = `为 ${func.name} 生成注释`;
        item.insertText = build(document, func);
        item.range = line.range;
        item.filterText = line.text;
        item.preselect = true;
        return [item];
    },
};

function activate(context) {
    context.subscriptions.push(
        vscode.commands.registerCommand('cFuncComment.insert', insertComment),
        vscode.languages.registerCompletionItemProvider(['c', 'cpp'], provider, '*'),
    );
}

module.exports = { activate };
