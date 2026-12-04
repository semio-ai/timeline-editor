import { useContext, createContext, ReactNode, useMemo } from "react";
import { uniq } from "lodash";
import { useShallow } from "zustand/shallow";
import { controlName, overriddenName } from "../functions/control-appearance";
import { useAnimationStore } from "./use-animation-store";

/**
 * A color context, being a lookup of ids to the string versions of their colors.
 */
export interface NameLookup extends Record<string, string> {
  default: string;
}

const DEFAULT_NAME_MAP: NameLookup = { default: "Unknown" };

export const NameContext = createContext<NameLookup>(DEFAULT_NAME_MAP);

export function NameContextProvider({ children }: { children: ReactNode }) {
  const [tracks, animatables, controlOverrides] = useAnimationStore(
    useShallow((state) => [state.tracks, state.animatables, state.controlOverrides]),
  );

  // A new lookup each time, never the shared default: a context consumer
  // re-renders only when the value it gets is a different object.
  const nameMap = useMemo(() => {
    const lookup: NameLookup = { ...DEFAULT_NAME_MAP };
    const source = { animatables, controlOverrides };
    for (const [id, track] of Object.entries(tracks)) {
      lookup[id] =
        overriddenName(controlOverrides, track.animatableId) ||
        track.name ||
        controlName(source, track.animatableId) ||
        track.animatableId ||
        id ||
        "Unknown";
    }
    for (const id of Object.keys(animatables)) {
      lookup[id] = controlName(source, id) || "Unknown";
    }
    return lookup;
  }, [tracks, animatables, controlOverrides]);

  return <NameContext.Provider value={nameMap}>{children}</NameContext.Provider>;
}

/**
 * A hook that returns the color associated with a given ID or IDs.
 * If multiple IDs are provided, it returns the default color if they do not resolve to the same color.
 * @param idOrIds
 * @returns The color associated with the ID(s).
 */
export function useNames(idOrIds: string | string[], pluralDefault = "Multiple"): string {
  const lookup = useContext(NameContext);
  if (!lookup) {
    throw new Error("useNames must be used within a NameProvider");
  }
  if (typeof idOrIds === "string") {
    return lookup[idOrIds] || lookup.default;
  } else {
    const allColors = uniq(idOrIds.map((id) => lookup[id] || lookup.default));
    return allColors.length === 1 ? allColors[0] : pluralDefault;
  }
}

/**
 * A hook that returns the name lookup table
 */
export function useNameLookup(): NameLookup {
  const lookup = useContext(NameContext);
  if (!lookup) {
    throw new Error("useNameLookup must be used within a NameProvider");
  }
  return lookup;
}
