// 记录每张外链图片最近一次下载失败的原因，供预览/编辑模式显示
const reasons = new Map<string, string>();

export function setRemoteError(url: string, reason: string): void {
  reasons.set(url, reason);
}

export function clearRemoteError(url: string): void {
  reasons.delete(url);
}

export function remoteError(url: string): string | undefined {
  return reasons.get(url);
}
