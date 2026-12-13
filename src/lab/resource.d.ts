export type ResourceRef = { readonly id: string; readonly revision: string };
export function resourceStatus(expected: ResourceRef, current: ResourceRef | null):
  "missing" | "unavailable" | "changed" | "current";
