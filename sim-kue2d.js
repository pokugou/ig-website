// VS九絵（4ピース）の2D：写真のように4本を並べて描く。座標は 1200×400
(function () {
  var W = 1200, H = 400;
  function r1(n) { return Math.round(n * 10) / 10; }
  function rgb(hex) { var h = String(hex || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) || 0; }); }
  function mix(hex, t) { var c = rgb(hex), to = t > 0 ? 255 : 0, a = Math.abs(t); return 'rgb(' + c.map(function (v) { return Math.round(v + (to - v) * a); }).join(',') + ')'; }

  // 各ピースの中身（ピース元側からの cm）。ピースの長さはどれも 122cm
  var PL = 122;
  var PIECES = [
    { r0: 1.35, r1: 1.10, guides: [[96, 30]], handle: true, spigot: true },
    { r0: 1.10, r1: 0.86, guides: [[35, 25], [62, 22], [95, 20]], spigot: true },
    { r0: 0.86, r1: 0.60, guides: [[12, 18], [45, 16], [75, 14], [100, 12]], spigot: true },
    { r0: 0.60, r1: 0.30, guides: [[15, 12], [40, 10], [64, 10], [88, 10], [108, 8]], top: true },
  ];

  function render(svg, state, opt) {
    opt = opt || {};
    var uid = opt.uid || 'k', defs = '', h = '', gid = 0, cache = {};
    function grad(hex, flat) {
      var key = hex + (flat ? 'f' : ''); if (cache[key]) return cache[key];
      var id = uid + 'kg' + (++gid);
      defs += '<linearGradient id="' + id + '" x1="0" x2="0" y1="0" y2="1">' +
        [[0, mix(hex, -0.35)], [0.22, mix(hex, 0.45)], [0.4, hex], [0.75, mix(hex, -0.25)], [1, mix(hex, -0.55)]].map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
      return (cache[key] = 'url(#' + id + ')');
    }
    function path(d, fill) { h += '<path d="' + d + '" fill="' + fill + '"/>'; }
    function line(x1, y1, x2, y2, col, w) { h += '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round"/>'; }
    function box(x, y, w, hh) { return 'M' + r1(x) + ' ' + r1(y) + 'h' + r1(w) + 'v' + r1(hh) + 'h' + r1(-w) + 'z'; }

    var c = state, pin = c.pinline && c.pinline.id !== 'none';
    var X0 = 40, k = (W - 80) / PL, S = 6.2;    // S：太さの強調（細いと色が見えないので）
    var ROWS = [70, 160, 250, 340];
    var SV = '#c9ccd1', BLACK = '#1b1b1b';
    var X = function (p) { return X0 + p * k; };

    function tubeSeg(y, a, b, ra, rb, fill) {
      path('M' + r1(X(a)) + ' ' + r1(y - ra * S) + 'L' + r1(X(b)) + ' ' + r1(y - rb * S) + 'V' + r1(y + rb * S) + 'L' + r1(X(a)) + ' ' + r1(y + ra * S) + 'z', fill);
    }
    function wrap(y, a, w, r, col, pinSide) {
      var t = r * S + 1.6;
      path(box(X(a), y - t, w * k, t * 2), grad(col));
      if (pin && pinSide) { var px = pinSide < 0 ? X(a) + 0.6 : X(a + w) - 2.4; path(box(px, y - t, 1.8, t * 2), grad(c.pinline.hex)); }
    }
    function guide(y, p, size, r, col) {   // Fuji HB：後ろの長い足から弧を描くフレームが、先へ傾いたリングを抱える
      var D = size / 10, L = D * 2.3, fr = D * 0.8, ff = D * 0.5, xr = p - L / 2, xf = p + L / 2;
      wrap(y, xr, fr + 0.3, r, col, -1); wrap(y, xf - ff - 0.3, ff + 0.3, r, col, 1);
      var by = y - r * S - 1, Hh = D * 6.2, a = 0.6, R = D * 2.3 + 2;
      var cx = X(xf - ff) - 1, cy = by - Hh * 0.55;
      var tx = cx + Math.sin(a) * R, ty = cy - Math.cos(a) * R, bx = cx - Math.sin(a) * R, bY = cy + Math.cos(a) * R;
      var rx0 = X(xr + fr);
      h += '<path d="M' + r1(rx0) + ' ' + r1(by) + 'C' + r1(rx0 + (cx - rx0) * 0.2) + ' ' + r1(by - Hh * 0.7) + ' ' + r1(cx - R * 1.4) + ' ' + r1(ty - R * 0.4) + ' ' + r1(tx) + ' ' + r1(ty) + '" fill="none" stroke="#2f2f2f" stroke-width="2.8" stroke-linecap="round"/>';
      h += '<path d="M' + r1(X(xf - ff)) + ' ' + r1(by) + 'Q' + r1(X(xf - ff) - 2) + ' ' + r1(by - Hh * 0.2) + ' ' + r1(bx) + ' ' + r1(bY) + '" fill="none" stroke="#2f2f2f" stroke-width="2.6" stroke-linecap="round"/>';
      line(tx, ty, bx, bY, '#2b2b2b', 4.2);
      line(tx - 0.8, ty + 1.5, bx - 0.8, bY - 1.5, 'rgba(255,255,255,.45)', 1);
    }

    PIECES.forEach(function (pc, i) {
      var y = ROWS[i], rr = function (p) { return pc.r0 + (pc.r1 - pc.r0) * p / PL; };
      var start = pc.handle ? 74 : 0, end = pc.spigot ? PL - 14 : PL;
      // ブランク（穂先ピースの先はティップカラー）
      var tipFrom = pc.top ? PL - 30 : PL + 1;
      tubeSeg(y, start, Math.min(end, tipFrom), rr(start), rr(Math.min(end, tipFrom)), grad(c.blank.hex));
      if (pc.top) tubeSeg(y, tipFrom, PL, rr(tipFrom), rr(PL), grad(c.tip.hex));
      // 差し込み（オス側）：黒い段
      if (pc.spigot) tubeSeg(y, end, PL, rr(end) * 0.86, rr(PL) * 0.84, grad(BLACK));
      // メス側の口の糸巻き
      if (i > 0) { tubeSeg(y, 0, 5, rr(0) + 0.12, rr(5) + 0.1, grad(c.blank.hex)); wrap(y, 0.4, 4, rr(2) + 0.12, c.thread.hex, 1); }
      if (pc.spigot) wrap(y, end - 4, 3.5, rr(end), c.thread.hex, -1);
      // 手元
      if (pc.handle) {
        path(box(X(-1), y - 2.0 * S, 6 * k, 4.0 * S), grad(SV));                              // ジンバル
        path(box(X(-1), y - 0.35 * S, 6 * k, 0.7 * S), '#444');
        tubeSeg(y, 5, 24, 1.65, 1.6, grad(c.grip.hex));                                       // リアグリップ
        tubeSeg(y, 24, 27, 1.95, 1.95, grad(c.reelseat.hex));                                 // リールシート
        tubeSeg(y, 27, 39, 1.72, 1.72, grad(c.reelseat.hex));
        path(box(X(28), y - 2.2 * S, 10 * k, 0.55 * S), grad(c.reelseat.hex));
        tubeSeg(y, 39, 42, 1.95, 1.95, grad(c.reelseat.hex));
        [24, 39].forEach(function (a) { for (var n = 0; n < 6; n++) line(X(a + 0.4 + n * 0.45), y - 1.95 * S, X(a + 0.4 + n * 0.45), y + 1.95 * S, 'rgba(0,0,0,.25)', 1); });
        tubeSeg(y, 42, 74, 1.6, 1.4, grad(c.grip.hex));                                       // フロントグリップ（長い）
        wrap(y, 74, 3, rr(75), c.thread.hex, 1);
      }
      pc.guides.forEach(function (g) { guide(y, g[0], g[1], rr(g[0]), (pc.top && g[0] > PL - 30 ? c.tipthread : c.thread).hex); });
      if (pc.top) {
        wrap(y, PL - 3.5, 3, rr(PL - 2), c.tipthread.hex, 0);
        h += '<ellipse cx="' + r1(X(PL) + 4) + '" cy="' + r1(y - 5) + '" rx="3" ry="5.5" fill="none" stroke="#2b2b2b" stroke-width="2.4"/>';
      }
      h += '<text x="' + r1(X0 - 8) + '" y="' + r1(y + 4) + '" text-anchor="end" font-size="13" font-weight="700" fill="#999" font-family="DM Sans, sans-serif">#' + (i + 1) + '</text>';
    });

    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = '<defs>' + defs + '</defs>' + h;
    return {
      all: [0, 0, W, H],
      tip: [X(PL - 45) - 20, ROWS[3] - 50, 420, 140],
      blank: [X(20), ROWS[1] - 60, 600, 200],
      handle: [0, ROWS[0] - 55, 560, 187],
    };
  }
  window.SimKue = { render: render };
})();
