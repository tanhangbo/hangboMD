import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { renderMarkdown } from "./markdown";

let service: TurndownService | null = null;

function turndown(): TurndownService {
  if (service) return service;
  const s = new TurndownService({
    headingStyle: "atx",
    hr: "---",
    bulletListMarker: "-",
    codeBlockStyle: "fenced",
    emDelimiter: "*",
    strongDelimiter: "**",
    linkStyle: "inlined",
    blankReplacement: (_content, node) =>
      (node as HTMLElement).nodeName === "DIV" ? "\n" : "",
  });
  s.use(gfm);

  // 带 width / height 的图片按需求写成 HTML 标签，否则走标准 markdown 语法
  s.addRule("sizedImage", {
    filter: (node) =>
      node.nodeName === "IMG" &&
      Boolean((node as HTMLElement).getAttribute("width") || (node as HTMLElement).getAttribute("height")),
    replacement: (_content, node) => {
      const img = node as HTMLElement;
      const src = img.getAttribute("data-tp-src") || img.getAttribute("src") || "";
      const alt = img.getAttribute("alt") || "";
      const width = img.getAttribute("width");
      const height = img.getAttribute("height");
      const attrs = [`src="${src}"`];
      if (alt) attrs.push(`alt="${alt}"`);
      if (width) attrs.push(`width="${width}"`);
      if (height) attrs.push(`height="${height}"`);
      return `\n\n<img ${attrs.join(" ")}>\n\n`;
    },
  });

  // 段落行内的 <br> 保持为硬换行
  s.addRule("lineBreak", {
    filter: "br",
    replacement: () => "  \n",
  });

  service = s;
  return s;
}

/** 富文本 DOM → markdown 源文 */
export function htmlToMarkdown(html: string): string {
  const md = turndown().turndown(html);
  return md
    .replace(/\u00a0/g, " ")
    // turndown 会把段落开头的 "1." 转义成 "1\."，恢复成正常编号
    .replace(/(^|\n)(\s*(?:#{1,6}\s+)?)(\d+)\\./g, "$1$2$3.")
    // 列表标记统一成 "- "，不要 turndown 的多空格对齐
    .replace(/^(\s*)- {2,}/gm, "$1- ")
    .replace(/^(\s*)\* {2,}/gm, "$1- ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    // markdown-it 会把中文路径转成 %XX，写回源码时还原
    .replace(/\]\((tp-attach:\/\/[^)\s]+)\)/g, (_m, url: string) => {
      try {
        return `](${decodeURI(url)})`;
      } catch {
        return `](${url})`;
      }
    })
    .trimEnd();
}

/** markdown 片段 → 可插入 contenteditable 的 HTML */
export function markdownToHtml(md: string): string {
  return renderMarkdown(md);
}
