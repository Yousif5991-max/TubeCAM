/* global document */

import { mount } from './mount.mjs';

const { store } = mount(document.getElementById('app'));

/** Android's back button: close an open dialog, or say there is nothing to close. */
globalThis.tubecamBack = () => {
  if (!store.get().dialog) return false;
  store.set({ dialog: null });
  return true;
};
