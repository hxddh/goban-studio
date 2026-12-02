/**
 * How big one game of an SGF record may be. Every node becomes a position
 * with its own board (about 4.6 KB on 19×19), so a tree of a million nodes
 * (a whole joseki dictionary, a crafted file) would take gigabytes: it is
 * refused with its own code, "too-large", instead of half-read.
 */

/** The most nodes one game of a record may have (moves and variations together). */
export const MAX_NODES = 50000;

/** `root`, or throws (code "too-large", `nodes`) when its tree has more than MAX_NODES nodes; counted iteratively. */
export function checkTreeSize(root) {
  let n = 0;
  const todo = [root];
  while (todo.length) {
    const node = todo.pop();
    if (++n > MAX_NODES) {
      const error = /** @type {Error & Record<string, any>} */ (new Error(`SGF has more than ${MAX_NODES} nodes`));
      error.code = "too-large";
      error.nodes = n;
      throw error;
    }
    for (const c of node.children || []) todo.push(c);
  }
  return root;
}
