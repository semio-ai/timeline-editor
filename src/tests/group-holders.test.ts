import { describe, expect, it } from "vitest";
import { groupHolders } from "../functions/group-holders";
import { hostGroupSegment } from "../functions/host-group-row";
import type { SourceRow } from "../types/util/source";

/** A row drawing one entry of namespace `namespaceId`, instance "i". */
const row = (id: string, namespaceId: string, parentId?: string): SourceRow =>
  ({
    id,
    parentId,
    data: [{ namespaceId, instanceId: "i", trackId: "t" }],
    ...(id.includes(`/${hostGroupSegment("")}`) && { hostOwned: true }),
  }) as SourceRow;

describe("the rows holding a control group", () => {
  // Two entities of one model: the same group ids, and here the same instance id.
  const rows = Object.fromEntries(
    [
      row("instance:a/i", "a"),
      row(`a/i/${hostGroupSegment("head")}`, "a", "instance:a/i"),
      row("instance:b/i", "b"),
      row(`b/i/${hostGroupSegment("head")}`, "b", "instance:b/i"),
    ].map((source) => [source.id, source]),
  );

  it("are the group's rows in its namespace and instance, and the rows above them", () => {
    const holds = groupHolders(rows);
    const head = { id: "head", instanceId: "i" };
    // Asking for one namespace first answers nothing for the other.
    expect(holds("a", head).has(`a/i/${hostGroupSegment("head")}`)).toBe(true);
    expect(holds("a", head).has("instance:a/i")).toBe(true);
    expect(holds("a", head).has(`b/i/${hostGroupSegment("head")}`)).toBe(false);
    expect(holds("a", head).has("instance:b/i")).toBe(false);
    expect(holds("b", head).has("instance:b/i")).toBe(true);
    expect(holds("b", head).has("instance:a/i")).toBe(false);
  });

  it("are the closest enclosing group's when the group draws no row", () => {
    const holds = groupHolders(rows, {
      a: [{ id: "head", label: "Head", children: [{ id: "head:eyes", label: "Eyes" }] }],
    });
    const eyes = { id: "head:eyes", instanceId: "i" };
    expect(holds("a", eyes).has(`a/i/${hostGroupSegment("head")}`)).toBe(true);
    // Namespace b's groups are not given, so its eyes have no row to sit on.
    expect(holds("b", eyes).has(`b/i/${hostGroupSegment("head")}`)).toBe(false);
  });

  it("are never a track's row whose id reads like a group's", () => {
    // Track `host:eyes` draws row `a/i/host:eyes`, the id a group `eyes` row would have.
    const track: SourceRow = {
      ...row("a/i/track", "a", "instance:a/i"),
      id: `a/i/${hostGroupSegment("eyes")}`,
    };
    delete (track as { hostOwned?: boolean }).hostOwned;
    const holds = groupHolders(
      { ...rows, [track.id]: track },
      { a: [{ id: "head", label: "Head", children: [{ id: "eyes", label: "Eyes" }] }] },
    );
    const eyes = { id: "eyes", instanceId: "i" };
    expect(holds("a", eyes).has(track.id)).toBe(false);
    // The group draws no row of its own, so its enclosing group's stands in.
    expect(holds("a", eyes).has(`a/i/${hostGroupSegment("head")}`)).toBe(true);
  });
});
