/** 在 markdown 里改某张图的宽度，统一写成 `<img … width="N">` */

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function rewriteImageWidth(markdown: string, src: string, width: number): string {
  const escaped = escapeRegExp(src);
  const w = Math.round(width);

  // 1) 已经是 <img …> 标签：改 / 补 width
  const tagRe = new RegExp(`<img\\b[^>]*?\\bsrc=["']${escaped}["'][^>]*>`, "i");
  if (tagRe.test(markdown)) {
    return markdown.replace(tagRe, (tag) => {
      if (/\bwidth\s*=\s*["'][^"']*["']/.test(tag)) {
        return tag.replace(/\bwidth\s*=\s*["'][^"']*["']/, `width="${w}"`);
      }
      return tag.replace(/\s*\/?>$/, ` width="${w}">`);
    });
  }

  // 2) 标准 markdown 图片：升级成带 width 的 HTML
  const mdRe = new RegExp(
    `!\\[([^\\]]*)\\]\\(\\s*<?${escaped}>?(?:\\s+["'][^"']*["'])?\\s*\\)`,
  );
  return markdown.replace(mdRe, (_match, alt: string) => {
    const cleanAlt = String(alt).replace(/"/g, "&quot;");
    return `<img src="${src}" alt="${cleanAlt}" width="${w}">`;
  });
}
