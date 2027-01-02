/**
 * Keep a reader typing through a redraw.
 *
 * Core puts focus back on a field after it redraws a part, by the field's id,
 * but not the cursor: the new input takes focus with its cursor at the front
 * (14.367 `HandlebarsApplicationMixin#_syncPartState`). A key pressed while the
 * redraw was being built is also lost, because the new input was rendered from
 * the term as it stood before. The old input still holds both, so they are
 * copied across.
 *
 * Call it AFTER core's `_syncPartState`.
 *
 * @param {HTMLElement} priorElement  The part as it was, already replaced.
 * @param {HTMLElement} newElement    The part as it is now.
 * @param {string|undefined} focus    Core's `state.focus`: the selector of the field that held focus.
 * @param {string} selector           The text field to keep.
 */
export function keepTyping(priorElement, newElement, focus, selector) {
  const prior = priorElement?.querySelector(selector);
  const next = newElement?.querySelector(selector);
  if (!prior || !next || !focus || newElement.querySelector(focus) !== next) return;
  next.value = prior.value;
  next.setSelectionRange(prior.selectionStart, prior.selectionEnd, prior.selectionDirection);
}
