/** A short message, with an undo where there is something to undo. */

import { html, useStore } from './h.mjs';

export function Toast() {
  const [{ toast }, store] = useStore();
  if (!toast) return null;
  const run = () => {
    store.set({ toast: null });
    toast.action.run();
  };
  return html`<div class="toast" role="status" key=${toast.id}><p>${toast.text}</p>
    ${toast.action && html`<button type="button" onClick=${run}>${toast.action.label}</button>`}</div>`;
}
