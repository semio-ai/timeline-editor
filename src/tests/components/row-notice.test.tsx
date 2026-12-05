// @vitest-environment jsdom
import { expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { RowNoticeContext, useRowStatusItems } from "../../components/controls/label-with-notice";
import type { SourceRow } from "../../types";

const row = (
  data: { namespaceId: string; animatableId: string; trackId: string; type: string }[],
) => ({ id: "row", data }) as unknown as SourceRow;

/** The host's statements: a note naming the namespace and animatable asked about, and a warning for `y`. */
const host = ({ children }: { children: ReactNode }) => (
  <RowNoticeContext.Provider
    value={(namespaceId, animatableId) => [
      { severity: "note", text: `${namespaceId} ${animatableId}` },
      ...(animatableId === "y" ? [{ severity: "warning" as const, text: "y differs" }] : []),
    ]}
  >
    {children}
  </RowNoticeContext.Provider>
);

it("gives a one-track row the host's statements about its track", () => {
  const { result } = renderHook(
    () =>
      useRowStatusItems(
        row([{ namespaceId: "e@target", animatableId: "joint", trackId: "t", type: "number" }]),
      ),
    { wrapper: host },
  );
  expect(result.current).toEqual([{ severity: "note", text: "e@target joint", trackId: "t" }]);
});

it("rolls up a group row's children's statements, each with its track, and none without a host", () => {
  const group = row([
    { namespaceId: "e@target", animatableId: "x", trackId: "tx", type: "group" },
    { namespaceId: "e@target", animatableId: "y", trackId: "ty", type: "group" },
    // A second entry of one track states nothing twice.
    { namespaceId: "e@target", animatableId: "y", trackId: "ty", type: "group" },
  ]);
  expect(renderHook(() => useRowStatusItems(group), { wrapper: host }).result.current).toEqual([
    { severity: "note", text: "e@target x", trackId: "tx" },
    { severity: "note", text: "e@target y", trackId: "ty" },
    { severity: "warning", text: "y differs", trackId: "ty" },
  ]);
  expect(renderHook(() => useRowStatusItems(group)).result.current).toEqual([]);
});
