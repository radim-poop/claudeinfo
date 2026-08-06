// Čistá herní logika pyramidy – žádné DOM, aby se dala testovat samostatně.
//
// Pyramida má 7 řad; řada r (0-based) obsahuje r+1 polí.
// Index pole: idx = r*(r+1)/2 + i, kde i je pozice v řadě (0-based).

export const ROWS = 7;
export const CELLS = (ROWS * (ROWS + 1)) / 2; // 28

export const SIDE_LEFT = 1;
export const SIDE_RIGHT = 2;
export const SIDE_BOTTOM = 4;
export const ALL_SIDES = SIDE_LEFT | SIDE_RIGHT | SIDE_BOTTOM;

export function coords(idx) {
  let r = 0;
  while ((r + 1) * (r + 2) / 2 <= idx) r++;
  return { r, i: idx - (r * (r + 1)) / 2 };
}

export function indexOf(r, i) {
  if (r < 0 || r >= ROWS || i < 0 || i > r) return -1;
  return (r * (r + 1)) / 2 + i;
}

/** Sousedi v šestiúhelníkové mřížce: dva vlevo/vpravo, dva nahoře, dva dole. */
export const NEIGHBORS = (() => {
  const out = [];
  for (let idx = 0; idx < CELLS; idx++) {
    const { r, i } = coords(idx);
    const cand = [
      indexOf(r, i - 1),
      indexOf(r, i + 1),
      indexOf(r - 1, i - 1),
      indexOf(r - 1, i),
      indexOf(r + 1, i),
      indexOf(r + 1, i + 1),
    ];
    out.push(cand.filter((n) => n >= 0));
  }
  return out;
})();

/** Které strany trojúhelníku se pole dotýká (bitová maska). */
export const SIDES = (() => {
  const out = [];
  for (let idx = 0; idx < CELLS; idx++) {
    const { r, i } = coords(idx);
    let mask = 0;
    if (i === 0) mask |= SIDE_LEFT;
    if (i === r) mask |= SIDE_RIGHT;
    if (r === ROWS - 1) mask |= SIDE_BOTTOM;
    out.push(mask);
  }
  return out;
})();

/**
 * Najde souvislou skupinu polí hráče, která se dotýká všech tří stran.
 * @param {(idx:number)=>boolean} isOwn
 * @returns {number[]|null} pole indexů vítězné cesty, nebo null
 */
export function winningComponent(isOwn) {
  const seen = new Uint8Array(CELLS);
  for (let start = 0; start < CELLS; start++) {
    if (seen[start] || !isOwn(start)) continue;
    const queue = [start];
    const group = [];
    let mask = 0;
    seen[start] = 1;
    while (queue.length) {
      const cur = queue.pop();
      group.push(cur);
      mask |= SIDES[cur];
      for (const n of NEIGHBORS[cur]) {
        if (!seen[n] && isOwn(n)) {
          seen[n] = 1;
          queue.push(n);
        }
      }
    }
    if ((mask & ALL_SIDES) === ALL_SIDES) return group;
  }
  return null;
}

/**
 * Může hráč ještě teoreticky vyhrát? Bere v úvahu vlastní pole
 * i všechna pole, která jsou stále k mání (volná i černá).
 */
export function canStillWin(isOwn, isFree) {
  const usable = (idx) => isOwn(idx) || isFree(idx);
  return winningComponent(usable) !== null;
}

/**
 * Odhad, kolik dalších polí hráč potřebuje k vítězství (Steinerův strom
 * o třech terminálech, aproximace přes nejlevnější "uzel setkání").
 * Vrací Infinity, pokud už vyhrát nelze.
 */
export function stepsToWin(isOwn, isFree) {
  const cost = new Array(CELLS);
  for (let i = 0; i < CELLS; i++) {
    cost[i] = isOwn(i) ? 0 : isFree(i) ? 1 : Infinity;
  }

  // Dijkstra s vahami na uzlech, ze všech polí dané strany najednou.
  const distToSide = (sideBit) => {
    const dist = new Array(CELLS).fill(Infinity);
    const done = new Uint8Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      if (SIDES[i] & sideBit) dist[i] = cost[i];
    }
    for (;;) {
      let best = -1;
      for (let i = 0; i < CELLS; i++) {
        if (!done[i] && dist[i] < Infinity && (best === -1 || dist[i] < dist[best])) best = i;
      }
      if (best === -1) break;
      done[best] = 1;
      for (const n of NEIGHBORS[best]) {
        const nd = dist[best] + cost[n];
        if (nd < dist[n]) dist[n] = nd;
      }
    }
    return dist;
  };

  const dl = distToSide(SIDE_LEFT);
  const dr = distToSide(SIDE_RIGHT);
  const db = distToSide(SIDE_BOTTOM);

  let best = Infinity;
  for (let v = 0; v < CELLS; v++) {
    if (cost[v] === Infinity) continue;
    const total = dl[v] + dr[v] + db[v] - 2 * cost[v];
    if (total < best) best = total;
  }
  return best;
}
