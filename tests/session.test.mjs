/** The Ask conversation and the part it changes, without a screen or a network. */

import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

import { createSession } from '../src/assistant/session.mjs';
import { saveLocal, writeSecret } from '../src/state/host.mjs';
import { createStore } from '../src/state/store.mjs';

const SADDLE = [{ op: 'end', target: 'left', type: '', set: { type: 'saddle', mate: 76.1, angle: 60 } }];
const UNREADABLE = 'make it lighter without losing strength';

/** Claude, answering only when the test says so. */
function pendingClaude() {
  const asked = [];
  const ask = request => new Promise((answer, fail) => {
    asked.push({ ...request, answer, fail });
    request.signal.addEventListener('abort', () => fail(new DOMException('stopped', 'AbortError')));
  });
  return { ask, asked };
}

const settled = () => new Promise(resolve => setTimeout(resolve, 0));
const last = store => store.get().talk.at(-1);

beforeEach(() => {
  saveLocal('jobs', null);
  writeSecret('claude', '');
});

function open({ tab = 'ask', key = 'test-key' } = {}) {
  writeSecret('claude', key);
  const store = createStore();
  const claude = pendingClaude();
  store.go(tab);
  return { store, session: createSession(store, claude.ask), asked: claude.asked };
}

test('an answer that arrives on another tab leaves the part and its program alone', async () => {
  const { store, session, asked } = open();
  session.ask(UNREADABLE);
  store.go('gcode');
  const { plan } = store.get();
  asked[0].answer({ reply: 'Done.', ops: SADDLE });
  await settled();

  assert.equal(store.get().proposal, null);
  assert.equal(store.get().plan, plan);
  assert.equal(last(store).state, 'suggested');
  assert.equal(store.get().toast.text, 'Claude has answered');

  store.get().toast.action.run();
  session.resume();
  assert.equal(store.get().tab, 'ask');
  assert.equal(store.get().proposal.left.type, 'saddle');
});

test('opening another part stops a request that is still running', async () => {
  const { store, session, asked } = open();
  session.ask(UNREADABLE);
  store.newJob();
  await settled();
  assert.equal(asked[0].signal.aborted, true);
  assert.equal(store.get().proposal, null);
});

test('undo while a suggestion is open keeps the suggestion usable', () => {
  const { store, session } = open({ key: '' });
  store.editTube({ length: 400 });
  session.ask('Cut both ends at 30\u00b0');
  store.undo();
  session.apply(last(store).id);
  assert.equal(last(store).state, 'applied');
  assert.equal(store.get().job.left.angle, 30);
  assert.equal(store.get().job.tube.length, 340);
});

test('a suggestion that no longer changes anything is not called applied', () => {
  const { store, session } = open({ key: '' });
  session.ask('Cut both ends at 30\u00b0');
  const { proposal } = store.get();
  store.edit(() => proposal);
  session.apply(last(store).id);
  assert.equal(last(store).state, 'dropped');
});

test('a request read only in part can go to Claude once there is a key', async () => {
  const { store, session, asked } = open({ key: '' });
  session.ask('make the holes 18 and polish the welds');
  assert.equal(last(store).state, 'suggested');
  assert.equal(last(store).missed.length, 1);

  writeSecret('claude', 'test-key');
  session.retry(last(store).id);
  assert.equal(store.get().proposal, null);
  assert.equal(last(store).state, 'working');
  assert.equal(asked[0].request, 'make the holes 18 and polish the welds');
});

test('Claude is told what was asked before and whether it was applied', () => {
  const { session, store, asked } = open();
  session.ask('Cut both ends at 30\u00b0');
  session.apply(last(store).id);
  session.ask('now make it a bit steeper than that');
  assert.deepEqual(asked[0].earlier.map(({ said, applied }) => [said, applied]), [['Cut both ends at 30\u00b0', true]]);
});

test('an offer to undo goes away once something else has changed', () => {
  const { store } = open({ tab: 'cuts' });
  store.removeOpening(store.get().job.openings[0].id);
  assert.equal(store.get().toast.action.label, 'Undo');
  store.editEnd('left', { angle: 20 });
  assert.equal(store.get().toast, null);
});

test('undoing a deleted part cannot lose a part made since', () => {
  const { store } = open({ tab: 'tube' });
  store.copyJob();
  const [, other] = store.get().jobs;
  store.removeJob(other.id);
  store.newJob();
  assert.equal(store.get().toast, null);
  assert.ok(store.get().jobs.some(j => j.id === store.get().job.id));
});
