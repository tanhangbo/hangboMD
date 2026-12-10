import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";

const md = new MarkdownIt({
  html: true,
  linkify: true,
  breaks: false,
  typographer: false,
});

/**
 * 允许 http/https/mailto 以及本项目的两种自定义协议；同时保留相对路径
 * （textpack 解压出来的 md 里是 assets/xxx 这种相对引用）。
 */
const ALLOWED_URI =
  /^(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|tp-cache|tp-attach):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$)/i;

/**
 * 只转义会破坏 markdown 链接语法的字符：空格、圆括号、尖括号、井号、问号。
 * 中文一律保留（GitHub / VS Code / Typora 都认这种写法，也不会二次编码）。
 * 注意不能碰 `%`，否则已经写成 `%20` 的路径会被二次编码成 `%2520`。
 */
export function encodeMdPath(path: string): string {
  return path
    .replace(/ /g, "%20")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/</g, "%3C")
    .replace(/>/g, "%3E")
    .replace(/#/g, "%23")
    .replace(/\?/g, "%3F");
}

/**
 * `![](assets/驱动 - ZMQ.png)` 这种路径里的空格会让 markdown-it 在空格处截断
 * （图片直接变破图），而磁盘上的文件名明明是完整的。
 * 渲染前把裸路径里的空格转成 `%20`，只影响渲染结果，磁盘上的 md 一个字都不改。
 * 已经被 `<...>` 包裹的、带协议的地址一律跳过。
 */
export function escapeImagePaths(source: string): string {
  return source
    .replace(/!\[([^\]]*)\]\(([^()]*)\)/g, (match, alt: string, target: string) => {
      const t = target.trim();
      if (!t || t.startsWith("<")) return match;
      // http(s)、data:、tp-cache:、file: 等带协议的都不是本地裸路径
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(t)) return match;
      let path = t;
      let title = "";
      const tm = t.match(/(["'])(.*)\1$/);
      if (tm) {
        path = t.slice(0, t.length - tm[0].length).trim();
        title = " " + tm[0];
      }
      if (!path.includes(" ") && !/[()#?]/.test(path)) return match;
      return `![${alt}](${encodeMdPath(path)}${title})`;
    })
    .replace(/<img\b[^>]*\bsrc=(["'])([^"']*)\1[^>]*>/gi, (match, quote: string, src: string) => {
      if (/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(src)) return match;
      if (!src.includes(" ")) return match;
      return match.replace(`src=${quote}${src}${quote}`, `src=${quote}${encodeMdPath(src)}${quote}`);
    });
}

export function renderMarkdown(source: string): string {
  const raw = md.render(escapeImagePaths(source));
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ["width", "height", "target", "rel"],
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button"],
    FORBID_ATTR: ["onerror", "onload", "onclick"],
  });
}
