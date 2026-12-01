export interface OutlineItem {
  level: number;
  text: string;
  line: number;
}

function plain(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/`{1,3}|~~|__|\*\*|\*|_/g, "")
    .trim();
}

export function extractOutline(source: string): OutlineItem[] {
  const items: OutlineItem[] = [];
  const lines = source.split(/\r?\n/);
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const mark = fenceMatch[1][0];
      if (!fence) fence = mark;
      else if (fence === mark) fence = null;
      continue;
    }
    if (fence) continue;

    const heading = /^(#{1,6})\s+([^#\s][^#]*?)(?:\s+#+)?\s*$/.exec(line);
    if (heading) {
      items.push({
        level: heading[1].length,
        text: plain(heading[2]),
        line: i,
      });
    }
  }
  return items;
}

export function slugify(text: string): string {
  const slug = text
    .trim()
    .toLowerCase()
    .replace(/[`*_~#[\]()>]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return slug || "heading";
}
