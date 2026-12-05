// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { usePlayerStore } from "../../player/player-store";
import { AnimatableControl } from "../../components/animatable-control";
import { TrackPropertiesStrip } from "../../components/controls/track-properties-strip";
import type { TrackPropertiesStripProps } from "../../components/controls/track-properties-strip";

const { state } = vi.hoisted(() => ({ state: {
  preferences: { controlStripMode: "properties" },
  instancedTrackSources: { source: { id: "source", data: [{ trackId: "t", animatableId: "joint" }] } },
  animatables: {
    joint: { id: "joint", type: "number", name: "Joint" },
    armed: { id: "armed", type: "boolean", name: "Arming", default: true },
    disarmed: { id: "disarmed", type: "boolean", name: "Arming", default: false },
  },
  animations: {}, tracks: {}, readonlyAnimations: {},
} }));
vi.mock("../../hooks", () => ({
  useAnimationStore: (selector: (value: unknown) => unknown) => selector(state),
  useActiveAnimationId: () => null,
  useColors: () => "#ff0000",
  useEditableLabel: () => ({}),
  useRowBackground: () => "",
  useControlMenu: () => ({}),
  useRowEmphasis: () => false,
  useAnimatableEmphasis: () => false,
}));
vi.mock("../../hooks/use-player", async () => {
  const { usePlayerStore: playerStore } = await import("../../player/player-store");
  return { usePlayer: playerStore };
});
vi.mock("../../components/track-control", () => ({
  TrackControl: ({ propertyControls }: { propertyControls?: TrackPropertiesStripProps }) =>
    <button type="button" onClick={propertyControls?.onToggleMuted}>Mute driver candidates</button>,
}));
vi.mock("../../hooks/use-key-value", () => ({
  useKeyValue: (_key: string | undefined, fallback: unknown) => fallback,
}));
vi.mock("../../components/track-menu-context", () => ({ useTrackMenuState: () => ({}) }));
vi.mock("@semio/ui", async () => ({
  ...await vi.importActual<typeof import("@semio/ui")>("@semio/ui"),
  ToggleSquare: ({
    label = "Switch value",
    disabled,
    value,
    onChange,
  }: {
    label?: string;
    disabled?: boolean;
    value?: boolean;
    onChange: (value: boolean) => void;
  }) => (
    <button type="button" disabled={disabled} onClick={() => onChange(!value)}>
      {label}
    </button>
  ),
}));
afterEach(() => {
  cleanup();
  usePlayerStore.getState().pausePlayer();
});

it("forwards host aggregate actions when an animatable delegates to a track row", () => {
  const mute = vi.fn();
  render(<AnimatableControl animatableId="joint" sourceRowId="source" propertyControls={{ muted: "partial", onToggleMuted: mute }} />);
  fireEvent.click(screen.getByRole("button", { name: "Mute driver candidates" }));
  expect(mute).toHaveBeenCalledTimes(1);
});

it("labels a mixed mute as Mute All, matching the toggle action", () => {
  const mute = vi.fn();
  render(<TrackPropertiesStrip isGroup muted="partial" onToggleMuted={mute} />);
  fireEvent.click(screen.getByRole("button", { name: "Mute All" }));
  expect(mute).toHaveBeenCalledTimes(1);
});

it("lets an armed direct control switch off during playback", () => {
  const onValueChange = vi.fn();
  usePlayerStore.getState().playPlayer();
  render(
    <AnimatableControl animatableId="armed" allowDisarmDuringPlayback onValueChange={onValueChange} />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Switch value" }));
  expect(onValueChange).toHaveBeenCalledExactlyOnceWith(false);
});

it.each([
  { animatableId: "disarmed", allowDisarmDuringPlayback: true },
  { animatableId: "armed", allowDisarmDuringPlayback: false },
  { animatableId: "armed", allowDisarmDuringPlayback: true, disabled: true },
])("keeps other boolean edits disabled during playback (%o)", (props) => {
  const onValueChange = vi.fn();
  usePlayerStore.getState().playPlayer();
  render(<AnimatableControl {...props} onValueChange={onValueChange} />);

  const toggle = screen.getByRole<HTMLButtonElement>("button", { name: "Switch value" });
  expect(toggle.disabled).toBe(true);
  fireEvent.click(toggle);
  expect(onValueChange).not.toHaveBeenCalled();
});

it.each([
  { animatableId: "disarmed", allowDisarmDuringPlayback: true, next: true },
  { animatableId: "armed", allowDisarmDuringPlayback: true, next: false },
  { animatableId: "disarmed", allowDisarmDuringPlayback: false, next: true },
])("edits a trackless boolean control either way while paused (%o)", ({ next, ...props }) => {
  const onValueChange = vi.fn();
  render(<AnimatableControl mode="track-missing" {...props} onValueChange={onValueChange} />);

  const toggle = screen.getByRole<HTMLButtonElement>("button", { name: "Switch value" });
  expect(toggle.disabled).toBe(false);
  fireEvent.click(toggle);
  expect(onValueChange).toHaveBeenCalledExactlyOnceWith(next);
});
