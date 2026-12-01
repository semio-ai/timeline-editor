/**
 * What a click on a row's key button means when the row follows another
 * level of control there (its glyph is the follower circle). Which level
 * leads a key is the host's to decide, so a host may take the click over;
 * without a handler, or when the handler declines, the button adds or removes
 * keys as it does on any row.
 */
export interface FollowerKeyClick {
  /** The source row whose button was clicked. */
  rowId: string;
  /** The row's tracks the button acts on, as the row's entries name them. */
  entries: { trackId: string; namespaceId?: string; instanceId?: string }[];
  /** The playhead, in world time. */
  stamp: number;
  /**
   * Whether the row is at a key there, its own or one of the host's
   * follower keys (a filled circle), or between or beside them (an outlined
   * circle).
   */
  atKey: boolean;
}

/** Returns true when it handled the click, so the button does nothing more. */
export type FollowerKeyHandler = (click: FollowerKeyClick) => boolean;

let handler: FollowerKeyHandler | undefined;

/** Sets, or with `undefined` clears, the handler for follower key clicks. */
export function setFollowerKeyHandler(next: FollowerKeyHandler | undefined): void {
  handler = next;
}

export function followerKeyHandler(): FollowerKeyHandler | undefined {
  return handler;
}

/** A newly inserted numeric key's handle, in clip-local time. */
export interface NewHandleSlopeRequest {
  trackId: string;
  namespaceId?: string;
  instanceId: string;
  /** World and clip-local key times, both in milliseconds. */
  worldStamp: number;
  localStamp: number;
  side: "in" | "out";
}

/** Return value units per clip-local second, or undefined to keep the editor default. */
export type NewHandleSlopeProvider = (request: NewHandleSlopeRequest) => number | undefined;
let slopeProvider: NewHandleSlopeProvider | undefined;

/** Sets or clears the optional provider for slopes of newly inserted handles. */
export function setNewHandleSlopeProvider(next: NewHandleSlopeProvider | undefined): void {
  slopeProvider = next;
}

export function newHandleSlopeProvider(): NewHandleSlopeProvider | undefined {
  return slopeProvider;
}
