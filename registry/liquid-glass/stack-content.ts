/** A stack owns its first slot, never its ancestors or another stack's controls. */
export function hasGlassContent(root: HTMLElement, content: HTMLElement) {
  if (root.parentElement?.closest("[data-glass-source]")) return false;
  if (!content.childElementCount || content.querySelector("[data-glass-renderer]")) return false;
  const lenses = root.querySelectorAll('[data-glass-backdrop="true"]:not([data-glass-css]), .glass-shell:not([data-glass-css])');
  for (const lens of lenses) {
    if (!content.contains(lens) && lens.closest("[data-glass-renderer]") === root) return true;
  }
  return false;
}
