/** The app in a device-sized frame, for looking at it before there is an APK. */

/* global document */

import { mount } from './mount.mjs';
import './styles/preview.css';

const stage = document.getElementById('stage');
const root = document.getElementById('app');
stage.toggleAttribute('data-framed', globalThis.self !== globalThis.top);

// Wide windows can also show the tablet layout.
const sizes = document.createElement('div');
sizes.className = 'sizes';
for (const [name, label] of [['phone', 'Phone'], ['tablet', 'Tablet']]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-pressed', String(name === 'phone'));
  button.addEventListener('click', () => {
    stage.dataset.size = name;
    for (const b of sizes.children) b.setAttribute('aria-pressed', String(b === button));
  });
  sizes.append(button);
}
stage.prepend(sizes);

// Lets a script or the browser console set up a particular screen.
globalThis.tubecam = mount(root);
