/**
 * Milkdown 序列化出来的 markdown 需要做一遍「回你的风格」规整，
 * 否则列表会用 * 、表格会对齐补空格，导致每次编辑都把整篇 diff 翻掉。
 */
export function normalizeMarkdown(markdown: string): string {
  const lines = markdown.split("\n");
  let fence = false;
  let tableInProgress = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      tableInProgress = false;
      continue;
    }
    if (fence) continue;

    // 空段落会被写成单独的 <br />，这里丢掉（真实换行交给空行表达）
    if (/^\s*<br\s*\/?>\s*$/i.test(line)) {
      lines[index] = "";
      tableInProgress = false;
      continue;
    }

    // 分隔线统一成 ---（Milkdown 习惯输出 ***）
    if (/^\s*(?:(?:\*\s*){3,}|(?:_\s*){3,}|(?:-\s*){3,})$/.test(line)) {
      lines[index] = "---";
      tableInProgress = false;
      continue;
    }

    const rowLike = /^\s*\|.*\|\s*$/.test(line);
    if (!rowLike) {
      tableInProgress = false;
      // 统一无序列表标记为 -
      if (!tableInProgress && /^\s*[*+-]\s+\S/.test(line)) {
        lines[index] = line.replace(/^(\s*)[*+-](\s+)/, "$1-$2");
      }
      continue;
    }

    // 含转义竖线的表格行不动，避免切错单元格
    if (line.includes("\\|")) {
      tableInProgress = false;
      continue;
    }

    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());

    const isDelimiter = cells.every((cell) => /^:?-+:?$/.test(cell));
    if (isDelimiter) {
      lines[index] =
        "| " +
        cells
          .map((cell) => {
            const left = cell.startsWith(":");
            const right = cell.endsWith(":");
            if (left && right) return ":-:";
            if (left) return ":--";
            if (right) return "--:";
            return "---";
          })
          .join(" | ") +
        " |";
    } else {
      lines[index] = "| " + cells.join(" | ") + " |";
    }
    tableInProgress = true;
  }

  const result = lines.join("\n");
  return result.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
