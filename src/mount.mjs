import { render } from 'preact';
import { createPlayer } from './state/player.mjs';
import { createStore } from './state/store.mjs';
import { App } from './ui/app.mjs';
import { html } from './ui/h.mjs';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/controls.css';
import './styles/panels.css';

export function mount(root) {
  const store = createStore();
  const player = createPlayer();
  render(html`<${App} store=${store} player=${player} />`, root);
  return { store, player };
}
