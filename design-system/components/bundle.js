/* Minecraft Panel chart helpers: plain SVG, colours only from tokens via bundle.css classes. */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var uid = 0;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function el(x) { return typeof x === 'string' ? document.getElementById(x) : x; }
  // seeded noise so previews look the same every load
  function rng(seed) { var s = seed || 1; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  // smooth path through points, null = gap (path breaks)
  function segs(vals) { var out = [], cur = []; vals.forEach(function (v, i) { if (v == null) { if (cur.length) out.push(cur); cur = []; } else cur.push(i); }); if (cur.length) out.push(cur); return out; }
  function curve(pts) {
    if (!pts.length) return '';
    var d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (var i = 1; i < pts.length; i++) { var cx = (pts[i - 1][0] + pts[i][0]) / 2; d += ' C' + cx.toFixed(1) + ',' + pts[i - 1][1].toFixed(1) + ' ' + cx.toFixed(1) + ',' + pts[i][1].toFixed(1) + ' ' + pts[i][0].toFixed(1) + ',' + pts[i][1].toFixed(1); }
    return d;
  }

  /* Time series: areas, lines and a dashed series on its own scale, gaps as an "Offline" band, hover tooltip.
     o = {el, height, labels:[x labels], times:[tooltip titles], series:[{name, values, kind:'area'|'line'|'dash', fill:1|.5, max, fmt, c:1-5 (chart colour slot; default = position)}], yLabel, gapLabel} */
  function timeseries(o) {
    var root = el(o.el), W = 1000, H = o.height || 220, T = 10, B = 26, L = 0, R = o.rightAxis ? 34 : 0;
    var n = o.series[0].values.length, id = 'ts' + (++uid);
    function x(i) { return L + i * ((W - L - R) / (n - 1)); }
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(o.label || 'Chart') + '"><defs>' +
      o.series.map(function (s, i) { var c = s.c || i + 1; return '<linearGradient class="c' + c + '" id="' + id + 'g' + i + '" x1="0" y1="0" x2="0" y2="1"><stop class="s0" offset="0" stop-opacity="' + (s.fill === 1 ? '.5' : '.28') + '"/><stop class="s0" offset="1" stop-opacity="0"/></linearGradient>'; }).join('') +
      '<pattern id="' + id + 'h" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="hatch" x1="0" y1="0" x2="0" y2="8"/></pattern></defs>';
    for (var k = 0; k <= 4; k++) { var gy = T + k * ((H - T - B) / 4); svg += '<line class="gl" x1="0" x2="' + W + '" y1="' + gy + '" y2="' + gy + '"/>'; }
    // offline bands where the first series has gaps
    segs(o.series[0].values.map(function (v) { return v == null ? 1 : null; })).forEach(function (s) {
      var x0 = x(Math.max(0, s[0] - 1)), x1 = x(Math.min(n - 1, s[s.length - 1] + 1));
      svg += '<rect class="off" x="' + x0 + '" y="' + T + '" width="' + (x1 - x0) + '" height="' + (H - T - B) + '" fill="url(#' + id + 'h)"/>' +
        '<text class="ax offl" x="' + ((x0 + x1) / 2) + '" y="' + (T + 14) + '" text-anchor="middle">' + esc(o.gapLabel || 'Offline') + '</text>';
    });
    o.series.forEach(function (s, si) {
      var cc = ' c' + (s.c || si + 1), max = s.max || 100;
      function y(v) { return T + (1 - v / max) * (H - T - B); }
      segs(s.values).forEach(function (seg) {
        var pts = seg.map(function (i) { return [x(i), y(s.values[i])]; });
        var d = curve(pts);
        if (s.kind === 'area') svg += '<path d="' + d + ' L' + pts[pts.length - 1][0] + ',' + (H - B) + ' L' + pts[0][0] + ',' + (H - B) + ' Z" fill="url(#' + id + 'g' + si + ')"/>';
        svg += '<path class="' + (s.kind === 'dash' ? 'ln dash' : 'ln') + cc + '" vector-effect="non-scaling-stroke" d="' + d + '"/>';
      });
    });
    svg += '<line class="xh" x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" vector-effect="non-scaling-stroke" style="display:none"/></svg>';
    var lab = '<div class="ch-x">' + (o.labels || []).map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div>';
    var axis = o.rightAxis ? '<div class="ch-r"><span>' + esc(o.rightAxis[0]) + '</span><span>' + esc(o.rightAxis[1]) + '</span></div>' : '';
    root.innerHTML = '<div class="ch" style="height:' + H + 'px">' + svg + axis + '<div class="ch-tip" role="status" hidden></div><div class="ch-dots"></div></div>' + lab;
    var box = root.querySelector('.ch'), tip = root.querySelector('.ch-tip'), xh = root.querySelector('.xh'), dots = root.querySelector('.ch-dots');
    function show(i) {
      var px = x(i) / W * box.clientWidth;
      xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.style.display = '';
      var rows = o.series.map(function (s, si) { var v = s.values[i]; return '<div><i class="k c' + (s.c || si + 1) + (s.kind === 'dash' ? ' kd' : '') + '"></i>' + esc(s.name) + '<b>' + (v == null ? 'No data' : esc(s.fmt ? s.fmt(v) : Math.round(v))) + '</b></div>'; }).join('');
      tip.innerHTML = '<small>' + esc((o.times || [])[i] || '') + '</small>' + (o.series[0].values[i] == null ? '<div class="mute">Server offline</div>' : rows);
      tip.hidden = false;
      var tw = tip.offsetWidth; tip.style.left = Math.min(Math.max(px + 12, 0), box.clientWidth - tw) + 'px';
      if (px + 12 + tw > box.clientWidth) tip.style.left = Math.max(px - tw - 12, 0) + 'px';
      dots.innerHTML = o.series.map(function (s, si) { var v = s.values[i]; if (v == null) return ''; var yy = (T + (1 - v / (s.max || 100)) * (H - T - B)) / H * box.clientHeight; return '<i class="c' + (s.c || si + 1) + '" style="left:' + px + 'px;top:' + yy + 'px"></i>'; }).join('');
    }
    function hide() { tip.hidden = true; xh.style.display = 'none'; dots.innerHTML = ''; }
    box.addEventListener('mousemove', function (e) { var r = box.getBoundingClientRect(); show(Math.round((e.clientX - r.left) / r.width * (n - 1))); });
    box.addEventListener('mouseleave', hide);
    if (o.pin != null) show(o.pin);
  }

  /* Sparkline for stat tiles (decorative). */
  function spark(target, values, max, c) {
    var root = el(target), W = 200, H = 40, n = values.length, m = max || Math.max.apply(null, values) * 1.15, id = 'sp' + (++uid);
    var pts = values.map(function (v, i) { return [i * W / (n - 1), H - 2 - v / m * (H - 4)]; }), d = curve(pts);
    root.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient class="c' + (c || 1) + '" id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop class="s0" offset="0" stop-opacity=".45"/><stop class="s0" offset="1" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + ' L' + W + ',' + H + ' L0,' + H + ' Z" fill="url(#' + id + ')"/><path class="ln c' + (c || 1) + '" vector-effect="non-scaling-stroke" d="' + d + '"/></svg>';
  }

  /* Vertical bars with value labels; hi = index drawn in full ink. */
  function bars(target, values, labels, o) {
    o = o || {}; var root = el(target), max = o.max || Math.max.apply(null, values) * 1.1;
    root.innerHTML = '<div class="bars c' + (o.c || 1) + '" role="img" aria-label="' + esc(o.label || 'Bar chart') + '">' + values.map(function (v, i) {
      return '<div class="bc' + (i === o.hi ? ' hi' : '') + '"><span class="bv">' + esc(o.fmt ? o.fmt(v) : v) + '</span><i style="height:' + (v / max * 100).toFixed(1) + '%"></i><span class="bl">' + esc(labels[i]) + '</span></div>';
    }).join('') + '</div>';
  }

  /* Radial usage ring with the value in the middle. */
  function ring(target, value, max, label, sub, slot) {
    var root = el(target), r = 42, c = 2 * Math.PI * r, p = Math.min(value / max, 1);
    root.innerHTML = '<div class="ring c' + (slot || 1) + '"><svg viewBox="0 0 100 100" role="img" aria-label="' + esc(label + ' ' + Math.round(p * 100) + ' %') + '"><circle class="rt" cx="50" cy="50" r="' + r + '"/><circle class="rf" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + (c * p).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg><div><b>' + Math.round(p * 100) + ' %</b><small>' + esc(sub || '') + '</small></div></div>';
  }

  /* Heatmap: rows x cols of 0..1, ink strength in 5 steps. */
  function heat(target, rows, rowLabels, colLabels, o) {
    o = o || {}; var root = el(target);
    var h = '<div class="heat c' + (o.c || 1) + '" role="img" aria-label="' + esc(o.label || 'Heatmap') + '" style="grid-template-columns:auto repeat(' + rows[0].length + ',1fr)">';
    rows.forEach(function (r, ri) { h += '<span class="hml">' + esc(rowLabels[ri]) + '</span>' + r.map(function (v) { return '<i class="h' + Math.min(4, Math.floor(v * 5)) + '"></i>'; }).join(''); });
    h += '<span></span>' + colLabels.map(function (l) { return '<span class="hc">' + esc(l) + '</span>'; }).join('') + '</div>';
    root.innerHTML = h;
  }

  /* Uptime strip: one segment per period, 'up' | 'part' | 'down' | null. */
  function uptime(target, states, o) {
    o = o || {}; var root = el(target), words = { up: 'Online', part: 'Restarted', down: 'Offline' };
    root.innerHTML = '<div class="up' + (o.small ? ' sm' : '') + '" role="img" aria-label="' + esc(o.label || 'Uptime') + '">' + states.map(function (s, i) { return '<i class="' + (s || 'nd') + '" title="' + esc(((o.titles || [])[i] || '') + ' ' + (words[s] || 'No data')) + '"></i>'; }).join('') + '</div>';
  }

  /* 8x8 pixel player head, deterministic from the name (stand-in for real skins). */
  var SKIN = ['#c69c6d', '#a87b56', '#8d5524', '#e0ac69', '#f1c27d'], HAIR = ['#3b2414', '#6a4b2b', '#1e1b18', '#c8a165', '#a33', '#444'], EYE = ['#3b6fd8', '#4a8a3a', '#5a3b1b', '#222'];
  function head(name, size) {
    var r = rng([].reduce.call(name, function (a, c) { return a * 31 + c.charCodeAt(0) >>> 0; }, 7) % 2147483646 + 1);
    var sk = SKIN[Math.floor(r() * SKIN.length)], hr = HAIR[Math.floor(r() * HAIR.length)], ey = EYE[Math.floor(r() * EYE.length)], px = '';
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var c = sk;
      if (y < 2 || (y === 2 && (x === 0 || x === 7))) c = hr;
      if (y === 4 && (x === 1 || x === 6)) c = '#fff';
      if (y === 4 && (x === 2 || x === 5)) c = ey;
      if (y === 6 && x > 2 && x < 5) c = '#6b3a2a';
      if (r() < 0.08 && y > 1) c = hr;
      px += '<rect x="' + x + '" y="' + y + '" width="1.02" height="1.02" fill="' + c + '"/>';
    }
    return '<svg class="head" width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">' + px + '</svg>';
  }

  /* 8x8 pixel grass block, a stand-in server icon when the server has no server-icon.png. */
  function block(size) {
    var r = rng(42), px = '', G = ['#5fa83a', '#4e9a2f', '#6cb847'], D = ['#8a5a36', '#7a4e2e', '#94643f', '#6e4628'];
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var top = y < 2 || (y === 2 && r() < 0.5), c = top ? G[Math.floor(r() * G.length)] : D[Math.floor(r() * D.length)];
      px += '<rect x="' + x + '" y="' + y + '" width="1.02" height="1.02" fill="' + c + '"/>';
    }
    return '<svg width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true">' + px + '</svg>';
  }

  window.MinecraftPanel = { charts: { timeseries: timeseries, spark: spark, bars: bars, ring: ring, heat: heat, uptime: uptime, rng: rng }, head: head, block: block };
})();
