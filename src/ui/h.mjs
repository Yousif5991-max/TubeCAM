import { createContext, h } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import htm from 'htm';

export const html = htm.bind(h);
export const StoreContext = createContext(null);

/** Current state and the store that changes it. */
export function useStore() {
  const store = useContext(StoreContext);
  const [state, setState] = useState(store.get());
  useEffect(() => {
    setState(store.get());
    return store.subscribe(setState);
  }, [store]);
  return [state, store];
}
