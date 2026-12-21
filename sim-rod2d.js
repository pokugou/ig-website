/* カラーシミュレーター（お試し）用：竿の2D図をその場で描く。
   SimRod.render(svg, state, { type:'bait'|'spin', joint:'one'|'center'|'butt', active:'blank'…, uid:'m' })
   → 描いた後、ズーム用の範囲 { all, tip, blank, handle }（1200×400 の座標、縦横比 3:1）を返す */
(function () {
  'use strict';
  var W = 1200, H = 400;

  function rgb(hex) { var h = String(hex || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) || 0; }); }
  function mix(hex, toWhite, t) { var a = rgb(hex), b = toWhite ? 255 : 0; return 'rgb(' + a.map(function (v) { return Math.round(v + (b - v) * t); }).join(',') + ')'; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function esc(t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  // 色のつや（上から下へのグラデーション）。[位置, 'b'=元の色 / 'w'=白に寄せる / 'k'=黒に寄せる, 量]
  var LOOK = {
    metal: [[0, 'k', .55], [.15, 'b', 0], [.32, 'w', .62], [.42, 'w', .25], [.6, 'b', 0], [.82, 'k', .45], [1, 'k', .62]],
    gloss: [[0, 'k', .45], [.2, 'b', 0], [.3, 'w', .5], [.38, 'b', 0], [.75, 'k', .15], [1, 'k', .5]],
    fluo:  [[0, 'k', .22], [.25, 'b', 0], [.32, 'w', .45], [.4, 'b', 0], [1, 'k', .28]],
    dull:  [[0, 'k', .35], [.35, 'w', .1], [.65, 'b', 0], [1, 'k', .42]]
  };
  var MAJORA = ['#070a20', '#1d2a7a', '#7d6fe0', '#4a3aa8', '#1b3a8a', '#0e1e55', '#070a20'];
  function lookOf(c, part) {
    var cat = c.cat || '';
    if (/マジョーラ/.test(cat)) return 'majora';
    if (/メタリック/.test(cat)) return 'metal';
    if (/蛍光/.test(cat)) return 'fluo';
    if (/ダル/.test(cat) || part === 'grip') return 'dull';
    return 'gloss';
  }
  var LABEL = { blank: '①ブランクスカラー', thread: '②〜④スレッド', tipthread: '▲ティップスレッド', tip: 'ティップカラー', reelseat: '⑥リールシート', grip: '③グリップ', pinline: 'ピンライン' };

  function render(svg, state, opt) {
    opt = opt || {};
    var uid = opt.uid || 'r', defs = '', h = '', gid = 0, cache = {}, anchors = {};
    function grad(c, part, ys) {   // ys=[上,下] を指定すると、その高さでつやを付ける（引き金など出っ張りがある形用）
      var key = c.id + '|' + c.hex + '|' + part + '|' + (ys ? ys.map(r1).join(',') : 'b');
      if (cache[key]) return cache[key];
      var id = uid + 'g' + (++gid), lk = lookOf(c, part), st;
      if (lk === 'majora') st = MAJORA.map(function (col, i) { return [r1(i / (MAJORA.length - 1) * 100) / 100, col]; });
      else st = LOOK[lk].map(function (s) { return [s[0], s[1] === 'b' ? mix(c.hex, true, 0) : mix(c.hex, s[1] === 'w', s[2])]; });
      defs += '<linearGradient id="' + id + '" x1="0" x2="0" ' + (ys ? 'gradientUnits="userSpaceOnUse" y1="' + r1(ys[0]) + '" y2="' + r1(ys[1]) + '"' : 'y1="0" y2="1"') + '>' +
        st.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
      return (cache[key] = 'url(#' + id + ')');
    }
    function path(d, fill, extra) { h += '<path d="' + d + '" fill="' + fill + '"' + (extra ? ' ' + extra : '') + '/>'; }
    function line(x1, y1, x2, y2, c, w, cap) { h += '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" stroke="' + c + '" stroke-width="' + r1(w) + '"' + (cap ? ' stroke-linecap="round"' : '') + '/>'; }
    function box(x, y, w, ht) { return 'M' + r1(x) + ' ' + r1(y) + 'h' + r1(w) + 'v' + r1(ht) + 'h' + r1(-w) + 'z'; }

    var SV = { id: 'sv', hex: '#c9ccd0', cat: 'メタリック' }, CAP = { id: 'cap', hex: '#2a2a2a', cat: 'ダル' };
    var TX = 'url(#' + uid + 'tx)', HL = 'url(#' + uid + 'hl)', CK = 'url(#' + uid + 'ck)';
    defs += '<pattern id="' + uid + 'tx" width="3" height="40" patternUnits="userSpaceOnUse"><rect width="1" height="40" fill="rgba(0,0,0,.16)"/></pattern>' +
      '<linearGradient id="' + uid + 'hl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".24" stop-color="#fff" stop-opacity=".5"/><stop offset=".36" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
      '<pattern id="' + uid + 'ck" width="15" height="11" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4" fill="rgba(90,55,20,.45)"/><circle cx="10.5" cy="7.5" r="1.1" fill="rgba(90,55,20,.4)"/><circle cx="7.5" cy="1.5" r=".8" fill="rgba(255,240,210,.45)"/><circle cx="13" cy="2.5" r=".6" fill="rgba(90,55,20,.5)"/></pattern>';

    var spin = opt.type === 'spin', f = spin ? -1 : 1, joint = opt.joint || 'center';
    var four = joint === 'four', one = joint === 'one' || four, center = joint === 'center', butt = !one && !center;
    var TOTAL = 1900, TIP = 260, DBL = 3;
    var GAPS = spin ? [75, 90, 110, 135, 170, 220] : [38, 42, 48, 55, 63, 75, 92, 115, 145, 185];
    var g = [15, 3, 126, 35, spin ? 330 : 380, 100, 12];
    if (opt.style === 'lj') g = spin ? [40, 3, 126, 95, 430, 60, 0] : [40, 3, 126, 95, 480, 60, 0];   // 実寸：STRIXより10cm長い   // GTLJ・GTSLJ：フードの先にスリーブ、長いリアグリップ、丸いEVAエンド   // シート前の糸巻き, リング, リールシート, シート後ろのグリップ, シート後端〜竿尻, リアグリップ, キャップ
    var grip = g[0] + g[1] + g[2] + g[4], L = TOTAL - grip;
    var X0 = 30, X1 = 1170, J = center ? TOTAL / 2 : 0, k, v, Y1, Y2, h0, h1;
    if (one) { k = (X1 - X0) / TOTAL; v = 1; Y1 = Y2 = 200; h0 = 1.6; h1 = 5.2; }
    else if (center) { k = Math.min((X1 - X0) / J, (X1 - X0 - 30) / (TOTAL - J)); v = 1.3; Y1 = spin ? 110 : 132; Y2 = spin ? 268 : 290; h0 = 2; h1 = 7.4; }
    else { k = (X1 - X0) / L; v = 1.2; Y1 = spin ? 112 : 135; Y2 = spin ? 282 : 292; h0 = 1.8; h1 = 6.4; }
    var R2 = X0 + 30, GX0 = one ? X0 + L * k : center ? R2 + (L - J) * k : X1 - grip * k;
    function X(p) { return center && p > J ? R2 + (p - J) * k : butt && p > L ? GX0 + (p - L) * k : X0 + p * k; }
    function Y(p) { return center ? (p > J ? Y2 : Y1) : butt ? (p > L ? Y2 : Y1) : Y1; }
    function hw(p) { return h0 + (h1 - h0) * Math.min(1, Math.max(0, p) / L); }
    var c = state, pin = c.pinline && c.pinline.id !== 'none';

    // --- 糸巻き（x から幅 w。fwd=ガイド側に盛り上がる向き）。ピンラインは両端に細く入る
    function wrap(x, w, col, p, fwd, part) {
      var y = Y(p), t = hw(p) + 1.2 * v, up = 2.2 * v, a = fwd ? up : 0, b = fwd ? 0 : up;
      var d = 'M' + r1(x) + ' ' + r1(y - t - a) + 'L' + r1(x + w) + ' ' + r1(y - t - b) + 'V' + r1(y + t) + 'H' + r1(x) + 'z';
      path(d, grad(col, part || 'thread')); path(d, TX); path(d, HL);
      if (pin && w > 5) { var pw = 1.8 * v; path(box(x + 0.6, y - t - Math.max(a, b) * 0.5, pw, t * 2 + Math.max(a, b) * 0.5), grad(c.pinline, 'pinline')); path(box(x + w - pw - 0.6, y - t - Math.max(a, b) * 0.5, pw, t * 2 + Math.max(a, b) * 0.5), grad(c.pinline, 'pinline')); if (!anchors.pinline) anchors.pinline = [x + w - 1, y - t]; }
      return [x + w / 2, y - t];
    }
    function ring(x, y, len, w) {   // ガイドのリング（横から見た太い線）
      line(x, y, x - len * 0.5, y - f * len, '#2b2b2b', w, true);
      line(x - len * 0.06, y - f * len * 0.12, x - len * 0.44, y - f * len * 0.88, 'rgba(255,255,255,.35)', Math.max(1, w * 0.22), true);
    }

    // --- ブランク（穂先側の色と、元側の色）
    function poly(a, b, col, part) {
      if (center && a < J && b > J) { poly(a, J, col, part); poly(J + 0.001, b, col, part); return; }
      var y = Y((a + b) / 2), xa = X(a), xb = X(b);
      path('M' + r1(xa) + ' ' + r1(y - hw(a)) + 'L' + r1(xb) + ' ' + r1(y - hw(b)) + 'V' + r1(y + hw(b)) + 'L' + r1(xa) + ' ' + r1(y + hw(a)) + 'z', grad(col, part));
    }
    poly(TIP, L, c.blank, 'blank'); poly(0, TIP, c.tip, 'tip');
    anchors.tip = [X(TIP * 0.45), Y1 - hw(TIP * 0.45)];
    var midP = center ? J * 0.62 : L * 0.55; anchors.blank = [X(midP), Y(midP) - hw(midP)];
    if (center) {   // 継ぎ目：#1 の端の糸巻きと、#2 から出た差し込み
      var jt = hw(J);
      path(box(X0, Y2 - jt * 0.8, R2 - X0 + 1, jt * 1.6), grad(c.blank, 'blank'));
      wrap(X(J) - 22 * v / 1.3, 22 * v / 1.3, c.thread, J - 1, false);
    }
    if (butt) wrap(X(L) - 18, 18, c.thread, L - 1, false);
    if (four) [0.3, 0.52, 0.74].forEach(function (r) { var p = L * r; wrap(X(p) - 14 * v, 14 * v, c.thread, p, false); line(X(p), Y(p) - hw(p) - 1, X(p), Y(p) + hw(p) + 1, 'rgba(0,0,0,.55)', 1.2 * v); });
    if (!butt) [80, 180].forEach(function (d, i) { var p = L - d; if (p > 0) wrap(X(p) - (i ? 5 : 8) * v, (i ? 10 : 16) * v, c.thread, p, false); });

    // --- トップガイドとガイド
    var first = GAPS[0] * k, tipThread = function (p) { return p <= TIP ? c.tipthread : c.thread; };
    ring(X0 + 4, Y1 - f * 3.5 * v, 10 * v, 3.8 * v); line(X0 + 3, Y1 - f * 4, X0 + Math.min(12, first * 0.3), Y1 - f, '#2b2b2b', 2 * v);
    anchors.tipthread = wrap(X0 + Math.min(12, first * 0.3), Math.min(18 * v, first * 0.45), c.tipthread, 4, true);
    var pos = 0, n = GAPS.length;
    GAPS.forEach(function (gp, i) {
      pos += gp;
      var x = X(pos), y = Y(pos), t = hw(pos), next = (i + 1 < n ? GAPS[i + 1] : 120) * k, col = tipThread(pos), dbl = opt.foot === 'double' ? true : opt.foot === 'single' ? false : (!spin && i >= n - DBL);
      var size = (spin ? 11 + 18 * Math.pow((i + 1) / n, 3) : 10 + 9 * Math.pow((i + 1) / n, 2)) * v;
      var WW = 20 * v;
      if (dbl) {
        var w = Math.min(WW, next * 0.3, gp * k * 0.35), gapW = Math.min(WW, next * 0.3);
        wrap(x - w, w, col, pos, false); var at = wrap(x + gapW, w, col, pos, true);
        if (i === n - 2 && !anchors.thread) anchors.thread = at;
        var rx = x + gapW * 0.45, ry = y - f * (t + 4 * v + (spin ? size * 0.2 : 0));
        line(x + gapW + 2, y - f * (t + 2), rx - size * 0.25, ry - f * size * 0.5, '#2b2b2b', 2.4 * v); line(x, y - f * (t + 1), rx, ry, '#2b2b2b', 2.4 * v);
        ring(rx, ry, size, 4.6 * v);
      } else {
        var w1 = Math.min(WW, next * 0.5);
        var sh = 5 * v + (spin ? size * 0.45 : 0);
        line(x + 3, y - f * (t + 1), x - 2, y - f * (t + sh), '#2b2b2b', 2.4 * v); ring(x - 2, y - f * (t + sh), size, 4.2 * v);
        wrap(x, w1, col, pos, true);
      }
    });

    // --- 手元（リールシート・グリップ）
    var C = one ? Y1 : Y2, q = k;
    var P = function (m) { return GX0 + m * q; };
    var xA = P(0), xB = P(g[0]), xC = P(g[0] + g[1]), xD = P(g[0] + g[1] + g[2]), xE = P(g[0] + g[1] + g[2] + g[3]), xZ = P(grip);
    var xCap = xZ - g[6] * q, xR = xCap - g[5] * q, bt = hw(L);
    var sy = function (m) { return r1(C + f * m * v); }, YS = [C - 18.5 * v, C + 18.5 * v];
    var gripFill = grad(c.grip, 'grip', YS), seatFill = grad(c.reelseat, 'reelseat', YS), cork = c.grip.id === 'g-cork';
    function gripPath(d) { path(d, gripFill); if (cork) path(d, CK); }
    path(box(xE, C - bt, xCap - xE, bt * 2), grad(c.blank, 'blank'));   // シート後ろのブランク
    if (opt.style === 'lj') {   // フードの先：太めの糸巻き＋金属スリーブ
      var mid = xA + (xB - xA) * 0.42;
      wrap(xA, mid - xA, c.thread, L, false);
      path('M' + r1(mid) + ' ' + r1(C - 6.4 * v) + 'H' + r1(xB) + 'V' + r1(C + 6.4 * v) + 'H' + r1(mid) + 'L' + r1(mid - 2) + ' ' + r1(C + 5.6 * v) + 'V' + r1(C - 5.6 * v) + 'z', grad(SV, 'sv'));
    } else wrap(xA, xB - xA, c.thread, L, false);
    path(box(xB, C - 8.5 * v, xC - xB, 17 * v), grad(SV, 'sv'));
    var S = xD - xC, sx = function (t) { return r1(xC + S * t); };
    var M = function (a) { return a.map(function (o, i) { return (i ? 'L' : 'M') + sx(o[0]) + ' ' + sy(o[1]); }).join('') + 'z'; };
    path(M([[0, -9], [0.015, -11], [0.04, -10], [0.04, 10], [0.015, 11], [0, 9]]), seatFill);          // 前のナット
    path(box(+sx(0.036), C - 14 * v, S * 0.03, 28 * v), grad(SV, 'sv'), 'rx="2"');
    gripPath(M([[0.062, -13], [0.222, -15.2], [0.222, 15.2], [0.062, 13]]));                               // フロントグリップ
    var body = 'M' + sx(0.226) + ' ' + sy(-14) + 'L' + sx(0.356) + ' ' + sy(-18.2) + 'V' + sy(-11.8) + 'L' + sx(0.46) + ' ' + sy(-11.4) + 'L' + sx(0.48) + ' ' + sy(-9.9) + 'H' + sx(0.70);
    if (!spin) {
      body += 'L' + sx(0.81) + ' ' + sy(-18.2) + 'Q' + sx(0.87) + ' ' + sy(-17) + ' ' + sx(0.92) + ' ' + sy(-15.6) + 'L' + sx(1) + ' ' + sy(-16.2) + 'V' + sy(17.4) +
        'H' + sx(0.935) + 'Q' + sx(0.917) + ' ' + sy(18) + ' ' + sx(0.918) + ' ' + sy(22) + 'L' + sx(0.92) + ' ' + sy(39) + 'Q' + sx(0.91) + ' ' + sy(43) + ' ' + sx(0.895) + ' ' + sy(39) +
        'Q' + sx(0.865) + ' ' + sy(22) + ' ' + sx(0.81) + ' ' + sy(11.8) + 'H' + sx(0.56) + 'Q' + sx(0.40) + ' ' + sy(14) + ' ' + sx(0.226) + ' ' + sy(15) + 'z';
    } else {
      body += 'L' + sx(0.76) + ' ' + sy(-17) + 'L' + sx(0.80) + ' ' + sy(-17.4) + 'Q' + sx(0.9) + ' ' + sy(-16) + ' ' + sx(1) + ' ' + sy(-15.4) + 'V' + sy(15.4) +
        'Q' + sx(0.86) + ' ' + sy(15) + ' ' + sx(0.74) + ' ' + sy(12.4) + 'H' + sx(0.5) + 'Q' + sx(0.38) + ' ' + sy(14.4) + ' ' + sx(0.226) + ' ' + sy(15) + 'z';
    }
    path(body, seatFill); anchors.reelseat = [+sx(0.6), C - 12 * v];
    path(box(+sx(0.222), C - 15.5 * v, 2.4 * v, 31 * v), grad(SV, 'sv'));
    if (opt.style === 'lj' && xE > xD) {   // 角の丸い、ほぼ真っすぐなリアEVA
      var e = Math.min(10, (xE - xD) * 0.12);
      gripPath('M' + r1(xD) + ' ' + sy(-15.4) + 'H' + r1(xE - e) + 'Q' + r1(xE) + ' ' + sy(-15) + ' ' + r1(xE) + ' ' + sy(-9) + 'V' + sy(9) + 'Q' + r1(xE) + ' ' + sy(15) + ' ' + r1(xE - e) + ' ' + sy(15.4) + 'H' + r1(xD) + 'z');
    } else if (xE > xD) gripPath('M' + r1(xD) + ' ' + sy(-16.2) + 'Q' + r1(xD + (xE - xD) * 0.6) + ' ' + sy(-16) + ' ' + r1(xE) + ' ' + sy(-11.5) + 'V' + sy(11.5) + 'Q' + r1(xD + (xE - xD) * 0.6) + ' ' + sy(17) + ' ' + r1(xD) + ' ' + sy(17.4) + 'z');
    if (xR - xE > 12) { var tw = Math.min(17 * v, (xR - xE - 8) / 2); wrap(xE + 4, tw, c.thread, L, true); wrap(xR - 4 - tw, tw, c.thread, L, false); path(box(xE, C - 8 * v, 4, 16 * v), grad(SV, 'sv')); path(box(xR - 4, C - 8 * v, 4, 16 * v), grad(SV, 'sv')); }
    if (opt.style === 'lj') {   // 先へ細くなる円すいのEVAエンド。竿尻は平らで角が丸い
      var ee = 6;
      gripPath('M' + r1(xR) + ' ' + sy(-9.5) + 'Q' + r1(xR + 2) + ' ' + sy(-11) + ' ' + r1(xR + 6) + ' ' + sy(-11.4) + 'L' + r1(xZ - ee) + ' ' + sy(-17.2) + 'Q' + r1(xZ) + ' ' + sy(-17) + ' ' + r1(xZ) + ' ' + sy(-11) + 'V' + sy(11) + 'Q' + r1(xZ) + ' ' + sy(17) + ' ' + r1(xZ - ee) + ' ' + sy(17.2) + 'L' + r1(xR + 6) + ' ' + sy(11.4) + 'Q' + r1(xR + 2) + ' ' + sy(11) + ' ' + r1(xR) + ' ' + sy(9.5) + 'z');
      anchors.grip = [(xD + xE) / 2, C - 15 * v];
    } else {
    gripPath('M' + r1(xR + 2) + ' ' + sy(-12.5) + 'Q' + r1(xR + (xCap - xR) * 0.5) + ' ' + sy(-13) + ' ' + r1(xCap) + ' ' + sy(-15.6) + 'V' + sy(15.6) + 'Q' + r1(xR + (xCap - xR) * 0.5) + ' ' + sy(13) + ' ' + r1(xR + 2) + ' ' + sy(12.5) + 'Q' + r1(xR - 0.5) + ' ' + sy(0) + ' ' + r1(xR + 2) + ' ' + sy(-12.5) + 'z');
    anchors.grip = [(xR + xCap) / 2, C - 13 * v];
    var sv = Math.min(3 * v, (xZ - xCap) * 0.3);
    path(box(xCap, C - 15.6 * v, sv, 31.2 * v), grad(SV, 'sv')); path(box(xCap + sv, C - 15.6 * v, xZ - xCap - sv, 31.2 * v), grad(CAP, 'cap'), 'rx="3"');
    }

    // --- 選んでいる部品の名前
    var an = opt.active && anchors[opt.active];
    if (an) {
      var lx = Math.max(130, Math.min(W - 130, an[0])), ly = an[1] < 95 ? an[1] + 70 : an[1] - 46;
      if (opt.active === 'grip' || opt.active === 'reelseat') ly = C - 44 * v - (spin ? 0 : 6);
      line(an[0], an[1] - 2, lx, ly + 6, '#c0282d', 1.6);
      h += '<circle cx="' + r1(an[0]) + '" cy="' + r1(an[1] - 2) + '" r="3.2" fill="#c0282d"/>';
      h += '<text x="' + r1(lx) + '" y="' + r1(ly) + '" text-anchor="middle" font-size="24" font-weight="700" fill="#c0282d" stroke="#fff" stroke-width="6" paint-order="stroke" font-family="Noto Sans JP, Hiragino Sans, sans-serif">' + esc(LABEL[opt.active] || '') + '</text>';
    }

    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = '<defs>' + defs + '</defs>' + h;

    // ズーム用の範囲（縦横比 3:1）
    var gx = (xA + xZ) / 2, gw = Math.max(440, (xZ - xA) * 1.25);
    var bx = center ? X(J * 0.55) : X(L * 0.5);
    return {
      all: [0, 0, W, H],
      tip: [0, Y1 - 63, 380, 127],
      blank: [Math.max(0, bx - 330), Y1 - 110, 660, 220],
      handle: [gx - gw / 2, C - gw / 6 - 4, gw, gw / 3]
    };
  }

  window.SimRod = { render: render, W: W, H: H };
})();
