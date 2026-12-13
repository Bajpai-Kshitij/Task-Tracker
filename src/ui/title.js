// Lets a page put its own title (e.g. a notes path) in the top bar.
import { createContext, useContext, useEffect } from 'react';

export const TitleContext = createContext(() => {});

export function useTitle(node, deps) {
  const set = useContext(TitleContext);
  useEffect(() => { set(node); return () => set(null); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Opens a note by name (fuzzy) from anywhere, e.g. a practice task's [[Pattern]]. */
export const NoteLinkContext = createContext(() => {});
