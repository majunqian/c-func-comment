'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { findFunctions, findFunctionAt } = require('../parser');
const { generate, toText } = require('../generator');

const names = (src) => findFunctions(src).map((f) => f.name);

test('示例函数', () => {
    const src = `static struct mark_path_dir *mark_find(const char *path)
{
    struct mark_path_dir *md;

    lockdep_assert_held(&mark_lock);
    list_for_each_entry (md, &mark_list, node)
        if (!strcmp(md->path, path))
            return md;
    return NULL;
}
`;
    assert.strictEqual(toText(generate(findFunctionAt(src, 5))), `/*
 * mark_find: 功能描述
 * @path: path说明
 *
 * 返回值：对象指针，失败时为NULL
 *
 * 调用限制：
 *     - 持有mark_lock
 */`);
});

test('多行签名、函数指针、数组、可变参数、后缀标注', () => {
    const src = `static int __init
foo(int (*cb)(void *, int), char buf[16],
    const char __user *ubuf, const char *fmt, ...) __must_hold(&l)
{ return -EINVAL; }`;
    const [f] = findFunctions(src);
    assert.deepStrictEqual(f.params, ['cb', 'buf', 'ubuf', 'fmt', '...']);
    assert.match(toText(generate(f)), /成功返回0，失败返回负错误码（-EINVAL）/);
});

test('跳过宏、结构体、初始化器、注释和字符串里的大括号', () => {
    const src = `#define X(a) do { } while (0)
static DEFINE_MUTEX(lock);
struct s { int (*f)(int); };
static const struct ops o = { .open = my_open };
MODULE_LICENSE("GPL");
/* { */
static void a(void) { pr_info("}"); }
#ifdef Y
static void b(int x) {
#else
static void b(long x) {
#endif
}
int c(void);`;
    assert.deepStrictEqual(names(src), ['a', 'b', 'c']);
});

test('void 函数没有返回值段落，推断睡眠', () => {
    const [f] = findFunctions('void f(void)\n{ mutex_lock(&m); }');
    const text = toText(generate(f, { style: '/**' }));
    assert.doesNotMatch(text, /Return|@/);
    assert.match(text, /可能睡眠/);
});

test('SYSCALL_DEFINE', () => {
    const [f] = findFunctions('SYSCALL_DEFINE2(foo, int, fd, char __user *, p)\n{ return 0; }');
    assert.strictEqual(f.name, 'foo');
    assert.deepStrictEqual(f.params, ['fd', 'p']);
});

test('光标定位', () => {
    const src = 'int x;\n\nint f(void)\n{\n}\n\nint y;';
    assert.strictEqual(findFunctionAt(src, 1).name, 'f');
    assert.strictEqual(findFunctionAt(src, 4).name, 'f');
    assert.strictEqual(findFunctionAt(src, 6), null);
});
