import { afterEach, describe, expect, it, vi } from "vitest";
import { createMinimalAnimationStore } from "../test-fixtures";
import { setNewHandleSlopeProvider } from "../host-keys";
import { computeWorldStamp } from "../functions/compute-instance-time";

const insert = (provider?: Parameters<typeof setNewHandleSlopeProvider>[0]) => {
  setNewHandleSlopeProvider(provider);
  const store = createMinimalAnimationStore();
  const initial = store.getState();
  const main = initial.namespaces.default.animationInstances.main;
  initial.setNamespaces({
    default: {
      ...initial.namespaces.default,
      animationInstances: {
        main: { ...main, settings: { ...main.settings, timescale: 2, offset: 300 } },
      },
    },
  });
  const state = store.getState();
  const track = Object.values(state.tracks)[0];
  const [namespaceId, namespace] = Object.entries(state.namespaces)[0];
  const [instanceId, instance] = Object.entries(namespace.animationInstances)[0];
  const sorted = [...track.points].sort((a, b) => a.stamp - b.stamp);
  const localStamp = (sorted[0].stamp + sorted[1].stamp) / 2;
  const worldStamp = computeWorldStamp(
    localStamp,
    instance.settings.timescale,
    instance.settings.offset,
  );
  state.insertKeypointAtWorldStamp(track.id, worldStamp, instanceId);
  const inserted = store.getState().tracks[track.id].points.find((p) => p.stamp === localStamp)!;
  return { inserted, track, namespaceId, instanceId, localStamp, worldStamp };
};

afterEach(() => setNewHandleSlopeProvider(undefined));
describe("host slopes for inserted handles", () => {
  it("converts clip-local units per second to handle deltas and passes key identity", () => {
    const provider = vi.fn(() => 2);
    const { inserted, track, namespaceId, instanceId, localStamp, worldStamp } = insert(provider);
    for (const side of ["in", "out"] as const) {
      const handle = inserted.transitions?.[side];
      expect(handle).toEqual(
        expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
      );
      if (typeof handle !== "object" || handle === null) throw new Error("expected handle");
      expect(handle.y).toBeCloseTo((2 * handle.x) / 1000);
      expect(provider).toHaveBeenCalledWith({
        trackId: track.id,
        namespaceId,
        instanceId,
        localStamp,
        worldStamp,
        side,
      });
    }
  });
  it("keeps the existing insertion when provider declines or is absent", () => {
    const fallback = insert().inserted.transitions;
    expect(insert(() => undefined).inserted.transitions).toEqual(fallback);
    expect(insert(() => NaN).inserted.transitions).toEqual(fallback);
  });
});
