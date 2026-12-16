import { useLayoutEffect } from "react";

// Keep a snapshot of the page's actual filtered rows. It is captured when
// opening the desk, never sent to a model or persisted in browser storage.
export function useScope(ctx, title, rows, key) {
  useLayoutEffect(() => {
    ctx.zero.view.current = { title, rows, key };
    return () => {
      ctx.zero.view.current = null;
    };
  });
}
