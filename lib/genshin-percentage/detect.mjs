// Detects the boss HP bar in a Genshin Impact screenshot and estimates the
// remaining HP ratio.
//
// Reference geometry (1920x1080): the bar is centred horizontally, spans
// x≈759..1161 and y≈82..89. The UI scales with min(H/1080, W/1920).
//
// Damage numbers often overlap the bar. They can hide red pixels but never
// create them, so the result is a range: [last visible red, first visible
// empty]. When nothing covers the boundary the range collapses to ~1px.

const REF = { halfWidth: 201, yTop: 82, yBottom: 89, w: 1920, h: 1080 };

function isRed(r, g, b) {
  return r > 190 && g < 140 && b < 140 && r - g > 90;
}

function isEmpty(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max < 130 && max - min < 45;
}

export function detectHpBar({ data, width: W, height: H }) {
  const s = Math.min(H / REF.h, W / REF.w);
  const px = (x, y) => {
    const i = (y * W + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };

  let L = Math.round(W / 2 - REF.halfWidth * s);
  let R = Math.round(W / 2 + REF.halfWidth * s);
  let yTop = Math.round(REF.yTop * s);
  let yBottom = Math.round(REF.yBottom * s);

  // Refine the vertical position (and left edge) using rows rich in red.
  const searchTop = Math.max(0, Math.round(yTop - 15 * s));
  const searchBottom = Math.min(H - 1, Math.round(yBottom + 15 * s));
  const xFrom = Math.max(0, Math.round(L - 10 * s));
  const xTo = Math.min(W - 1, Math.round(R + 10 * s));
  const counts = [];
  for (let y = searchTop; y <= searchBottom; y++) {
    let n = 0;
    for (let x = xFrom; x <= xTo; x++) if (isRed(...px(x, y))) n++;
    counts.push([y, n]);
  }
  const best = Math.max(...counts.map(([, n]) => n));
  let refined = false;
  if (best >= 4 * s) {
    const rows = counts.filter(([, n]) => n >= best * 0.6).map(([y]) => y);
    yTop = Math.min(...rows);
    yBottom = Math.max(...rows);
    let left = Infinity;
    for (let y = yTop; y <= yBottom; y++) {
      for (let x = xFrom; x <= xTo; x++) {
        if (isRed(...px(x, y))) {
          left = Math.min(left, x);
          break;
        }
      }
    }
    if (left < Infinity && Math.abs(left - L) < 12 * s) {
      L = left;
      R = W - 1 - left;
    }
    refined = true;
  }

  // Classify each column of the bar.
  const rowsN = yBottom - yTop + 1;
  const cols = [];
  for (let x = L; x <= R; x++) {
    let red = 0;
    let empty = 0;
    for (let y = yTop; y <= yBottom; y++) {
      const [r, g, b] = px(x, y);
      if (isRed(r, g, b)) red++;
      else if (isEmpty(r, g, b)) empty++;
    }
    cols.push(red > 0 ? "red" : empty >= rowsN / 2 ? "empty" : "unknown");
  }

  let lastRed = -1;
  for (let i = 0; i < cols.length; i++) if (cols[i] === "red") lastRed = i;
  let firstEmpty = cols.length;
  for (let i = lastRed + 1; i < cols.length; i++) {
    if (cols[i] === "empty") {
      firstEmpty = i;
      break;
    }
  }

  const total = R - L + 1;
  const min = (lastRed + 1) / total;
  const max = firstEmpty / total;

  return {
    bar: { left: L, right: R, top: yTop, bottom: yBottom },
    refined,
    min,
    max,
    // The last visible red pixel matches the in-game value in practice.
    estimate: min,
  };
}
