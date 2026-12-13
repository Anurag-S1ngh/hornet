"use client";

import { useEffect } from "react";

/** Event the sidebar fires after a client-side push, because pushState never fires hashchange. */
export const HASH_ACTION_EVENT = "hornet:hash-action";

/**
 * Runs `action` when the URL hash equals `hash`: on first render and whenever a link with that
 * hash is followed, then clears the hash so a reload does not repeat it.
 * Lets other parts of the app deep-link into "open the create form" on a page.
 */
export function useHashAction(hash: `#${string}`, action: () => void) {
  useEffect(() => {
    function check() {
      if (window.location.hash !== hash) return;
      action();
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    check();
    window.addEventListener("hashchange", check);
    window.addEventListener(HASH_ACTION_EVENT, check);
    return () => {
      window.removeEventListener("hashchange", check);
      window.removeEventListener(HASH_ACTION_EVENT, check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `action` is a fresh closure each render
  }, [hash]);
}
