'use strict';

const uniq = (a) => [...new Set(a)];

function matches(re, s) {
    return uniq([...s.matchAll(re)].map((m) => m[1]));
}

/* 返回值描述：[固定文本, 占位提示] */
function describeReturn(func) {
    const { returnType: type, body } = func;
    if (/^(const )?void$/.test(type))
        return null;

    const errnos = matches(/(-E[A-Z0-9]+)\b/g, body);
    const errList = errnos.length ? `（${errnos.join('、')}）` : '';

    if (type.includes('*')) {
        if (/\bERR_(PTR|CAST)\s*\(/.test(body))
            return ['', '对象指针', `，失败时为ERR_PTR${errList}`];
        if (/\breturn\s+NULL\b/.test(body))
            return ['', '对象指针', '，失败时为NULL'];
        return ['', '返回值说明', ''];
    }
    if (/\bbool\b|\b_Bool\b/.test(type))
        return ['', '条件', '时返回true，否则返回false'];
    if (/\b(int|long|ssize_t)$/.test(type) && errnos.length)
        return ['成功返回', '0', `，失败返回负错误码${errList}`];
    return ['', '返回值说明', ''];
}

/* 从函数体推断调用限制 */
function describeConstraints(func) {
    const { body } = func;
    const out = [];
    const lockName = (s) => s.trim().replace(/^&/, '');

    for (const m of body.matchAll(/\blockdep_assert_held(_write|_read|_once)?\s*\(([^;]*)\)\s*;/g)) {
        const mode = m[1] === '_write' ? '（写）' : m[1] === '_read' ? '（读）' : '';
        out.push(`持有${lockName(m[2])}${mode}`);
    }
    if (/\blockdep_assert_irqs_disabled\s*\(/.test(body))
        out.push('关中断状态下调用');
    if (/\brcu_dereference\s*\(/.test(body) && !/\brcu_read_lock\s*\(/.test(body))
        out.push('处于RCU读临界区');
    if (/\b(might_sleep|msleep|ssleep|usleep_range|mutex_lock(_\w+)?|down_read|down_write|copy_(from|to)_user|wait_event\w*|synchronize_rcu|vmalloc)\s*\(|\bGFP_(KERNEL|USER)\b/.test(body))
        out.push('可能睡眠，不可在原子上下文调用');

    return uniq(out);
}

/*
 * 生成注释。结果是片段数组：字符串为固定文本，{ hint } 为待填写的占位符。
 * opts.style: '/*' 或 '/**'（kernel-doc）
 * opts.constraints: 'always' | 'detected' | 'never'
 */
function generate(func, opts = {}) {
    const { style = '/*', constraints = 'always' } = opts;
    const kernelDoc = style === '/**';
    const out = [`${style}\n * ${func.name}${kernelDoc ? '() - ' : ': '}`, { hint: '功能描述' }, '\n'];

    for (const p of func.params)
        out.push(` * @${p}: `, { hint: `${p}说明` }, '\n');

    const ret = describeReturn(func);
    if (ret) {
        const [head, hint, tail] = ret;
        out.push(` *\n * ${kernelDoc ? 'Return: ' : '返回值：'}${head}`, { hint }, `${tail}\n`);
    }

    const found = describeConstraints(func);
    if (constraints !== 'never' && (found.length || constraints === 'always')) {
        out.push(` *\n * ${kernelDoc ? 'Context: ' : '调用限制：'}\n`);
        if (found.length)
            found.forEach((c) => out.push(` *     - ${c}\n`));
        else
            out.push(' *     - ', { hint: '无' }, '\n');
    }

    out.push(' */');
    return out;
}

const toText = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.hint)).join('');

module.exports = { generate, toText };
