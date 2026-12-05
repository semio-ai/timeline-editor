import type { Violation } from "../types";

/**
 * `next`, each violation keeping the identity of the one it continues in
 * `previous`: the first violation there of the same instance, track (or, for
 * an entity's own, subject) and kind whose stamp range overlaps its own, in `previous`' order, that no earlier
 * violation of `next` took. A matched violation takes that one's `id`, and is
 * that very object when nothing else about it changed; an unmatched one keeps
 * its own `id`. When every violation is unchanged and none is added or gone,
 * the answer is `previous` itself.
 *
 * So a violation that grows, shrinks or slides while a key is dragged keeps
 * its id, which is what lets the inspector keep it selected, and an edit that
 * leaves a track's violations as they were changes no object a reader holds.
 */
export function withStableIds(
  previous: readonly Violation[] | undefined,
  next: readonly Violation[],
): Violation[] {
  if (!previous || previous.length === 0) return next as Violation[];
  const taken = new Set<Violation>();
  const kept = next.map((violation) => {
    const match = previous.find(
      (candidate) =>
        !taken.has(candidate) &&
        candidate.type === violation.type &&
        candidate.trackId === violation.trackId &&
        candidate.subject === violation.subject &&
        candidate.instanceId === violation.instanceId &&
        candidate.namespace === violation.namespace &&
        candidate.stampRange.start <= violation.stampRange.end &&
        violation.stampRange.start <= candidate.stampRange.end,
    );
    if (!match) return violation;
    taken.add(match);
    return sameExceptId(match, violation) ? match : { ...violation, id: match.id };
  });
  const unchanged =
    kept.length === previous.length && kept.every((violation, i) => violation === previous[i]);
  return unchanged ? (previous as Violation[]) : kept;
}

function sameExceptId(a: Violation, b: Violation): boolean {
  return (
    a.type === b.type &&
    a.trackId === b.trackId &&
    a.subject === b.subject &&
    a.namespace === b.namespace &&
    a.instanceId === b.instanceId &&
    a.group?.id === b.group?.id &&
    a.group?.instanceId === b.group?.instanceId &&
    a.stampRange.start === b.stampRange.start &&
    a.stampRange.end === b.stampRange.end &&
    a.detail?.peak === b.detail?.peak &&
    a.detail?.peakStamp === b.detail?.peakStamp &&
    a.detail?.limit === b.detail?.limit
  );
}
