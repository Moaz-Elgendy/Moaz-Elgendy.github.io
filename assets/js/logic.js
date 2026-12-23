// Pure logic, no drawing. Covered by tests/logic.test.mjs.

/** Shortest path by distance (Dijkstra, the algorithm behind OSPF). Skips nodes that are down. Returns node indexes, or null. */
export function route(nodes, links, down, from, to) {
  const dist = nodes.map(() => Infinity), prev = [], open = new Set(nodes.keys());
  const length = (a, b) => Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]);
  dist[from] = 0;
  while (open.size) {
    const at = [...open].reduce((a, b) => dist[b] < dist[a] ? b : a);
    open.delete(at);
    if (dist[at] === Infinity || at === to) break;
    for (const [a, b] of links) {
      const next = a === at ? b : b === at ? a : -1;
      if (next < 0 || down.has(next) || !open.has(next)) continue;
      const d = dist[at] + length(at, next);
      if (d < dist[next]) { dist[next] = d; prev[next] = at; }
    }
  }
  if (down.has(from) || dist[to] === Infinity) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path;
}

/** Sentinel's incident timeline: seconds on the wall clock for each step, and the simulated time it stands for. */
export const INCIDENT = [
  { name: 'detect', at: 1.6, clock: 6 },
  { name: 'confirm', at: 2.8, clock: 36 },
  { name: 'advise', at: 5.2, clock: 41 },
  { name: 'authorise', at: 6.6, clock: 44 },
  { name: 'act', at: 8.4, clock: 58 },
  { name: 'verify', at: 11.8, clock: 64 },
];
/** Index of the last finished step (-1 for none) and the simulated clock after t seconds. */
export function incident(t) {
  const done = INCIDENT.findLastIndex(s => t >= s.at), a = INCIDENT[done] ?? { at: 0, clock: 0 }, b = INCIDENT[done + 1];
  return { done, clock: b ? Math.round(a.clock + (b.clock - a.clock) * (t - a.at) / (b.at - a.at)) : a.clock };
}
