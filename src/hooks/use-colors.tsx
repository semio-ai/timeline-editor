import { useContext, createContext, ReactNode, useMemo } from "react";
import { uniq } from "lodash";
import { useShallow } from "zustand/shallow";
import { DEFAULT_COLOR } from "../constants";
import { controlColor } from "../functions/control-appearance";
import { useAnimationStore } from "./use-animation-store";

/**
 * A color context, being a lookup of ids to the string versions of their colors.
 */
export interface ColorLookup extends Record<string, string> {
  default: string;
}

const DEFAULT_COLOR_MAP: ColorLookup = { default: DEFAULT_COLOR };

export const ColorContext = createContext<ColorLookup>(DEFAULT_COLOR_MAP);

export function ColorContextProvider({ children }: { children: ReactNode }) {
  const [tracks, animatables, controlOverrides] = useAnimationStore(
    useShallow((state) => [state.tracks, state.animatables, state.controlOverrides]),
  );

  // A new lookup each time, never the shared default: a context consumer
  // re-renders only when the value it gets is a different object, so a lookup
  // updated in place would leave every row showing its old colour.
  const colorMap = useMemo(() => {
    const lookup: ColorLookup = { ...DEFAULT_COLOR_MAP };
    const source = { animatables, controlOverrides };
    for (const [id, track] of Object.entries(tracks)) {
      lookup[id] = controlColor(source, track.animatableId, track) || DEFAULT_COLOR;
    }
    for (const id of Object.keys(animatables)) {
      lookup[id] = controlColor(source, id) || DEFAULT_COLOR;
    }
    return lookup;
  }, [tracks, animatables, controlOverrides]);

  return <ColorContext.Provider value={colorMap}>{children}</ColorContext.Provider>;
}

/** The colour `idOrIds` share in `lookup`: the default where they differ or none are given. */
export function colorOfTracks(lookup: ColorLookup, idOrIds?: string | readonly string[]): string {
  if (idOrIds === undefined || idOrIds === null) {
    return lookup.default;
  }
  if (typeof idOrIds === "string") {
    return lookup[idOrIds] || lookup.default;
  }
  if (idOrIds.length === 0) {
    return lookup.default;
  }
  const allColors = uniq(idOrIds.map((id) => lookup[id] || lookup.default));
  return allColors.length === 1 ? allColors[0] : lookup.default;
}

/** The colour lookup itself, for resolving many keys' colours at once. */
export function useColorLookup(): ColorLookup {
  const lookup = useContext(ColorContext);
  if (!lookup) {
    throw new Error("useColorLookup must be used within a ColorProvider");
  }
  return lookup;
}

/**
 * A hook that returns the color associated with a given ID or IDs.
 * If multiple IDs are provided, it returns the default color if they do not resolve to the same color.
 * @param idOrIds
 * @returns The color associated with the ID(s).
 */
export function useColors(idOrIds?: string | string[]): string {
  const lookup = useContext(ColorContext);
  if (!lookup) {
    throw new Error("useColors must be used within a ColorProvider");
  }
  return colorOfTracks(lookup, idOrIds);
}
