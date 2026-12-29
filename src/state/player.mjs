/** The simulation clock. Kept apart from the app state because it ticks every frame. */

/* global requestAnimationFrame, cancelAnimationFrame */

export const SPEEDS = [1, 5, 20];

export function createPlayer() {
  let state = { time: 0, duration: 0, playing: false, speed: 5 };
  let frame = 0;
  let last = 0;
  const listeners = new Set();

  const set = (patch, jump = false) => {
    state = { ...state, ...patch };
    for (const fn of listeners) fn(state, jump);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const tick = now => {
    // A long gap means the app was in the background, not that time passed.
    const passed = Math.min(0.1, (now - last) / 1000) * state.speed;
    last = now;
    const time = Math.min(state.duration, state.time + passed);
    const playing = time < state.duration;
    frame = playing ? requestAnimationFrame(tick) : 0;
    set({ time, playing });
  };

  return {
    get: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** A changed program starts again from the beginning. */
    load(duration) {
      stop();
      set({ time: 0, duration, playing: false }, true);
    },
    play() {
      if (frame || !state.duration) return;
      if (state.time >= state.duration) set({ time: 0 }, true);
      set({ playing: true });
      last = performance.now();
      frame = requestAnimationFrame(tick);
    },
    pause() {
      stop();
      if (state.playing) set({ playing: false });
    },
    seek: time => set({ time: Math.min(state.duration, Math.max(0, time)) }, true),
    setSpeed: speed => set({ speed }),
  };
}
