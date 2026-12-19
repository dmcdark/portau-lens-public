(() => {
  'use strict';

  const LABELS = ['小丑', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const ART = {
    0: 'card-joker.svg',
    1: 'card-ace.svg',
    11: 'card-jack.svg',
    12: 'card-queen.svg',
    13: 'card-king.svg',
  };

  // Classic playing-card pip arrays inside viewBox="0 0 80 110".
  // Columns keep generous clearance from top-left and bottom-right corner indices.
  const PIPS = {
    2: { s: 1.32, pts: [[40, 31], [40, 79]] },
    3: { s: 1.22, pts: [[40, 27], [40, 55], [40, 83]] },
    4: { s: 1.18, pts: [[29, 30], [51, 30], [29, 80], [51, 80]] },
    5: { s: 1.12, pts: [[28.5, 29], [51.5, 29], [40, 55], [28.5, 81], [51.5, 81]] },
    6: { s: 1.08, pts: [[28.5, 27], [51.5, 27], [28.5, 55], [51.5, 55], [28.5, 83], [51.5, 83]] },
    7: { s: 1.02, pts: [[28, 26], [52, 26], [40, 40.5], [28, 55], [52, 55], [28, 84], [52, 84]] },
    8: { s: 0.98, pts: [[28, 25], [52, 25], [40, 40], [28, 55], [52, 55], [40, 70], [28, 85], [52, 85]] },
    9: { s: 0.94, pts: [[27.5, 24], [52.5, 24], [27.5, 44.5], [52.5, 44.5], [40, 55], [27.5, 65.5], [52.5, 65.5], [27.5, 86], [52.5, 86]] },
    10: { s: 0.9, pts: [[28.5, 24], [51.5, 24], [40, 34.25], [28.5, 44.5], [51.5, 44.5], [28.5, 65.5], [51.5, 65.5], [40, 75.75], [28.5, 86], [51.5, 86]] },
  };

  let uid = 0;

  function starPath(cx, cy, rx, ry) {
    const ix = +(rx * 0.32).toFixed(2);
    const iy = +(ry * 0.32).toFixed(2);
    return (
      'M' + cx + ' ' + +(cy - ry).toFixed(2) +
      'L' + +(cx + ix).toFixed(2) + ' ' + +(cy - iy).toFixed(2) +
      'L' + +(cx + rx).toFixed(2) + ' ' + cy +
      'L' + +(cx + ix).toFixed(2) + ' ' + +(cy + iy).toFixed(2) +
      'L' + cx + ' ' + +(cy + ry).toFixed(2) +
      'L' + +(cx - ix).toFixed(2) + ' ' + +(cy + iy).toFixed(2) +
      'L' + +(cx - rx).toFixed(2) + ' ' + cy +
      'L' + +(cx - ix).toFixed(2) + ' ' + +(cy - iy).toFixed(2) + 'Z'
    );
  }

  function frameMarkup(rank) {
    const xStart = rank === 10 ? 26 : rank === 0 ? 22.5 : 23.5;
    const yEnd = rank === 0 ? 73.5 : 74.5;
    const xMirror = +(80 - xStart).toFixed(2);
    const yMirror = +(110 - yEnd).toFixed(2);
    return (
      '<g class="card-trim" fill="none">' +
        '<path d="M' + xStart + ' 5.2H67.8Q69.2 10.8 74.8 12.2V' + yEnd + '"/>' +
        '<path d="M' + xMirror + ' 104.8H12.2Q10.8 99.2 5.2 97.8V' + yMirror + '"/>' +
      '</g>' +
      '<path class="card-orn" d="' + starPath(71.2, 8.8, 2.2, 2.2) + '"/>' +
      '<path class="card-orn" d="' + starPath(8.8, 101.2, 2.2, 2.2) + '"/>'
    );
  }

  function cornerMarkup(rank) {
    const id = 'cf-c-' + (++uid);
    let inner;
    if (rank === 0) {
      inner =
        '<text class="card-rank card-rank-joker" x="12.5" text-anchor="middle" font-size="11.5" font-weight="700">' +
          '<tspan x="12.5" y="18">小</tspan><tspan x="12.5" y="31">丑</tspan>' +
        '</text>';
    } else if (rank === 10) {
      inner =
        '<text class="card-rank card-rank-10" x="14" y="22.5" text-anchor="middle" font-size="18" font-weight="700" letter-spacing="-1.4">10</text>' +
        '<path class="card-orn" d="' + starPath(14, 29, 2.4, 2.8) + '"/>';
    } else {
      inner =
        '<text class="card-rank" x="13" y="23" text-anchor="middle" font-size="23" font-weight="700">' + LABELS[rank] + '</text>' +
        '<path class="card-orn" d="' + starPath(13, 29, 2.4, 2.8) + '"/>';
    }
    return (
      '<g id="' + id + '" class="card-corner">' + inner + '</g>' +
      '<use class="card-mirror" href="#' + id + '" transform="rotate(180 40 55)"/>'
    );
  }

  function centerMarkup(rank) {
    const art = ART[rank];
    if (art) {
      const halo = rank === 0
        ? '<circle class="card-halo" cx="40" cy="55" r="25.5"/><circle class="card-halo-inner" cx="40" cy="55" r="22.5"/>' +
          '<path class="card-orn" d="' + starPath(40, 26, 2.6, 3.2) + '"/>' +
          '<path class="card-orn" d="' + starPath(40, 84, 2.6, 3.2) + '"/>'
        : '<circle class="card-halo" cx="40" cy="55" r="24.5"/>' +
          '<path class="card-orn" d="' + starPath(40, 27, 2.4, 2.9) + '"/>' +
          '<path class="card-orn" d="' + starPath(40, 83, 2.4, 2.9) + '"/>';
      return (
        '<g class="card-emblem">' +
          halo +
          '<image class="card-art" href="' + art + '" x="17" y="32" width="46" height="46" preserveAspectRatio="xMidYMid meet"/>' +
        '</g>'
      );
    }

    const spec = PIPS[rank];
    const coreR = +(0.8 * spec.s).toFixed(2);
    let body = '';
    for (let i = 0; i < spec.pts.length; i++) {
      const x = spec.pts[i][0];
      const y = spec.pts[i][1];
      body +=
        '<use class="pip" href="#card-pip" transform="translate(' + x + ' ' + y + ') scale(' + spec.s + ')"/>' +
        '<circle class="pip-core" cx="' + x + '" cy="' + y + '" r="' + coreR + '"/>';
    }
    return '<g class="card-pips">' + body + '</g>';
  }

  function portauCardFace(rank) {
    if (rank === null || rank === undefined || rank === '' || typeof rank === 'boolean') return '';
    const r = Number(rank);
    if (!Number.isInteger(r) || r < 0 || r > 13) return '';
    return (
      '<svg class="card-ink" data-rank="' + r + '" viewBox="0 0 80 110" aria-hidden="true">' +
        frameMarkup(r) +
        cornerMarkup(r) +
        centerMarkup(r) +
      '</svg>'
    );
  }

  globalThis.portauCardFace = portauCardFace;
})();
