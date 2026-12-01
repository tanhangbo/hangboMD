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

export function renderMarkdown(source: string): string {
  const raw = md.render(source);
  return DOMPurify.sanitize(raw, {
    ADD_ATTR: ["width", "height", "target", "rel"],
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button"],
    FORBID_ATTR: ["onerror", "onload", "onclick"],
  });
}
