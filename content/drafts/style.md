# 排版测试

这一页只在 `deno task dev` 里出现，用来检查各种元素的样式。正文是宋体，夹杂的 English words 用 Source Serif，`inline_code` 用 JetBrains Mono。中文的“引号”、省略号……和破折号——都应该是全角的。*强调*用着重号，**加粗**用半粗体，<kbd>Ctrl</kbd>+<kbd>C</kbd> 是按键。

这一段在源文件里按固定宽度硬换行，
用来检查中文换行不会变成多余的空格；而 English line
breaks should still become spaces.

## 二级标题 `with_code`

### 三级标题

#### 四级标题

- 无序列表
- 第二项，带一个链接：[Linux 内核文档](https://docs.kernel.org/)
  - 嵌套一层

1. 有序列表
2. 第二项

> Talk is cheap. Show me the code.
>
> —— Linus Torvalds

> [!NOTE]
> GitHub 风格的提示块。

> [!TIP]
> 提示。

> [!WARNING]
> 警告。

> [!caution] 自定义标题
> Obsidian 风格：标题写在标记后面。

> [!example]- 点开看折叠内容
> 折叠起来的 callout 是一个 `<details>`。

| 系统调用 | 编号 | 说明 |
| -------- | ---: | ---- |
| `io_uring_setup` | 425 | 创建 ring |
| `io_uring_enter` | 426 | 提交并等待完成 |
| `io_uring_register` | 427 | 注册文件和缓冲区 |

```c title="example.c" hl=5-6
#include <stdio.h>

int main(void)
{
	/* 多行注释
	 * 第二行 */
	for (int i = 0; i < 3; i++)
		printf("%d\n", i);

	return 0;
}
```

```diff
--- a/example.c
+++ b/example.c
@@ -8,3 +8,3 @@
 		printf("%d\n", i);
-	return 1;
+	return 0;
```

```console
$ uname -r
7.3.8-arch1-1
# modprobe ublk_drv
[root@fedora ~]# dmesg | \
    tail -n 1
[   12.345678] ublk: loaded
```

```rust
fn main() {
    let squares: Vec<u32> = (1..=10).map(|x| x * x).collect();
    println!("{squares:?}");
}
```

```go
func aVeryLongFunctionNameForTestingHorizontalScrolling(ctx context.Context, first string, second int) error { return nil }
```

```text
纯文本代码块：没有高亮，也没有行号。
```

![站点图标](/favicon.svg "单独成段的图片会变成 figure，图注写在 title 里")

<details>
<summary>原生 HTML 的 details</summary>

Markdown 里可以直接写 HTML。

</details>

脚注[^note]放在文末。长链接会断行：https://github.com/7z0423arsenova/7z0423arsenova.github.io/blob/main/content/drafts/style.md

***

最后一段。

[^note]: 脚注内容，可以有 `code` 和[链接](https://example.com)。
