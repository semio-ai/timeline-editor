import { describe, expect, it } from "vitest";
import type { AnimatableValue, RawValue } from "@semio/data";
import { computeDefaultSourcesFromInstance } from "../functions/compute-default-sources-from-instance";
import type {
  Animation,
  AnimationInstance,
  ControlListGroup,
  Source,
  SourceGroup,
  Track,
} from "../types";

const track = (id: string, animatableId: string): Track<RawValue> =>
  ({ id, animatableId, name: id, keypoints: [] }) as unknown as Track<RawValue>;
const animatable = (id: string, group?: AnimatableValue["group"]): AnimatableValue =>
  ({ id, name: id, type: "number", ...(group ? { group } : {}) }) as AnimatableValue;

const tracks = {
  "t-x": track("t-x", "x"),
  "t-y": track("t-y", "y"),
  "t-yaw": track("t-yaw", "yaw"),
  "t-r": track("t-r", "color-r"),
  "t-g": track("t-g", "color-g"),
  "t-lamp": track("t-lamp", "lamp"),
};
const animatables = {
  x: animatable("x"),
  y: animatable("y"),
  yaw: animatable("yaw"),
  "color-r": animatable("color-r", { id: "color", type: "rgb", axis: "r", order: 0 } as never),
  "color-g": animatable("color-g", { id: "color", type: "rgb", axis: "g", order: 1 } as never),
  lamp: animatable("lamp"),
};
const animation = {
  id: "a",
  name: "A",
  tracks: Object.keys(tracks),
  // Saved groups the host's control groups take the place of.
  groups: [{ id: "saved", name: "Saved", children: ["t-x"] }],
} as unknown as Animation;
const instance = { id: "i", animationId: "a" } as unknown as AnimationInstance;

/** Sources as names (groups) and track ids (leaves), nested. */
const shape = (sources: Source[]): unknown[] =>
  sources.map((source) =>
    "children" in source ? { [source.name ?? source.id]: shape(source.children) } : source.trackId,
  );

describe("track rows from the host's control groups", () => {
  const groups: ControlListGroup[] = [
    {
      id: "head:target",
      label: "Head target",
      children: [
        { id: "head:target:translation", label: "Translation", animatableIds: ["x", "y"] },
      ],
      animatableIds: ["yaw"],
    },
    { id: "other", label: "Other", animatableIds: ["color-r", "color-g"] },
    { id: "empty", label: "Empty", animatableIds: ["absent"] },
  ];

  it("nests the tracks as the host groups their controls, over any saved groups, keeping a vector's axes together and unplaced tracks after", () => {
    const sources = computeDefaultSourcesFromInstance(
      "ns",
      instance,
      { a: animation },
      animatables,
      tracks,
      undefined,
      groups,
    );
    expect(shape(sources)).toEqual([
      { "Head target": [{ Translation: ["t-x", "t-y"] }, "t-yaw"] },
      { Other: [{ "color-r": ["t-r", "t-g"] }] },
      "t-lamp",
    ]);
    expect(sources.map((source) => source.id)).toEqual([
      "ns/i/host:head:target",
      "ns/i/host:other",
      "ns/i/t-lamp",
    ]);
  });

  it("gives a host group a row of its own beside an axis group sharing its id, marked the host's", () => {
    const [host] = computeDefaultSourcesFromInstance(
      "ns",
      instance,
      { a: animation },
      animatables,
      tracks,
      undefined,
      [{ id: "color", label: "Colour", animatableIds: ["color-r", "color-g"] }],
    );
    expect(host).toMatchObject({ id: "ns/i/host:color", groupId: "color", hostOwned: true });
    const [axes] = (host as SourceGroup).children;
    expect(axes).toMatchObject({ id: "ns/i/color@host:color", groupId: "color" });
    expect(axes).not.toHaveProperty("hostOwned");
  });

  it("gives each host group its own row for the axes of one vector it holds", () => {
    const [warm, cool] = computeDefaultSourcesFromInstance(
      "ns",
      instance,
      { a: animation },
      animatables,
      tracks,
      undefined,
      [
        { id: "warm", label: "Warm", animatableIds: ["color-r"] },
        { id: "cool", label: "Cool", animatableIds: ["color-g"] },
      ],
    );
    const axesOf = (host: Source) => (host as SourceGroup).children[0];
    expect(axesOf(warm)).toMatchObject({ id: "ns/i/color@host:warm", groupId: "color" });
    expect(axesOf(cool)).toMatchObject({ id: "ns/i/color@host:cool", groupId: "color" });
  });

  it("falls back to the animation's saved groups without host groups", () => {
    const sources = computeDefaultSourcesFromInstance(
      "ns",
      instance,
      { a: animation },
      animatables,
      tracks,
    );
    expect(shape(sources)).toEqual([{ Saved: ["t-x"] }]);
  });

  it("reads an empty list of host groups as none", () => {
    const sources = computeDefaultSourcesFromInstance(
      "ns",
      instance,
      { a: animation },
      animatables,
      tracks,
      undefined,
      [],
    );
    expect(shape(sources)).toEqual([{ Saved: ["t-x"] }]);
  });
});
