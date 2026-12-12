import type { VenueAccessResponse } from "../../types/venue.ts";

type VenueAccessState =
  | { kind: "loading" | "error" }
  | { kind: "ready"; access: VenueAccessResponse; refreshFailed: boolean };

type VenueAccessAction =
  | { type: "retry" }
  | { type: "success"; access: VenueAccessResponse }
  | { type: "failure" };

export const initialVenueAccessState: VenueAccessState = { kind: "loading" };

export function reduceVenueAccessState(
  state: VenueAccessState,
  action: VenueAccessAction,
): VenueAccessState {
  switch (action.type) {
    case "retry":
      return state.kind === "error" ? initialVenueAccessState : state;
    case "success":
      return { kind: "ready", access: action.access, refreshFailed: false };
    case "failure":
      return state.kind === "ready" ? { ...state, refreshFailed: true } : { kind: "error" };
  }
}
