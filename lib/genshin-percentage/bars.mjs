// Detects HP bars other than the boss bar at the top centre, and estimates
// each one's fill ratio.
//
// Reference geometry is for 1920x1080; the UI scales with min(H/1080, W/1920).
// - Overhead enemy bars: red, 216px wide, anywhere on screen. A gauge drawn
//   just below one (e.g. orange) shares its width.
// - Player bar: bottom centre, x≈808..1112, centred 70px above the bottom.
// - Party bars: right side, x≈1692..1759 (anchored to the right edge).
// - Top-left bar: orange, x≈247..671, y≈72..78.
//
// Two-colour bars (orange with a light yellow trail of recent damage) are
// measured by where the first colour ends, like the boss bar.
// Other bars vary too much to find reliably; measureRegion handles them from
// a box the user draws.
//
// Like the boss bar, the ratio is taken from the last visible fill column,
// because damage numbers can hide fill but never create it.

const REF = { w: 1920, h: 1080 };
const OVERHEAD_WIDTH = 216;
const PLAYER = { halfWidth: 152, fromBottom: 70, halfHeight: 3 };
const PARTY = { fromRightLeft: 228, fromRightRight: 161, top: 150, bottom: 750 };
const TOP_LEFT = { left: 247, right: 671, top: 72, bottom: 78 };

const FILL = {
  red: (r, g, b) => r > 190 && g < 140 && b < 140 && r - g > 90,
  // Orange including its light yellow damage trail.
  orange: (r, g, b) => r > 220 && g > 130 && g < 225 && b < 160 && r - b > 90,
  // Only the orange itself (the first colour of a two-colour bar).
  deepOrange: (r, g, b) => r > 200 && g > 110 && g < 185 && b < 130 && r - g > 60,
  green: (r, g, b) => g > 100 && g - r > 25 && g - b > 30,
};

function isTrack(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max < 130 && max - min < 45;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function makeImage({ data, width: W, height: H }) {
  const at = (test) => (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const i = (y * W + x) * 4;
    return test(data[i], data[i + 1], data[i + 2]);
  };
  return {
    W,
    H,
    s: Math.min(H / REF.h, W / REF.w),
    fill: Object.fromEntries(
      Object.entries(FILL).map(([k, test]) => [k, at(test)]),
    ),
    track: at(isTrack),
  };
}

// Finds thin horizontal blobs of `test` pixels whose rows share a left edge
// (the start of the fill). Only the leftmost run of each row counts, so
// fragments right of an overlapping damage number don't break alignment.
function findBlobs(img, test, { minLen, minH, maxH }) {
  const { W, H, s } = img;
  const gapTol = Math.max(2, Math.round(2 * s));
  const leftTol = Math.max(3, Math.round(7 * s));
  const open = [];
  const done = [];
  for (let y = 0; y < H; y++) {
    const runs = [];
    let start = -1;
    let last = -1;
    for (let x = 0; x <= W; x++) {
      if (x < W && test(x, y)) {
        if (start < 0) start = x;
        last = x;
      } else if (start >= 0 && x - last > gapTol) {
        if (last - start + 1 >= minLen) runs.push([start, last]);
        start = -1;
      }
    }
    const used = new Set();
    for (let i = open.length - 1; i >= 0; i--) {
      const blob = open[i];
      if (blob.bottom < y - 1) {
        done.push(blob);
        open.splice(i, 1);
        continue;
      }
      const k = runs.findIndex(
        ([l, r], j) =>
          !used.has(j) &&
          Math.abs(l - blob.rows[0][0]) <= leftTol &&
          l <= blob.right &&
          r >= blob.rows[0][0],
      );
      if (k >= 0 && blob.bottom === y - 1) {
        used.add(k);
        blob.rows.push(runs[k]);
        blob.bottom = y;
        blob.right = Math.max(blob.right, runs[k][1]);
      }
    }
    runs.forEach((run, j) => {
      if (!used.has(j)) {
        open.push({ rows: [run], top: y, bottom: y, right: run[1] });
      }
    });
  }
  done.push(...open);

  return done
    .filter((b) => {
      const h = b.bottom - b.top + 1;
      if (h < minH || h > maxH) return false;
      const lefts = b.rows.map(([l]) => l);
      if (Math.max(...lefts) - Math.min(...lefts) > leftTol) return false;
      // The fill's end is a vertical edge: most rows end near the same x.
      const rights = b.rows.map(([, r]) => r);
      const m = median(rights);
      const aligned = rights.filter((r) => Math.abs(r - m) <= 3 * s + 1);
      return aligned.length >= b.rows.length * 0.5;
    })
    .map((b) => ({
      left: Math.min(...b.rows.map(([l]) => l)),
      right: b.right,
      top: b.top,
      bottom: b.bottom,
    }));
}

// Ratio of the bar [left, right] covered up to its last fill column.
function measure(img, test, { left, right, top, bottom }) {
  let lastFill = left - 1;
  for (let x = left; x <= right; x++) {
    for (let y = top; y <= bottom; y++) {
      if (test(x, y)) {
        lastFill = x;
        break;
      }
    }
  }
  return Math.min(1, Math.max(0, (lastFill - left + 1) / (right - left + 1)));
}

function overlaps(a, b, pad = 0) {
  return (
    a.left <= b.right + pad &&
    a.right >= b.left - pad &&
    a.top <= b.bottom + pad &&
    a.bottom >= b.top - pad
  );
}

// Right end of a dark outline running along the bar just above or below it,
// or -1 when there is none.
function borderRight(img, blob) {
  const { s } = img;
  const fillLen = blob.right - blob.left + 1;
  const gapTol = Math.max(3, Math.round(3 * s));
  const reach = Math.max(2, Math.round(4 * s));
  let best = -1;
  const rows = [];
  for (let d = 1; d <= reach; d++) rows.push(blob.top - d, blob.bottom + d);
  for (const y of rows) {
    let start = -1;
    for (let x = blob.left; x < blob.left + gapTol * 2; x++) {
      if (img.track(x, y)) {
        start = x;
        break;
      }
    }
    if (start < 0) continue;
    let last = start;
    for (let x = start; x < img.W && x - last <= gapTol; x++) {
      if (img.track(x, y)) last = x;
    }
    if (last - start + 1 >= fillLen * 0.9) best = Math.max(best, last);
  }
  return best;
}

function detectOverheadBars(img, exclude) {
  const { s } = img;
  const bars = [];
  const reds = findBlobs(img, img.fill.red, {
    minLen: Math.round(12 * s),
    minH: Math.round(6 * s),
    maxH: Math.round(13 * s),
  })
    .filter((b) => !exclude.some((e) => overlaps(b, e, 3 * s)))
    // Real bars have a dark outline; background scenery doesn't.
    .filter((b) => borderRight(img, b) >= 0);
  const width = Math.round(OVERHEAD_WIDTH * s);

  const others = findBlobs(img, img.fill.orange, {
    minLen: Math.round(8 * s),
    minH: Math.round(3 * s),
    maxH: Math.round(10 * s),
  });

  for (const red of reds) {
    const bar = { ...red, right: red.left + width - 1 };
    bars.push({
      kind: "overhead",
      bar,
      ratio: measure(img, img.fill.red, bar),
    });
    // A gauge directly below shares the bar's width (inset at both ends).
    const below = others.find(
      (o) =>
        o.top > red.bottom &&
        o.top - red.bottom <= 16 * s &&
        Math.abs(o.left - red.left) <= 8 * s,
    );
    if (below) {
      const inset = below.left - red.left;
      const gauge = { ...below, right: bar.right - inset };
      bars.push({
        kind: "overhead-gauge",
        bar: gauge,
        ratio: measure(img, img.fill.deepOrange, gauge),
      });
    }
  }
  return bars;
}

function detectPlayerBar(img) {
  const { W, H, s } = img;
  const yC = Math.round(H - PLAYER.fromBottom * s);
  const bar = {
    left: Math.round(W / 2 - PLAYER.halfWidth * s),
    right: Math.round(W / 2 + PLAYER.halfWidth * s),
    top: Math.round(yC - PLAYER.halfHeight * s),
    bottom: Math.round(yC + PLAYER.halfHeight * s),
  };
  // Require fill at the start of most rows.
  let rows = 0;
  for (let y = bar.top; y <= bar.bottom; y++) {
    for (let x = bar.left; x <= bar.left + 8 * s; x++) {
      if (img.fill.green(x, y)) {
        rows++;
        break;
      }
    }
  }
  if (rows < (bar.bottom - bar.top + 1) * 0.6) return [];
  return [{ kind: "player", bar, ratio: measure(img, img.fill.green, bar) }];
}

function detectPartyBars(img) {
  const { W, s } = img;
  const left = Math.round(W - PARTY.fromRightLeft * s);
  const right = Math.round(W - PARTY.fromRightRight * s);
  const startsGreen = (y) => {
    let n = 0;
    for (let x = left + 2; x <= left + 6 * s; x++) {
      if (img.fill.green(x, y)) n++;
    }
    return n >= 2;
  };
  const bars = [];
  let top = -1;
  const yFrom = Math.round(PARTY.top * s);
  const yTo = Math.round(PARTY.bottom * s);
  for (let y = yFrom; y <= yTo + 1; y++) {
    const on = y <= yTo && startsGreen(y);
    if (on && top < 0) top = y;
    if (!on && top >= 0) {
      const bottom = y - 1;
      const h = bottom - top + 1;
      if (h >= 2 * s && h <= 8 * s) {
        const bar = { left, right, top, bottom };
        bars.push({ kind: "party", bar, ratio: measure(img, img.fill.green, bar) });
      }
      top = -1;
    }
  }
  return bars;
}

function detectTopLeftBar(img) {
  const { W, H, s } = img;
  let left = Math.round(TOP_LEFT.left * s);
  const width = Math.round((TOP_LEFT.right - TOP_LEFT.left + 1) * s);
  const xFrom = Math.max(0, Math.round(left - 10 * s));
  const xTo = Math.min(W - 1, left + width + Math.round(10 * s));
  const yFrom = Math.max(0, Math.round((TOP_LEFT.top - 15) * s));
  const yTo = Math.min(H - 1, Math.round((TOP_LEFT.bottom + 15) * s));

  // Find the rows of the bar (fill or trail) near the expected position.
  const counts = [];
  for (let y = yFrom; y <= yTo; y++) {
    let n = 0;
    for (let x = xFrom; x <= xTo; x++) if (img.fill.orange(x, y)) n++;
    counts.push([y, n]);
  }
  const best = Math.max(...counts.map(([, n]) => n));
  if (best < 4 * s) return [];
  const rows = counts.filter(([, n]) => n >= best * 0.6).map(([y]) => y);
  const top = Math.min(...rows);
  const bottom = Math.max(...rows);
  if (bottom - top + 1 > 12 * s) return [];

  // Its left edge, if close to the expected one.
  let found = Infinity;
  for (let y = top; y <= bottom; y++) {
    for (let x = xFrom; x <= xTo; x++) {
      if (img.fill.orange(x, y)) {
        found = Math.min(found, x);
        break;
      }
    }
  }
  if (Math.abs(found - left) <= 10 * s) left = found;

  const bar = { left, right: left + width - 1, top, bottom };
  return [
    { kind: "top-left", bar, ratio: measure(img, img.fill.deepOrange, bar) },
  ];
}

// `bossBar` is the box found by detectHpBar; it is excluded from the search.
export function detectOtherBars(image, bossBar) {
  const img = makeImage(image);
  const exclude = bossBar ? [bossBar] : [];
  const player = detectPlayerBar(img);
  const party = detectPartyBars(img);
  const topLeft = detectTopLeftBar(img);
  const fixed = [...topLeft, ...player, ...party].map((b) => b.bar);
  const overhead = detectOverheadBars(img, [...exclude, ...fixed]);
  return [...topLeft, ...overhead, ...player, ...party];
}

// Measures a bar inside a user-drawn box {left, right, top, bottom}: the
// fill colour is whichever one is most common in the box's left part (for a
// two-colour bar, the first colour), the
// bar starts at the first fill column, and ends at the box's right edge.
export function measureRegion(image, box) {
  const img = makeImage(image);
  const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  const bar = {
    left: clamp(Math.min(box.left, box.right), img.W - 1),
    right: clamp(Math.max(box.left, box.right), img.W - 1),
    top: clamp(Math.min(box.top, box.bottom), img.H - 1),
    bottom: clamp(Math.max(box.top, box.bottom), img.H - 1),
  };
  const probeRight = bar.left + Math.max(2, (bar.right - bar.left) * 0.15);
  let best = null;
  let bestCount = 0;
  // Plain orange only when there's no first colour (it includes the trail).
  for (const color of ["red", "deepOrange", "green", "orange"]) {
    if (color === "orange" && best) break;
    const test = img.fill[color];
    let n = 0;
    for (let y = bar.top; y <= bar.bottom; y++) {
      for (let x = bar.left; x <= probeRight; x++) if (test(x, y)) n++;
    }
    if (n > bestCount) {
      best = color;
      bestCount = n;
    }
  }
  if (!best) return { kind: "manual", bar, ratio: null, color: null };
  // The bar starts where the fill does, wherever the box's left edge landed.
  const test = img.fill[best];
  for (let x = bar.left; x <= probeRight; x++) {
    let hit = false;
    for (let y = bar.top; y <= bar.bottom && !hit; y++) hit = test(x, y);
    if (hit) {
      bar.left = x;
      break;
    }
  }
  return {
    kind: "manual",
    bar,
    color: best,
    ratio: measure(img, img.fill[best], bar),
  };
}
