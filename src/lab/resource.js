// Compare the project-local reference the user saw with a fresh read.
// Only a confirmed absence is missing. Failed reads must surface separately.
export function resourceStatus(expected, current) {
  if (current == null) return "missing";
  if (current.id !== expected.id || !current.revision) return "unavailable";
  return current.revision === expected.revision ? "current" : "changed";
}
