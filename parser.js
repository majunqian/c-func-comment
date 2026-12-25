'use strict';

/*
 * 把注释、字符串、预处理行替换为空格，长度和换行位置保持不变。
 * #else/#elif 分支一并抹掉，避免两个分支各开一个大括号导致层级错乱。
 */
function mask(src) {
    const chars = src.replace(
        /\/\*[\s\S]*?(\*\/|$)|\/\/[^\n]*|"(\\[\s\S]|[^"\\\n])*"|'(\\[\s\S]|[^'\\\n])*'/g,
        (m) => m.replace(/[^\n]/g, ' '));

    const stack = [];
    let continued = false;
    return chars.split('\n').map((line) => {
        const directive = continued ? null : /^\s*#\s*(\w+)/.exec(line);
        const isPre = continued || /^\s*#/.test(line);
        if (directive) {
            const d = directive[1];
            if (d.startsWith('if'))
                stack.push(false);
            else if ((d === 'else' || d.startsWith('elif')) && stack.length)
                stack[stack.length - 1] = true;
            else if (d === 'endif')
                stack.pop();
        }
        continued = isPre && /\\\s*$/.test(line);
        return isPre || stack.includes(true) ? ' '.repeat(line.length) : line;
    }).join('\n');
}

/* 按顶层逗号切分 */
function splitArgs(s) {
    const out = [];
    let depth = 0, last = 0;
    for (let i = 0; i < s.length; i++) {
        if (s[i] === '(' || s[i] === '[')
            depth++;
        else if (s[i] === ')' || s[i] === ']')
            depth--;
        else if (s[i] === ',' && depth === 0) {
            out.push(s.slice(last, i));
            last = i + 1;
        }
    }
    out.push(s.slice(last));
    return out.map((a) => a.trim()).filter(Boolean);
}

function paramName(p) {
    if (p === '...')
        return '...';
    /* 函数指针：int (*cb)(void *) */
    const fp = /\(\s*\*[\s*]*(?:const\s+)?([A-Za-z_]\w*)/.exec(p);
    if (fp)
        return fp[1];
    const s = p.replace(/\b__attribute__\s*\(\(.*?\)\)/g, '')
        .replace(/\[[^\]]*\]/g, '')
        .replace(/\s+__\w+\s*$/, '')
        .trim();
    const m = /([A-Za-z_]\w*)$/.exec(s);
    return m && s !== 'void' ? m[1] : null;
}

/* 去掉参数列表之后的 __releases(x)、__attribute__((...)) 等后缀 */
function stripSuffix(h) {
    const re = /\s*\b(__\w+|noexcept)\s*(\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?\s*$/;
    while (re.test(h))
        h = h.replace(re, '');
    return h;
}

/* 解析声明头部，不是函数时返回 null */
function parseHeader(header) {
    const h = stripSuffix(header.replace(/\s+/g, ' ').trim());
    if (!h.endsWith(')') || /^typedef\b/.test(h))
        return null;

    let depth = 0, open = -1;
    for (let i = h.length - 1; i >= 0; i--) {
        if (h[i] === ')')
            depth++;
        else if (h[i] === '(' && --depth === 0) {
            open = i;
            break;
        }
    }
    if (open < 0)
        return null;

    const before = h.slice(0, open).trim();
    const args = splitArgs(h.slice(open + 1, -1));
    const nm = /([A-Za-z_]\w*)$/.exec(before);
    if (!nm || before.includes('='))
        return null;

    /* SYSCALL_DEFINEn(name, type1, arg1, ...) */
    if (/^(COMPAT_)?SYSCALL_DEFINE\d$/.test(nm[1])) {
        return {
            name: args[0],
            returnType: 'long',
            params: args.slice(1).filter((_, i) => i % 2 === 1),
        };
    }

    const returnType = before.slice(0, nm.index)
        .replace(/\b__attribute__\s*\(\(.*?\)\)/g, '')
        .replace(/\b(static|extern|inline|__inline__|__always_inline|noinline|asmlinkage|__init|__exit|__cold|__hot|__must_check|__sched|__maybe_unused|__used|notrace)\b/g, '')
        .trim();
    /* 没有返回类型的是宏调用，如 DEFINE_MUTEX(x) */
    if (!returnType)
        return null;

    return { name: nm[1], returnType, params: args.map(paramName).filter(Boolean) };
}

/* 列出顶层的函数定义和声明 */
function findFunctions(src) {
    const code = mask(src);
    const funcs = [];
    let depth = 0, start = 0, open = -1, current = null;

    const add = (from, to) => {
        const info = parseHeader(code.slice(from, to));
        if (info) {
            info.start = from + code.slice(from, to).search(/\S/);
            info.body = '';
            info.end = to;
        }
        return info;
    };

    for (let i = 0; i < code.length; i++) {
        const c = code[i];
        if (c === '{') {
            if (depth++ === 0) {
                current = add(start, i);
                open = i;
            }
        } else if (c === '}' && depth > 0) {
            if (--depth === 0) {
                if (current) {
                    current.body = code.slice(open + 1, i);
                    current.end = i;
                    funcs.push(current);
                }
                current = null;
                start = i + 1;
            }
        } else if (c === ';' && depth === 0) {
            const decl = add(start, i);
            if (decl)
                funcs.push(decl);
            start = i + 1;
        }
    }
    return funcs;
}

/*
 * 找光标处的函数：光标在函数内部，或在函数上方且中间只有空行/注释。
 * line 从 0 开始。
 */
function findFunctionAt(src, line) {
    const code = mask(src);
    const lineOf = (off) => code.slice(0, off).split('\n').length - 1;
    const lines = code.split('\n');

    for (const f of findFunctions(src)) {
        f.startLine = lineOf(f.start);
        if (line > lineOf(f.end))
            continue;
        if (line >= f.startLine)
            return f;
        return lines.slice(line, f.startLine).every((l) => !l.trim()) ? f : null;
    }
    return null;
}

module.exports = { mask, parseHeader, findFunctions, findFunctionAt };
