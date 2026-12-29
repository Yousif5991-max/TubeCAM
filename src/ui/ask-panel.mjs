/** Ask for a change in your own words. Nothing changes until it is applied. */

import { useEffect, useRef, useState } from 'preact/hooks';
import { hasKey } from '../assistant/session.mjs';
import { IconButton, Notice } from './controls.mjs';
import { html, useStore } from './h.mjs';
import { Icon } from './icons.mjs';

const STARTERS = [
  'Cut both ends at 30\u00b0',
  'Add 6 holes 8 mm around the tube at 100',
  'Saddle the left end onto a 76 tube at 60\u00b0',
  '60 \u00d7 40 \u00d7 3 tube, 500 long, stainless',
];

/** Problems the suggestion would cause, before it is applied. */
function Trouble() {
  const [{ plan, proposed }] = useStore();
  return plan.checks.filter(c => c.level !== 'info' && (c.source === 'tube' || proposed.includes(c.source)))
    .map(c => html`<${Notice} key=${c.source + c.text} level=${c.level}>${c.text}</${Notice}>`);
}

function Changes({ entry }) {
  if (!entry.changes.length) return null;
  return html`<ul class="changes">
    ${entry.changes.map(text => html`<li key=${text}>${text}</li>`)}
    ${entry.missed.map(text => html`<li key=${text} class="missed">Not understood: ${text}</li>`)}
  </ul>`;
}

function Answer({ entry, session }) {
  const [, store] = useStore();
  const { id, state, reply, by } = entry;
  const again = html`<button type="button" class="button" onClick=${() => session.retry(id)}>Try again</button>`;
  const keySettings = () => store.set({ dialog: 'ai' });

  if (state === 'working') {
    return html`<div class="answer"><p class="waiting"><i />Claude is working it out
      <button type="button" class="button quiet" onClick=${session.stop}>Stop</button></p></div>`;
  }
  if (state === 'needs-key') {
    return html`<div class="answer"><p>I can\u2019t read that without Claude.${hasKey() ? '' : ' Add an API key and you can ask for anything in your own words.'}</p>
      <div class="actions">${hasKey() ? again : html`<button type="button" class="button primary" onClick=${keySettings}>Add an API key</button>`}</div></div>`;
  }
  if (state === 'failed' || state === 'stopped') {
    return html`<div class="answer"><p class=${state === 'failed' ? 'trouble' : 'done'}>${state === 'failed' ? reply : 'Stopped.'}</p><div class="actions">${again}</div></div>`;
  }
  return html`<div class="answer">
    <small>${by === 'claude' ? 'Claude' : 'Read on this device'}</small>
    ${reply && html`<p>${reply}</p>`}
    <${Changes} entry=${entry} />
    ${state === 'suggested' && html`<${Trouble} />`}
    ${state === 'suggested' && entry.missed.length > 0 && html`<p class="done">Claude could read the rest. ${hasKey()
      ? html`<button type="button" class="link" onClick=${() => session.retry(id)}>Ask Claude</button>`
      : html`<button type="button" class="link" onClick=${keySettings}>Add an API key</button>`}</p>`}
    ${state === 'suggested' && html`<div class="actions">
      <button type="button" class="button primary" onClick=${() => session.apply(id)}>Apply</button>
      <button type="button" class="button" onClick=${() => session.discard(id)}>Discard</button>
    </div>`}
    ${state === 'applied' && html`<p class="done">Applied</p>`}
    ${state === 'dropped' && html`<p class="done">Not applied</p>`}
  </div>`;
}

export function AskPanel({ session }) {
  const [{ talk, job, machine }] = useStore();
  const [text, setText] = useState('');
  const list = useRef(null);
  const busy = talk.at(-1)?.state === 'working';

  useEffect(() => session.resume(), [job, machine.units]);
  useEffect(() => {
    if (talk.length) list.current.scrollTop = list.current.scrollHeight;
  }, [talk]);

  const send = event => {
    event.preventDefault();
    if (!text.trim() || busy) return;
    session.ask(text);
    setText('');
  };

  return html`<div class="panel fixed">
    <div class="talk" ref=${list} role="log" aria-label="Requests and answers">
      ${!talk.length && html`
        <p>Say what you want changed. You see it on the tube before anything is applied.</p>
        <div class="starters">${STARTERS.map(s => html`<button type="button" key=${s} onClick=${() => session.ask(s)}>${s}<${Icon} name="next" /></button>`)}</div>`}
      ${talk.map(entry => html`<p class="said" key=${`${entry.id}s`}>${entry.said}</p><${Answer} key=${entry.id} entry=${entry} session=${session} />`)}
    </div>
    <form class="composer" onSubmit=${send}>
      <input class="text-field" type="text" value=${text} enterkeyhint="send" autocomplete="off" aria-label="Your request"
        placeholder="Describe a cut or a change" onInput=${e => setText(e.currentTarget.value)} />
      <${IconButton} icon="send" label="Send" type="submit" disabled=${!text.trim() || busy} />
    </form>
  </div>`;
}
