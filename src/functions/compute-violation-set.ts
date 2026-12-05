import { pairwise } from "@semio/utils";
import { ViolationSet, Violation } from "../types";
import { violationSubjectKey } from "./violation-types";

// Simple deterministic ID generation based on content
function createDeterministicId(content: string): string {
  // Simple hash function for deterministic IDs without bitwise operations
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = (hash * 31 + char) % 2147483647; // Use prime multiplication and modulo
  }
  return Math.abs(hash).toString(36);
}

/**
 * A row's violations, by id, and the segments its bands draw: each stretch
 * between two consecutive interval ends, with the violations covering it.
 * `rangeOf` gives each violation's interval in the row's own time, where the
 * row draws its segments; by default its stamps. The violations themselves
 * keep their own stamps.
 */
export function computeViolationSet(
  violations: Record<string, Violation[]>,
  rangeOf: (violation: Violation) => { start: number; end: number } = (violation) =>
    violation.stampRange,
): ViolationSet {
  const violationSet: ViolationSet = {
    id: "", // Will be set after processing all violations
    violations: {},
    segments: [],
  };

  const allTimes: Set<number> = new Set<number>();
  const ranges = new Map<string, { start: number; end: number }>();

  // First, enumerate the whole set of violations based on the filter
  Object.values(violations).forEach((trackViolations) => {
    trackViolations.forEach((violation) => {
      violationSet.violations[violation.id] = violation;
      const range = rangeOf(violation);
      ranges.set(violation.id, range);
      allTimes.add(range.start);
      allTimes.add(range.end);
    });
  });

  // Next, enumerate the segments and add violations within each time range
  pairwise(Array.from(allTimes).toSorted((a, b) => a - b)).forEach(([start, end]) => {
    const segmentViolations = [...ranges]
      .filter(([_, range]) => range.start <= start && range.end >= end)
      .map(([id, _]) => id);
    if (segmentViolations.length > 0) {
      const stableViolationKeys = segmentViolations
        .map((id) => {
          const v = violationSet.violations[id];
          return `${violationSubjectKey(v)}:${v.type}:${v.instanceId ?? ""}:${v.namespace}`;
        })
        .sort()
        .join(",");
      const stableSegmentKey = `${start.toFixed(6)}-${end.toFixed(6)}|${stableViolationKeys}`;
      violationSet.segments.push({
        id: `segment-${createDeterministicId(stableSegmentKey)}`,
        stampRange: { start, end },
        violations: segmentViolations,
      });
    }
  });

  // Generate deterministic violation set ID based on all violation IDs
  const allViolationIds = Object.keys(violationSet.violations).sort().join(",");
  violationSet.id = `violationset-${createDeterministicId(allViolationIds)}`;

  return violationSet;
}
