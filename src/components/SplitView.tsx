import { onCleanup, onMount } from "solid-js";
import SourceEditor from "./SourceEditor";
import Preview from "./Preview";
import type { Settings } from "../stores/app";

interface Props {
  tabId: string;
  content: string;
  settings: Settings;
  dark?: boolean;
  onChange: (value: string) => void;
  onNotify: (message: string) => void;
  onResizeImage?: (src: string, width: number) => void;
  onRetryImage?: (url: string) => void;
}

/** 源码 + 预览双栏：两栏各自可滚，滚动按比例互相跟随 */
export default function SplitView(props: Props) {
  let hostEl!: HTMLDivElement;
  let sourceScroller: HTMLElement | null = null;
  let previewScroller: HTMLElement | null = null;
  let syncing: "source" | "preview" | null = null;
  let releaseTimer = 0;
  let pollTimer = 0;

  const ratio = (el: HTMLElement) => el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight);

  const follow = (from: HTMLElement, to: HTMLElement, side: "source" | "preview") => {
    if (syncing !== null && syncing !== side) return;
    syncing = side;
    to.scrollTop = ratio(from) * Math.max(0, to.scrollHeight - to.clientHeight);
    window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(() => {
      syncing = null;
    }, 150);
  };

  const onSourceScroll = () => {
    if (sourceScroller && previewScroller) follow(sourceScroller, previewScroller, "source");
  };
  const onPreviewScroll = () => {
    if (sourceScroller && previewScroller) follow(previewScroller, sourceScroller, "preview");
  };

  const bind = () => {
    const source = hostEl.querySelector<HTMLElement>(".split-source .cm-scroller");
    const preview = hostEl.querySelector<HTMLElement>(".split-preview .preview-scroll");
    if (!source || !preview) return false;
    if (sourceScroller === source && previewScroller === preview) return true;
    unbind();
    sourceScroller = source;
    previewScroller = preview;
    source.addEventListener("scroll", onSourceScroll, { passive: true });
    preview.addEventListener("scroll", onPreviewScroll, { passive: true });
    return true;
  };

  function unbind() {
    sourceScroller?.removeEventListener("scroll", onSourceScroll);
    previewScroller?.removeEventListener("scroll", onPreviewScroll);
    sourceScroller = null;
    previewScroller = null;
  }

  onMount(() => {
    if (bind()) return;
    let tries = 0;
    pollTimer = window.setInterval(() => {
      tries += 1;
      if (bind() || tries > 40) window.clearInterval(pollTimer);
    }, 100);
  });

  onCleanup(() => {
    window.clearInterval(pollTimer);
    window.clearTimeout(releaseTimer);
    unbind();
  });

  return (
    <div class="split-view" ref={hostEl}>
      <div class="split-pane split-source">
        <SourceEditor
          tabId={props.tabId}
          content={props.content}
          fontFamily={props.settings.srcFont}
          fontSize={props.settings.srcSize}
          lineHeight={props.settings.srcLine}
          dark={props.dark}
          onChange={props.onChange}
        />
      </div>
      <div class="split-divider" />
      <div class="split-pane split-preview">
        <Preview
          tabId={props.tabId}
          content={props.content}
          settings={props.settings}
          readonly={false}
          onNotify={props.onNotify}
          onResizeImage={props.onResizeImage}
          onRetryImage={props.onRetryImage}
        />
      </div>
    </div>
  );
}
