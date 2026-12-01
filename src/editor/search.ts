import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView } from "@codemirror/view";

export interface MatchRange {
  from: number;
  to: number;
}

export const setSearchMatches = StateEffect.define<MatchRange[]>({
  map: (value, change) =>
    value.map((range) => ({
      from: change.mapPos(range.from),
      to: change.mapPos(range.to, 1),
    })),
});

const hitMark = Decoration.mark({ class: "cm-search-hit" });

export const searchHighlight = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    let next = set.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setSearchMatches)) {
        const len = tr.newDoc.length;
        const ranges = effect.value
          .filter((r) => r.from >= 0 && r.to <= len && r.to > r.from)
          .map((r) => hitMark.range(r.from, r.to));
        next = Decoration.set(ranges, true);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});
