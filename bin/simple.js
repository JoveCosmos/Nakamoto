/* ── Simple ───────────────────────────────────────────────────────────────────
   A second presentation of the same product: the app's own header stays where it
   is, and under it this view puts its own - Overview, Autopilot, Network - with
   one screen at a time instead of three panes at once.

   It owns no state and no arithmetic. Every figure is read from what the
   advanced dashboard has already computed (window.__POS, __VALS, __VDBY,
   __ANS, __planRank, __atInfo), and every action goes through the advanced
   view's own doors (__wconnect, __goSign, the stake and autopilot cards), so
   the two views can never disagree about a number or sign something different.
   Classes are sv-, scoped to #sv. */
(function(){
  var sv = document.getElementById("sv"); if(!sv) return;
  var E = function(id){ return document.getElementById(id); };
  var root = document.documentElement;
  var esc = window.att || function(v){ return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); };
  var PHONE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  /* ── figures, written exactly as the dashboard writes them ── */
  function one(a){ return (Math.floor(a * 10) / 10).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function fmt(u){ return one(u / 1e6); }
  function whole(u){ return Math.floor(u / 1e6).toLocaleString(); }
  function pct(x){ return (x * 100).toFixed(1) + "%"; }
  /* validators the wallet is on once a plan's moves land: every delegation with more than dust left, plus each
     destination it was not on before (operator, 2026-10-08: figures read the whole wallet) */
  /* validators the wallet is on now, as the "Now on" list counts them: a dust remainder (under 0.1 ATONE, what a near-full
     move leaves behind) is not a position (operator, 2026-10-08) */
  function onNow(pos){ var n = 0; (pos.rows || []).forEach(function(r){ if(r.x >= 1e5) n++; }); return n || (pos.rows || []).length; }
  function onAfter(pos, plan){
    var left = {}, n = 0;
    (pos.rows || []).forEach(function(r){ left[r.id] = (left[r.id] || 0) + (+r.x || 0); });
    (plan.msgs || []).forEach(function(m){ left[m.from] = (left[m.from] || 0) - (+m.amt || 0); left[m.to] = (left[m.to] || 0) + (+m.amt || 0); });
    Object.keys(left).forEach(function(k){ if(left[k] >= 1e5) n++; });
    return n || (plan.picks || []).length;
  }
  /* beside Your APR while Restake is on: what compounding adds, the Restake card's own figure (rewards staked back
     twice a day at today's rate, against the plain year), small, as Net sits beside a validator's APR (operator, 2026-10-08) */
  /* what Restake adds in a year (operator, 2026-11-03): the wallet's rewards (its own APR r) staked twice a day where
     Restake stakes them (rr, the box's choice of validators), compounding there; r == rr gives the old figure */
  function rsAddOf(r, all){
    var rr = window.__rsRate ? window.__rsRate(all) : r; if(!(rr > 0)) rr = r;
    return r > 0 ? r * (Math.pow(1 + rr / 730, 730) - 1 - rr) / rr : 0;
  }
  window.__rsAddDraw = function(){ var pos = window.__POS, ad = E("rsadd"); if(!ad) return;
    var r = pos && pos.rows.length ? pos.rate : 0, add = rsAddOf(r, window.__rsAll && window.__rsAll());
    ad.textContent = add > 0 ? "+" + fmt(pos.total * add) + " ATONE" : "Your rewards"; };
  function rsx(pos, mine, box){
    var at = window.__atInfo ? window.__atInfo() : null, r = mine && pos ? pos.rate : 0;
    if(!(at && at.restake) || !(r > 0)) return '';
    /* two lines in the block's upper corner (operator, 2026-10-08): the addition, then a live dot and the word */
    /* (operator, 2026-10-13) no dot; the addition reads "+3% APR", upright and larger, "restake" small under it */
    /* a balance box (phones, tablets) says it shorter: the box's own label already reads Your APR (2026-10-15) */
    var add = '+' + pct(rsAddOf(r, window.__rsAll && window.__rsAll()));
    /* the wallet's APR block (operator, 2026-10-17): "restake" on the line of "on N validators", the addition over it */
    if(box === "line") return '<span class=you-rsl><span>restake</span><span>' + add + '</span></span>';   /* no "APR" (operator, 2026-10-17) */
    return '<span class=you-rsx><span>' + add + (box ? '' : ' APR') + '</span><span>restake</span></span>';
  }
  function pp(x){ return (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(1) + "%"; }
  function hueOf(n){ var h = 0, s = String(n || "?"); for(var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function logo(id, name){
    var d = window.__VDBY && window.__VDBY[id];
    if(d && d.av) return '<img src="assets/val/' + esc(d.id) + '.jpg" alt="" loading=lazy>';
    var c = String(name || "?").replace(/[^A-Za-z0-9]/g, "").charAt(0) || "?";
    return '<span class=lg style="background:hsl(' + hueOf(name) + ',42%,30%)">' + esc(c.toUpperCase()) + '</span>';
  }
  /* write a box only when its markup changed: a block tick that changes nothing touches no
     DOM, and the row or chip the keyboard is on keeps its focus */
  var LASTH = {};
  function put(id, h){ if(RAIL[id]) h = rail(h); var el = E(id); if(!el || LASTH[id] === h) return el; LASTH[id] = h;
    var sc = scrolls(el); el.innerHTML = h; fitFigs(el); unscroll(el, sc); return el; }
  /* a live redraw must not throw a reader back to the top of a list they scrolled (operator, 2026-10-16: "the list
     views when scrolling auto reset to top on their own"): every scrolled box in the panel is found again after the
     redraw by its id, its data-k, or else its place in the panel, and set back where it was */
  function skey(root, x){
    if(x.id) return "#" + x.id;
    if(x.getAttribute("data-k")) return "k:" + x.className.split(" ")[0] + ":" + x.getAttribute("data-k");
    var path = []; for(var n = x; n && n !== root; n = n.parentElement){ var i = 0, q = n; while((q = q.previousElementSibling)) i++; path.unshift(i); }
    return "p:" + path.join("/");
  }
  function sfind(root, k){
    if(k.charAt(0) === "#") return root.querySelector(k);
    if(k.slice(0, 2) === "k:"){ var f = k.split(":"); return root.querySelector("." + f[1] + '[data-k="' + f.slice(2).join(":") + '"]'); }
    var n = root; k.slice(2).split("/").forEach(function(i){ n = n && n.children[+i]; }); return n || null;
  }
  function scrolls(root){
    var out = []; Array.prototype.forEach.call(root.querySelectorAll("*"), function(x){ if(x.scrollTop > 0 || x.scrollLeft > 0) out.push([skey(root, x), x.scrollTop, x.scrollLeft]); });
    return out;
  }
  function unscroll(root, sc){ sc.forEach(function(k){ var x = sfind(root, k[0]); if(x){ x.scrollTop = k[1]; x.scrollLeft = k[2]; } }); }
  /* governance figures on phones (operator, 2026-10-02: "your governor boxes values overflow if big"): a figure wider
     than its box steps its size down until it fits (12px at the least, then the ellipsis); wider screens keep the
     stylesheet's size. Run on every draw, on resize and when the view changes (a hidden box measures nothing) */
  var FIGS = ".gv-ro .sd-well>b";
  function fitFigs(el){
    if(!el || !el.querySelectorAll) return;
    var ph = window.matchMedia && matchMedia("(max-width:620px)").matches;
    Array.prototype.forEach.call(el.querySelectorAll(FIGS), function(x){
      x.style.fontSize = "";
      /* the figure (with its unit, when it sits in a well) against its cell's inner edges, and any of it the
         figure's own ellipsis hides */
      var cell = x.closest(".sd-ro,.gv-ro"), w = x.parentNode.classList.contains("sd-well") ? x.parentNode : x;
      if(!ph || !cell || !cell.clientWidth) return;
      var cs = getComputedStyle(cell), fs = parseFloat(getComputedStyle(x).fontSize);
      /* the text's own width from a range: scrollWidth rounds to whole pixels and hides the sub-pixel overflow
         that already draws the ellipsis */
      var rg = document.createRange();
      function over(){ var c = cell.getBoundingClientRect(), r = w.getBoundingClientRect(); rg.selectNodeContents(x);
        return rg.getBoundingClientRect().width > x.getBoundingClientRect().width + 0.25 || r.right > c.right - parseFloat(cs.paddingRight) + 0.5 || r.left < c.left + parseFloat(cs.paddingLeft) - 0.5; }
      while(over() && fs > 12){ fs -= 0.5; x.style.fontSize = fs + "px"; }
    });
  }
  function fitAll(){ fitFigs(E("sv")); }
  window.addEventListener("resize", fitAll);
  if(window.MutationObserver) new MutationObserver(function(){ requestAnimationFrame(fitAll); }).observe(root, { attributes: true, attributeFilter: ["data-sv"] });
  /* Network panels carry their readouts on a rail down the right rim, the panel's full height,
     not in the heading: the heading is one line beside the graph's column. The draw functions still
     write the readouts in the heading's .sv-rt; this lifts them out beside the body. */
  var RAIL = { "sv-up": 1, "sv-pace": 1, "sv-signp": 1, "sv-prop24": 1, "sv-act7": 1, "sv-actlive": 1, "sv-ecoa": 1, "sv-ecop": 1 };
  function rail(h){
    var i = h.indexOf("<div class=sv-rt>");
    /* a panel still reading keeps its rail's column, empty, so the heading and body open at their final width */
    if(i < 0 && h.indexOf("sv-upwait") >= 0) return '<div class=sv-rbody><div class=sv-rmain>' + h + '</div><div class=sv-rail aria-hidden=true></div></div>';
    if(i < 0 || h.indexOf("sv-rd", i) < 0) return h;
    var j = h.indexOf("</div>", i), k = h.indexOf("</div>", j + 6); if(j < 0 || k < 0) return h;
    var stats = h.slice(i + 17, j);
    return '<div class=sv-rbody><div class=sv-rmain>' + h.slice(0, i) + h.slice(j + 6) + '</div><div class=sv-rail>' + stats + '</div></div>';
  }
  function rate0(t, c){ return window.__rateAfter ? window.__rateAfter(t, c, 0) : 0; }
  function VALS(){ return window.__VALS ? window.__VALS() : []; }
  function DD(){ return window.__D || { set: {}, eta: {}, nakamoto: {}, rule: {} }; }
  /* the testnet page: what only our index knows (history, proposers, jailings, the
     30/90-day and lifetime records) is not known there - it reads N/A, never a zero */
  function TN(){ return ((DD().net || {}).net) === "testnet"; }
  /* Buy is off on mainnet for now (operator, 2026-10-15): Buy (the Osmosis pool) only ever runs on mainnet, so it shows
     nowhere; set the flag to bring it back. StakePilot is the stake flow on both networks since 2026-10-17 (operator:
     "stake pilot should be default ... manual already in pro"): every Stake outside Pro opens it, Pro keeps the manual card */
  var BUY_MAIN = false;
  function BUY(){ return BUY_MAIN && !TN(); }
  var NA = "N/A", NAMSG = '<div class=sv-upwait>N/A on testnet</div>';
  function tag(cls, t, title){ return '<span class="sv-tag ' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + t + '</span>'; }
  /* a span of the set's record: centred, and the set itself as a strip of cells under the figure,
     one a validator, lit if it was never jailed in the span */
  function span(k, v, clean, n){
    var c = ""; for(var i = 0; i < n; i++) c += '<i' + (clean == null ? ' class=u' : i < clean ? '' : ' class=j') + '></i>';
    return '<div class="sv-card sv-span"><span class=sv-k>' + k + '</span><span class=sv-big>' + v + '</span>' +
      '<span class=sv-cells title="' + (clean == null ? "N/A on testnet" : clean + ' of ' + n + ' never jailed in this span') + '">' + c + '</span>' +
      '<span class=sv-sub>validator set average, ' + (clean == null ? NA : clean) + ' never jailed</span></div>';
  }

  /* ── heat: the calculator's own colour for an APR ─────────────────────────
     The map paints each validator by its APR on one ramp - indigo for the big ones that
     pay least, through rose and amber to cream for the small ones that pay most - and this
     view speaks the same language: a validator, a stake, a plan is drawn in the colour it
     has on the map, so "brighter earns more" reads before any figure does. Same bounds as
     the map (ramp(): 2nd-98th percentile, outliers saturate), same curve. fill is for bars
     and dots, ink for type (lifted off the dark end, which would vanish on the window);
     day darkens both so cream never lands on ivory. */
  var HB = { key: null, rb: null };
  function heatBounds(){
    var k = (window.__LIVEV ? window.__LIVEV() : 0) + "/" + VALS().length;
    if(HB.key !== k){ var V = VALS(), rs = [], i;
      for(i = 0; i < V.length; i++) rs.push(rate0(V[i][1], V[i][2]));
      HB.key = k; HB.rb = rs.length && window.ramp ? window.ramp(rs) : null; }
    return HB.rb;
  }
  function heatU(r){
    var rb = heatBounds();
    if(!rb || !rb[1] || !(r > 0)) return .5;
    return .08 + .92 * Math.pow(Math.max(0, Math.min(1, (r - rb[0]) / rb[1])), .55);
  }
  function mix(c, to, k){ var m = /(\d+),\s*(\d+),\s*(\d+)/.exec(c); if(!m) return c;
    return "rgb(" + [m[1], m[2], m[3]].map(function(x){ return Math.round(+x + (to - x) * k); }).join(",") + ")"; }
  function heat(r){
    var u = heatU(r), day = root.getAttribute("data-theme") === "light", L = window.lum || function(){ return "rgb(255,176,46)"; };
    /* type keeps the fill's hue, lifted toward white: the low end reads as a cool lavender,
       not as the rose of a warning, and the top stops at gold short of plain white */
    var fill = L(.16 + .84 * u), ink = mix(L(.16 + .84 * Math.min(u, .9)), 255, .34);
    /* day: ivory under everything, so the ramp's cream end would vanish - fills stop at gold,
       type runs from plum through rust to a deep amber */
    if(day){ fill = mix(L(.16 + .84 * Math.min(u, .8)), 0, .08); ink = mix(L(.16 + .84 * Math.max(.3, Math.min(u, .7))), 0, .4); }
    return { u: u, p: (u - .08) / .92, fill: fill, ink: ink };
  }
  /* the ramp itself, as a gradient, for the scale bars */
  function rampCss(){
    var day = root.getAttribute("data-theme") === "light", L = window.lum, g = [], i;
    if(!L) return "linear-gradient(90deg,#572179,#ffd662)";
    for(i = 0; i <= 12; i++){ var t = .08 + .92 * i / 12; g.push(day ? mix(L(.16 + .84 * Math.min(t, .8)), 0, .08) : L(.16 + .84 * t)); }
    return "linear-gradient(90deg," + g.join(",") + ")";
  }
  /* where a rate sits on the map, as a bar with pins: the reader's validators (sized by their
     share), a faint tick for every validator in the set, the set's median */


  /* ── the set, once: the figures every screen quotes ── */
  function setStats(){
    var V = VALS(), D = DD(), rs = [], i, up = 0, upn = 0, u9 = 0, u9n = 0, lf = 0, lfn = 0, clean = 0, c30 = 0, c90 = 0;
    /* never jailed within a span: the validator's latest jailing (last_slash, a date) is older */
    var ago = function(n){ return new Date(Date.now() - n * 86400000).toISOString().slice(0, 10); }, a30 = ago(30), a90 = ago(90);
    for(i = 0; i < V.length; i++){
      rs.push(rate0(V[i][1], V[i][2]));
      var d = window.__VDBY && window.__VDBY[V[i][3]];
      if(d && d.d30 != null){ up += +d.d30; upn++; }
      if(d && d.d90 != null){ u9 += +d.d90; u9n++; }
      if(d && d.life_up != null){ lf += +d.life_up; lfn++; }
      var ls = (d && d.last_slash) || "";
      if(!V[i][4] || ls < a30) c30++;
      if(!V[i][4] || ls < a90) c90++;
      if(!V[i][4]) clean++;
    }
    var s = rs.slice().sort(function(a, b){ return a - b; });
    return { lo: s[0] || 0, hi: s[s.length - 1] || 0, mid: s.length ? s[(s.length - 1) >> 1] : 0,
             n: V.length, up: upn ? up / upn : null, up90: u9n ? u9 / u9n : null, life: lfn ? lf / lfn : null,
             clean: clean, clean30: c30, clean90: c90, set: D.set || {} };
  }

  /* ── WALLET ──────────────────────────────────────────────────────────────
     One instrument: a readout strip lit from its top edge - who, then the five figures, each
     standing on a meter of its share of the wallet (APR on the set's own heat ramp) - and three
     columns under it: the move, where the stake earns (a skyline over the set's APR range),
     and the validators. Autopilot is the same frame. */
  /* a strip box: its label, then the figure in an engraved well that fills the box - the unit beside it,
     an optional second compartment (x), and the box's bar set into the well's floor, like a gauge. A
     caption (meta) shows only where one is given (Autopilot's, which explains an empty box) */
  function ro(label, value, meta, meter, color, act, apr, unit, x){
    var m = meter == null ? "" : typeof meter === "string" ? meter : apr
      ? '<i class="sd-m apr" style="background:' + rampCss() + '"><u style="left:' + (Math.max(0, Math.min(1, meter)) * 100).toFixed(1) + '%"></u></i>'
      : '<i class=sd-m><s style="width:' + (meter > 0 ? Math.max(1.5, Math.min(100, meter * 100)) : 0).toFixed(1) + '%"></s></i>';
    return '<div class=sd-ro' + (color ? ' style="--rc:' + color + '"' : '') + '>' + (act || "") + '<em>' + label + '</em>' +
      '<span class="sd-well' + (m ? ' mtr' : '') + '"><b>' + value + '</b>' + (unit ? '<i class=u>' + unit + '</i>' : '') + (x || '') + m + '</span>' +
      (meta ? '<small>' + meta + '</small>' : '') + '</div>';
  }

  /* the figure's value sits in .fv with its visible length as --n: in the big boxes (.sd-mv) the CSS sizes it to the
     box's width, so a long number (28,987.2) shrinks to fit instead of running out of the box on a phone */
  function fig(label, value, meta, color){
    var n = String(value).replace(/<[^>]*>/g, "").replace(/&[a-z]+;/g, "x").length;
    return '<div class=sd-fig style="--n:' + n + (color ? ';--rc:' + color : '') + '"><em>' + label + '</em><b><span class=fv>' + value + '</span></b>' + (meta ? '<small>' + meta + '</small>' : '') + '</div>';
  }
  /* What a stake earns - money, not a ranking: a year of it as the big figure, then a day, a
     week and a month, each in ATONE with its dollars at today's price (none on testnet). Rewards
     accrue every block, so these are today's rate carried forward. */
  function usdOf(u){ var p = !TN() && DD().prices && DD().prices.atone && DD().prices.atone.usd; return p ? u / 1e6 * p : null; }
  function usd(v){ return v == null ? "" : "≈ $" + (v >= 100 ? Math.round(v).toLocaleString() : v >= 1 ? v.toFixed(2) : v.toFixed(3)); }
  /* ex: the example for a visitor with no wallet - ATONE only, the rate as a single figure, no notes */
  function earns(stake, rate, off, ex){
    var y = stake * rate;
    /* restake runs every 12 hours (a fixed rule): the rewards claimed and staked again earn too - the year
       compounded twice a day at today's rate, against the plain year */
    var cy = stake * (rate + rsAddOf(rate, window.__rsAll && window.__rsAll()));
    var at = !ex && window.__atInfo ? window.__atInfo() : null, on = !!(at && at.restake);
    /* restaking already: every figure carries the restake's effect */
    var Y = on ? cy : y, P = function(days){ return Y * days / 365; };
    var amt = function(u){ return '<span class=se-amt>+' + one(u / 1e6) + '</span>'; };
    /* four big boxes, as Move your stake shows its figures: a day, a week, a month and the year */
    var A = "var(--sv-amber)";
    return '<div class="sd-figs sd-mv four se-earn">' +
      fig("A day", amt(P(1)), "ATONE", A) + fig("A week", amt(P(7)), "ATONE", A) + fig("A month", amt(P(365 / 12)), "ATONE", A) +
      fig(on ? "A year, restaking" : "A year", amt(Y), "ATONE", A) + '</div>' + claimRow(ex);
  }
  /* under the four boxes, ending on the line Redelegate ends on: Stake more and Claim rewards (no wallet:
     the example: none) */
  function connectOff(cls){ return '<button class="sv-btn go sd-go' + (cls ? ' ' + cls : '') + '" type=button disabled aria-disabled=true tabindex=-1>Connect a wallet</button>'; }
  var CONNECT_OFF = connectOff();
  function claimRow(ex){
    /* the example: without a wallet an inert Connect a wallet (the header's is the working one); a connected
       wallet with nothing staked gets no row - Stake ATONE is in Move your stake beside it */
    if(ex) return window.__ADDR ? '' : '<div class="se-cl one">' + CONNECT_OFF + '</div>';
    var rw = window.__REW, has = rw != null && rw > 0;
    return '<div class=se-cl><button class="sv-btn go sd-go" type=button data-act=stake>Stake more</button>' +
      '<button class="sv-btn go sd-go" type=button data-act=claim' + (has ? '' : ' disabled title="Nothing to claim yet"') + '>Claim rewards</button></div>';
  }

  /* the validators, as a list: logo, name and amount, APR in its heat, share of the stake - every
     one of them, largest first; the list scrolls inside its panel */
  /* Where the stake sits: the share on the largest, middle and smallest third of the active set (by
     stake, live), and any outside it. The bonus is split equally between validators, so the smallest
     third pays most - and stake there is what decentralizes the chain. With no wallet: all bonded ATONE */
  function footprint(pos){
    var V = VALS(), n = V.length, mine = !!(pos && pos.rows.length);
    var head = '<div class=sv-ph><h3>' + (mine ? "Where your stake sits" : "Where all stake sits") + '</h3></div>';
    if(!n) return head + '<div class=sv-upwait>Reading the set\u2026</div>';
    /* the stake by third of the set (rank order, largest first) - yours with a wallet, all bonded ATONE
       without one */
    var band = function(k){ return k < n / 3 ? 0 : k < 2 * n / 3 ? 1 : 2; };
    var at = {}, x = [], amt = [0, 0, 0], out = 0, tot = 0, i;
    for(i = 0; i < n; i++){ at[V[i][3]] = i; x[i] = mine ? 0 : V[i][1]; }
    if(mine) pos.rows.forEach(function(r){ var k = at[r.id]; if(k == null || r.inactive) out += r.x; else x[k] += r.x; });
    for(i = 0; i < n; i++){ amt[band(i)] += x[i]; tot += x[i]; }
    tot += out;
    var sh = function(v){ var p = tot ? v / tot * 100 : 0; return p > 0 && p < 0.1 ? "<0.1" : p.toFixed(p > 0 && p < 10 ? 1 : 0); };
    var sums = [["Largest third", amt[0], 0], ["Middle third", amt[1], 1], ["Smallest third", amt[2], 2]];
    if(out > 0) sums.push(["Inactive", out, 3]);
    /* a barcode of the set: every validator a thin bar in rank order (largest first); the ones holding
       the stake stand tall and bright, the rest short and dim; brackets under it mark the thirds with
       their shares. Each bar opens its validator's card */
    /* every bar is its validator's own stake - the shape of the set - dim; the ones holding the reader's
       stake light up (no wallet: the whole set lit) */
    var hi = 0; for(i = 0; i < n; i++) if(V[i][1] > hi) hi = V[i][1];
    var held = 0; for(i = 0; i < n; i++) if(x[i] > 0) held++;
    var bars = "";
    for(i = 0; i < n; i++){
      var h = hi ? 8 + 92 * Math.sqrt(V[i][1] / hi) : 8;
      bars += '<i class="fp-b b' + band(i) + (x[i] > 0 ? ' on' : '') + '" data-v="' + esc(V[i][3]) + '" style="height:' + h.toFixed(1) + '%" title="#' + (i + 1) + ' ' + esc(V[i][0]) +
        (x[i] > 0 ? ', ' + fmt(x[i]) + ' ATONE' : '') + '"></i>'; }
    var cut1 = Math.ceil(n / 3), cut2 = Math.ceil(2 * n / 3);
    var span = [cut1, cut2 - cut1, n - cut2, Math.ceil(n / 4)];   /* a fourth box, Inactive, only when some stake sits outside the set */
    /* each third: its coloured bracket line over the bars' span, and a box under it with its share and ATONE */
    /* four boxes share the width equally and take short names, so each label fits; amounts from 10,000 ATONE
       shortened (12.3k, 50.6M), the whole figure in the box's title */
    var four = sums.length > 3, short = ["Largest", "Middle", "Smallest", "Inactive"];
    var br = sums.map(function(q, k){ return '<div class="fp-k b' + k + '" style="flex:' + (four ? 1 : span[k]) + ' 1 0"><div class=fp-kb><em>' + (four ? short[k] : q[0]) + '</em><b class=fpt' + k + '>' + sh(q[1]) + '%</b><small title="' + fmt(q[1]) + ' ATONE">' +
      (q[1] >= 1e10 ? big(q[1]) : fmt(q[1])) + '<i> ATONE</i></small></div></div>'; }).join("");
    return head.replace('</h3></div>', '</h3>' + (mine ? tag("q", held + (held === 1 ? " Validator" : " Validators"), "your stake is on " + held + " of the " + n + " validators") : tag("q", n + " Validators")) + '</div>') +
      '<div class=fp-ax><span>#1 largest</span><span>smallest #' + n + '</span></div><div class=fp-bc>' + bars + '</div>' +
      '<div class=fp-br>' + br + '</div>';
  }


  /* the wallet card under its name: the wallet app and the network, as two chips (the address is in the
     top bar, with its copy button) */
  function wmeta(){
    var W = window.__WALLET, a = window.__ADDR, net = TN() ? "Testnet" : "Mainnet";
    if(!W || !a) return '';
    return '<div class=sd-wmeta><span class=sd-wch><i class=app>' + esc(W.name || "Wallet") + '</i>' + (W.ledger ? '<i class=app>Ledger</i>' : '') + '<i class="net' + (TN() ? ' tn' : '') + '">' + net + '</i>' +
      /* the wallet's record (operator, 2026-10-12): Autopilot, Restake and the account's own transactions */
      '<button type=button class=wact data-act=activity>Activity <span aria-hidden=true>&rarr;</span></button></span></div>';
  }
  /* the wallet strip, one builder for Overview and Manage: the wallet box, then Total, Staked,
     Available, Rewards and APR, each figure in its engraved well */
  /* the wallet card: its name, then the wallet app and the network as chips - the first box of every strip
     that is about the connected wallet (Easy, Pro, Govern) */
  function wcard(){
    var wname = (window.__WALLET && String(window.__WALLET.label || "").trim()) || "Your wallet";
    return '<div class="sd-id sd-idw"><div class=sd-idl><div class=sd-top><h3 title="' + esc(wname) + '"><span class=sv-wn>' + esc(wname) + '</span></h3></div>' + wmeta() + '</div></div>';
  }
  /* phones and tablets (under 1100px): one set of balance boxes for Your move and Pro, same order and labels, the
     unit in the label and none beside the figure (operator, 2026-10-02). Movable stake is what can be redelegated
     now (Pro on Redelegate: the ticked delegations' free stake, as its amount field) */
  function movable(pos){
    if(!pos) return null;
    var proRd = root.getAttribute("data-sv") === "dashboard/self" && !root.getAttribute("data-pro");
    return proRd && window.__srcFree ? window.__srcFree() : pos.free;
  }
  function balBoxes(pro){
    var pos = window.__POS, bal = window.__BAL, mine = pos && pos.rows.length, mv = movable(pos), a = window.__ADDR;
    var yk = function(k, v, st, x){ return '<div class=mv-yk>' + (x || '') + '<em>' + k + '</em><b' + (st || '') + '>' + v + '</b></div>'; };
    /* a box's actions sit together in its lower corner, level with the figure; fitBoxes keeps the figure clear of them */
    var acts = function(h){ return h ? '<span class=yk-act>' + h + '</span>' : ''; };
    var act = function(k, label, tip, cls){ return '<button type=button class="you-mint' + (cls || '') + '" data-act=' + k + ' title="' + tip + '">' + label + '</button>'; };
    /* the three actions in the boxes they act on, as Mint sits in PHOTON's: Stake in ATONE available, Unstake in ATONE
       staked, Claim in ATONE rewards, each shown when Pro's own button would be (operator, 2026-10-16, Pro; 2026-10-17,
       Move too). Pro's Stake is its own card; Move's is Move's Stake, StakePilot where that is on */
    var on = a && pos, rb = window.__REWBY || {};
    var claim = on && pos.rows.some(function(r){ return (rb[r.id] || 0) >= 1; });
    return '<div class="mv-yg mv-bal">' +
      /* the order (operator, 2026-10-02): what is in the wallet, what is staked, then what it earns */
      yk("ATONE available", bal ? fmt(bal.uatone) : '-', '', acts((a && bal && BUY() ? act("buy", "Buy", "Buy ATONE on Osmosis", " you-buy") : '') +
        (on ? act(pro ? "prostake" : "stake", "Stake", "Stake liquid ATONE") : ''))) +
      /* Mint in the PHOTON box's lower corner, level with the figure: the wallet column that carries it on wide
         screens is not shown under 1100px (operator, 2026-10-13: every feature live, phones too) */
      yk("PHOTON available", bal ? fmt(bal.uphoton) : '-', '', acts(a && bal ? act("mint", "Mint", "Mint PHOTON from ATONE") : '')) +
      yk("ATONE staked", pos ? fmt(pos.total) : '-', '', acts(on && pos.rows.length ? act("unstake", "Unstake", "Unstake from a validator", " you-out") : '')) +
      yk("Movable stake", mv != null ? fmt(mv) : '-') +
      yk("ATONE rewards", window.__REW != null ? fmt(window.__REW) : '-', '', acts(claim ? act("claim", "Claim", "Claim your staking rewards") : '')) +
      yk("Your APR", mine ? pct(pos.rate) : '-', mine ? ' style="color:' + heat(pos.rate).ink + '"' : '', rsx(pos, mine, 1)) + '</div>';
  }
  /* a figure never overflows its box: the type steps down until it fits (phones and tablets). Beside a box's actions
     the figure keeps clear of them, as wide as they are, giving up at most two pixels of type (15px); a figure still
     too long for that (a large balance, a narrow phone) keeps its size on the box's whole width and the actions step
     down under it (operator, 2026-10-16: "mind adjustment
     when bigger atone values inside box") */
  function fitBoxes(el){
    if(!el) return;
    Array.prototype.forEach.call(el.querySelectorAll(".mv-bal .mv-yk>b"), function(x){
      var box = x.parentElement, ac = box.querySelector(".yk-act");
      box.classList.remove("wrap"); x.style.fontSize = ""; x.style.paddingRight = "";
      /* phones give the actions a row of their own (the CSS): only actions beside the figure need room kept */
      if(ac && getComputedStyle(ac).position !== "absolute") ac = null;
      if(!x.clientWidth) return;
      var over = function(){ var rg = document.createRange(), cs = getComputedStyle(x); rg.selectNodeContents(x);
        return rg.getBoundingClientRect().width > x.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 0.5; };
      var fit = function(min){ var fs = parseFloat(getComputedStyle(x).fontSize); while(over() && fs > min){ fs -= 0.5; x.style.fontSize = fs + "px"; } };
      if(ac){ x.style.paddingRight = (ac.offsetWidth + 8) + "px"; fit(15); if(!over()) return;
        box.classList.add("wrap"); x.style.paddingRight = ""; x.style.fontSize = ""; }
      fit(10);
    });
  }
  window.addEventListener("resize", function(){ fitBoxes(E("mv-stage")); fitBoxes(E("sd-mstrip")); });
  function wstrip(){
    if(window.matchMedia && matchMedia("(max-width:1099px)").matches) return balBoxes(true);
    var pos = window.__POS, bal = window.__BAL;
    var mine = pos && pos.rows.length, rew = window.__REW || 0, liq = bal ? bal.uatone : 0, stk = pos ? pos.total : 0;
    /* the wallet card, then five boxes - Available, Photon, Staked, APR, Rewards - each figure in its well */
    return (
      wcard() +
      ro("Available", bal ? fmt(liq) : "-", "", null, "var(--sv-violet)", "", false, bal ? "ATONE" : "") +
      ro("Photon", bal ? '<span class=sv-pho>' + fmt(bal.uphoton) + '</span>' : "-", "", null, "var(--sv-pho)", "", false, "") +
      ro("Staked", pos ? fmt(stk) : "-", "", null, "var(--sv-amber)", "", false, pos ? "ATONE" : "") +
      ro("APR", mine ? '<span style="color:' + heat(pos.rate).ink + '">' + pct(pos.rate) + '</span>' : "-", "", null, "var(--sv-teal)", "", false, "") +
      ro("Rewards", window.__REW != null ? fmt(rew) : "-", "", null, "var(--sv-green)", "", false, window.__REW != null ? "ATONE" : ""));
  }
  function drawOver(){
    var pos = window.__POS, S = setStats(), bal = window.__BAL;
    var mine = pos && pos.rows.length, rew = window.__REW || 0, liq = bal ? bal.uatone : 0, stk = pos ? pos.total : 0, tot = liq + stk + rew;
    put("sd-wstrip", wstrip());
    drawMove();

    /* the move */
    var plan = planNow(pos), h = "", byId = {};
    VALS().forEach(function(v){ byId[v[3]] = v; });
    var picks = [];
    if(!pos){
      h = '<div class=sv-ph><h3>What your stake could earn</h3></div>' +
        '<ol class="sv-steps col">' +
          '<li style="--sc:#ffb02e"><b>Connect</b><span>Reads your balance, stake.</span></li>' +
          '<li style="--sc:' + heat(S.mid).fill + '"><b>See what it earns</b><span>a day, a week, a year, in ATONE</span></li>' +
          '<li style="--sc:#2ee06a"><b>Redelegate</b><span>to the best earning place, in single signature</span></li>' +
        '</ol>';
    } else if(!pos.rows.length){
      /* the way in for a wallet with nothing staked (operator, 2026-10-15: "the app is missing the new user base"): three
         steps, the one to take now lit, and one door under them; on testnet the faucet stands in for buying */
      var held = window.__BAL ? window.__BAL.uatone : 0, have = held >= 1e6;
      h = '<div class=sv-ph><h3>Start earning on AtomOne</h3></div>' +
        '<ol class="sv-steps col sv-start">' +
          '<li class="' + (have ? 'done' : 'now') + '" style="--sc:#ffb02e"><b>Get ATONE</b><span>' + (have ? fmt(held) + ' ATONE in this wallet' :
            TN() ? 'request test ATONE from the faucet in your wallet' : BUY() ? 'bought from the Osmosis pool, home in one signature' : 'send ATONE to this wallet') + '</span></li>' +
          '<li class="' + (have ? 'now' : '') + '" style="--sc:#2bc8bd"><b>Stake with StakePilot</b><span>it finds where your ATONE earns most</span></li>' +
          '<li style="--sc:#2ee06a"><b>Go hands-free</b><span>Autopilot and Restake keep it earning while you sleep</span></li>' +
        '</ol>' +
        (have ? '<button class="sv-btn go sd-go" type=button data-act=stake>Stake with StakePilot</button>' :
          BUY() ? '<button class="sv-btn go sd-go" type=button data-act=buy>Buy ATONE</button>' : '');
    } else if(!(pos.free >= 1e6)){                  /* under 1 ATONE free (redelegation dust) is nothing to move */
      h = '<div class=sv-ph><h3>Everything is under cooldown</h3>' + tag("a", "21 days") + '</div>' +
        fig("Your APR", pct(pos.rate), "on " + onNow(pos) + " validator" + (onNow(pos) === 1 ? "" : "s"), heat(pos.rate).fill) +
        fig("Free to move on", window.__dayFull ? window.__dayFull(pos.until) : "-", fmt(pos.total) + " ATONE redelegated recently", "var(--sv-amber)") +
        /* the door stands where it always does, greyed until the stake is free */
        '<button class="sv-btn go sd-go" type=button disabled title="' + esc("Free to move on " + (window.__dayFull ? window.__dayFull(pos.until) : "")) + '">Redelegate</button>';
    } else if(!plan || !(plan.gain > 0.5) || plan.after == null){
      h = '<div class=sv-ph><h3>Nothing to gain by moving</h3></div>' +
        fig("Your APR", '<span style="color:' + heat(pos.rate).ink + '">' + pct(pos.rate) + '</span>', "what your stake earns now", heat(pos.rate).fill) +
        fig("Best in the set", '<span style="color:' + heat(S.hi).ink + '">' + pct(S.hi) + '</span>', "the highest APR any validator pays", heat(S.hi).fill) +
        fig("Can move", fmt(pos.free), "ATONE free to redelegate", "var(--sv-amber)") +
        '<div class=sv-note>Your stake already earns as much as the set can pay it today. This window re-reads the chain every block and will say so when that changes.</div>' + jailNote(pos);
    } else {
      var lift = plan.after - plan.now, hn = heat(plan.now), ha = heat(plan.after);
      picks = plan.picks.map(function(q){ var v = byId[q.id]; return { id: q.id, m: q.m, x: q.x, r: v && window.__rateAfter ? window.__rateAfter(v[1], v[2], q.x) : plan.after }; });
      /* the moves' count rides at the right end of the title row, on the same line */
      h = '<div class="sv-ph sd-mvh"><h3>Move your stake</h3>' + tag("g", "+" + (lift * 100).toFixed(1) + "%<i> APR</i>") +
        /* one wording; the row's own width decides whether the pill stays (container queries), so it never wraps */
        (function(n){ var w = n + ' move' + (n === 1 ? '' : 's');
          return '<span class="sv-tag q sd-mvn" title="' + w + ', 1 signature">' + w + ', 1 signature</span>'; })(plan.moves) + '</div>' +
        /* stake redelegated in the last 21 days cannot move again yet: with any of it, the gain shares the bottom
           row with a Locked box (how much, until when), and the gain says what it is made from - the free stake */
        (function(lk){ return '<div class="sd-figs sd-mv' + (lk ? ' four' : '') + '">' +
          fig("Now", '<span style="color:' + hn.ink + '">' + pct(plan.now) + '</span>', "on " + onNow(pos) + " validator" + (onNow(pos) === 1 ? "" : "s"), hn.fill) +
          fig("After", '<span style="color:' + ha.ink + '">' + pct(plan.after) + '</span>', "on " + onAfter(pos, plan) + " validator" + (onAfter(pos, plan) === 1 ? "" : "s"), ha.fill) +
          fig("Gain", '<span class=sd-gain>+' + one(plan.gain) + '</span>', lk ? "a year, moving " + fmt(plan.moved || pos.free) : "ATONE a year", "var(--sv-green)") +
          (lk ? fig("Locked", fmt(pos.locked), "until " + (window.__dayFull ? window.__dayFull(pos.until) : "the cooldown ends"), "var(--sv-amber)") : "") +
        '</div>'; })(pos.locked >= 1e6) +
        '<button class="sv-btn go sd-go" type=button data-act=opt>Redelegate</button>';
    }
    var op = put("sd-move", h); op.classList.toggle("fill", h.indexOf("sv-none") >= 0);

    /* where it earns */
    var rows = pos ? pos.rows : [];
    var aft = picks.length && plan ? plan.after : null;
    var off = 0; rows.forEach(function(r){ if(r.inactive) off += r.x; });
    put("sd-sky", mine
      ? '<div class=sv-ph><h3>What your stake earns</h3>' + (pos.rate > 0 ? tag("a", pct(pos.rate) + " APR", "what your stake earns now") : '') + '</div>' + earns(pos.total, pos.rate, off)
      : (function(){
          /* no wallet: 10,000 ATONE at the best APR it can get, as Move your stake would place it - the optimiser
             picks up to ten validators of the live set, the stake splits equally across them, and each one's rate
             is read after its share lands on it; the APR is their average */
          var X = 1e10, bp = window.__planWith ? window.__planMax(function(){ return window.__planWith(X, { maxVals: 10 }); }) : null, k = bp && bp.moves ? bp.moves.length : 0, r = 0;
          if(k && window.__rateAfter) bp.moves.forEach(function(q){ r += window.__rateAfter(q.t, q.c, X / k) / k; });
          if(!(r > 0)) r = S.hi;
          return '<div class=sv-ph><h3>What 10,000 ATONE earns</h3>' + (r > 0 ? tag("a", pct(r) + " APR", "the best APR 10,000 ATONE can get today" +
            (k > 1 ? ", split across " + k + " validators" : k === 1 ? ", on one validator" : "") + ", after its own effect on their rates") : '') + '</div>' + earns(X, r, 0, true); })());

    /* the validators */
    put("sd-list", footprint(pos));
  }

  /* the plan is recomputed only when a stake moves or the position is re-read */
  var PC = { key: null, val: null };
  /* today's moves, when there are any: what the rules' Activate hands to the Outcome card */
  window.__planMoves = function(){ var p = planNow(window.__POS); return p && p.after != null && p.msgs && p.msgs.length ? p : null; };
  function planNow(pos){
    if(!pos || !(pos.free > 0) || !window.__planRank) return null;
    /* the answer changes only when a stake moves (anyone's) or the reader's position is re-read -
       not on every block */
    var key = pos.total + "/" + pos.free + "/" + (window.__LIVEV ? window.__LIVEV() : 0) + "/" + (window.__POSAT || 0);
    /* the operator's rule, the same arithmetic as the keeper's: what Your move offers is what Autopilot would do */
    if(PC.key !== key){ PC.key = key; PC.val = window.__planRank ? window.__planRank(pos) : null; }
    return PC.val;
  }
  /* the reader's validators with a jailing on record, said plainly - only when there are any:
     a record of Never says nothing */
  function jailNote(pos){
    var V = VALS(), by = {}, i;
    for(i = 0; i < V.length; i++) if(V[i][4]) by[V[i][3]] = V[i][4];
    var js = pos.rows.filter(function(r){ return by[r.id]; }).sort(function(a, b){ return by[b.id] - by[a.id]; });
    if(!js.length) return "";
    var nm = function(r){ return '<b>' + esc(r.m) + '</b>'; };
    return '<div class=sv-jail>' + (js.length === 1
      ? 'Your validator ' + nm(js[0]) + ' has been jailed ' + by[js[0].id] + '× in the past.'
      : 'Your validators ' + js.slice(0, 3).map(function(r){ return nm(r) + ' (' + by[r.id] + '×)'; }).concat(js.length > 3 ? [(js.length - 3) + ' more'] : [])
          .join(", ").replace(/, ([^,]*)$/, " and $1") + ' have been jailed in the past.') + '</div>';
  }
  /* one side of the plan: its APR in its own heat, and the stake as a bar of heat segments */

  /* ── AUTOPILOT: the Wallet's frame - the strip, then what it does, the skyline of what it
     would manage (the allow-list capped in violet once a grant stands), and the validators ── */
  function idleAtone(){ var L = (window.__D && window.__D.inactive) || [], t = 0; L.forEach(function(v){ t += +v[1] || 0; });
    return t > 1e12 ? (t / 1e12).toFixed(1) + "M" : t > 1e9 ? Math.round(t / 1e9) + "k" : ""; }
  window.__idleAtone = idleAtone;

  /* Before a grant: what Autopilot would change, in two numbers - where the stake earns now and
     the best it can reach today (the same plan the Wallet's Redelegate uses) - and what that is
     worth a year. */
  /* With a grant: how far along it is, and what it has done - its last three moves in words */
  /* Restake: its own service with fixed rules (every 12 hours, from 1 ATONE, on the reader's best-paying validator,
     no admin step), its own switch - the same in every Autopilot state */
  /* enabled: when the restake grant runs out, inside the year box under a fine rule */
  function rsUntil(at, on){
    if(!on) return '';
    var dg = (at.grants || []).filter(function(x){ var a = x.authorization || {}; return a.authorization_type === "AUTHORIZATION_TYPE_DELEGATE"; })[0];
    var ex = dg && dg.expiration ? new Date(dg.expiration).getTime() : null; if(!ex) return '<span class=ars-until>Runs until <b>you disable it</b></span>';
    var left = Math.max(0, Math.ceil((ex - Date.now()) / 86400000));
    return '<span class=ars-until>Runs until <b>' + (window.__dayFull ? window.__dayFull(ex) : new Date(ex).toISOString().slice(0, 10)) + '</b>, ' + left + ' day' + (left === 1 ? '' : 's') + ' left</span>';
  }

  function strategyWord(g){
    var a = g && g.authorization || {}, n = ((a.allow_list || {}).address || []).length, V = VALS().length;
    return n >= V ? "Whole set" : n + " of " + V + " validators";
  }

  /* ── NETWORK ────────────────────────────────────────────────────────────── */
  /* the chain's governance at a glance: how many proposals, what is open or how the last ended
     (read once a visit from the chain's API; a proposal takes weeks) */
  function drawNet(){
    var S = setStats(), f = function(v){ return v != null ? v.toFixed(2) + "%" : "-"; };
    /* the set's uptime over three spans now stands on the Uptime graph's rail (drawUp): the block-by-
       block figures it replaced are the Signing tab's */

    drawUp(S);
  }

  /* ── network uptime, live ────────────────────────────────────────────────
     Block by block, the share of the set that signed: the last 100 blocks (live.py publishes
     them in live.json, which every visitor already reads each block). Until that file carries
     them - an older live.py, or dev, which reads production's file - the screen reads the last
     100 blocks itself, two at a time (under the RPC's 20 a second), then one per new block. */
  var FB = { rows: {}, busy: false };
  function fbRows(){
    if(FB.busy) return;
    FB.busy = true;
    fetch("rpc/status", { cache: "no-store" }).then(function(r){ return r.json(); }).then(function(j){
      var head = Number(j.result.sync_info.latest_block_height), want = [], h;
      for(h = head - 99; h <= head; h++) if(!FB.rows[h]) want.push(h);
      for(var k in FB.rows) if(+k <= head - 100) delete FB.rows[k];
      var next = function(){
        var hh = want.shift(); if(hh === undefined) return Promise.resolve();
        return fetch("rpc/block?height=" + hh, { cache: "no-store" }).then(function(r){ return r.json(); }).then(function(b){
          var sigs = b.result.block.last_commit.signatures || [], miss = [];
          sigs.forEach(function(x){ if(x.block_id_flag !== 2 && x.validator_address) miss.push(x.validator_address); });
          if(sigs.length) FB.rows[hh] = [hh - 1, sigs.length - miss.length, sigs.length, miss.join(","), Date.parse(b.result.block.header.time)];
        }).catch(function(){}).then(next);
      };
      return Promise.all([next(), next()]);
    }).catch(function(){}).then(function(){ FB.busy = false; if(screen() === "net") drawUp(setStats()); });
  }
  /* the window every Network figure speaks of: the last 100 blocks, whatever the feed carries */
  var WIN = 100;
  function upRows(){
    var r = window.__UP && window.__UP.length ? window.__UP
      : Object.keys(FB.rows).map(Number).sort(function(a, b){ return a - b; }).map(function(k){ return FB.rows[k]; });
    return r.length > WIN ? r.slice(-WIN) : r;
  }
  var UPHOVER = -1;
  /* consensus address (hex) -> the validator's id, name */
  function consIndex(){
    var VD = window.__VDBY || {}, m = {}, k;
    for(k in VD) if(VD[k].chex) m[String(VD[k].chex).toUpperCase()] = { id: k, m: VD[k].m };
    return m;
  }
  function drawUp(S){
    var rows = upRows();
    /* an older live.json has no block times: the fallback reads them for Chain pace */
    if(!window.__UP || !timed(window.__UP)) fbRows();
    drawPace();
    var head = '<div class=sv-ph><h3>Uptime</h3>';
    if(!rows.length){
      put("sv-up", head + '</div><div class=sv-upwait>Reading the latest blocks…</div>');
      return;
    }
    var n = rows.length, pc = rows.map(function(r){ return r[2] ? r[1] / r[2] * 100 : 100; });
    var last = rows[n - 1], now = pc[n - 1], avg = 0, ref = S.up != null ? S.up : null;
    pc.forEach(function(v){ avg += v; }); avg /= n;
    var lo = Math.max(0, Math.min(95, Math.floor(Math.min.apply(null, pc.concat(ref != null ? [ref] : [])) - 1)));
    var H = function(v){ return ((v - lo) / (100 - lo) * 100).toFixed(2); };
    var ix = consIndex(), who = function(a){ return ix[a.toUpperCase()] || { id: null, m: a.slice(0, 8) + "…" }; };
    var mins = Math.round(n * 6 / 60);
    /* one bar per block, oldest on the left: the signed share in teal, the missing share in red
       above it. A block someone missed carries that validator's mark on the plot, named where
       there is room (newest first, a label every ~11% of the width). */
    var bars = rows.map(function(r, i){
      var missed = r[1] < r[2];
      return '<i class="' + (missed ? "miss" : "") + (i === n - 1 ? " tip" : "") + (i === UPHOVER ? " on" : "") + '" style="--h:' + H(pc[i]) + '%" data-i="' + i + '"></i>'; }).join("");
    /* the misses on the plot, as clusters: misses closer than a label's room are one mark at
       their middle - each validator's logo once (three at most, overlapping), then the names,
       two and a count of the rest. A label that would run into the next mark shortens to one
       name and a count, then to logos alone; the tooltip always names everyone and the blocks. */
    var cl = [], W = Math.max(300, ((E("sv-up") || {}).clientWidth || 1200) - 32), px = function(p){ return p / 100 * W; };
    for(var i = n - 1; i >= 0; i--){
      var r = rows[i]; if(!(r[1] < r[2]) || !r[3]) continue;
      var x = (i + .5) / n * 100, c = cl[cl.length - 1];
      if(!c || px(c.lo - x) > 150) cl.push(c = { lo: x, hi: x, vs: [], seen: {}, blocks: [] });
      c.lo = x; c.blocks.push(Number(r[0]));
      r[3].split(",").map(who).forEach(function(v){ var k = v.id || v.m; if(!c.seen[k]){ c.seen[k] = 1; c.vs.push(v); } });
    }
    cl.reverse();                                   /* oldest first, so each knows the next one's place */
    var lab = function(c, full){ var k = c.vs.length, nm = c.vs.slice(0, full ? 2 : 1).map(function(v){ return v.m; }).join(", ");
      var rest = k - (full ? 2 : 1); return nm + (rest > 0 ? " +" + rest : ""); };
    var marks = cl.map(function(c, ci){
      var x = (c.lo + c.hi) / 2, rt = x > 80, nx = cl[ci + 1], room = nx ? px((nx.lo + nx.hi) / 2 - x) - 30 : 1e9;
      var lg = Math.min(3, c.vs.length), lw = 20 + (lg - 1) * 13 + 6, txt = lab(c, true);
      if(!rt && lw + txt.length * 6.3 > room) txt = lab(c, false);
      if(!rt && lw + txt.length * 6.3 > room) txt = "";
      return '<span class="sv-upm' + (txt ? "" : " bare") + (rt ? " rt" : "") + '" style="left:' + x.toFixed(2) + '%" title="' +
        esc(c.vs.map(function(v){ return v.m; }).join(", ") + " missed block" + (c.blocks.length > 1 ? "s " : " ") +
          c.blocks.slice().reverse().map(function(b){ return b.toLocaleString(); }).join(", ")) + '">' +
        '<span class=sv-uplgs>' + c.vs.slice(0, 3).map(function(v){ return '<span class=sv-uplg>' + logo(v.id, v.m) + '</span>'; }).join("") + '</span>' +
        (txt ? '<b>' + esc(txt) + '</b>' : "") + '</span>';
    }).join("");
    var hv = UPHOVER >= 0 && UPHOVER < n ? rows[UPHOVER] : null;
    put("sv-up", head +
        '<span class=sv-upwin>last ' + n + ' blocks ~' + mins + ' min</span>' +
        '<div class=sv-rt>' +
          /* the validator set's average uptime over three spans, and how many never went to jail in each */
          (TN() ? st("30 days", NA, "on testnet") + st("90 days", NA) + st("Since genesis", NA)
            : st("30 days", S.up != null ? S.up.toFixed(2) + "%" : "-", S.clean30 + " never jailed") +
              st("90 days", S.up90 != null ? S.up90.toFixed(2) + "%" : "-", S.clean90 + " never jailed") +
              st("Since genesis", S.life != null ? S.life.toFixed(2) + "%" : "-", S.clean + " never jailed")) +
        '</div></div>' +
      '<div class=sv-upchart>' +
        '<div class=sv-upmarks>' + marks + '</div>' +
        '<div class=sv-upplot>' +
          '<span class=sv-upy style="bottom:100%">100%</span><span class=sv-upy style="bottom:0">' + lo + '%</span>' +
          (ref != null ? '<span class=sv-upref style="bottom:' + H(ref) + '%"><b>30-day ' + ref.toFixed(2) + '%</b></span>' : '') +
          '<div class=sv-upbars>' + bars + '</div>' +
          (hv ? '<div class=sv-uptip style="left:' + Math.min(76, Math.max(0, (UPHOVER + .5) / n * 100 - 12)).toFixed(1) + '%"><b>block ' + Number(hv[0]).toLocaleString() + '</b>' +
            hv[1] + ' of ' + hv[2] + ' signed' + (hv[3] ? '<br>missed by ' + esc(hv[3].split(",").map(function(a){ return who(a).m; }).join(", ")) : '') + '</div>' : '') +
        '</div>' +
        '<div class=sv-upx><span>&larr; older<i class=bn>, block ' + Number(rows[0][0]).toLocaleString() + '</i></span><span>now<i class=bn>, block ' + Number(last[0]).toLocaleString() + '</i> &rarr;</span></div>' +
      '</div>');
  }
  function timed(r){ return r && r.length > 1 && r[r.length - 1][4] > 0; }

  /* ── chain pace: the block time over the window (from the block times live.json carries, or
     the fallback's own reads), blocks a day measured over the last 24 hours (one read of the
     block ~14,400 back, every ten minutes), and each interval as a bar ── */
  var DAY = { at: 0, avg: null };
  function readDay(){
    if(DAY.at && Date.now() - DAY.at < 600000) return;
    DAY.at = Date.now();
    fetch("rpc/status", { cache: "no-store" }).then(function(r){ return r.json(); }).then(function(j){
      var head = +j.result.sync_info.latest_block_height, t1 = Date.parse(j.result.sync_info.latest_block_time), back = 14400;
      return fetch("rpc/block?height=" + (head - back), { cache: "no-store" }).then(function(r){ return r.json(); }).then(function(b){
        var t0 = Date.parse(b.result.block.header.time);
        if(t1 > t0) DAY.avg = (t1 - t0) / 1000 / back;
        if(screen() === "net") drawPace();
      });
    }).catch(function(){ DAY.at = 0; });
  }
  function drawPace(){
    readDay();
    var src = (timed(window.__UP) ? window.__UP : Object.keys(FB.rows).map(Number).sort(function(a, b){ return a - b; }).map(function(k){ return FB.rows[k]; })).slice(-WIN);
    var iv = [], i;
    for(i = 1; i < src.length; i++) if(src[i][4] && src[i - 1][4] && src[i][0] === src[i - 1][0] + 1) iv.push({ h: src[i][0] + 1, s: (src[i][4] - src[i - 1][4]) / 1000 });
    var h = '<div class=sv-ph><h3>Chain pace</h3></div>';
    if(iv.length < 2){ put("sv-pace", h + '<div class=sv-upwait>Reading block times…</div>'); return; }
    var sum = 0, mx = 0, slow = iv[0]; iv.forEach(function(x){ sum += x.s; if(x.s > mx){ mx = x.s; slow = x; } });
    var avg = sum / iv.length, top = mx * 1.08;
    h = '<div class=sv-ph><h3>Chain pace</h3><div class=sv-rt>' +
      st("Block time", avg.toFixed(2) + " s", "slowest " + slow.s.toFixed(1) + " s") +
      st("Blocks a day", DAY.avg ? Math.round(86400 / DAY.avg).toLocaleString() : "-", DAY.avg ? "last 24 hours" : "measuring…") +
      st("Total blocks", Number(src[src.length - 1][0] + 1).toLocaleString(), (DD().coverage || {}).from_date ? "since " + dmyd(DD().coverage.from_date) : "since genesis") +
    '</div></div>' +
    '<div class=sv-pace><span class=sv-pavg style="bottom:' + (avg / top * 100).toFixed(1) + '%"><b>' + avg.toFixed(1) + ' s</b></span>' +
      iv.map(function(x){ return '<i class="' + (x.s > avg * 1.5 ? "slow" : "") + '" style="--h:' + Math.max(4, x.s / top * 100).toFixed(1) + '%" data-t="block ' + x.h.toLocaleString() + ': ' + x.s.toFixed(2) + ' s"></i>'; }).join("") +
    '</div>';
    put("sv-pace", h);
  }

  /* ════ the Network tabs past Uptime: Signing, Proposers, Activity, Economics ════ */
  /* every figure on Network is a readout hanging from its panel's lit top edge: the label, the
     value, a line under it, centred, in its own colour (--rc) */
  function st(label, value, meta, sw){
    return '<span class=sv-rd' + (sw ? ' style="--rc:' + sw + '"' : '') + '><em>' + label + '</em><b>' + value + '</b><small>' + (meta || '') + '</small></span>';   /* the line is always there: a reading that arrives with one moves nothing */
  }
  var DAYN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function big(u){ var a = u / 1e6; return a >= 1e6 ? (a / 1e6).toFixed(1) + "M" : a >= 1e3 ? (a / 1e3).toFixed(1) + "k" : a.toFixed(1); }
  function isDay(){ return root.getAttribute("data-theme") === "light"; }
  /* the proposer a live row points at: its index into live.json's px, then the set */
  function proposer(r, ix){ var hx = r && r[5] != null && window.__PX ? window.__PX[r[5]] : null;
    return hx ? (ix[String(hx).toUpperCase()] || { id: null, m: String(hx).slice(0, 8) + "…" }) : null; }
  function live(r){ return r && r.length > 6; }

  /* ── Signing: every validator by every block of the window, a missed signature red.
     Missers first (most first), then by stake. One canvas: 100 rows by 100 blocks is
     12,000 cells, redrawn each block ── */
  var SG = { list: [], rows: [] };
  function drawSign(){
    var rows = upRows(), n = rows.length, V = VALS(), VD = window.__VDBY || {}, miss = {}, tot = 0;
    if(!window.__UP || !timed(window.__UP)) fbRows();
    rows.forEach(function(r, i){ if(r[3]) r[3].split(",").forEach(function(a){ if(!a) return; a = a.toUpperCase(); (miss[a] = miss[a] || {})[i] = 1; tot++; }); });
    var list = V.map(function(v){ var d = VD[v[3]] || {}, hx = String(d.chex || "").toUpperCase(), m = miss[hx] || {};
      return { id: v[3], m: v[0], t: +v[1], miss: m, k: Object.keys(m).length }; })
      .sort(function(a, b){ return b.k - a.k || b.t - a.t; });
    var bad = list.filter(function(x){ return x.k; });
    SG.list = list; SG.rows = rows;
    var h = '<div class=sv-ph><h3>Signing</h3><span class=sv-gkey><i class=ok></i>signed<i class=bad></i>missed</span><div class=sv-rt>' +
      st("Signed", (list.length - bad.length) + " of " + list.length, n ? "last " + n + " blocks" : "reading the blocks…") +
      st("Missed signatures", n ? String(tot) : "-", !n ? "" : tot ? "across " + bad.length + " validator" + (bad.length === 1 ? "" : "s") : "none in the window", "#ff4d1f") +
      st("Most missed", bad.length ? esc(bad[0].m) : n ? "none" : "-", bad.length ? bad[0].k + " of " + n + " blocks" : n ? "all signed" : "", "#ff4d1f") + '</div></div>';
    if(!n){ put("sv-signp", h + '<div class=sv-upwait>Reading the latest blocks…</div>'); return; }
    h += '<div class=sv-grid><div class=sv-gnames>' + list.map(function(x){
        return '<div class="sv-gn' + (x.k ? ' bad' : '') + '" data-v="' + esc(x.id) + '" tabindex=0 role=button title="Open ' + esc(x.m) + '"><span class=sv-lgo>' + logo(x.id, x.m) + '</span><b>' + esc(x.m) + '</b>' + (x.k ? '<em>' + x.k + '</em>' : '') + '</div>'; }).join("") +
      '</div><div class=sv-gcw><canvas class=sv-gc aria-label="Signatures by block"></canvas></div></div>' +
      '<div class=sv-gx><span>&larr; older, block ' + Number(rows[0][0]).toLocaleString() + '</span><span class=sv-gtip id=sv-signtip></span><span>now, block ' + Number(rows[n - 1][0]).toLocaleString() + ' &rarr;</span></div>';
    put("sv-signp", h);
    paintSign();
  }
  function paintSign(){
    var c = document.querySelector("#sv-signp .sv-gc"); if(!c) return;
    var list = SG.list, n = SG.rows.length, w = c.parentNode.clientWidth, RH = 16, dpr = window.devicePixelRatio || 1;
    if(!w || !n) return;
    c.style.width = w + "px"; c.style.height = list.length * RH + "px";
    c.width = Math.round(w * dpr); c.height = Math.round(list.length * RH * dpr);
    var g = c.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, list.length * RH);
    var cw = w / n, gap = cw > 4 ? 1 : 0, ok = isDay() ? "rgba(15,94,80,.55)" : "rgba(43,200,189,.45)", bad = "#ff4d1f";
    list.forEach(function(x, ri){
      var y = ri * RH + 2;
      for(var i = 0; i < n; i++){ g.fillStyle = x.miss[i] ? bad : ok; g.fillRect(i * cw, y, Math.max(1, cw - gap), RH - 4); }
    });
  }
  function signTip(ev){
    var c = ev.target; if(!c.classList || !c.classList.contains("sv-gc")) return;
    var r = c.getBoundingClientRect(), n = SG.rows.length, i = Math.floor((ev.clientX - r.left) / r.width * n), ri = Math.floor((ev.clientY - r.top) / 16);
    var x = SG.list[ri], t = E("sv-signtip"); if(!t) return;
    t.textContent = x && SG.rows[i] ? "block " + Number(SG.rows[i][0]).toLocaleString() + ": " + x.m + (x.miss[i] ? " missed" : " signed") : "";
  }

  /* ── Proposers: who made the latest blocks (live), and blocks proposed per validator over the
     last 24 hours or since genesis (a switch), with each one's share of all the blocks ── */
  var PW = (function(){ try{ return localStorage.getItem("th_pw") === "all" ? "all" : "24h"; }catch(e){ return "24h"; } })();
  function drawProp(){
    var rows = upRows(), ix = consIndex(), V = VALS(), VD = window.__VDBY || {}, D = DD(), p24 = D.p24 || null, pa = D.prop_all || null;
    var all = PW === "all", list = [], got = 0, ever = 0;
    if(all){ V.forEach(function(v){ var c = +((VD[v[3]] || {}).prop || 0); list.push({ id: v[3], m: v[0], c: c }); });
      got = pa ? pa.blocks : list.reduce(function(a, x){ return a + x.c; }, 0); ever = pa ? pa.proposers : list.length; }
    else if(p24){ for(var k in p24){ got += p24[k]; ever++; }
      V.forEach(function(v){ var d = VD[v[3]] || {}; list.push({ id: v[3], m: v[0], c: p24[String(d.chex || "").toUpperCase()] || 0 }); }); }
    list.sort(function(a, b){ return b.c - a.c; });
    var top = list[0], since = dmyd((D.coverage || {}).from_date), have = all ? list.length : !!p24;
    var stats = '<div class=sv-rt>' +
      st("Blocks", have ? got.toLocaleString() : "-", all ? "since genesis" + (since ? ", " + since : "") : "last 24 hours, one every " + (got ? (86400 / got).toFixed(1) : "-") + " s") +
      st("Proposers", have ? ever.toLocaleString() : "-", all ? "validators that ever proposed" : "validators that proposed", "var(--sv-violet)") +
      st("Top proposer", top && top.c ? esc(top.m) : "-", top && top.c ? top.c.toLocaleString() + " blocks, " + (top.c / got * 100).toFixed(1) + "%" : "", "var(--sv-amber)") + '</div>';
    /* the latest blocks, newest on the right */
    var lv = rows.filter(live), last = lv.slice(-(innerWidth <= 620 ? 8 : 24));
    put("sv-proplive", '<div class=sv-ph><h3>Latest blocks</h3></div>' + (last.length ? '<div class=sv-plive>' + last.map(function(r){ var p = proposer(r, ix) || { m: "?" };
        return '<div class=sv-pb' + (p.id ? ' data-v="' + esc(p.id) + '" tabindex=0 role=button' : '') + ' title="block ' + Number(r[0] + 1).toLocaleString() + ' by ' + esc(p.m) + '"><span class=sv-lgo>' + logo(p.id, p.m) + '</span><b>' + esc(p.m) + '</b><s>' + Number(r[0] + 1).toLocaleString() + '</s></div>'; }).join("") + '</div>'
      : '<div class=sv-upwait>Waiting for the live feed…</div>'));
    var sw = '<span class=sv-sw role=group aria-label="Period">' +
      '<button type=button data-act=pwin data-w=24h aria-pressed=' + !all + '>24 hours</button><button type=button data-act=pwin data-w=all aria-pressed=' + all + '>Since genesis</button></span>';
    if(TN()){
      stats = '<div class=sv-rt>' + st("Blocks", NA, "on testnet") + st("Proposers", NA, "", "var(--sv-violet)") + st("Top proposer", NA, "", "var(--sv-amber)") + '</div>';
      put("sv-prop24", '<div class=sv-ph><h3>Blocks proposed</h3>' + stats + '</div>' + NAMSG); return;
    }
    var head = '<div class=sv-ph><h3>Blocks proposed</h3>' + sw + stats + '</div>';
    if(!have){ put("sv-prop24", head + '<div class=sv-upwait>Reading the last 24 hours…</div>'); return; }
    var mx = Math.max(1, top ? top.c : 1);
    put("sv-prop24", head + '<div class="sv-vlist sv-plist">' + list.map(function(x){
        return '<div class="sv-vr click" data-v="' + esc(x.id) + '" tabindex=0 style="--c:var(--sv-teal)"><span class=sv-lgo>' + logo(x.id, x.m) + '</span><b class=sv-vn>' + esc(x.m) + '</b>' +
          '<s class=sv-va>' + x.c.toLocaleString() + '<em>blocks</em></s>' +
          '<span class=sv-vs><span class=sv-vt><i style="width:' + (x.c / mx * 100).toFixed(1) + '%"></i></span></span>' +
          '<u>' + (got ? (x.c / got * 100).toFixed(2) + "%" : "-") + '</u></div>'; }).join("") + '</div>');
  }

  /* ── Activity: transactions per hour over the last 24 hours, or per day since genesis (a line),
     from the indexer; and per block, live ── */
  var AW = (function(){ try{ var v = localStorage.getItem("th_aw"); return v === "30d" || v === "all" ? v : "24h"; }catch(e){ return "24h"; } })();
  var BW = (function(){ try{ var v = localStorage.getItem("th_bw"); return v === "10k" || v === "all" ? v : "100"; }catch(e){ return "100"; } })();
  function drawAct(){
    var D = DD(), a24 = D.act7 ? D.act7.slice(-24) : null, td = D.txday || null, rows = upRows().filter(live), tx = 0, fee = 0, gas = 0;
    rows.forEach(function(r){ tx += r[6]; if(r[8] > 0) fee += r[8]; if(r[7] > 0) gas += r[7]; });
    var when = function(ts){ var d = new Date(ts * 1000); return DAYN[d.getDay()] + " " + String(d.getHours()).padStart(2, "0") + ":00"; };
    var dl = function(s){ return new Date(s + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
    var all = AW === "all", tot = 0, bl = 0, top = null, stats, body;
    if(TN()){ AW = "24h"; if(BW !== "100") BW = "100"; }
    var sw = '<span class=sv-sw role=group aria-label="Period">' + [["24h", "24 hours"], ["30d", "30 days"], ["all", "Since genesis"]].map(function(o){
      return '<button type=button data-act=awin data-w=' + o[0] + ' aria-pressed=' + (AW === o[0]) + '>' + o[1] + '</button>'; }).join("") + '</span>';
    if(all){
      if(td) td.forEach(function(x){ tot += x[1]; bl += x[2]; if(!top || x[1] > top[1]) top = x; });
      var since = dmyd((D.coverage || {}).from_date);
      stats = '<div class=sv-rt>' + st("Transactions", td ? tot.toLocaleString() : "-", since ? "since " + since : "since genesis") +
        st("Busiest day", top ? top[1].toLocaleString() : "-", top ? dl(top[0]) : "") +
        st("Per block", td && bl ? (tot / bl).toFixed(2) : "-", td ? "average over " + bl.toLocaleString() + " blocks" : "") + '</div>';
      body = td && td.length > 1 ? chart("txday", td.map(function(x){ return { d: x[0], tx: x[1] }; }), [{ k: "tx", cls: "txl", area: true, name: "" }],
          function(v){ return v <= 0 ? "0" : v >= 1000 ? Math.round(v / 1000) + "k" : String(Math.round(v)); },
          function(v){ return Math.round(v).toLocaleString() + " transactions"; })
        : '<div class=sv-upwait>Reading the history…</div>';
    } else if(AW === "30d"){
      var d30 = td ? td.slice(-30) : null;
      if(d30) d30.forEach(function(x){ tot += x[1]; bl += x[2]; if(!top || x[1] > top[1]) top = x; });
      stats = '<div class=sv-rt>' + st("Transactions", d30 ? tot.toLocaleString() : "-", d30 ? "about " + Math.round(tot / Math.max(1, d30.length)).toLocaleString() + " a day" : "") +
        st("Busiest day", top ? top[1].toLocaleString() : "-", top ? dl(top[0]) : "") +
        st("Per block", d30 && bl ? (tot / bl).toFixed(2) : "-", d30 ? "average over " + bl.toLocaleString() + " blocks" : "") + '</div>';
      if(d30 && d30.length){
        var m30 = Math.max(1, Math.max.apply(null, d30.map(function(x){ return x[1]; }))), t30 = "";
        d30.forEach(function(x, i){ if(i % 7 === 0) t30 += '<span style="left:' + (i / d30.length * 100).toFixed(2) + '%">' + new Date(x[0] + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" }) + '</span>'; });
        body = '<div class="sv-bars hr">' + bscale(m30, function(v){ return Math.round(v).toLocaleString(); }, true) + d30.map(function(x, i){ var so = i === d30.length - 1;
          return '<i' + (so ? ' class=so' : '') + ' style="--h:' + Math.max(1.5, x[1] / m30 * 100).toFixed(1) + '%" data-t="' + dl(x[0]) + ": " + x[1].toLocaleString() + ' transactions' + (so ? ' so far' : '') + '"></i>'; }).join("") + '</div><div class=sv-bx>' + t30 + '</div>';
      } else body = '<div class=sv-upwait>Reading the last 30 days…</div>';
    } else {
      if(a24) a24.forEach(function(x){ tot += x[1]; bl += x[2]; if(!top || x[1] > top[1]) top = x; });
      stats = '<div class=sv-rt>' + st("Transactions", a24 ? tot.toLocaleString() : "-", a24 ? "about " + Math.round(tot / Math.max(1, a24.length)) + " an hour" : "") +
        st("Busiest hour", top ? top[1].toLocaleString() : "-", top ? when(top[0]) : "") +
        st("Per block", a24 && bl ? (tot / bl).toFixed(2) : "-", a24 ? "average over " + bl.toLocaleString() + " blocks" : "") + '</div>';
      if(a24 && a24.length){
        var m = Math.max(1, Math.max.apply(null, a24.map(function(x){ return x[1]; }))), ticks = "";
        a24.forEach(function(x, i){ var d = new Date(x[0] * 1000); if(d.getHours() % 6 === 0) ticks += '<span style="left:' + (i / a24.length * 100).toFixed(2) + '%">' + (d.getHours() ? String(d.getHours()).padStart(2, "0") + ":00" : DAYN[d.getDay()] + " " + d.getDate()) + '</span>'; });
        body = '<div class="sv-bars hr">' + bscale(m, function(v){ return String(Math.round(v)); }, true) + a24.map(function(x, i){ var so = i === a24.length - 1; return '<i' + (so ? ' class=so' : '') + ' style="--h:' + Math.max(1.5, x[1] / m * 100).toFixed(1) + '%" data-t="' + when(x[0]) + ": " + x[1] + ' transactions' + (so ? ' so far' : '') + '"></i>'; }).join("") + '</div><div class=sv-bx>' + ticks + '</div>';
      } else body = '<div class=sv-upwait>Reading the last 24 hours…</div>';
    }
    if(TN()){ stats = '<div class=sv-rt>' + st("Transactions", NA, "on testnet") + st("Busiest hour", NA) + st("Per block", NA) + '</div>'; body = NAMSG; sw = ""; }
    /* the unit stands right after the title, ahead of the switch - the same in both panels */
    put("sv-act7", '<div class=sv-ph><h3>Transactions</h3><span class=sv-gkey>' + (AW === "24h" ? "per hour" : "per day") + '</span>' + sw + stats + '</div>' + body);
    /* per block: the last 100 blocks live (with gas and fees), the last 10,000 in stretches of 100
       (the average per block in each), or per day since genesis (a line) - the indexer keeps
       transactions, not gas or fees */
    var bw = BW, sb = '<span class=sv-sw role=group aria-label="Period">' + [["100", "Last 100 blocks"], ["10k", "Last 10k blocks"], ["all", "Since genesis"]].map(function(o){
      return '<button type=button data-act=bwin data-w=' + o[0] + ' aria-pressed=' + (bw === o[0]) + '>' + o[1] + '</button>'; }).join("") + '</span>';
    if(TN()) sb = "";           /* testnet: only the live 100 blocks are known */
    var hb = function(k){ return '<div class=sv-ph><h3>Transactions</h3><span class=sv-gkey>per 100 blocks</span>' + sb + k + '</div>'; }, sl, lb;
    if(bw === "100"){
      sl = '<div class=sv-rt>' + st("Transactions", rows.length ? tx.toLocaleString() : "-", rows.length ? "last " + rows.length + " blocks" : "", "var(--sv-violet)") +
        st("Gas used", rows.length ? (gas / 1e6).toFixed(1) + "M" : "-", rows.length ? "of " + (rows.length * 100).toLocaleString() + "M capacity" : "", "var(--sv-violet)") +
        st("Fees paid", rows.length ? (fee / 1e6).toFixed(2) + " PHOTON" : "-", rows.length ? "last " + rows.length + " blocks" : "", "var(--sv-pho)") + '</div>';
      if(rows.length){
        var mb = Math.max(1, Math.max.apply(null, rows.map(function(r){ return r[6]; })));
        lb = '<div class="sv-bars live">' + bscale(mb, function(v){ return String(Math.round(v)); }, true) + rows.map(function(r){ return '<i class="' + (r[6] ? "" : "z") + '" style="--h:' + (r[6] ? Math.max(6, r[6] / mb * 100) : 3).toFixed(1) + '%" data-t="block ' + Number(r[0] + 1).toLocaleString() + ": " + r[6] + " transaction" + (r[6] === 1 ? "" : "s") +
            (r[6] ? ", " + (r[7] >= 0 ? r[7].toLocaleString() + " gas, " + (r[8] / 1e6).toFixed(3) + " PHOTON" : "gas unknown") : "") + '"></i>'; }).join("") + '</div>' +
          '<div class=sv-gx><span>&larr; older, block ' + Number(rows[0][0] + 1).toLocaleString() + '</span><span>now, block ' + Number(rows[rows.length - 1][0] + 1).toLocaleString() + ' &rarr;</span></div>';
      } else lb = '<div class=sv-upwait>Waiting for the live feed…</div>';
    } else if(bw === "10k"){
      var bk = D.b10k || [], T = 0, B = 0, NZ = 0, pk = null;
      bk.forEach(function(x){ T += x[1]; B += x[2]; NZ += x[3]; var r = x[2] ? x[1] / x[2] : 0; if(!pk || r > pk.r) pk = { h: x[0], r: r, b: x[2] }; });
      var span = function(h, b){ return Number(h).toLocaleString() + "–" + Number(h + b - 1).toLocaleString(); };
      sl = '<div class=sv-rt>' + st("Per 100 blocks", B ? (T / B * 100).toFixed(1) : "-", B ? T.toLocaleString() + " in " + B.toLocaleString() + " blocks" : "", "var(--sv-violet)") +
        st("Busiest 100", pk ? String(Math.round(pk.r * pk.b)) : "-", pk ? "blocks " + Number(pk.h).toLocaleString() + " on" : "", "var(--sv-violet)") +
        st("With transactions", B ? NZ.toLocaleString() : "-", B ? "of " + B.toLocaleString() + " blocks" : "") + '</div>';
      if(bk.length){
        var m3 = Math.max(1, Math.max.apply(null, bk.map(function(x){ return x[1]; })));
        lb = '<div class="sv-bars live">' + bscale(m3, function(v){ return String(Math.round(v)); }, true) + bk.map(function(x){
            return '<i class="' + (x[1] ? "" : "z") + '" style="--h:' + (x[1] ? Math.max(3, x[1] / m3 * 100) : 2).toFixed(1) + '%" data-t="blocks ' + span(x[0], x[2]) + ": " + x[1] + " transaction" + (x[1] === 1 ? "" : "s") + ", in " + x[3] + " block" + (x[3] === 1 ? "" : "s") + '"></i>'; }).join("") + '</div>' +
          '<div class=sv-gx><span>&larr; older, block ' + Number(bk[0][0]).toLocaleString() + '</span><span>block ' + Number(bk[bk.length - 1][0] + bk[bk.length - 1][2] - 1).toLocaleString() + ' &rarr;</span></div>';
      } else lb = '<div class=sv-upwait>Reading the last 10,000 blocks…</div>';
    } else {
      var src = (td || []).map(function(x){ return { k: x[0], t: x[1], b: x[2] }; });
      var T = 0, B = 0, pk = null; src.forEach(function(x){ T += x.t; B += x.b; var r = x.b ? x.t / x.b : 0; if(!pk || r > pk.r) pk = { k: x.k, r: r }; });
      sl = '<div class=sv-rt>' + st("Per 100 blocks", B ? (T / B * 100).toFixed(1) : "-", "since genesis", "var(--sv-violet)") +
        st("Busiest day", pk ? (pk.r * 100).toFixed(0) : "-", pk ? dl(pk.k) + ", per 100 blocks" : "", "var(--sv-violet)") +
        st("Transactions", B ? T.toLocaleString() : "-", "since genesis") + '</div>';
      lb = src.length ? chart("tpb", src.map(function(x){ return { d: x.k, r: x.b ? x.t / x.b * 100 : 0 }; }), [{ k: "r", cls: "tpb", area: true }], function(v){ return v <= 0 ? "0" : String(Math.round(v)); },
          function(v){ return v.toFixed(1) + " per 100 blocks"; }) : '<div class=sv-upwait>Reading the history…</div>';
    }
    put("sv-actlive", hb(sl) + lb);
  }

  /* ── Economics: today's supply, stake and pools, and their history (weekly from genesis,
     daily since 2026-09-26) as lines ── */
  /* a line chart: one SVG in a stretched viewBox for the shapes, the scale and the reading in
     HTML so they keep their size. Four labelled levels up the side (0, a third, two thirds, the
     top) with their gridlines; hovering reads the point under the cursor - a line down the plot,
     a dot on each series, the date and each value. key names the chart for the hover's lookup. */
  var CH = {};
  function chart(key, pts, lines, fmtY, fmtV){
    var n = pts.length; if(n < 2) return TN() ? '<div class=sv-upwait>History N/A on testnet</div>' : '<div class=sv-upwait>Not enough history yet</div>';
    var lo = Infinity, hi = -Infinity;
    lines.forEach(function(l){ pts.forEach(function(p){ var v = p[l.k]; if(v < lo) lo = v; if(v > hi) hi = v; }); });
    if(lines.some(function(l){ return l.area; })) lo = Math.min(lo, 0);
    /* a round scale: three or four steps of 1, 2, 2.5 or 5 x a power of ten, so the axis reads 0, 50M,
       100M, 150M rather than thirds of whatever the maximum happened to be */
    var raw = (hi - lo) / 3 || 1, mag = Math.pow(10, Math.floor(Math.log10(raw))), nm = raw / mag;
    var step = (nm <= 1 ? 1 : nm <= 2 ? 2 : nm <= 2.5 ? 2.5 : nm <= 5 ? 5 : 10) * mag;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step; if(hi <= lo) hi = lo + step;
    var tk = []; for(var tv = lo; tv <= hi + step / 2; tv += step) tk.push(tv);
    CH[key] = { pts: pts, lines: lines, lo: lo, hi: hi, fmt: fmtV || fmtY };
    var X = function(i){ return (i / (n - 1) * 1000).toFixed(1); }, Y = function(v){ return (300 - (v - lo) / (hi - lo) * 300).toFixed(1); };
    var lv = tk.map(function(v){ return (v - lo) / (hi - lo); });
    var svg = '<svg viewBox="0 0 1000 300" preserveAspectRatio=none aria-hidden=true>' +
      lv.slice(1).map(function(f){ var y = (300 * (1 - f)).toFixed(1); return '<line class=gl x1=0 x2=1000 y1=' + y + ' y2=' + y + '></line>'; }).join("") +
      lines.map(function(l){ var d = pts.map(function(p, i){ return (i ? "L" : "M") + X(i) + " " + Y(p[l.k]); }).join("");
        return (l.area ? '<path class="ar ' + l.cls + '" d="' + d + 'L1000 300L0 300Z"></path>' : '') + '<path class="ln ' + l.cls + '" d="' + d + '"></path>'; }).join("") + '</svg>';
    var dl = function(s){ var d = new Date(s + "T00:00:00Z"); return d.toLocaleDateString("en", { month: "short", year: "numeric", timeZone: "UTC" }); };
    /* the date axis: over five months and more, a tick at each quarter (each half-year past three
       years), placed where that month begins; shorter spans keep start, middle and end */
    var days = (Date.parse(pts[n - 1].d) - Date.parse(pts[0].d)) / 864e5, gx;
    if(days >= 150){
      var every = days > 1100 ? 6 : 3, ticks = [], seen = {};
      pts.forEach(function(p, i){ var m = +p.d.slice(5, 7), key = p.d.slice(0, 7); if(i && (m - 1) % every === 0 && !seen[key]){ seen[key] = 1; ticks.push(i); } });
      /* never two labels closer than a sixth of the width: they would run into each other (2026-11-03) */
      var kept = [], lastF = -99; ticks.forEach(function(i){ var f = i / (n - 1) * 100; if(f - lastF >= 22){ kept.push(i); lastF = f; } }); ticks = kept;
      gx = '<div class="sv-gx sv-gxt">' + ticks.map(function(i){ var f = i / (n - 1) * 100, an = f < 8 ? ' class=gxl' : f > 92 ? ' class=gxr' : '';
        var sh = dl(pts[i].d).replace(/ (\d\d)(\d\d)$/, " $2");   /* phones: "Oct 24" */
        return '<span' + an + ' style="left:' + f.toFixed(2) + '%"><b class=gxf>' + dl(pts[i].d) + '</b><b class=gxs>' + sh + '</b></span>'; }).join("") + '</div>';
    } else {
      /* (operator, 2026-11-03: the dates overflowed and sat where their dates are not) each month's first reading, labelled
         with its own date at its own place on the line; a label near an edge is anchored inside */
      var mt = [], sm = {};
      var lf = -99; pts.forEach(function(p, i){ var key = p.d.slice(0, 7), f = i / (n - 1) * 100; if(i && !sm[key]){ sm[key] = 1; if(f - lf >= 22){ mt.push(i); lf = f; } } });
      var dm = function(s){ return new Date(s + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" }); };
      gx = '<div class="sv-gx sv-gxt">' + mt.map(function(i){ var f = i / (n - 1) * 100, an = f < 8 ? ' class=gxl' : f > 92 ? ' class=gxr' : '';
        return '<span' + an + ' style="left:' + f.toFixed(2) + '%">' + dm(pts[i].d) + '</span>'; }).join("") + '</div>';
    }
    /* the latest reading of each line, marked at the right end with its value */
    var ends = lines.map(function(l){ var v = pts[n - 1][l.k], y = (1 - (v - lo) / (hi - lo)) * 100;
      return '<i class="' + l.cls + '" style="top:' + y.toFixed(2) + '%"></i><em class="' + l.cls + '" style="top:' + y.toFixed(2) + '%">' + (fmtV || fmtY)(v) + '</em>'; }).join("");
    return '<div class=sv-lc data-ch="' + key + '">' + svg +
      lv.map(function(f, j){ return '<span class=sv-ly style="bottom:' + (f * 100).toFixed(2) + '%">' + fmtY(tk[j]) + '</span>'; }).join("") +
      '<span class=sv-lcend>' + ends + '</span><i class=sv-lcur></i><span class=sv-lcdots></span><span class=sv-lctip></span></div>' + gx;
  }
  function lcHover(ev){
    var box = ev.target.closest ? ev.target.closest(".sv-lc[data-ch]") : null;
    Array.prototype.forEach.call(document.querySelectorAll(".sv-lc.on"), function(x){ if(x !== box) x.classList.remove("on"); });
    if(!box) return;
    var c = CH[box.dataset.ch]; if(!c) return;
    var r = box.getBoundingClientRect(), n = c.pts.length, i = Math.max(0, Math.min(n - 1, Math.round((ev.clientX - r.left) / r.width * (n - 1))));
    var p = c.pts[i], x = i / (n - 1) * 100, dd = new Date(p.d + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    box.classList.add("on");
    box.querySelector(".sv-lcur").style.left = x + "%";
    box.querySelector(".sv-lcdots").innerHTML = c.lines.map(function(l){
      return '<i class="' + l.cls + '" style="left:' + x + '%;top:' + ((1 - (p[l.k] - c.lo) / (c.hi - c.lo)) * 100).toFixed(2) + '%"></i>'; }).join("");
    var t = box.querySelector(".sv-lctip");
    t.innerHTML = '<b>' + dd + '</b>' + c.lines.map(function(l){ return '<span><i class="' + l.cls + '"></i>' + (l.name ? l.name + " " : "") + '<em>' + c.fmt(p[l.k]) + '</em></span>'; }).join("");
    t.style.left = x + "%"; t.classList.toggle("flip", x > 60);
  }
  /* a bar chart's scale, the line charts' own: labelled levels at a third, two thirds and the
     top, each with its gridline across the bars */
  function bscale(mx, f, whole){
    /* whole counts step in whole numbers, each level at its true height (a max of 1 is one level
       at the top, never a '1' two thirds of the way up) */
    var lv = [];
    if(whole){ var step = Math.max(1, Math.ceil(mx / 3)); for(var v = step; v <= mx + 1e-9; v += step) lv.push(v); if(lv[lv.length - 1] < mx) lv.push(mx); }
    else lv = [mx / 3, mx * 2 / 3, mx];
    return lv.map(function(v){ return '<span class=sv-bl2 style="bottom:' + (v / mx * 100).toFixed(2) + '%"><b>' + f(v) + '</b></span>'; }).join("");
  }
  /* a bar's reading, at once (the native title waits a second): the bar's data-t, above it */
  function barHover(ev){
    var b = ev.target.closest ? ev.target.closest(".sv-bars i[data-t],.sv-pace i[data-t]") : null;
    Array.prototype.forEach.call(document.querySelectorAll(".sv-btip.on"), function(x){ if(!b || x.parentNode !== b.parentNode) x.classList.remove("on"); });
    if(!b) return;
    var box = b.parentNode, t = box.querySelector(".sv-btip");
    if(!t){ t = document.createElement("span"); t.className = "sv-btip"; box.appendChild(t); }
    t.textContent = b.dataset.t; t.classList.add("on");
    var x = (b.offsetLeft + b.offsetWidth / 2) / box.clientWidth * 100;
    t.style.left = x + "%"; t.classList.toggle("flip", x > 70); t.classList.toggle("rt", x < 12);
  }

  function drawEco(){
    var E0 = DD().econ, hist = E0 && E0.hist || [], pr = DD().prices || {};
    /* the price cards, as Uptime's: the price, its day, the market it makes */
    var usd = function(v){ return v == null ? NA : "$" + (v >= 1 ? v.toFixed(2) : v >= .01 ? v.toFixed(4) : v.toPrecision(3)); };
    /* market cap from the chain's own supply: CoinGecko's PHOTON circulating figure is far
       below what the chain holds (1.8M against 77M on 2026-09-26) */
    var last = hist.length ? hist[hist.length - 1] : null;
    /* the price rides in the title row: the figure in the token's colour, its day in green or red,
       the market cap quiet beside it; then what the token is for (sv-trole) */
    var tp = function(k, p, col){ p = p || {}; var d = p.change_24h, sup = last ? last[k] / 1e6 : null, cap = p.usd != null && sup ? p.usd * sup : null;
      /* price and market cap only, one size, two colours (operator, 2026-11-03: no 24h change) */
      return '<span class="sv-tp sv-tp2"><b style="color:' + col + '">' + usd(p.usd) + '</b>' +
        (cap ? '<b class=sv-mcap>market cap $' + (cap >= 1e9 ? (cap / 1e9).toFixed(2) + "B" : (cap / 1e6).toFixed(1) + "M") + '</b>' : '') + '</span>'; };
    if(!hist.length){ put("sv-ecoa", '<div class=sv-ph><h3>ATONE supply and stake</h3></div><div class=sv-upwait>Reading the chain…</div>'); put("sv-ecop", '<div class=sv-ph><h3>PHOTON supply</h3></div><div class=sv-upwait>Reading the chain…</div>'); return; }
    /* each supply's bottom line is its change over the last 30 days, exactly: the value on the day 30 days before the
       latest reading, interpolated by date between the two readings around it (the history is daily since 2026-09-26
       with a few missed days, weekly before; operator, 2026-10-11: "real recent 30 days", not the nearest reading) */
    var now = hist[hist.length - 1], cutMs = new Date(now.d).getTime() - 30 * 86400000, cut = new Date(cutMs).toISOString().slice(0, 10), lo = null, hi = null;
    for(var i = hist.length - 1; i >= 0; i--){ if(hist[i].d <= cut){ lo = hist[i]; hi = hist[i + 1] || null; break; } }
    var at = function(k){
      if(!lo || !lo[k]) return null;
      if(lo.d === cut || !hi || !hi[k]) return lo[k];
      var t0 = new Date(lo.d).getTime(), t1 = new Date(hi.d).getTime(), f = t1 > t0 ? (cutMs - t0) / (t1 - t0) : 0;
      return lo[k] + (hi[k] - lo[k]) * Math.max(0, Math.min(1, f));
    };
    var ch = function(k){ var v = at(k); return v ? ((now[k] / v - 1) * 100) : null; };
    var sg = function(v){ return v == null ? "" : (v >= 0 ? "+" : "\u2212") + Math.abs(v).toFixed(1) + "% in 30 days"; };
    var M = function(v){ return v <= 0 ? "0" : (v / 1e12).toFixed(0) + "M"; };
    put("sv-ecoa", '<div class=sv-ph><h3>ATONE</h3><span class=sv-gkey><i class=sup></i>supply<i class=bon></i>bonded</span>' + tp("atone", pr.atone, "var(--sv-amber)") + '<span class=sv-trole style="--c:var(--sv-amber)">Staking and Governance token</span><div class=sv-rt>' +
      st("Uncapped supply", big(now.atone), sg(ch("atone")), "var(--sv-amber)") +
      st("Bonded", (now.bonded / now.atone * 100).toFixed(1) + "%", big(now.bonded) + " staked", "var(--sv-amber)") +
      st("Community pool", big(now.pool), "ATONE", "var(--sv-green)") + '</div></div>' +
      chart("ecoa", hist, [{ k: "atone", cls: "sup", name: "Supply" }, { k: "bonded", cls: "bon", area: true, name: "Bonded" }], M, function(v){ return big(v); }));
    put("sv-ecop", '<div class=sv-ph><h3>PHOTON</h3><span class=sv-tmax>1 billion max</span><span class=sv-gkey><i class=pho></i>supply</span>' + tp("photon", pr.photon, "var(--sv-pho)") + '<span class=sv-trole style="--c:var(--sv-pho)">Fee Token</span><div class=sv-rt>' +
      st("Capped supply", big(now.photon), sg(ch("photon")), "var(--sv-pho)") +
      st("Mint rate", E0.conv ? E0.conv.toFixed(2) : "-", "PHOTON per ATONE burned", "var(--sv-pho)") +
      st("Community pool", big(now.pool_ph), "PHOTON", "var(--sv-green)") + '</div></div>' +
      chart("ecop", hist, [{ k: "photon", cls: "pho", area: true, name: "Supply" }], M, function(v){ return big(v); }));
  }

  /* ════ Governors: AtomOne's x/gov governors (atomone/gov/v1) - a delegator may follow one, whose
     vote then counts for their stake unless they vote themselves. Read from the chain every 5 min:
     the list, each one's delegators, its voting power (val-shares turned into ATONE by each
     validator's tokens per share), and the governor the connected wallet follows ════ */
  var GV = { at: 0, busy: false, list: null, err: null, mine: {}, bonded: 0 };
  function gapi(p){ return fetch((window.__API || "https://atomone-api.gatadao.com") + p, { cache: "no-store" }).then(function(r){ return r.json(); }); }
  /* a read whose "nothing there" the REST API answers with an error status (a wallet that follows no governor, a
     proposal it has not voted on) asks the node's ABCI query instead, through this site: that answers 200 every time,
     with the chain's own code and words in the body, so an ordinary "none" is never a failed request in the browser.
     The request and the answer are protobuf: pbStr/pbNum write a field, pbRead lists an answer's fields by number */
  function pbVar(n){ var o = []; while(n > 127){ o.push(n % 128 + 128); n = Math.floor(n / 128); } o.push(n); return o; }
  function pbStr(f, s){ var u = Array.from(new TextEncoder().encode(s)); return [f * 8 + 2].concat(pbVar(u.length), u); }
  function pbNum(f, n){ return [f * 8].concat(pbVar(n)); }
  function pbRead(b){
    var o = {}, i = 0, vr = function(){ var x = 0, m = 1, c; do { c = b[i++]; x += (c & 127) * m; m *= 128; } while(c & 128 && i < b.length); return x; };
    while(i < b.length){ var t = vr(), f = Math.floor(t / 8), w = t % 8, v;
      if(w === 0) v = vr(); else if(w === 2){ var n = vr(); v = b.subarray(i, i + n); i += n; } else if(w === 1){ i += 8; continue; } else if(w === 5){ i += 4; continue; } else break;
      (o[f] = o[f] || []).push(v); }
    return o;
  }
  function pbText(b){ return b ? new TextDecoder().decode(b) : ""; }
  function abciQ(path, bytes){
    var hex = bytes.map(function(x){ return (x < 16 ? "0" : "") + x.toString(16); }).join("");
    return fetch('rpc/abci_query?path="' + path + '"&data=0x' + hex, { cache: "no-store" })
      .then(function(r){ if(!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function(j){ var q = j && j.result && j.result.response; if(!q) throw new Error("no answer");
        var raw = atob(q.value || ""), v = new Uint8Array(raw.length); for(var i = 0; i < raw.length; i++) v[i] = raw.charCodeAt(i);
        return { code: +q.code || 0, log: String(q.log || ""), value: v }; });
  }
  function loadGovs(){
    if(GV.busy || (GV.list && Date.now() - GV.at < 300000)) return;
    GV.busy = true;
    gapi("/atomone/gov/v1/params/voting").then(function(x){ var q = x.params || {};
      GV.rules = { minSelf: +q.min_governor_self_delegation || null, period: parseInt(q.governor_status_change_period, 10) || null }; }).catch(function(){});
    Promise.all([gapi("/atomone/gov/v1/governors?pagination.limit=500"), gapi("/cosmos/staking/v1beta1/validators?pagination.limit=500")])
      .then(function(x){
        var per = {}, bonded = 0, bnd = {};
        (x[1].validators || []).forEach(function(v){ var sh = parseFloat(v.delegator_shares); per[v.operator_address] = sh > 0 ? parseFloat(v.tokens) / sh : 1;
          if(v.status === "BOND_STATUS_BONDED"){ bonded += parseFloat(v.tokens); bnd[v.operator_address] = 1; } });
        GV.bonded = bonded; GV.bset = bnd;
        var gs = (x[0].governors || []).map(function(g){ var d = g.description || {};
          return { addr: g.governor_address, m: (d.moniker || "").trim() || g.governor_address.slice(0, 14), web: d.website || "", det: d.details || "",
                   ident: d.identity || "", sec: d.security_contact || "",
                   active: g.status === "GOVERNOR_STATUS_ACTIVE", since: Date.parse(g.last_status_change_time) || null, vp: null, n: null }; });
        return Promise.all(gs.map(function(g){
          return Promise.all([gapi("/atomone/gov/v1/vshares/" + g.addr + "?pagination.limit=500").catch(function(){ return {}; }),
                              gapi("/atomone/gov/v1/governors/" + g.addr + "/delegations?pagination.limit=1&pagination.count_total=true").catch(function(){ return {}; })])
            .then(function(y){ var vp = 0; (y[0].val_shares || []).forEach(function(s){ if(!bnd[s.validator_address]) return;   /* the chain tallies bonded validators only (audit 2026-10-13) */
                vp += parseFloat(s.shares) * (per[s.validator_address] || 1); });
              g.vp = vp; g.n = y[1].pagination ? +y[1].pagination.total : null; return g; }); }));
      })
      .then(function(gs){ gs.sort(function(a, b){ return (b.active - a.active) || (b.vp - a.vp); }); GV.list = gs; GV.at = Date.now(); GV.err = null; })
      .catch(function(e){ GV.err = String(e && e.message || e); })
      .then(function(){ GV.busy = false; var sc = screen(); if(sc === "govs") render(); if(sc === "props") drawProps(); });
  }
  function myGov(){
    var a = window.__ADDR; if(!a) return undefined;
    var c = GV.mine[a];
    if(c === undefined){ GV.mine[a] = null;
      /* QueryGovernanceDelegationRequest{delegator_address(1)} -> {governor_address(1)}; none is the chain's NotFound */
      abciQ("/atomone.gov.v1.Query/GovernanceDelegation", pbStr(1, a))
        .then(function(q){ GV.mine[a] = q.code ? "" : pbText((pbRead(q.value)[1] || [])[0]); }).catch(function(){ GV.mine[a] = ""; })
        .then(function(){ if(screen() === "govs") render(); }); }
    return GV.mine[a];
  }
  /* a governor's website the way the validator card reads one: a full http(s) address, or a bare domain ("gatahub.zone")
     taken as https; anything else ("website") is not a link */
  function gweb(u){ u = String(u || "").trim(); if(!u) return "";
    if(!/^https?:\/\//i.test(u) && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(\/[^\s"'<>]*)?$/i.test(u)) u = "https://" + u;
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : ""; }
  /* a governor's picture: its Keybase tile when the build published one, else its letter */
  /* a published Keybase tile for this identity: listed by the build for governors, or already known as a validator's */
  function govAv(ident){
    if(!ident) return false;
    if(((window.__D || {}).gav || []).indexOf(ident) >= 0) return true;
    var VD = window.__VDBY || {}; for(var k in VD) if(VD[k] && VD[k].id === ident && VD[k].av) return true;
    return false;
  }
  function govLogo(g){
    if(govAv(g.ident)) return '<img src="assets/val/' + esc(g.ident) + '.jpg" alt="" loading=lazy>';
    return '<span class=lg style="background:hsl(' + (g.m.charCodeAt(0) * 37 % 360) + ',42%,30%)">' + esc(g.m.charAt(0).toUpperCase()) + '</span>';
  }
  /* the Governors tab as the redelegation list (operator, 2026-10-12): one flat table, column heads apart, no status
     or address (both in the card a row opens), voting power as its figure and share; inactive governors close the
     list in a band that opens, as inactive validators do */
  /* a governor's turnout (operator, 2026-10-12: "11/15"): the proposals it voted on, of those whose vote ended after it
     became active; an open proposal counts once it has voted. A record read only from the node's transactions
     counts only proposals inside the node's history */
  function govVotes(g){
    var P = GP.list; if(!P) return null;
    var h = votesOf(govAcctOf(g.addr), 1); if(!h || !h.map) return null;
    var since = g.since ? new Date(g.since).getTime() : 0;
    /* decided since it became active, and its vote KNOWN either way: voted, or confirmed not voted; an open proposal
       counts once it has voted. Unknown ones are left out of both sides, so the count never understates */
    var el = P.filter(function(p){
      if(!p.vs || !p.ve || new Date(p.ve).getTime() <= since) return false;
      if(p.st === "PROPOSAL_STATUS_VOTING_PERIOD") return false;      /* the label says "decided" (audit 2026-10-13) */
      if(h.map[p.id]) return true;
      return noVoteSure(h, p); });
    return [el.filter(function(p){ return !!h.map[p.id]; }).length, el.length];
  }

  function gfig(u){ var a = u / 1e6, sh = a >= 1e6 ? (a / 1e6).toFixed(2) + "M" : a >= 1e3 ? (a / 1e3).toFixed(1) + "k" : a.toFixed(1);
    return '<span class=gf-l>' + fmt(u) + '</span><span class=gf-s>' + sh + '</span>'; }
  function govTable(list, mine){
    loadProps();
    var by = function(a, b){ return (b.vp || 0) - (a.vp || 0); };
    var act = list.filter(function(g){ return g.active; }).sort(by), ina = list.filter(function(g){ return !g.active; }).sort(by);
    var row = function(g){ var sh = GV.bonded ? (g.vp || 0) / GV.bonded * 100 : null;
      return '<tr class="gvt-r' + (g.active ? '' : ' off') + (g.addr === mine ? ' me' : '') + '" data-gv="' + esc(g.addr) + '" tabindex=0 title="Open ' + esc(g.m) + '">' +
        /* the wallet's own governor reads You; the one it follows reads Yours (operator, 2026-10-12), a pill set apart */
        '<td><div class=gvt-n><span class=gvt-lg>' + govLogo(g) + '</span><b>' + esc(g.m) + '</b>' +
          (window.__ADDR && g.addr === govAddrOf(window.__ADDR) ? '<i class="gvt-tag you">You</i>' : g.addr === mine ? '<i class=gvt-tag>Yours</i>' : '') + '</div></td>' +
        '<td class=gvt-vp><b>' + (g.vp != null ? gfig(g.vp) : NA) + '</b>' + (sh != null ? '<s>' + sh.toFixed(2) + '%</s>' : '') + '</td>' +
        (function(){ var o = govOwn(g), min = (GV.rules || {}).minSelf || 0;
          return '<td class="gvt-o' + (o >= 0 && min && o < min ? ' low' : '') + '"' + (o >= 0 && min ? ' title="' + (o / min).toFixed(1) + '\u00d7 the ' + whole(min) + ' ATONE minimum"' : '') + '>' +
            (o === null ? '<i class=gvt-wait>\u2026</i>' : o < 0 ? NA : gfig(o)) + '</td>'; })() +
        '<td class=gvt-d>' + (g.n != null ? g.n : NA) + '</td>' +
        (function(){ var c = govVotes(g); return '<td class=gvt-v' + (!c ? '' : c[1] ? ' title="Voted on ' + c[0] + ' of the ' + c[1] + ' proposals decided since it became active"' :
          ' title="No proposal has been decided since it became active' + (votesOf(govAcctOf(g.addr), 1).part ? ' within the record we can read' : '') + '"') + '>' +
          (!c ? '<i class=gvt-wait>…</i>' : c[1] ? '<b>' + c[0] + '</b><s>/' + c[1] + '</s>' : '-') + '</td>'; })() +
        '<td class=gvt-s>' + (g.since ? window.__dayFull(g.since) : NA) + '</td></tr>'; };
    var h = '<div class=gvt-w><table class=gvt><thead><tr><th>Governor</th><th class=gvt-vp>Voting power</th><th class=gvt-o>Self</th><th class=gvt-d>Delegators</th><th class=gvt-v>Votes</th><th class=gvt-s>Since</th></tr></thead><tbody>' +
      act.map(row).join("");
    /* the band always stands, with its 0 when empty, as the redelegation list's inactive validators do */
    if(ina.length){
      h += '<tr class="ij-t gvt-band' + (GV.inopen ? ' open' : '') + '"><td colspan=6><button type=button class=ij-b data-act=gvinact aria-expanded=' + !!GV.inopen + '>' +
        '<span>Inactive governors</span><i>' + ina.length + '</i><em>their votes count for no one</em><u aria-hidden=true></u></button></td></tr>';
      if(GV.inopen) h += ina.map(row).join("");
    } else h += '<tr class="ij-t ij-0 gvt-band"><td colspan=6><button type=button class=ij-b disabled aria-disabled=true><span>Inactive governors</span><i>0</i><em>none right now</em></button></td></tr>';
    return h + '</tbody></table></div>';
  }
  function govRows(list, mine){
    var tot = 0; list.forEach(function(g){ tot += g.vp || 0; });
    var tab = screen() === "govs";
    var head = !tab ? '' : '<div class="sv-vr gvh" aria-hidden=true><span></span><span>Governor</span><span>Status</span>' +
      '<span>Voting power</span><span>Delegators</span><span>Since</span></div>';
    return '<div class="sv-vlist sv-glist' + (tab ? ' gvtab' : '') + '">' + head + list.map(function(g){
      var sh = GV.bonded ? (g.vp || 0) / GV.bonded * 100 : null;
      return '<div class="sv-vr click' + (g.addr === mine ? ' me' : '') + '" data-gv="' + esc(g.addr) + '" tabindex=0 title="Open this governor" style="--c:' + (g.active ? 'var(--sv-teal)' : 'var(--wbd2)') + '">' +
        '<span class=sv-lgo><span class="lg" style="background:hsl(' + (g.m.charCodeAt(0) * 37 % 360) + ',42%,30%)">' + esc(g.m.charAt(0).toUpperCase()) + '</span></span>' +
        '<span class=sd-vn><b>' + esc(g.m) + (g.addr === mine ? '<i class=sd-al>yours</i>' : '') + '</b><s>' + esc(g.addr.slice(0, 16) + "\u2026" + g.addr.slice(-6)) + '</s></span>' +
        '<span class=sv-gst><em class=' + (g.active ? "on" : "off") + '>' + (g.active ? "active" : "inactive") + '</em></span>' +
        '<span class=sv-gn2><b>' + (g.vp != null ? fmt(g.vp) : NA) + '</b><s>ATONE' + (sh != null ? ', ' + sh.toFixed(2) + '% of bonded' : '') + '</s></span>' +
        '<span class=sv-gn2><b>' + (g.n != null ? g.n : NA) + '</b><s>delegator' + (g.n === 1 ? '' : 's') + '</s></span>' +
        '<span class=sv-gn2><b>' + (g.since ? window.__dayFull(g.since) : NA) + '</b><s>' + (g.active ? 'active since' : 'inactive since') + '</s></span>' +
        /* the Governors tab is read-only (operator, 2026-10-12); the dashboard's Govern keeps the button slot */
        (tab ? '' : '<span class=sv-gact>' + (govBtn(g, mine) || '<span></span>') + '</span>') + '</div>'; }).join("") + '</div>';
  }
  /* following a governor is one signature: Follow (Switch when another one is followed) on an active
     governor, Stop on the one followed; nothing without a wallet, while the reading is pending, or
     outside the Dashboard */
  /* the Governance section only reads: following is done from the Dashboard's Governance tab */
  function govBtn(g, mine){
    /* the Governors table has no button column (operator, 2026-10-12): following is done from a governor's card */
    if(screen() !== "govs") return '';
    if(!window.__ADDR || !window.__WALLET || mine === null || mine === undefined) return '';
    if(g.addr === govAddrOf(window.__ADDR)) return '<button class=sv-gbtn type=button data-act=greg title="Change what the chain shows about your governor">Edit</button>';
    /* an ACTIVE governor cannot follow another - the chain refuses the delegation - so its wallet gets no
       Follow or Switch anywhere (its stake already votes through its own governor) */
    var meg = myGovRec(); if(meg && meg.active) return '';
    if(g.addr === mine) return '<button class="sv-gbtn stop" type=button data-act=gstop title="Unfollow this governor: your stake votes only when you vote">Unfollow</button>';
    if(!g.active) return '';
    return '<button class=sv-gbtn type=button data-act=gfollow data-g="' + esc(g.addr) + '" title="' + (mine ? 'Follow this governor instead' : 'Let this governor vote for your stake when you do not vote') + '">' + (mine ? 'Switch' : 'Follow') + '</button>';
  }
  function govSend(t, msg, done){
    if(!window.__TX || !window.__WALLET || !window.__ADDR || t.classList.contains("busy")) return;
    var a = window.__ADDR, n = window.__notify ? window.__notify() : null;
    t.classList.add("busy"); t.disabled = true;
    (window.__TX.sendDirect || window.__TX.send)(window.__WALLET, [msg], "", function(){})
      .then(function(){ if(n) n.ok(); if(done) done();
        /* the next block carries it: read the following and the counts again then */
        setTimeout(function(){ delete GV.mine[a]; GV.at = 0; render(); }, 7000); })
      .catch(function(e){ if(n) n.fail(e && e.message || String(e)); })
      .then(function(){ t.classList.remove("busy"); t.disabled = false; });
  }
  /* ── becoming a governor. A governor is the wallet's own key under the "atonegov" prefix; the chain wants
     10,000 ATONE staked on ACTIVE validators (its min_governor_self_delegation) and caps each field in bytes.
     Registering makes the wallet follow itself. Signed in the wallet, broadcast through our node. Released to production
     2026-10-13 (operator: "i want every feature live"), after a testnet proof: the form's MsgCreateGovernor decoded
     right and was refused only for stake, and Create and Edit amino signatures passed the chain's own verifier ── */
  var B32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  function b32poly(v){ var G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3], c = 1;
    v.forEach(function(x){ var b = c >>> 25; c = ((c & 0x1ffffff) << 5) ^ x; for(var i = 0; i < 5; i++) if((b >>> i) & 1) c ^= G[i]; }); return c; }
  function govAddrOf(a){
    var p = a ? a.lastIndexOf("1") : -1, d = [], i; if(p < 1) return null;
    for(i = p + 1; i < a.length; i++){ var k = B32.indexOf(a.charAt(i)); if(k < 0) return null; d.push(k); }
    d = d.slice(0, -6);
    var h = "atonegov", x = [], out = h + "1";
    for(i = 0; i < h.length; i++) x.push(h.charCodeAt(i) >> 5); x.push(0); for(i = 0; i < h.length; i++) x.push(h.charCodeAt(i) & 31);
    var c = b32poly(x.concat(d, [0, 0, 0, 0, 0, 0])) ^ 1;
    d.forEach(function(v){ out += B32.charAt(v); }); for(i = 0; i < 6; i++) out += B32.charAt((c >>> (5 * (5 - i))) & 31);
    return out;
  }
  function govAcctOf(a){
    var p = a ? a.lastIndexOf("1") : -1, d = [], i; if(p < 1) return null;
    for(i = p + 1; i < a.length; i++){ var k = B32.indexOf(a.charAt(i)); if(k < 0) return null; d.push(k); }
    d = d.slice(0, -6);
    var h = "atone", x = [], out = h + "1";
    for(i = 0; i < h.length; i++) x.push(h.charCodeAt(i) >> 5); x.push(0); for(i = 0; i < h.length; i++) x.push(h.charCodeAt(i) & 31);
    var c = b32poly(x.concat(d, [0, 0, 0, 0, 0, 0])) ^ 1;
    d.forEach(function(v){ out += B32.charAt(v); }); for(i = 0; i < 6; i++) out += B32.charAt((c >>> (5 * (5 - i))) & 31);
    return out;
  }
  window.__govAddrOf = govAddrOf;
  function myGovRec(){ var ga = govAddrOf(window.__ADDR); return ga && GV.list ? GV.list.filter(function(x){ return x.addr === ga; })[0] || null : null; }
  /* the stake the chain counts for a governor: delegations to validators in the active set */
  function bondedStake(){ var pos = window.__POS, t = 0; if(!pos) return null; pos.rows.forEach(function(r){ if(!r.inactive) t += r.x; }); return t; }
  /* [field, label, byte limit, placeholder, required, long] */
  var GR_F = [["moniker", "Name", 70, "shown in every list", true], ["identity", "Keybase ID", 3000, "optional, 16-character ID"],
              ["website", "Website", 140, "optional, https://"], ["security_contact", "Security contact", 140, "optional, an e-mail address"],
              ["details", "About", 280, "optional, what you stand for and how you vote", false, true]];
  function grVals(){ var o = {}; GR_F.forEach(function(f){ var el = E("gr-" + f[0]); o[f[0]] = el ? el.value.trim() : ""; }); return o; }
  function grCheck(){
    var go = E("grgo"); if(!go) return;
    var v = grVals(), me = myGovRec(), ok = !!v.moniker, enc = new TextEncoder();
    GR_F.forEach(function(f){ var n = enc.encode(v[f[0]]).length, c = E("grc-" + f[0]), el = E("gr-" + f[0]);
      if(c) c.textContent = n ? n + " / " + f[2] : ""; if(el) el.classList.toggle("bad", n > f[2]); if(n > f[2]) ok = false; });
    if(me){
      if(v.moniker === me.m && v.identity === me.ident && v.website === me.web && v.security_contact === me.sec && v.details === me.det) ok = false;
    } else {
      var need = GV.rules && GV.rules.minSelf, have = bondedStake(), enough = !!(need && have != null && have >= need), nd = E("grneed");
      if(nd) nd.innerHTML = '<div title="ATONE staked from your own wallet"><em>Needs</em><b>' + (need ? whole(need) : "-") + '</b></div>' +
        '<div class=' + (enough ? 'ok' : 'no') + ' title="ATONE you have staked on active validators"><em>You have</em><b>' + (have != null ? fmt(have) : "-") + '</b></div>';
      if(!enough) ok = false;
    }
    go.disabled = !ok;
  }
  function govForm(){
    if(!window.__ADDR || !window.__WALLET || !GV.list) return;
    var P = window.__POP, pop = E("grpop"), me = myGovRec(), R = GV.rules || {};
    if(!pop){ pop = document.createElement("div"); pop.className = "pop"; pop.id = "grpop"; document.body.appendChild(pop);
      pop.addEventListener("click", onClick); pop.addEventListener("input", grCheck); }
    var val = function(k){ return me ? ({ moniker: me.m, identity: me.ident, website: me.web, security_contact: me.sec, details: me.det })[k] || "" : ""; };
    pop.innerHTML = '<div class="card txcard grcard" role=dialog aria-modal=true aria-labelledby=grttl>' +
      /* the stake check rides in the header, as two small pills (operator, 2026-10-12: the boxes were too big) */
      '<header class="wk-txh gr-h"><div><b id=grttl>' + (me ? 'Edit your governor' : 'Become a governor') + '</b><span>' + esc(window.__TX ? window.__TX.CHAIN : "") + '</span></div>' +
        (me ? '' : '<div class=gr-need id=grneed></div>') + '</header>' +
      (function(){ var ga = govAddrOf(window.__ADDR) || ""; return '<div class=gr-who><em>Governor address</em><b title="' + esc(ga) + '">' + esc(ga.slice(0, 16) + "\u2026" + ga.slice(-8)) + '</b></div>'; })() +
      '<div class=gr-f>' + GR_F.map(function(f){
        return '<label class=gr-l for=gr-' + f[0] + '><span class=gr-k>' + f[1] + (f[4] ? '<i>required</i>' : '') + '<small id=grc-' + f[0] + '></small></span>' +
          (f[5] ? '<textarea class=gr-in id=gr-' + f[0] + ' rows=3 spellcheck=true placeholder="' + esc(f[3]) + '">' + esc(val(f[0])) + '</textarea>'
                : '<input class=gr-in id=gr-' + f[0] + ' type=text autocomplete=off spellcheck=false placeholder="' + esc(f[3]) + '" value="' + esc(val(f[0])) + '">') + '</label>'; }).join("") + '</div>' +
      '<p class=gr-note>' + (me ? 'The new details show once the next block carries them.'
        /* the one place the governor rules are spelled out (operator, 2026-10-12: merged, register card only) */
        : 'Your own stake follows you from the moment you register, and as a governor you cannot follow another one. Keep at least ' + (R.minSelf ? whole(R.minSelf) : "10,000") +
          ' ATONE staked from your own wallet: if your stake falls under that, the chain sets you inactive, and ' + (R.period ? Math.round(R.period / 86400) : 28) +
          ' days must pass before your status can change again. While inactive, your vote counts for no one who follows you.') +
        '</p>' +
      '<div class=txbtns><button class="wk-btn wk-go" id=grgo type=button data-act=grsend disabled>' + (me ? 'Save' : 'Register') + '</button></div></div>';
    if(P) P.open(pop);
    grCheck();
    var first = E("gr-moniker"); if(first) setTimeout(function(){ window.__kbFocus(first); }, 60);
  }
  function grClose(){ var p = E("grpop"); if(p && window.__POP) window.__POP.close(p); }
  /* a governor's card, as a validator's: who it is, what it holds, and the chain's rules for governors */
  /* the governor card (operator, 2026-10-12): what the rows do not show - its own stake against the minimum, the stake
     that follows it, when its status can next change, how it voted lately - with its address, copyable, by its name */
  function govOwn(g){
    var a = govAcctOf(g.addr); GV.own = GV.own || {};
    if(GV.own[a] === undefined){ GV.own[a] = null;
      gapi("/cosmos/staking/v1beta1/delegations/" + a + "?pagination.limit=200").then(function(d){ var t = 0, B = GV.bset;
        (d.delegation_responses || []).forEach(function(x){ if(B && !B[(x.delegation || {}).validator_address]) return;   /* the chain's minimum counts bonded stake only (audit 2026-10-13) */
          t += +((x.balance || {}).amount || 0); }); GV.own[a] = t; })
        .catch(function(){ GV.own[a] = -1; }).then(function(){ if(screen() === "govs") render(); }); }
    return GV.own[a];
  }
  function gvRefresh(){ var pop = E("gvpop"); if(pop && pop.classList.contains("on") && pop.dataset.gv){ var g = (GV.list || []).filter(function(x){ return x.addr === pop.dataset.gv; })[0]; if(g) pop.innerHTML = gvHtml(g); } }
  function gvHtml(g){
    var R = GV.rules || {}, mine = myGov(), own = govOwn(g), min = R.minSelf || 0;
    var st = function(k, v, sub, cls){ return '<div class="vstat' + (cls ? ' ' + cls : '') + '"><span class=vk>' + k + '</span><span class=vv>' + v + '</span>' + (sub ? '<i class=vsubn>' + sub + '</i>' : '') + '</div>'; };
    var gw = gweb(g.web), web = gw ? '<a class=vweb href="' + esc(gw) + '" target=_blank rel="noopener noreferrer">' + esc(gw.replace(/^https?:\/\//, "").replace(/\/+$/, "")) + '</a>' : '<span class="vweb none">no website</span>';
    /* own stake against the chain's minimum: how far it is from being set inactive */
    var ownV = own === null ? "\u2026" : own < 0 ? NA : fmt(own) + " ATONE";
    var ownS = own === null || own < 0 || !min ? "" : own >= min ? (own / min).toFixed(1).replace(/\.0$/, "") + "\u00d7 the " + whole(min) + " minimum" : "under the " + whole(min) + " minimum";
    var foll = own === null || own < 0 || g.vp == null ? "\u2026" : fmt(Math.max(0, g.vp - own)) + " ATONE";
    /* when its status may change next: the chain holds any change for the status-change period */
    var nx = g.since && R.period ? new Date(g.since).getTime() + R.period * 1000 : 0, now = Date.now();
    var nxV = !nx ? NA : nx <= now ? "Now" : window.__dayFull(nx), nxS = !nx ? "" : nx <= now ? "its " + Math.round(R.period / 86400) + " days have passed" : Math.round(R.period / 86400) + " days after its last change";
    /* how it voted on the latest proposals since it became active */
    var h = votesOf(govAcctOf(g.addr), 1), P = GP.list || [], since = g.since ? new Date(g.since).getTime() : 0;
    var from = h && h.part && (window.__D || {}).hist_from ? new Date(window.__D.hist_from).getTime() : 0;
    var rec = P.filter(function(p){ return p.vs && p.ve && new Date(p.ve).getTime() > since && (!from || new Date(p.vs).getTime() >= from); }).slice(0, 6);
    var VW = { yes: ["y", "Yes"], no: ["n", "No"], abstain: ["a", "Abstain"] };
    var votes = !h || !h.map ? '<span class=gvc-wait>Reading its votes\u2026</span>' : !rec.length ? '<span class=gvc-wait>No proposal since it became active' + (h.part ? ' within the record we can read' : '') + '</span>' :
      rec.map(function(p){ var v = h.map[p.id], w = v ? VW[v] : null;
        var sure = !w && noVoteSure(h, p);
        return '<span class="gvc-v ' + (w ? w[0] : sure ? 'none' : 'na') + '" title="#' + p.id + ' ' + esc(p.title) + '"><em>#' + p.id + '</em>' +
          (w ? w[1] : !sure ? "N/A" : p.st === "PROPOSAL_STATUS_VOTING_PERIOD" ? "Not yet" : "No vote") + '</span>'; }).join("");
    var tag = window.__ADDR && g.addr === govAddrOf(window.__ADDR) ? '<span class="badge up">YOU</span>' : g.addr === mine ? '<span class="badge up">YOU FOLLOW</span>' : '';
    return '<div class="card vcard gvcard" role=dialog aria-modal=true aria-label="Governor ' + esc(g.m) + '">' +
      '<div class="vhead vwrap">' + (govAv(g.ident) ? '<img class=vlogo src="assets/val/' + esc(g.ident) + '.jpg" alt="">' :
        '<span class=vmono style="display:flex;background:hsl(' + (g.m.charCodeAt(0) * 37 % 360) + ',42%,30%)">' + esc(g.m.charAt(0).toUpperCase()) + '</span>') +
        '<div class=vcol><div class=vname><span class=vnm>' + esc(g.m) + '</span>' +
          /* the address opens its account on Scan (operator, 2026-10-12); Scan reads the account form (atone1) */
          '<a class=gvc-addr href="https://explorer.gatahub.zone/' + (TN() ? "atomone-testnet-1" : "atomone-1") + '/accounts/' + esc(govAcctOf(g.addr)) +
            '" target=_blank rel="noopener noreferrer" title="' + esc(g.addr) + ' on Scan">' + esc(g.addr.slice(0, 12) + "\u2026" + g.addr.slice(-6)) +
          '<svg viewBox="0 0 24 24" aria-hidden=true><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg></a></div>' +
        '<div class=vsub>' + web + '</div></div></div>' +
      '<div class=vbadges><span class="badge ' + (g.active ? 'ok' : 'dn') + '">' + (g.active ? 'ACTIVE' : 'INACTIVE') + '</span>' + tag +
        (window.__BOT && !TN() ? '<button type=button class=gvc-al data-act=gvalert data-a="' + esc(g.addr) + '" title="Telegram alerts for this governor">' +
          '<svg viewBox="0 0 24 24" aria-hidden=true><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>Alerts</button>' : '') + '</div>' +
      (g.det ? '<p class=gv-det>' + esc(g.det) + '</p>' : '') +
      (govBtn(g, mine) ? '<div class=gv-go>' + govBtn(g, mine) + '</div>' : '') +
    '</div>';
  }
  /* a governor's alerts (operator, 2026-10-12: "like the validator popup"): the reader ticks what to hear, the Telegram
     link carries the governor (all 38 characters after atonegov1, checksum included) and the letters */
  var GA_OPTS = [["v", "It votes", "each vote it casts, and on which proposal"],
                 ["m", "It has not voted, a day before the end", "so you can still vote yourself"],
                 ["s", "Its status changes", "active or inactive"]];
  function gaBuild(){
    var pop = E("galpop"), btn = E("galbtn"); if(!pop || !btn) return;
    var f = [].slice.call(pop.querySelectorAll(".aopt input")).filter(function(b){ return b.checked; }).map(function(b){ return b.dataset.f; }).join("");
    btn.classList.toggle("off", !f);
    if(f) btn.href = "https://t.me/" + window.__BOT + "?start=g_" + pop.dataset.gv.slice(9) + "_" + f; else btn.removeAttribute("href");
  }
  function govAlerts(addr){
    var g = (GV.list || []).filter(function(x){ return x.addr === addr; })[0]; if(!g || !window.__BOT || !/^atonegov1[02-9ac-hj-np-z]{38}$/.test(g.addr)) return;
    var P = window.__POP, pop = E("galpop");
    if(!pop){ pop = document.createElement("div"); pop.className = "pop"; pop.id = "galpop"; document.body.appendChild(pop);
      pop.addEventListener("change", gaBuild); }
    pop.dataset.gv = g.addr;
    pop.innerHTML = '<div class="card vcard acard" role=dialog aria-modal=true aria-label="Alerts for governor ' + esc(g.m) + '">' +
      '<div class="vhead vwrap">' + (govAv(g.ident) ? '<img class=vlogo src="assets/val/' + esc(g.ident) + '.jpg" alt="">' :
        '<span class=vmono style="display:flex;background:hsl(' + (g.m.charCodeAt(0) * 37 % 360) + ',42%,30%)">' + esc(g.m.charAt(0).toUpperCase()) + '</span>') +
        '<div class=vcol><div class=vname><span class=vnm>' + esc(g.m) + '</span></div><div class=vsub>governor alerts in Telegram</div></div></div>' +
      '<div class=alist>' + GA_OPTS.map(function(o){ return '<label class=aopt><input type=checkbox data-f=' + o[0] + ' checked><span>' + o[1] + '<i>' + o[2] + '</i></span></label>'; }).join("") + '</div>' +
      '<a class=tgbtn id=galbtn target=_blank rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden=true><path fill="currentColor" d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.8.8 l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.3-5 9.1-8.2c.4-.35-.1-.55-.6-.2L6.2 13.1 1.4 11.6c-1-.3-1-1 .2-1.5l19-7.3c.85-.3 1.6.2 1.3 1.5z"/></svg>Continue in Telegram</a>' +
      '<div class=vnote>Subscribe again to change your choices.<br>/list shows everything you watch.<br>/stop &lt;name&gt; stops one governor.</div></div>';
    gaBuild(); if(P) P.open(pop);
  }
  window.__govAlerts = govAlerts;
  function govCard(addr){
    var g = (GV.list || []).filter(function(x){ return x.addr === addr; })[0]; if(!g) return;
    var P = window.__POP, pop = E("gvpop");
    if(!pop){ pop = document.createElement("div"); pop.className = "pop"; pop.id = "gvpop"; document.body.appendChild(pop);
      pop.addEventListener("click", onClick); }
    loadProps(); pop.dataset.gv = addr; pop.innerHTML = gvHtml(g);
    if(P) P.open(pop);
  }
  function govEmpty(t){ return '<div class=sv-upwait>' + t + '</div>'; }
  function drawGovs(){
    /* one section (operator, 2026-10-12): the figures in its header bar as on Proposals, then every governor with its
       Follow / Stop button; what was under Your governor lives here now - who you follow and, on dev, becoming one */
    loadGovs();
    var L = GV.list, act = L ? L.filter(function(g){ return g.active; }) : [], vp = 0, n = 0;
    (L || []).forEach(function(g){ vp += g.vp || 0; n += g.n || 0; });
    var mine = myGov(), me = window.__ADDR ? myGovRec() : null, g = L && mine ? L.filter(function(x){ return x.addr === mine; })[0] : null;
    /* the bar holds figures only (operator, 2026-10-15: "no need for details, only summarized numbers ... detail already
       in constitution"): a label over each number, no short lines; Become a governor has a row of its own under them */
    var st = function(k, v, tip){ return '<span class=gp-k' + (tip ? ' title="' + esc(tip) + '"' : '') + '><em>' + k + '</em><b>' + v + '</b></span>'; };
    var your = !window.__ADDR ? "-" : (mine === null || mine === undefined) ? "\u2026" : me ? esc(me.m) : mine ? esc(g ? g.m : mine.slice(0, 12) + "\u2026") : "None";
    var regOn = L && window.__ADDR && window.__WALLET;
    var reg = '<div class=gv-regrow><button class="gv-reg" type=button data-act=greg' + (regOn ? '' : ' disabled title="Connect a wallet to register"') + '>' +
      (me ? 'Edit your governor' : 'Become a governor') + '<svg viewBox="0 0 24 24" aria-hidden=true><path d="M4 12h15M13 6l6 6-6 6"/></svg></button></div>';
    var h = '<div class="sv-ph gp-ph gv-ph">' +
      st("Governors", L ? String(L.length) : "-", L ? act.length + " active" : "") +
      st("Following", L && GV.bonded ? (vp / GV.bonded * 100).toFixed(1) + "%" : "-", L ? n + " wallets, " + fmt(vp) + " ATONE" : "") +
      st("Yours", your, mine && g && !g.active ? "inactive, its votes do not count" : "") + reg + '</div>';
    put("sv-govlist", h + (GV.err && !L ? govEmpty("Could not read the governors") : !L ? govEmpty("Reading the governors\u2026")
      : !L.length ? '<div class=gv-none><p class=gv-say>No governors on AtomOne yet. A governor votes for every staker who follows it; a staker who votes still counts.</p></div>' : govTable(L, mine)));
  }

  /* ════ Proposals: every AtomOne proposal, read from the chain every 5 min (the one being voted on
     gets its running tally); the tallying rules and the core DAOs' parameters come with them ════ */
  var GP = { at: 0, busy: false, list: null, err: null, tp: null, dao: null, open: {}, votes: {}, vknown: {}, sel: 0, hist: {} };
  function loadProps(){
    if(GP.busy || (GP.list && Date.now() - GP.at < 300000)) return;
    GP.busy = true;
    Promise.all([gapi("/atomone/gov/v1/proposals?pagination.limit=500&pagination.reverse=true"),
                 gapi("/atomone/gov/v1/params/tallying").catch(function(){ return {}; }),
                 gapi("/atomone/coredaos/v1/params").catch(function(){ return {}; })])
      .then(function(x){
        var L = (x[0].proposals || []).map(function(p){
          return { id: +p.id, title: p.title || ("Proposal " + p.id), st: p.status, tally: p.final_tally_result || {}, submit: p.submit_time,
                   vs: p.voting_start_time, ve: p.voting_end_time, de: p.deposit_end_time, sum: p.summary || "", by: p.proposer || "",
                   msgs: (p.messages || []).map(function(m){ return m["@type"] || ""; }),
                   dep: (p.total_deposit || []).filter(function(c){ return c.denom === "uatone"; }).reduce(function(a, c){ return a + +c.amount; }, 0),
                   endorsed: !!p.endorsed, ext: +(p.times_voting_period_extended || 0) }; });
        L.sort(function(a, b){ return b.id - a.id; });
        var live = L.filter(function(p){ return p.st === "PROPOSAL_STATUS_VOTING_PERIOD"; });
        return Promise.all(live.map(function(p){ return gapi("/atomone/gov/v1/proposals/" + p.id + "/tally").then(function(t){ if(t.tally) p.tally = t.tally; }).catch(function(){}); }))
          .then(function(){ GP.list = L; GP.tp = x[1].tally_params || x[1].params || null; GP.dao = x[2].params || null; GP.err = null; GP.at = Date.now();
            /* open-proposal votes expire with this 5-minute cycle: a vote cast from another tab, or the governor's,
               shows without a reload (audit 2026-10-13: the caches never aged) */
            live.forEach(function(p){ for(var k in GP.votes) if(k.slice(k.indexOf(":") + 1) === String(p.id)){ delete GP.votes[k]; delete GP.vknown[k]; } }); });
      })
      .catch(function(e){ GP.err = (e && e.message) || "error"; })
      .then(function(){ GP.busy = false; var sc = screen(); if(sc === "props" || sc === "daos") render(); });
  }
  var PST = { PROPOSAL_STATUS_VOTING_PERIOD: ["voting", "v"], PROPOSAL_STATUS_PASSED: ["passed", "p"], PROPOSAL_STATUS_REJECTED: ["rejected", "r"],
              PROPOSAL_STATUS_FAILED: ["failed", "f"], PROPOSAL_STATUS_DEPOSIT_PERIOD: ["deposit", "d"] };
  /* what a proposal does, in words: the kind of its first message */
  var PKIND = { MsgSoftwareUpgrade: "Software upgrade", MsgCancelUpgrade: "Upgrade cancelled", MsgUpdateParams: "Parameter change",
                MsgCommunityPoolSpend: "Community pool spend", MsgRecoverClient: "IBC client recovery", MsgIBCSoftwareUpgrade: "IBC upgrade",
                MsgExecLegacyContent: "Legacy proposal", MsgUpdateClient: "IBC client update", MsgAnnotateProposal: "Annotation", MsgEndorseProposal: "Endorsement" };
  function pkind(p){
    if(!p.msgs.length) return "Text";
    var t = String(p.msgs[0]).split(".").pop(), k = PKIND[t] || t.replace(/^Msg/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
    return k + (p.msgs.length > 1 ? " and " + (p.msgs.length - 1) + " more" : "");
  }
  /* a Governance figure, as the Dashboard's strip shows one: its label with a colour key, the figure in an
     engraved well, a line under it */
  function gstat(k, v, sub, rc){ return '<div class=gv-ro style="--rc:' + (rc || 'var(--sv-teal)') + '"><em>' + k + '</em><div class=sd-well><b>' + v + '</b></div>' + (sub ? '<small>' + sub + '</small>' : '<small>&nbsp;</small>') + '</div>'; }
  function ptally(t){ var y = +(t.yes_count || 0), n = +(t.no_count || 0), a = +(t.abstain_count || 0), s = y + n + a; return { y: y, n: n, a: a, s: s }; }
  function pday(t){ return t && window.__dayFull ? window.__dayFull(new Date(t).getTime()) : "-"; }
  /* ── voting (operator, 2026-10-11): an open proposal's details carry the wallet's vote - Yes, Abstain or No - signed in
     the wallet as MsgVote, broadcast through our node at the chain's own gas price. The vote read from the chain is cached
     per wallet and proposal until the wallet votes again. A wallet that follows a governor is told the governor votes for
     it unless it votes itself (the chain gives the wallet's own vote precedence) ── */
  var VOPT = { VOTE_OPTION_YES: "yes", VOTE_OPTION_ABSTAIN: "abstain", VOTE_OPTION_NO: "no" }, VNUM = { yes: 1, abstain: 2, no: 3 }, VONUM = { 1: "yes", 2: "abstain", 3: "no" };
  function myVote(pid){ return window.__ADDR ? acctVote(window.__ADDR, pid) : ""; }
  function acctVote(a, pid){
    if(!a) return "";
    var k = a + ":" + pid, c = GP.votes[k];
    if(c === undefined){ GP.votes[k] = null;
      /* "not voted" is CONFIRMED only by the chain's own answer for a missing vote ("voter ... not found for proposal");
         any other failure leaves it unknown (operator, 2026-10-12: "only when really confirmed").
         QueryVoteRequest{proposal_id(1), voter(2)} -> {vote(1): Vote{options(4): [{option(1), weight(2)}]}} */
      abciQ("/atomone.gov.v1.Query/Vote", pbNum(1, +pid).concat(pbStr(2, a)))
        .then(function(q){ var v = !q.code && (pbRead(q.value)[1] || [])[0], o = v && (pbRead(v)[4] || [])[0];
          if(o){ GP.votes[k] = VONUM[(pbRead(o)[1] || [0])[0]] || ""; GP.vknown[k] = true; }
          else { GP.votes[k] = ""; GP.vknown[k] = /not found for proposal/.test(q.log); } })
        .catch(function(){ GP.votes[k] = ""; GP.vknown[k] = false; })
        .then(function(){ if(screen() === "props") drawProps(); }); }
    return c;
  }
  /* ── the address's PAST votes: the chain deletes votes once a proposal is tallied, so history is read from the
     address's own transactions (by message.sender, as Activity reads them), once per session and cached. Up to 300
     transactions are scanned; beyond that the record is marked partial and shown as far as it goes ── */
  function votesOf(a, pages){
    if(!a) return null;
    var c = GP.hist[a]; if(c) return c;
    GP.hist[a] = { map: null, part: false };
    var map = {}, seen = 0, baked = false, recentFull = false;
    /* the whole record first: every vote since genesis, baked per voter from our own history (the public node holds
       only since 2026-08-21, before every past proposal); the node's recent transactions then add anything newer */
    var BK = { y: "yes", n: "no", a: "abstain" };
    /* the bake's own coverage window, read once: "Not voted" is only claimed inside it (audit 2026-10-13) */
    /* the bake is mainnet's (testnet has none to read: asking would only be a failed request per wallet) */
    if(GP.vmeta === undefined){ GP.vmeta = null;
      if(!TN()) fetch("votes/_meta.json", { cache: "no-store" }).then(function(r){ return r.ok ? r.json() : null; })
        .then(function(m){ GP.vmeta = m || null; }).catch(function(){}); }
    var base = (TN() ? Promise.resolve(null) : fetch("votes/" + a.charAt(6) + ".json", { cache: "no-store" }).then(function(r){ return r.ok ? r.json() : null; }))
      .then(function(d){ if(!d) return; baked = true; var m = d[a] || {}; Object.keys(m).forEach(function(k){ map[+k] = BK[m[k]] || (m[k] ? "voted" : null); }); })   /* an option the bake did not recognise is still A VOTE, never "not voted" (audit 2026-10-13) */
      .catch(function(){});
    /* the node's recent votes FOR this account (2026-10-12): searched by the vote event's own voter, which is the
       account whose vote counts - a vote cast for it through authz (MsgExec by a grantee) names the granter there,
       so it is found too; a re-vote is newest first, so the first seen per proposal wins */
    var ONUM = { 1: "yes", 2: "abstain", 3: "no" }, got = {};
    var page = function(k){
      return actSearch("proposal_vote.voter='" + a + "'", k, 100).then(function(d){
        if(!d || d.message) throw 0;
        (d.tx_responses || []).forEach(function(r){
          if(+r.code) return;
          (r.events || []).forEach(function(e){
            if(e.type !== "proposal_vote") return;
            var at = {}; (e.attributes || []).forEach(function(q){ at[q.key] = q.value; });
            if(at.voter !== a || !at.proposal_id || got[at.proposal_id]) return;
            var o = null; try { var j = JSON.parse(at.option); o = ONUM[(j[0] || {}).option] || null; } catch(x){ o = VOPT[at.option] || null; }
            got[at.proposal_id] = 1; map[+at.proposal_id] = o;
          });
        });
        seen += (d.tx_responses || []).length;
        var total = +d.total || 0;
        if(seen < total && k < (pages || 3)) return page(k + 1);
        recentFull = seen >= total;
      });
    };
    /* complete when the baked record was read: the node's search only tops it up, so its depth claims nothing */
    base.then(function(){ return page(1).catch(function(){}); })
      .then(function(){ GP.hist[a] = { map: map, part: !baked, baked: baked, recentFull: recentFull }; var sc = screen(); if(sc === "props") drawProps(); else if(sc === "govs"){ render(); gvRefresh(); } });
    return GP.hist[a];
  }
  /* CAN a missing vote on p be stated for this record? Only when every vote that could exist was read: the baked
     record (all history) topped up to the end by the node's search - or, for a proposal that ended over an hour ago,
     the baked record alone; without it, the node's search read to its end AND the proposal inside the node's history.
     Anything else is unknown, shown N/A, never "no vote" (operator, 2026-10-12) */
  function noVoteSure(h, p){
    if(!h || !h.map || !p.vs) return false;
    var end = p.ve ? new Date(p.ve).getTime() : 0, from = (window.__D || {}).hist_from ? new Date(window.__D.hist_from).getTime() : 0;
    /* when the bake states its coverage, a closed proposal must have ENDED inside it (with the same hour of
       settling room): a shard from an index that had not reached that far proves nothing (audit 2026-10-13) */
    var cov = function(){ var m = GP.vmeta; if(!m || !m.hi_time) return true; return m.lo <= 1 && end && end < m.hi_time * 1000 - 36e5; };
    if(h.baked) return h.recentFull || (p.st !== "PROPOSAL_STATUS_VOTING_PERIOD" && end && end < Date.now() - 36e5 && cov());
    return h.recentFull && !!from && new Date(p.vs).getTime() >= from;
  }
  /* an account's missing vote, confirmed: on an open proposal by the chain's own answer, else by its full record */
  function acctNoVoteSure(a, p){
    if(!a) return false;
    if(p.st === "PROPOSAL_STATUS_VOTING_PERIOD"){ acctVote(a, p.id); if(GP.vknown[a + ":" + p.id] && !GP.votes[a + ":" + p.id]) return true; }
    return noVoteSure(GP.hist[a], p);
  }
  function meNoVoteSure(p){ return acctNoVoteSure(window.__ADDR, p); }
  /* the row's mark: filled = this wallet voted, outlined = its governor did (and so voted for it); colour = the vote */
  function vmark(p){
    /* the row's vote in full (operator, 2026-10-12): filled = this wallet voted, outlined = its governor voted for it,
       dashed = confirmed neither voted, N/A = cannot be confirmed; nothing before a proposal reaches its vote */
    var A = window.__ADDR; if(!A || !p.vs || p.st === "PROPOSAL_STATUS_DEPOSIT_PERIOD") return '';
    var W = { yes: "Yes", no: "No", abstain: "Abstain" };
    var mh = GP.hist[A], mv = mh && mh.map ? mh.map[p.id] : null;
    if(p.st === "PROPOSAL_STATUS_VOTING_PERIOD"){ var lv = myVote(p.id); if(lv) mv = lv; }
    if(mv) return '<i class="gp-vm me ' + mv + '" title="You voted ' + mv + '">' + W[mv] + '</i>';
    var mine = myGov(), ga = mine ? govAcctOf(mine) : null, gh = ga ? GP.hist[ga] : null, gv = gh && gh.map ? gh.map[p.id] : null;
    if(ga && p.st === "PROPOSAL_STATUS_VOTING_PERIOD"){ var go = acctVote(ga, p.id); if(go) gv = go; }
    if(gv) return '<i class="gp-vm gov ' + gv + '" title="Your governor voted ' + gv + ' for your stake">' + W[gv] + '</i>';
    if(!mh || !mh.map) return '';                      /* still reading */
    if(meNoVoteSure(p) && (!ga || acctNoVoteSure(ga, p)))
      return '<i class="gp-vm none" title="' + (p.st === "PROPOSAL_STATUS_VOTING_PERIOD" ? "You have not voted yet" : "You did not vote") + '">Not voted</i>';
    return '<i class="gp-vm na" title="Your vote on this proposal is outside the record we can read">N/A</i>';
  }

  /* your side of one proposal: your vote and your governor's, read or reading */
  function pside(p){
    var A = window.__ADDR; if(!A) return '';
    var open = p.st === "PROPOSAL_STATUS_VOTING_PERIOD";
    var mh = votesOf(A), mv = (open ? myVote(p.id) : null) || (mh && mh.map ? mh.map[p.id] : null);
    var mine = myGov(), ga = mine ? govAcctOf(mine) : null, gh = ga ? votesOf(ga) : null;
    if((mh && !mh.map) || (gh && !gh.map) || mine === null) return '<div class=gp-you><small>Reading your votes…</small></div>';
    var g = mine && GV.list ? GV.list.filter(function(x){ return x.addr === mine; })[0] : null;
    if(mine && !GV.list) loadGovs();
    var gv = (open && ga ? acctVote(ga, p.id) : null) || (gh && gh.map ? gh.map[p.id] : null);
    var cap = function(v){ return v.charAt(0).toUpperCase() + v.slice(1); };
    /* each chip coloured by the vote (operator, 2026-10-13): Yes, No, Abstain, Not voted (only when confirmed), N/A; the
       governor chip is a button that opens the governor's card */
    var chip = function(cls, who, v, sure, gvAddr){ var st = v || (sure ? "none" : "na");
      return (gvAddr ? '<button type=button class="gp-sv ' + cls + ' ' + st + '" data-gv="' + esc(gvAddr) + '" title="Open this governor">' : '<span class="gp-sv ' + cls + ' ' + st + '">') +
        '<em>' + who + '</em><b>' + (v ? cap(v) : sure ? "Not voted" : "N/A") + '</b>' + (gvAddr ? '</button>' : '</span>'); };
    var h = chip("me", "You", mv, !mv && meNoVoteSure(p));
    /* a governor follows itself: its own vote is the one chip (operator, 2026-11-03) */
    if(mine && mine !== govAddrOf(window.__ADDR)) h += chip("gov", esc(g ? g.m : mine.slice(0, 12) + "\u2026"), gv, !gv && acctNoVoteSure(ga, p), mine);
    return '<div class=gp-you>' + h + '</div>';
  }
  function voteBox(p){
    if(!window.__ADDR || !window.__WALLET || !window.__TX) return '<div class=gp-vote><span class=gp-vn>Connect a wallet to vote on this proposal.</span></div>';
    /* the chain refuses a vote from a wallet with under 1 ATONE staked ("insufficient stake for voting", 2026-10-11) */
    var pos = window.__POS, staked = pos ? pos.total : null;
    if(staked !== null && staked < 1e6) return '<div class=gp-vote><span class=gp-vn>Stake at least 1 ATONE to vote on proposals.</span></div>';
    var v = myVote(p.id), g = myGov();
    if(v === null) return '<div class=gp-vote><span class=gp-vn>Reading your vote…</span></div>';
    var btn = function(o, t){ return '<button class="sv-gbtn vote' + (v === o ? ' on' : '') + '" type=button data-act=vote data-pid="' + p.id + '" data-opt="' + VNUM[o] + '"' +
      (v === o ? ' aria-pressed=true' : '') + '>' + t + '</button>'; };
    var selfGov = g && (g.addr || g) === govAddrOf(window.__ADDR);
    var note = v ? 'You voted ' + v + '. You can change it until voting ends.' : g && !selfGov ? 'Your governor votes for your stake unless you vote yourself.' : '';
    return '<div class=gp-vote><span class=gp-vb>' + btn("yes", "Yes") + btn("abstain", "Abstain") + btn("no", "No") + '</span>' + (note ? '<span class=gp-vn>' + note + '</span>' : '') + '</div>';
  }
  function voteSend(t, pid, opt){
    if(!window.__TX || !window.__WALLET || !window.__ADDR || t.classList.contains("busy")) return;
    var a = window.__ADDR, n = window.__notify ? window.__notify() : null, row = t.closest(".gp-vote");
    if(row) row.querySelectorAll("button").forEach(function(b){ b.disabled = true; }); t.classList.add("busy");
    (window.__TX.sendDirect || window.__TX.send)(window.__WALLET, [{ type: "atomone/v1/MsgVote", value: { proposal_id: String(pid), voter: a, option: opt } }], "", function(){})
      .then(function(){ if(n) n.ok(); delete GP.votes[a + ":" + pid];
        var hm = GP.hist[a]; if(hm && hm.map) hm.map[+pid] = { 1: "yes", 2: "abstain", 3: "no" }[+opt];
        GP.at = 0; drawProps();
        /* the next block carries it: the tally is read again then */
        setTimeout(function(){ GP.at = 0; drawProps(); }, 7000); })
      .catch(function(e){ if(n) n.fail(e && e.message || String(e)); })
      .then(function(){ t.classList.remove("busy"); if(row) row.querySelectorAll("button").forEach(function(b){ b.disabled = false; }); });
  }
  function drawProps(){
    loadProps();
    var L = GP.list, tp = GP.tp || {};
    var n = function(st){ return L ? L.filter(function(p){ return p.st === st; }).length : 0; }, live = L ? L.filter(function(p){ return p.st === "PROPOSAL_STATUS_VOTING_PERIOD"; }) : [];
    /* the three figures sit in the section's own header bar (operator, 2026-10-11: the page title already says Proposals,
       and the cards above took the room the list needs); the short line shows, the full one is the title */
    /* figures only (operator, 2026-10-15): how many, how many passed, how many fell, how many are open; the passing
       rules are the Constitution's, on its own tab */
    var st = function(k, v){ return '<span class=gp-k><em>' + k + '</em><b>' + v + '</b></span>'; };
    var h = '<div class="sv-ph gp-ph">' +
      st("Proposals", L ? String(L.length) : "-") +
      st("Passed", L ? String(n("PROPOSAL_STATUS_PASSED")) : "-") +
      st("Rejected", L ? String(n("PROPOSAL_STATUS_REJECTED") + n("PROPOSAL_STATUS_FAILED")) : "-") +
      st("Voting now", L ? String(live.length) : "-") + '</div>';
    if(GP.err && !L){ put("sv-proplist", h + govEmpty("Could not read the proposals")); return; }
    if(!L){ put("sv-proplist", h + govEmpty("Reading the proposals…")); return; }
    if(!L.length){ put("sv-proplist", h + govEmpty("No proposals yet")); return; }
    if(window.__ADDR){ votesOf(window.__ADDR); var gmm = myGov(); if(gmm) votesOf(govAcctOf(gmm)); }
    /* a wide screen splits the panel (operator, 2026-10-12 redesign): a slim index on the left - one line a proposal,
       your vote's mark on it, the tally a sliver on the row's floor - and the chosen proposal whole on the right, its
       vote always on screen. Phones keep the tap-to-open rows */
    if(gpWide()){
      var sel = GP.sel && L.some(function(p){ return p.id === GP.sel; }) ? GP.sel
        : (live.length ? live[live.length - 1].id : L[0].id);
      GP.sel = sel;
      var rows = L.map(function(p){
        var s = PST[p.st] || ["unknown", "d"], t = ptally(p.tally), pc = function(v){ return t.s ? (v / t.s * 100) : 0; };
        return '<div class="gpx-r' + (p.id === sel ? ' sel' : '') + '" data-gp="' + p.id + '" tabindex=0 role=button aria-pressed=' + (p.id === sel) + ' title="' + esc(p.title) + ', ' + esc(pwhen(p)) + '">' +
          '<span class=gp-id>#' + p.id + '</span>' +
          '<span class="gp-st ' + s[1] + '">' + s[0] + '</span>' + vmark(p) +
          (t.s ? '<span class=gpx-sl><i class=y style="width:' + pc(t.y).toFixed(1) + '%"></i><i class=n style="width:' + pc(t.n).toFixed(1) + '%"></i><i class=a style="width:' + pc(t.a).toFixed(1) + '%"></i></span>' : '') +
          '</div>'; }).join("");
      var P0 = L.filter(function(p){ return p.id === sel; })[0];
      var keep = E("gpxlist"), top = keep ? keep.scrollTop : 0;
      put("sv-proplist", h + '<div class=gpx-split><div class=gpx-list id=gpxlist>' + rows + '</div><div class=gpx-det>' + pdet(P0) + '</div></div>');
      var nw = E("gpxlist"); if(nw && top) nw.scrollTop = top;
      return;
    }
    put("sv-proplist", h + '<div class=gp-list>' + L.map(function(p){
      var s = PST[p.st] || ["unknown", "d"], t = ptally(p.tally), pc = function(v){ return t.s ? (v / t.s * 100) : 0; }, open = !!GP.open[p.id];
      var when = pwhen(p);
      var row = '<div class="gp-r' + (open ? ' open' : '') + '" data-gp="' + p.id + '" tabindex=0 role=button aria-expanded=' + open + '>' +
        '<span class=gp-id>#' + p.id + '</span>' +
        '<span class=gp-t><b>' + vmark(p) + esc(p.title) + '</b><s>' + esc(pkind(p)) + ', ' + when + (p.endorsed ? ', endorsed by the Steering DAO' : '') + (p.ext ? ', voting extended ' + p.ext + '×' : '') + (open ? ', tap to close' : '') + '</s></span>' +
        '<span class="gp-st ' + s[1] + '">' + s[0] + '</span>' +
        '<span class=gp-v>' + (t.s ? '<span class=gp-bar><i class=y style="width:' + pc(t.y).toFixed(2) + '%"></i><i class=n style="width:' + pc(t.n).toFixed(2) + '%"></i><i class=a style="width:' + pc(t.a).toFixed(2) + '%"></i></span>' +
          '<em>Yes ' + pc(t.y).toFixed(1) + '%</em><small>No ' + pc(t.n).toFixed(1) + '%, abstain ' + pc(t.a).toFixed(1) + '%</small>' : '<small>no votes' + (p.st === "PROPOSAL_STATUS_DEPOSIT_PERIOD" ? ' yet' : '') + '</small>') + '</span></div>';
      if(open) row += '<div class=gp-d>' + pfacts(p, t) + '</div>';
      return row; }).join("") + '</div>');
  }
  /* one proposal's substance - the fact tiles, your side, the text, and the vote while it is open - used by the
     phone's inline view and by the wide screen's detail pane alike */
  function pfacts(p, t, wide){
    var sm = p.sum.length > 2400 ? p.sum.slice(0, 2400) + "…" : p.sum;
    /* the facts as a row of tiles (operator, 2026-10-12: "beautify"): label, figure, and for the voting window its length */
    var vy = p.vs && p.ve && new Date(p.vs).getUTCFullYear() === new Date(p.ve).getUTCFullYear();
    var vdays = p.vs && p.ve ? Math.round((new Date(p.ve) - new Date(p.vs)) / 864e5) : 0;
    var tile = function(cls, k, v, sub){ return '<span class="gp-fi ' + cls + '"><em>' + k + '</em><b>' + v + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>'; };
    return '<div class=gp-f>' +
      tile("gpf-by", "Proposer", p.by ? '<i class=gp-mono title="' + esc(p.by) + '">' + esc(p.by.slice(0, 10) + "…" + p.by.slice(-6)) + '</i>' : "-") +
      tile("gpf-dep", "Deposit", p.dep ? fmt(p.dep) + ' ATONE' : '-') +
      tile("gpf-sub", "Submitted", pday(p.submit)) +
      tile("gpf-vote", "Voting", p.vs ? (vy ? pday(p.vs).replace(/ \d{4}$/, "") : pday(p.vs)) + ' to ' + pday(p.ve) : 'Not started', vdays ? vdays + ' days' : '') +
      (t.s ? tile("gpf-cast", "Votes cast", Math.round(t.s / 1e6).toLocaleString("en-US") + ' ATONE') : '') + '</div>' +
      (wide ? '' : pside(p)) +
      (sm ? '<div class="gp-sum md"><div>' + mdLite(sm, p.st === "PROPOSAL_STATUS_DEPOSIT_PERIOD") + '</div></div>' : '') + (p.st === "PROPOSAL_STATUS_VOTING_PERIOD" ? voteBox(p) : '');
  }
  /* an OPEN proposal's turnout against today's bonded stake, beside the quorum it must reach (audit 2026-10-13:
     a proposal can fail on quorum and the page never said how far it was); closed ones get none, since the bonded
     stake of their day is not known here */
  function pturn(p, t){
    var S = window.__S ? window.__S() : 0, q = GP.tp ? parseFloat(GP.tp.quorum) : 0;
    if(p.st !== "PROPOSAL_STATUS_VOTING_PERIOD" || !t.s || !(S > 0)) return '';
    return '<span class=t title="all votes over bonded stake; the proposal needs the quorum to count at all">Turnout <b>' +
      (t.s / S * 100).toFixed(1) + '%</b>' + (q ? ' of ' + (q * 100).toFixed(1) + '% needed' : '') + '</span>';
  }
  /* the proposal text, minimally rendered (audit 2026-10-13: raw Markdown read as "# AtomOne v4" and
     "[here](https://...)"): escaped FIRST, then only what this builds - headings, bullet lists, re-flowed
     paragraphs, **bold**, `code`, and [text](https://...) links whose address passed the scheme check */
  /* a link's words are the proposer's own, and may read as our address while it opens another site: the site it really
     opens stands after them, unless they already begin with it; bdi keeps either from reversing the other. A proposal
     still collecting its deposit cost next to nothing to submit: no link of it is live (audit 2026-12-22) */
  function mdLite(t, dead){
    var inl = function(x){
      x = x.replace(/\[([^\]]{1,120})\]\((https?:\/\/[^\s)<>"']{1,300})\)/g, function(all, a, u){
        var h = ""; try{ h = new URL(u.replace(/&amp;/g, "&")).hostname; }catch(e){}
        if(!h) return all;
        var w = a.replace(/^https?:\/\//i, "").toLowerCase(), own = w.indexOf(h) === 0 && /^(\/|$)/.test(w.slice(h.length));
        return (dead ? '<bdi>' + a + '</bdi>' : '<a href="' + u + '" target=_blank rel="noopener noreferrer"><bdi>' + a + '</bdi></a>') + (own ? '' : ' (<bdi>' + esc(h) + '</bdi>)'); });
      x = x.replace(/\*\*([^*]{1,200})\*\*/g, "<b>$1</b>");
      x = x.replace(/`([^`]{1,200})`/g, "<code>$1</code>");
      return x;
    };
    return String(t).split(/\n{2,}/).map(function(b){
      b = b.replace(/\s+$/, ""); if(!b.trim()) return "";
      var m = /^(#{1,4})\s+(.+)$/.exec(b.trim());
      if(m && b.indexOf("\n") < 0) return '<span class="gp-mdh h' + m[1].length + '">' + inl(esc(m[2])) + '</span>';
      var ls = b.split("\n");
      if(ls.length > 1 && ls.every(function(l){ return /^\s*[-*]\s+/.test(l) || !l.trim(); }))
        return '<ul class=gp-mdl>' + ls.filter(function(l){ return l.trim(); }).map(function(l){
          return '<li>' + inl(esc(l.replace(/^\s*[-*]\s+/, ""))) + '</li>'; }).join("") + '</ul>';
      /* a hard-wrapped paragraph re-flows: single line ends become spaces */
      return '<p>' + inl(esc(ls.map(function(l){ return l.trim(); }).join(" "))) + '</p>';
    }).join("");
  }
  function pwhen(p){ return p.st === "PROPOSAL_STATUS_VOTING_PERIOD" ? "ends " + pday(p.ve) : p.st === "PROPOSAL_STATUS_DEPOSIT_PERIOD" ? "deposit until " + pday(p.de) : "ended " + pday(p.ve); }
  /* the wide screen's detail pane: the chosen proposal, whole */
  function pdet(p){
    var s = PST[p.st] || ["unknown", "d"], t = ptally(p.tally), pc = function(v){ return t.s ? (v / t.s * 100) : 0; };
    /* the header carries your side where the status tag was: the index row already says passed or rejected */
    var side = window.__ADDR ? pside(p).replace(/^<div class=gp-you>/, '<div class="gp-you gpx-you">') : '<span class="gp-st ' + s[1] + '">' + s[0] + '</span>';
    return '<div class=gpx-dh><span class=gp-id>#' + p.id + '</span><b>' + esc(p.title) + '</b>' + side + '</div>' +
      '<div class=gpx-ds>' + esc(pkind(p)) + ', ' + pwhen(p) + (p.endorsed ? ', endorsed by the Steering DAO' : '') + (p.ext ? ', voting extended ' + p.ext + '\u00d7' : '') + '</div>' +
      '<div class="gp-v gpx-v">' + (t.s ? '<span class=gp-bar><i class=y style="width:' + pc(t.y).toFixed(2) + '%"></i><i class=n style="width:' + pc(t.n).toFixed(2) + '%"></i><i class=a style="width:' + pc(t.a).toFixed(2) + '%"></i></span>' +
        '<span class=gpx-lg><span class=y><i></i>Yes <b>' + pc(t.y).toFixed(1) + '%</b></span><span class=n><i></i>No <b>' + pc(t.n).toFixed(1) + '%</b></span>' +
        '<span class=a><i></i>Abstain <b>' + pc(t.a).toFixed(1) + '%</b></span>' + pturn(p, t) + '</span>' : '<small>no votes' + (p.st === "PROPOSAL_STATUS_DEPOSIT_PERIOD" ? ' yet' : '') + '</small>') + '</div>' +
      pfacts(p, t, true);
  }
  var GPW = window.matchMedia ? matchMedia("(min-width:1100px)") : null;
  function gpWide(){ return !!(GPW && GPW.matches); }
  if(GPW && GPW.addEventListener) GPW.addEventListener("change", function(){ if(screen() === "props") drawProps(); });
  /* ════ Core DAOs: the Steering and Oversight DAOs the constitution provides for - who holds them
     on chain (x/coredaos params), what each may do, and what has been endorsed so far ════ */
  function drawDaos(){
    loadProps();
    var d = GP.dao, L = GP.list;
    var C = ["var(--sv-teal)", "var(--sv-amber)", "var(--sv-green)"], ci = 0, c = function(k, v, sub){ return gstat(k, v, sub, C[ci++ % 3]); };
    var who = function(a){ return !d ? "-" : a ? esc(a.slice(0, 10) + "…" + a.slice(-6)) : "None"; };
    var ext = d ? +(d.voting_period_extensions_limit || 0) : null, dur = d ? Math.round(parseInt(d.voting_period_extension_duration || "0", 10) / 86400) : null;
    /* one section like Proposals and Governors (operator, 2026-10-12): the three figures ride in the panel's header bar */
    /* figures only (operator, 2026-10-15: "remove not appointed on mainnet ... only summarized numbers") */
    var st = function(k, v){ return '<span class=gp-k><em>' + k + '</em><b>' + v + '</b></span>'; };
    var head = '<div class="sv-ph gp-ph">' +
      st("Steering DAO", who(d && d.steering_dao_address)) +
      st("Oversight DAO", who(d && d.oversight_dao_address)) +
      st("Endorsed", L ? L.filter(function(p){ return p.endorsed; }).length + '<i class=gp-of> of ' + L.length + '</i>' : "-") + '</div>';
    var row = function(name, has, text){ return '<div class=gd-r><div class=gd-h><b>' + name + '</b><span class="gp-st ' + (has ? 'p' : 'd') + '">' + (has ? 'appointed' : 'not appointed') + '</span></div><p>' + text + '</p></div>'; };
    put("sv-daop", head + (GP.err && !d ? govEmpty("Could not read the chain") : !d ? govEmpty("Reading the chain…") :
      '<div class=gd-list>' +
      row("Steering DAO", !!d.steering_dao_address, "At most one. It can add advisory notes to proposals, make announcements on chain and extend a proposal's voting period. Its endorsement lets a law pass with more than two thirds instead of 90%.") +
      row("Oversight DAO", !!d.oversight_dao_address, "It can veto a proposal that breaks a governing document, with proof, and extend a proposal's voting period. It cannot act on proposals about its own members.") +
      /* three bullets (operator, 2026-10-13) */
      '<ul class=gd-note>' + (ext != null ? '<li>A proposal\'s voting period can be extended up to <b>' + ext + ' times</b>, <b>' + dur + ' days</b> each.</li>' : '') +
        '<li>Members of both are appointed by governance and must be public, real people.</li>' +
        '<li>The constitution sets the rules.</li></ul></div>'));
  }

  /* ════ Constitution: the official text, as the build converted it (constitution.html), fetched
     the first time the view opens; the contents follow the reading and take the reader anywhere ════ */
  var CN = { busy: false, ok: false, err: false };
  function drawCons(){
    var box = E("sv-consp"); if(!box || CN.ok || CN.busy) return;
    CN.busy = true;
    fetch("constitution.html", { cache: "no-cache" }).then(function(r){ if(!r.ok) throw new Error(r.status); return r.text(); })
      .then(function(h){ box.innerHTML = h; CN.ok = true; cnWire(box); })
      .catch(function(){ box.innerHTML = '<div class=sv-upwait>Could not open the constitution. <a href="https://github.com/atomone-hub/genesis/blob/main/CONSTITUTION.md" target=_blank rel="noopener noreferrer">Read it on GitHub</a>.</div>'; })
      .then(function(){ CN.busy = false; });
  }
  function cnWire(box){
    var art = box.querySelector(".cn-art"), links = [].slice.call(box.querySelectorAll(".cn-toc a")), sel = box.querySelector(".cn-sel");
    var heads = links.map(function(a){ return box.querySelector("#" + a.dataset.cn); });
    /* the column scrolls on its own in the frame; on a phone it flows and the page scrolls instead */
    function inner(){ return getComputedStyle(art).overflowY !== "visible"; }
    /* a jump is instant: across thousands of lines a glide only delays the reader */
    function go(id){ var h = box.querySelector("#" + id); if(!h) return;
      if(inner()) art.scrollTop += h.getBoundingClientRect().top - art.getBoundingClientRect().top - 12;
      else window.scrollBy(0, h.getBoundingClientRect().top - 70);
      spy(); }
    links.forEach(function(a){ a.addEventListener("click", function(ev){ ev.preventDefault(); go(a.dataset.cn); }); });
    if(sel) sel.addEventListener("change", function(){ go(sel.value); });
    if(sel && window.__dd) window.__dd(sel, "cn-dd");      /* the parts open in the app's own list, indented as the contents */
    /* the contents mark the part being read: the last heading above the top third of the column */
    var tick = false;
    function spy(){ tick = false; var cur = 0, top = inner() ? art.getBoundingClientRect().top : 0, line = top + (inner() ? art.clientHeight : innerHeight) / 3;
      for(var i = 0; i < heads.length; i++) if(heads[i] && heads[i].getBoundingClientRect().top <= line) cur = i;
      links.forEach(function(a, i){ a.classList.toggle("on", i === cur); });
      if(sel && heads[cur]) sel.value = heads[cur].id;
      var on = links[cur], toc = box.querySelector(".cn-toc");
      if(on && toc && (on.offsetTop < toc.scrollTop || on.offsetTop > toc.scrollTop + toc.clientHeight - 30)) toc.scrollTop = on.offsetTop - toc.clientHeight / 2; }
    var onScroll = function(){ if(!tick){ tick = true; requestAnimationFrame(spy); } };
    art.addEventListener("scroll", onScroll); window.addEventListener("scroll", onScroll, { passive: true });
    spy();
  }

  /* a proposal row opens and closes its details: a tap, or Enter / Space on it */
  function gpToggle(ev){
    var r = ev.target.closest ? ev.target.closest(".gp-r,.gpx-r") : null; if(!r) return;
    if(ev.type === "keydown"){ if(ev.key !== "Enter" && ev.key !== " ") return; ev.preventDefault(); }
    var id = +r.dataset.gp;
    if(r.classList.contains("gpx-r")){ if(GP.sel !== id){ GP.sel = id; drawProps(); } }
    else { GP.open[id] = !GP.open[id]; drawProps(); }
    var again = document.querySelector('.gp-r[data-gp="' + id + '"],.gpx-r[data-gp="' + id + '"]'); if(again && ev.type === "keydown") again.focus();
  }
  sv.addEventListener("click", gpToggle);
  sv.addEventListener("keydown", gpToggle);

  /* hovering the plot names a block: its height, how many signed, who did not */
  sv.addEventListener("mousemove", function(ev){
    var p = ev.target.closest ? ev.target.closest(".sv-upplot") : null;
    if(!p){ if(UPHOVER !== -1){ UPHOVER = -1; if(screen() === "net") drawUp(setStats()); } return; }
    var r = p.getBoundingClientRect(), n = upRows().length, i = Math.floor((ev.clientX - r.left) / r.width * n);
    i = Math.max(0, Math.min(n - 1, i));
    if(i !== UPHOVER){ UPHOVER = i; drawUp(setStats()); }
  });
  sv.addEventListener("mouseleave", function(){ if(UPHOVER !== -1){ UPHOVER = -1; if(screen() === "net") drawUp(setStats()); } });
  window.addEventListener("thermo:up", function(){ var sc = screen(); if(root.getAttribute("data-ui") !== "simple") return;
    if(sc === "net") drawUp(setStats()); else if(sc === "sign") drawSign(); else if(sc === "prop") drawProp(); else if(sc === "act") drawAct(); });
  sv.addEventListener("mousemove", signTip);
  sv.addEventListener("mousemove", lcHover);
  sv.addEventListener("mousemove", barHover);
  sv.addEventListener("mouseleave", function(){ lcHover({ target: sv }); barHover({ target: sv }); });
  window.addEventListener("resize", function(){ if(screen() === "sign") paintSign(); });
  window.addEventListener("thermo:live", function(){ if(!window.__UP && screen() === "net") fbRows(); });

  /* ── the head: chain, address, the way out ── */
  var WAS = null;
  function drawHead(){
    var a = window.__ADDR, ac = E("svacct"), cn = E("svconn"), w = window.__WALLET;
    var wl = E("svwelc"), wn = (w && String(w.label || "").trim()) || "Your wallet";
    if(a){ ac.hidden = false; if(cn) cn.hidden = true;
           /* the pill: the connected wallet's mark, its address as the box allows, copy, disconnect */
           var im = ac.querySelector(".wpl"), src = "assets/wallet-" + String((w && w.name) || "keplr").toLowerCase() + ".svg";
           if(im && im.getAttribute("src") !== src) im.setAttribute("src", src);
           var pa = ac.querySelector(".wpa"); if(pa) pa.textContent = a.slice(0, 7) + "\u2026" + a.slice(-4);
           ac.title = ((w && w.label) || (w && w.name) || "Wallet") + ", " + a; }
    else { ac.hidden = true; if(cn) cn.hidden = false; }
    /* phones: the line under the bar is the wallet's own name, its Activity on the other side, nothing more (operator,
       2026-10-16: "only wallet name and activity button on other side", no tagline, no welcome); the wide screen's
       Activity sits beside the wallet's name */
    if(wl){ wl.hidden = !a;
      var wh = a ? '<span class=welc-t title="' + esc(wn) + '">' + esc(wn) + '</span><button type=button class=welc-act data-act=activity>Activity <span aria-hidden=true>&rarr;</span></button>' : '';
      if(wl.__h !== wh){ wl.__h = wh; wl.innerHTML = wh; }
      if(!wl.__act){ wl.__act = true; wl.addEventListener("click", function(ev){ if(ev.target.closest && ev.target.closest(".welc-act")) actOpen(); }); } }
    /* a redraw every block must not shut a menu the reader just opened: only a
       change of state - connected, or no longer - closes it */
    if(WAS !== !!a){ WAS = !!a; closeMenu(); }
  }
  /* the only door in or out, in both views: the wallet list, then the account */
  var menu = E("svmenu");
  function closeMenu(){
    if(!menu || menu.hidden) return;
    menu.hidden = true; menu.innerHTML = "";
    ["svconn", "svacct"].forEach(function(id){ var b = E(id); if(b) b.setAttribute("aria-expanded", "false"); });
  }
  function openMenu(html, owner){
    if(!menu) return;
    menu.innerHTML = html; menu.hidden = false;
    if(owner) owner.setAttribute("aria-expanded", "true");
  }
  function walletMenu(){
    var have = {};
    (window.__wproviders ? window.__wproviders() : []).forEach(function(p){ have[p.name] = 1; });
    return '<div class=mh>Connect a wallet</div>' + ["Keplr", "Adena"].filter(function(n){ return !(PHONE && n !== "Keplr"); })
      .map(function(n){
        return '<button class=mi type=button data-w="' + n + '"' + (have[n] ? "" : " disabled") + '>' +
          '<img src="assets/wallet-' + n.toLowerCase() + '.svg" alt="">' + n +
          (have[n] ? "" : '<i>not installed</i>') + '</button>'; }).join("");
  }
  var conn = E("svconn");
  if(conn) conn.addEventListener("click", function(ev){ ev.stopPropagation();
    if(menu && !menu.hidden){ closeMenu(); return; } openMenu(walletMenu(), conn); });
  document.addEventListener("click", function(ev){
    if(!menu || menu.hidden || menu.contains(ev.target)) return;
    closeMenu();
  });
  document.addEventListener("keydown", function(ev){ if(ev.key === "Escape") closeMenu(); });
  if(menu) menu.addEventListener("click", function(ev){
    var t = ev.target.closest ? ev.target.closest("[data-w]") : null;
    if(!t) return;
    /* the bar answers the click itself, without waiting for the next redraw */
    closeMenu(); if(window.__wconnect) window.__wconnect(t.dataset.w); setTimeout(render, 0);
  });

  /* ── one draw: the wallet in the header on every section; a screen only for the
     one on show (html[data-svs], which the navigation shell sets) ── */
  var pending = false;
  function screen(){ return root.getAttribute("data-svs") || "over"; }
  /* home's one link: Your move, with a wallet or without (operator, 2026-10-01) */
  function homeDoor(){
    var a = document.querySelector(".introgo"); if(!a) return;
    if(a.getAttribute("data-route") === "dashboard/wallet") return;
    a.setAttribute("data-route", "dashboard/wallet"); a.setAttribute("href", "dashboard/wallet");
    a.firstChild.nodeValue = "Your move";
  }
  /* Self's Autopilot row: the reader's own gain (the plan the Wallet's Move panel prices, cached the
     same way), counted up once; the line under it turns while Self is open. Working out the plan
     briefly touches Self's amount field, so nothing is recomputed while the reader is typing there. */
  var SA = { g: null, counted: false, i: 0 };
  function selfBand(){
    var m = E("samain"); if(!m || root.getAttribute("data-sv") !== "dashboard/self") return;
    var act = document.activeElement, typing = act && act.tagName === "INPUT" && act.closest && act.closest("#p-dele");
    var pos = window.__POS, plan = typing ? null : planNow(pos), g = typing ? SA.g : (plan && plan.gain > 0.5 ? plan.gain : 0);
    if(g === SA.g && m.getAttribute("data-g") !== null) return;
    SA.g = g; m.setAttribute("data-g", g || 0);
    if(!g){ m.innerHTML = 'Your stake at the best rate, <b>hands-free</b>'; return; }
    var n = m.querySelector(".sa-num");
    if(n && SA.counted){ n.textContent = "+" + one(g); return; }
    /* the true figure is written first; the count-up only decorates it, frame by frame, so a browser
       that runs no frames (a background tab) still shows the real number */
    m.innerHTML = 'Earn <b class=sa-num>+' + one(g) + '</b> <b>ATONE a year</b> more, <b>hands-free</b>';
    if(SA.counted) return;
    SA.counted = true; n = m.querySelector(".sa-num");
    if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var t0 = null, done = false;
    requestAnimationFrame(function step(t){ if(done) return; if(t0 === null){ t0 = t; requestAnimationFrame(step); return; }
      var k = Math.min(1, (t - t0) / 1200); n.textContent = "+" + one(SA.g * (1 - Math.pow(1 - k, 3)));
      if(k < 1) requestAnimationFrame(step); else done = true; });
    setTimeout(function(){ done = true; if(n.isConnected) n.textContent = "+" + one(SA.g); }, 1300);   /* frames or not, it ends on the real figure */
  }
  setInterval(function(){
    if(root.getAttribute("data-sv") !== "dashboard/self" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var L = document.querySelectorAll("#saband .sa-l"); if(!L.length) return;
    L[SA.i % L.length].classList.remove("on"); SA.i++; L[SA.i % L.length].classList.add("on");
  }, 2800);
  /* ════ ONE SCREEN (2026-09-29): at >=1100px the page is three fixed columns - YOU on the left (the
     APR, the balances, Autopilot and Restake together), the STAGE in the middle (the only thing that
     changes), the PATHS on the right (every destination in a fixed place, each with its live headline).
     The paths replace the header's section tabs; they route exactly as the tabs did. ════ */
  var PATHS = [
    { id: "move",  route: "dashboard/wallet",     sec: "dashboard",  eb: "Your move",      ps: "Move",       ic: '<path d="M4 12h14M13 6l6 6-6 6"/>' },
    { id: "net",   route: "network/uptime",       sec: "network",    eb: "Network",        ps: "Network",    ic: '<path d="M3 12h4l3-8 4 16 3-8h4"/>' },
    { id: "bonus", route: "staking/bonus",        sec: "staking",    eb: "Nakamoto Bonus", ps: "Bonus",      ic: '<path d="M5 20V10M10 20V6M15 20v-8M20 20V4"/>' },
    { id: "gov",   route: "governance/proposals", sec: "governance", eb: "Governance",     ps: "Governance", ic: '<path d="M4 10l8-6 8 6M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18"/>' },
    { id: "pro",   route: "dashboard/self",       sec: "dashboard",  eb: "Pro",            ps: "Pro",        ic: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>' }];
  function pathOn(p){
    var sec = root.getAttribute("data-sec"), sv = root.getAttribute("data-sv") || "";
    if(p.id === "pro") return sv === "dashboard/self";
    if(p.id === "move") return sec === "dashboard" && sv !== "dashboard/self";
    return sec === p.sec;
  }
  function pathHead(id){
    var pos = window.__POS;
    if(id === "move"){
      if(!window.__ADDR) return ["See your best move", "with Autopilot and Restake"];
      if(!pos) return ["Reading your stake…", ""];
      if(!pos.rows.length) return ["No stake yet", "stake ATONE to start earning"];
      var pl = planNow(pos);
      /* with Autopilot on, the move waits for its next run, no approval (operator, 2026-10-01) */
      var apOn = !!(window.__atInfo && window.__atInfo() && window.__atInfo().grant);
      if(pl && pl.after != null) return [(pl.gain < 0 ? "\u2212" : "+") + one(Math.abs(pl.gain)) + " ATONE a year", apOn ? "Autopilot is active" : "ready to move, 1 approval"];
      if(pos.free < 1e6 && pos.locked >= 1e6) return ["Cooling down", "free to move on " + (window.__dayFull ? window.__dayFull(pos.until) : "")];
      return ["Earning " + pct(pos.rate), "at its best today"];
    }
    if(id === "net"){
      var r = upRows(), last = r[r.length - 1];
      if(!last) return ["Reading the chain…", ""];
      var sg = +last[1], n = +last[2], ts = r.map(function(x){ return +x[4]; }).filter(function(t){ return t > 0; });
      var bt = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) / 1000 : 0;
      return [sg >= n ? "All " + n + " signing" : sg + " of " + n + " signing", bt ? bt.toFixed(2) + " s a block, last " + r.length + " blocks" : ""];
    }
    if(id === "bonus"){
      /* gross, before commission (operator 2026-10-13): the same basis as the map's own legend */
      var V = VALS(), lo = Infinity, hi = 0;
      V.forEach(function(v){ var x = window.__rateAfter ? window.__rateAfter(v[1], 0, 0) : 0; if(x > 0){ if(x < lo) lo = x; if(x > hi) hi = x; } });
      return hi ? [pct(lo) + " to " + pct(hi), "smaller validators pay more"]   /* fits the card, no cut (operator, 2026-11-03) */ : ["Reading the set…", ""];
    }
    if(id === "gov"){
      loadProps();
      var P = GP.list; if(!P) return ["Reading proposals…", ""];
      var live = P.filter(function(p){ return p.st === "PROPOSAL_STATUS_VOTING_PERIOD"; }), top = P[0];
      var word = function(st){ return st === "PROPOSAL_STATUS_PASSED" ? "passed" : st === "PROPOSAL_STATUS_REJECTED" ? "rejected" : st === "PROPOSAL_STATUS_VOTING_PERIOD" ? "voting now" : "open"; };
      return [live.length ? live.length + (live.length === 1 ? " vote open" : " votes open") : "No vote open", top ? "#" + top.id + " " + word(top.st) : ""];
    }
    return ["Every control, by hand", "stake, unstake, claim"];
  }
  function drawPaths(){
    put("paths", PATHS.map(function(p){
      var on = pathOn(p), h = pathHead(p.id);
      return '<button class="pth' + (on ? ' on' : '') + '" type=button data-route="' + p.route + '" data-p="' + p.id + '"' + (on ? ' aria-current=page' : '') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden=true>' + p.ic + '</svg><i class=ps>' + p.ps + '</i>' +
        '<em>' + p.eb + '</em><b>' + esc(h[0]) + '</b>' + (h[1] ? '<small>' + esc(h[1]) + '</small>' : '') + '</button>';
    }).join(""));
  }
  function youSwitch(act, name, on, sub, dis){
    /* a switch that cannot be used says why on hover: nothing staked, or no wallet (operator, 2026-09-30) */
    var tip = dis ? (window.__ADDR ? 'Stake ATONE' : 'Connect a wallet') : '';
    return '<div class="you-sw' + (dis ? ' dis' : '') + '"' + (tip ? ' data-tip="' + tip + '"' : '') + '><div class=you-swt><b>' + name + '<i class="you-tag' + (on ? ' on' : '') + '">' + (on ? 'Active' : 'Inactive') + '</i></b><small>' + sub + '</small></div>' +
      '<button class="you-tg' + (on ? ' on' : '') + '" type=button role=switch aria-checked=' + (on ? 'true' : 'false') + ' aria-label="' + name + '"' +
      (dis ? ' disabled aria-disabled=true tabindex=-1' : ' data-act=' + act) + '><i></i></button></div>';
  }
  /* ── the testnet faucet in the wallet column: 10 ATONE and 1 PHOTON, each once per address per 24 hours (the faucet service) ── */
  var FCT = {}, FCTTX = {}, FCTMSG = "", FCTBUSY = "";
  var FCT_TX = "https://explorer.gatahub.zone/atomone-testnet-1/txs/";
  /* the faucet shows in the wallet column (wide) and in Your move's wallet section (phones and tablets): both redraw */
  function fctDraw(){ drawYou(); if(E("mv-stage")) drawMove(); }
  function faucetBox(a){
    var c = a ? FCT[a] : null;
    if(a && !c){ FCT[a] = {}; fetch("/faucet-api/claimed?address=" + encodeURIComponent(a), { cache: "no-store" })
      .then(function(r){ return r.json(); }).then(function(j){ FCT[a] = j || {}; fctDraw(); }).catch(function(){}); }
    /* one row each (operator, 2026-09-30): "10 ATONE request" / "1 PHOTON request"; once received within 24 hours the
       row is that amount and its transaction, short hash, opening the explorer */
    var AMT = { atone: "10 ATONE", photon: "1 PHOTON" };
    var b = function(t){
      var tx = (a && FCTTX[a] && FCTTX[a][t]) || (c && c[t] && c[t + "_tx"]), got = c && c[t];
      if(got && tx) return '<a class="you-fq sent" href="' + FCT_TX + esc(String(tx).toUpperCase()) + '" target=_blank rel=noopener title="' + esc(String(tx).toUpperCase()) + '">' +
        '<span>' + AMT[t] + '</span><i>' + esc(String(tx).slice(0, 8).toUpperCase()) + '\u2026</i></a>';
      var dis = !a || got || FCTBUSY;
      return '<span class="you-fw"' + (!a ? ' data-tip="Connect a wallet"' : '') + '><button class=you-fq type=button' + (dis ? ' disabled' : ' data-act=faucet data-t=' + t) + '>' +
        (got ? AMT[t] + ' received' : FCTBUSY === t ? 'Sending\u2026' : AMT[t] + ' request') + '</button></span>'; };
    return '<div class=you-fct><em>Faucet <small>reset 24h</small></em><div class=you-fb>' + b("atone") + b("photon") + '</div>' +
      (FCTMSG ? '<small>' + FCTMSG + '</small>' : '') + '</div>';
  }
  function faucetGo(t){
    var a = window.__ADDR; if(!a || FCTBUSY) return;
    FCTBUSY = t; FCTMSG = ""; fctDraw();
    fetch("/faucet-api/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address: a, token: t }) })
      .then(function(r){ return r.json().then(function(j){ if(!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); })
      .then(function(j){ (FCT[a] = FCT[a] || {})[t] = true;
        if(j && /^[0-9A-Fa-f]{64}$/.test(j.txhash || "")) (FCTTX[a] = FCTTX[a] || {})[t] = j.txhash;
        setTimeout(function(){ if(window.__refreshPos) window.__refreshPos(); }, 6000); })
      .catch(function(e){ var m = e && e.message || String(e); if(/already received/.test(m)){ (FCT[a] = FCT[a] || {})[t] = true; } FCTMSG = esc(m); })
      .then(function(){ FCTBUSY = ""; fctDraw(); });
  }
  function drawYou(){
    var pos = window.__POS, bal = window.__BAL, a = window.__ADDR, mine = pos && pos.rows.length;
    var at = window.__atInfo ? window.__atInfo() : null, auto = !!(at && at.grant), rs = !!(at && at.restake);
    var wname = (window.__WALLET && String(window.__WALLET.label || "").trim()) || "Your wallet";
    var row = function(k, v, u, extra){ return '<div class=you-r><span>' + k + '</span>' + (extra || '') + '<b>' + v + '</b><i>' + u + '</i></div>'; };
    var h = '<div class=you-h><h3 title="' + esc(wname) + '">' + esc(wname) + '</h3>' + wmeta() + '</div>';
    h += '<div class=you-apr><em>Your APR</em><span class=you-big><b' + (mine ? ' style="color:' + heat(pos.rate).ink + '"' : '') + '>' + (mine ? pct(pos.rate) : '-') + '</b></span>' +
      '<small><span>' + (!a ? 'connect a wallet to see yours' : !pos ? 'reading…' : mine ? 'on ' + onNow(pos) + ' validator' + (onNow(pos) === 1 ? '' : 's') : 'Nothing staked') + '</span>' + rsx(pos, mine, "line") + '</small></div>';
    /* Pro on Redelegate: what can move now, the ticked delegations' free stake when any are ticked (operator, 2026-09-30) */
    var proRd = root.getAttribute("data-sv") === "dashboard/self" && matchMedia("(min-width:1100px)").matches && !root.getAttribute("data-pro");
    h += '<div class=you-bal>' +
      row("Staked", pos ? fmt(pos.total) : '-', "ATONE") +
      row("Movable Stake", pos ? fmt(movable(pos)) : '-', "ATONE") +
      /* Buy beside Available (operator, 2026-10-15), as Mint beside PHOTON: ATONE from the Osmosis pool, sent home in one signature */
      row("Available", bal ? fmt(bal.uatone) : '-', a && bal && BUY() ? '<button type=button class="you-mint you-buy" data-act=buy title="Buy ATONE on Osmosis">Buy</button>' : "ATONE") +
      row("Rewards", window.__REW != null ? fmt(window.__REW) : '-', "ATONE") +
      /* Mint where the unit would be (operator, 2026-10-04): ATONE burned for PHOTON, the Mint PHOTON card. Held back
         from production until 2026-10-13, released with Register governor */
      row("PHOTON", bal ? fmt(bal.uphoton) : '-', a && bal ? '<button type=button class=you-mint data-act=mint title="Mint PHOTON from ATONE">Mint</button>' : "") + '</div>';
    var rp = at && at.report, adm = rp && rp.admin, st = adm && adm.state;
    var asub = !auto ? "keeps your stake at the best APR" : "checks every 12 hours";
    /* Pro on a wide screen (operator, 2026-09-30): the wallet column holds your delegations and the action menu
       (Redelegate, Stake, Unstake, Claim) in place of the hands-free switches - the Delegations pane itself moves in */
    var proW = root.getAttribute("data-sv") === "dashboard/self" && matchMedia("(min-width:1100px)").matches;
    var mineEl = E("wk-mine"), home = function(){ if(mineEl && MINE_HOME && youEl0 && youEl0.contains(mineEl)) MINE_HOME.insertBefore(mineEl, E("wk-plan")); };
    if(proW){
      var hh = h + '<div class=you-dele id=youdele></div>', slot0 = E("youdele");
      /* unchanged: leave the pane where it is (moving it would reset its list's scroll) */
      if(LASTH["you"] === hh && slot0 && mineEl && slot0.contains(mineEl)) return;
      /* moving the pane makes the browser forget its lists' scroll (a tick reset the delegations to the top,
         operator 2026-10-01): every scrolled box inside it is put back where it was */
      var keepSc = mineEl ? [].filter.call(mineEl.querySelectorAll("*"), function(x){ return x.scrollTop > 0; }).map(function(x){ return [x, x.scrollTop]; }) : [];
      home(); put("you", hh); var slot = E("youdele"); if(slot && mineEl) slot.appendChild(mineEl);
      keepSc.forEach(function(k){ k[0].scrollTop = k[1]; });
      return;
    }
    home();
    /* testnet only: the faucet, for the wallet the app is connected to (operator, 2026-09-30) */
    if(root.getAttribute("data-net") === "testnet") h += faucetBox(a);
    /* the wallet's own Telegram alerts (2026-10-01), mainnet, once Autopilot or Restake is on: a move or a restake
       told as it lands, by the app's bot */
    /* always there (operator, 2026-10-01): greyed with its reason until Autopilot or Restake is on; it opens the
       wallet's Telegram card */
    var tnet = root.getAttribute("data-net") === "testnet", ton = !!(a && (auto || rs) && window.__BOT && !tnet);
    /* no alerts on testnet (operator, 2026-10-01): the bot follows mainnet only */
    var tgw = tnet ? '' : '<button class="you-tgal' + (ton ? '' : ' off') + '" type=button data-act=wtalerts' + (ton ? '' : ' aria-disabled=true data-tip="Activate Autopilot or Restake"') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden=true><path d="M21 4L3 11l6 2 2 6 3-4 5 4z"/><path d="M9 13l12-9"/></svg>Alerts</button>';
    h += '<div class=you-hf><div class=you-hfh><em>Hands-free</em>' + tgw + '</div>' +
      youSwitch("youauto", "Autopilot", auto, asub, !a || !mine) +
      youSwitch("restakesw", "Restake", rs, rs ? "rewards staked every 12 hours" : "stakes your rewards every 12 hours", !a || !mine) + '</div>';
    put("you", h);
  }
  var youEl0 = E("you"), MINE_HOME = E("wk-mine") ? E("wk-mine").parentNode : null;
  function drawOne(){ if(window.__undockIfNarrow) window.__undockIfNarrow(); if(window.__proTabs) window.__proTabs(); if(E("you")) drawYou(); if(E("paths")) drawPaths(); }
  /* Restake has its own card (operator, 2026-09-30): what it does in three lines, the detail behind each ?, and
     Enable or Disable - never a signature straight from the switch */
  /* the wallet's Telegram card: Autopilot and Restake rows (a service that is off is greyed), the bot's link for this
     wallet, its commands */
  /* ── Activity (operator, 2026-10-12): the wallet's record in three tabs. Autopilot reads the pilot report (its last
     moves); Restake reads the chain (every claim-and-stake GATA signed for this wallet); Account reads the chain (the
     wallet's own transactions). The list keeps one height whatever it holds, so nothing jumps as it loads ── */
  var ACT = { k: "pilot", cache: {}, addr: null };
  function actX(){ return "https://explorer.gatahub.zone/" + (TN() ? "atomone-testnet-1" : "atomone-1") + "/txs/"; }
  function actName(id){ var V = window.__VALS ? window.__VALS() : []; for(var i = 0; i < V.length; i++) if(V[i][3] === id) return V[i][0];
    var x = (window.__INACT || {})[id]; return x && x.m ? x.m : String(id || "").slice(-6); }
  var ACT_MO = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  function dmyd(x){ var m = /^([A-Za-z]{3}) (\d{1,2}) (\d{4})$/.exec(String(x || "")); return m ? m[2] + " " + m[1] + " " + m[3] : String(x || ""); }
  function actDay(t){ var d = new Date(t), y = d.getUTCFullYear(); return d.getUTCDate() + " " + ACT_MO[d.getUTCMonth()] + (y !== new Date().getUTCFullYear() ? " " + y : ""); }
  /* a row's date, and under it the hour it landed, in UTC (operator, 2026-10-12) */
  function actWhen(t){ var d = new Date(t), p = function(n){ return (n < 10 ? "0" : "") + n; };
    return actDay(t) + '<small>' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ' UTC</small>'; }
  function actTx(h){ return h ? '<a class=act-tx href="' + actX() + esc(h) + '" target=_blank rel="noopener noreferrer">' + esc(h.slice(0, 8)) + '</a>' : '<span class=act-tx></span>'; }
  function actRow(d, main, sub, h, amt){ return '<div class=act-r><span class=act-d>' + d + '</span><span class=act-m><b>' + main + '</b>' + (sub ? '<s>' + sub + '</s>' : '') + '</span>' +
    '<span class=act-x>' + (amt ? '<b>' + amt + '</b>' : '') + actTx(h) + '</span></div>'; }
  function actSearch(q, pg, lim){ pg = pg || 1; lim = lim || 20; return fetch((window.__API || "https://atomone-api.gatadao.com") + "/cosmos/tx/v1beta1/txs?query=" + encodeURIComponent(q) +
      "&order_by=ORDER_BY_DESC&limit=" + lim + "&page=" + pg + "&pagination.limit=" + lim, { cache: "no-store" }).then(function(r){ return r.json(); }); }
  var ACT_KIND = { MsgDelegate: "Stake", MsgUndelegate: "Unstake", MsgBeginRedelegate: "Redelegate", MsgWithdrawDelegatorReward: "Claim rewards",
    MsgWithdrawValidatorCommission: "Claim commission", MsgGrant: "Grant", MsgRevoke: "Revoke", MsgVote: "Vote", MsgVoteWeighted: "Vote", MsgSend: "Send",
    MsgMultiSend: "Send", MsgMintPhoton: "Mint PHOTON", MsgExec: "Authorized", MsgDelegateGovernor: "Follow a governor", MsgUndelegateGovernor: "Unfollow a governor",
    MsgCancelUnbondingDelegation: "Cancel unstaking", MsgTransfer: "IBC transfer", MsgSubmitProposal: "Submit proposal", MsgDeposit: "Deposit", MsgSetWithdrawAddress: "Set reward address" };
  function actCoin(c){ if(!c) return ""; var u = parseInt(c.amount, 10) || 0, d = c.denom === "uatone" ? "ATONE" : c.denom === "uphoton" ? "PHOTON" : /^ibc\//.test(c.denom) ? "IBC" : esc(c.denom);
    return u ? fmt(u) + " " + d : ""; }
  var ACT_VOTE = { VOTE_OPTION_YES: "Yes", VOTE_OPTION_NO: "No", VOTE_OPTION_ABSTAIN: "Abstain", 1: "Yes", 2: "Abstain", 3: "No" };
  /* one explorer row from a transaction, seen from this wallet: what happened, the amount and its direction */
  function actAcct(t, r, a){
    var ms = (t.body || {}).messages || [], memo = (t.body || {}).memo || "", m0 = ms[0] || {}, ty = String(m0["@type"] || "").split(".").pop();
    var inner = ty === "MsgExec" ? (m0.msgs || []) : ms, ity = String((inner[0] || {})["@type"] || "").split(".").pop();
    var kind = ty === "MsgExec" ? (/Restake/.test(memo) ? "Restake" : /Autopilot/.test(memo) ? "Autopilot move" : "Authorized " + (ACT_KIND[ity] || ity).toLowerCase()) : (ACT_KIND[ty] || ty.replace(/^Msg/, "") || "Transaction");
    var amt = "", sub = "", sum = 0, den = "";
    var add = function(c){ if(c && c.amount){ sum += parseInt(c.amount, 10) || 0; den = c.denom; } };
    var ev = function(type, key){ var tot = 0; (r.events || []).forEach(function(e){ if(e.type !== type) return; var at = {}; (e.attributes || []).forEach(function(q){ at[q.key] = q.value; });
      if(key && at[key] && at[key] !== a) return; var mm = /^(\d+)uatone/.exec(at.amount || ""); if(mm) tot += +mm[1]; }); return tot; };
    /* a transfer seen from this wallet's side (operator, 2026-10-12: "why receive also shows as send"): coins that
       arrived are a Receive, whatever message moved them */
    var inc = function(){ var c = null; (r.events || []).forEach(function(e){ if(c || e.type !== "transfer") return; var at = {};
      (e.attributes || []).forEach(function(q){ at[q.key] = q.value; }); if(at.recipient !== a || at.sender === a) return;
      var mm = /^(\d+)([a-z][a-z0-9/]*)/i.exec(at.amount || ""); if(mm) c = { amount: mm[1], denom: mm[2], from: at.sender }; }); return c; };
    var ibcIn = ms.some(function(x){ return /MsgRecvPacket$/.test(String(x["@type"] || "")); });
    if(ity === "MsgSend" || ty === "MsgSend"){ var legs = (ty === "MsgExec" ? inner : ms).filter(function(x){ return /MsgSend$/.test(String(x["@type"] || "")); });
      var out = legs.some(function(x){ return x.from_address === a; }), far = {};
      legs.forEach(function(x){ if(out ? x.from_address === a : x.to_address === a){ (x.amount || []).forEach(add); far[out ? x.to_address : x.from_address] = 1; } });
      var fk = Object.keys(far);
      amt = (out ? "\u2212" : "+") + actCoin({ amount: sum, denom: den });
      sub = (out ? "to " : "from ") + (fk.length > 1 ? fk.length + " addresses" : esc(String(fk[0] || "").slice(0, 12)) + "\u2026");
      if(!out && ty !== "MsgExec") kind = "Receive"; }
    else if(ty === "MsgMultiSend"){ var mo = ((m0.outputs || []).filter(function(o){ return o.address === a; })[0] || {}), mi = (m0.inputs || [])[0] || {};
      if(mi.address === a){ (mi.coins || []).forEach(add); amt = "\u2212" + actCoin({ amount: sum, denom: den }); sub = "to " + (m0.outputs || []).length + " addresses"; }
      else { (mo.coins || []).forEach(add); kind = "Receive"; amt = "+" + actCoin({ amount: sum, denom: den }); sub = "from " + esc(String(mi.address || "").slice(0, 12)) + "\u2026"; } }
    else if(ibcIn){ var ci = inc(); kind = "IBC receive"; if(ci){ amt = "+" + actCoin(ci); sub = "from another chain"; } }
    else if(/Delegate$|Undelegate$|BeginRedelegate$|CancelUnbonding/.test(ity)){ inner.forEach(function(x){ add(x.amount); }); amt = actCoin({ amount: sum, denom: den });
      var x0 = inner[0] || {}; sub = ity === "MsgBeginRedelegate" ? esc(actName(x0.validator_src_address)) + " &rarr; " + (inner.length > 1 ? inner.length + " validators" : esc(actName(x0.validator_dst_address))) : esc(actName(x0.validator_address)) + (inner.length > 1 ? " and " + (inner.length - 1) + " more" : "");
      if(kind === "Restake"){ var st = ev("delegate", "delegator"); amt = st ? fmt(st) + " ATONE" : amt; } }
    else if(/WithdrawDelegatorReward/.test(ity)){ var w = ev("withdraw_rewards", "delegator"), nv = inner.filter(function(x){ return /WithdrawDelegatorReward/.test(x["@type"] || ""); }).length;
      if(kind === "Restake"){ var sb = ev("delegate", "delegator"); amt = fmt(sb || w) + " ATONE"; sub = "from " + nv + " validator" + (nv === 1 ? "" : "s"); }
      else { amt = w ? "+" + fmt(w) + " ATONE" : ""; sub = "from " + nv + " validator" + (nv === 1 ? "" : "s"); } }
    else if(/MsgVote/.test(ity)){ sub = "proposal #" + (inner[0] || {}).proposal_id; amt = ACT_VOTE[(inner[0] || {}).option] || ""; }
    else if(ity === "MsgMintPhoton"){ amt = "\u2212" + actCoin((inner[0] || {}).amount); sub = "ATONE burned for PHOTON"; }
    else if(ity === "MsgTransfer"){ amt = "\u2212" + actCoin((inner[0] || {}).token); sub = "to " + esc(String((inner[0] || {}).receiver || "").slice(0, 14)) + "\u2026"; }
    else if(ity === "MsgGrant" || ity === "MsgRevoke"){ sub = /GATA/.test(memo) ? esc(memo.replace(/^GATA AtomOne /, "")) : ""; }
    if(ms.length > 1 && ty !== "MsgExec" && !ibcIn) kind += " (" + ms.length + ")";      /* an IBC receive rides with its relayer's client update */
    var fee = ((t.auth_info || {}).fee || {}).amount || [], signer = !!(((t.auth_info || {}).signer_infos || []).length) && ty !== "MsgExec" || ty === "MsgExec" && false;
    if(r.code){ sub = (sub ? sub + ", " : "") + "failed, only the fee moved";
      var fc = (((t.auth_info || {}).fee || {}).amount || [])[0]; amt = fc ? "\u2212" + actCoin(fc) : ""; }
    return { h: +r.height, kind: kind, failed: !!r.code, row: actRow(actWhen(new Date(r.timestamp).getTime()), esc(kind), sub, r.txhash, amt) };
  }
  function actLoad(k){
    var a = window.__ADDR; if(!a) return Promise.resolve({ sum: "Connect a wallet", rows: [] });
    var rep = function(){ return fetch("pilot/" + a + ".json", { cache: "no-store" }).then(function(r){ return r.status === 200 ? r.json() : null; }).catch(function(){ return null; }); };   /* 204: no report for this wallet */
    var g1 = function(v){ return "+" + (+v).toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 }) + " ATONE a year"; };
    var since = function(L){ return L.length ? ", since " + actDay(L[L.length - 1].at * 1000) : ""; };
    /* the top line as figures (operator, 2026-10-12: "beautify"): whole ATONE once it is in the thousands */
    var wn = function(u){ return u / 1e6 >= 1000 ? Math.round(u / 1e6).toLocaleString("en-US") : fmt(u); };
    var first = function(L){ return L.length ? actDay(L[L.length - 1].at * 1000) : "-"; };
    if(k === "pilot") return rep().then(function(R){
      /* the top line is the wallet's whole record (operator, 2026-10-12), from the pilot's own state; a report that only
         carries the last ten moves says "Latest" when it may be holding back older ones */
      var full = !!(R && R.activity);
      var H = ((R && R.activity && R.activity.moves) || (R && R.history) || []).filter(function(x){ return x.uatone > 0; }), mv = 0, gn = 0;
      H.forEach(function(x){ mv += x.uatone; gn += +x.gain || 0; });
      var part = !full && H.length >= 10;
      var rvk = R && R.revoked ? "Autopilot revoked " + actDay(R.revoked * 1000) + ". " : "";
      return { sum: rvk + (H.length ? (part ? "Latest " : "") + H.length + (H.length === 1 ? " move, " : " moves, ") + fmt(mv) + " ATONE moved, " + g1(gn) + (part ? "" : since(H)) : "No moves yet"),
        /* a third entry is the phone's wording, where the wide one would wrap (operator, 2026-10-16) */
        tiles: H.length ? [[String(H.length), part ? "latest moves" : (H.length === 1 ? "move" : "moves")], [wn(mv), "ATONE moved", "Moved"],
          ["+" + Math.round(gn).toLocaleString("en-US"), "ATONE a year", "A year"]].concat(part ? [] : [[first(H), "since"]]) : null,
        rows: H.map(function(x){ return actRow(actWhen(x.at * 1000), esc(actName(x.src)) + " &rarr; " + esc(actName(x.dst)), "", x.txhash, fmt(x.uatone) + " ATONE"); }) }; });
    if(k === "restake") return rep().then(function(R){
      var L = ((R && R.activity && R.activity.restakes) || []).filter(function(x){ return x.staked > 0; }), tot = 0; L.forEach(function(x){ tot += x.staked; });
      if(!(R && R.activity)) return actSearch("withdraw_rewards.delegator='" + a + "'").catch(function(){ return {}; }).then(function(d){
        var rows = []; (d.txs || []).forEach(function(t, i){ var r = (d.tx_responses || [])[i] || {}; if(!/GATA AtomOne Restake/.test((t.body || {}).memo || "")) return;
          var o = actAcct(t, r, a); rows.push(o.row); });
        return { sum: rows.length ? "Latest " + rows.length + (rows.length === 1 ? " restake" : " restakes") : "No restakes in the latest claims", rows: rows }; });
      return { sum: L.length ? L.length + (L.length === 1 ? " restake, " : " restakes, ") + fmt(tot) + " ATONE of rewards staked back" + since(L) : "No restakes yet",
        tiles: L.length ? [[String(L.length), L.length === 1 ? "restake" : "restakes"], [wn(tot), "ATONE staked back", "ATONE restaked"], [first(L), "since"]] : null,
        rows: L.map(function(x){ var nt = (x.targets || []).length; return actRow(actWhen(x.at * 1000), "Rewards staked back",
          x.target ? "onto " + esc(actName(x.target)) + (nt > 1 ? " and " + (nt - 1) + " more" : "") : "", x.txhash, fmt(x.staked) + " ATONE"); }) }; });
    /* Account: the address as an explorer shows it - what it signed, what it received, and what was done on its behalf */
    var qs = ["message.sender='" + a + "'", "transfer.recipient='" + a + "'", "delegate.delegator='" + a + "'", "withdraw_rewards.delegator='" + a + "'",
              "proposal_vote.voter='" + a + "'"];
    /* the latest 20 (operator, 2026-10-12); a search that fails is asked once more, and if it still fails the count
       says "latest", never "all", since part of the history was not read */
    var ACT_N = 20, bad = 0;
    var one = function(q){ return actSearch(q).then(function(d){ if(!d || d.code || d.message) throw 0; return d; })
      .catch(function(){ return actSearch(q).then(function(d){ if(!d || d.code || d.message) throw 0; return d; }); })
      .catch(function(){ bad++; return {}; }); };
    return Promise.all(qs.map(one)).then(function(R){
      var seen = {}, rows = [];
      R.forEach(function(d){ (d.txs || []).forEach(function(t, i){ var r = (d.tx_responses || [])[i] || {}; if(!r.txhash || seen[r.txhash]) return; seen[r.txhash] = 1; rows.push(actAcct(t, r, a)); }); });
      rows.sort(function(x, y){ return y.h - x.h; }); rows = rows.slice(0, ACT_N);
      var hf = (window.__D || {}).hist_from, hfd = hf ? actDay(new Date(hf).getTime()) : "";
      var sum = !rows.length ? (bad ? "Could not read the chain. Try again in a moment." : "No transactions on this address yet")
        : rows.length >= ACT_N ? "Latest " + ACT_N + " transactions on this address"
        : bad ? "Latest " + rows.length + " transactions on this address"
        : rows.length + (rows.length === 1 ? " transaction" : " transactions") + (hfd ? " since " + hfd : " on this address");
      /* no boxes on Account, the sentence says it (operator, 2026-10-16: "remove boxes from account in activity") */
      return { sum: sum, rows: rows.map(function(o){ return o.row; }) }; })
      .catch(function(){ return { sum: "Could not read the chain. Try again in a moment.", rows: [] }; });
  }
  function actShow(){
    var k = ACT.k, el = E("actlist"), sm = E("actsum");
    [].forEach.call(document.querySelectorAll("#actpop .actabs button"), function(b){ b.setAttribute("aria-pressed", b.dataset.k === k ? "true" : "false"); });
    var c = ACT.cache[k];
    if(!c){ if(sm) sm.textContent = "Reading\u2026"; if(el) el.innerHTML = '<div class=act-empty>Reading\u2026</div>';
      actLoad(k).then(function(r){ ACT.cache[k] = r; if(ACT.k === k) actShow(); }); return; }
    var lab = function(t){ return t[2] ? '<span class=tl-w>' + esc(t[1]) + '</span><span class=tl-p>' + esc(t[2]) + '</span>' : esc(t[1]); };
    if(sm){ if(c.tiles) sm.innerHTML = '<div class=act-tiles>' + c.tiles.map(function(t){ return '<span class=act-tile><b>' + esc(t[0]) + '</b><em>' + lab(t) + '</em></span>'; }).join("") + '</div>';
      else sm.textContent = c.sum; }
    if(el) el.innerHTML = c.rows.length ? c.rows.join("") : '<div class=act-empty>Nothing yet</div>';
  }
  function actOpen(){
    var el = E("actpop"), a = window.__ADDR; if(!el || typeof POP === "undefined" || !a) return;
    if(ACT.addr !== a){ ACT.cache = {}; ACT.addr = a; }
    var ad = E("actaddr"); if(ad) ad.textContent = a.slice(0, 12) + "\u2026" + a.slice(-6);
    ACT.k = "account"; actShow(); POP.open(el);
  }
  var actp = E("actpop"); if(actp) actp.addEventListener("click", function(ev){ var b = ev.target.closest ? ev.target.closest(".actabs button") : null; if(b){ ACT.k = b.dataset.k; actShow(); } });
  function wtOpen(){
    var el = E("wtpop"), a = window.__ADDR; if(!el || typeof POP === "undefined" || !a || !window.__BOT) return;
    var at = window.__atInfo ? window.__atInfo() : null, on = { wtap: !!(at && at.grant), wtrs: !!(at && at.restake) };
    /* a service that is on is ticked, one that is off is greyed and cannot be */
    Object.keys(on).forEach(function(id){ var r = E(id); if(!r) return; r.classList.toggle("off", !on[id]);
      var c = r.querySelector("input"); if(c){ c.checked = on[id]; c.disabled = !on[id]; } r.title = on[id] ? "" : "Inactive: activate it first"; });
    var ad = E("wtaddr"); if(ad) ad.textContent = a.slice(0, 10) + "\u2026" + a.slice(-6);
    wtLink(); POP.open(el);
  }
  /* the link carries what is ticked (w_<address>_<a and/or r>); nothing ticked, nothing to subscribe to */
  function wtLink(){
    var a = window.__ADDR, b = E("wttg"); if(!a || !b) return;
    var f = [].filter.call(document.querySelectorAll("#wtpop input[data-w]"), function(c){ return c.checked && !c.disabled; }).map(function(c){ return c.dataset.w; }).join("");
    b.classList.toggle("off", !f);
    if(f) b.href = "https://t.me/" + window.__BOT + "?start=w_" + a.slice(6) + "_" + f; else b.removeAttribute("href");
  }
  var wtp = E("wtpop"); if(wtp) wtp.addEventListener("change", function(ev){ if(ev.target && ev.target.dataset && ev.target.dataset.w) wtLink(); });
  function rsOpen(){
    var el = E("rspop"); if(!el || typeof POP === "undefined") return;
    var at = window.__atInfo ? window.__atInfo() : null, on = !!(at && at.restake), pos = window.__POS;
    window.__rsAddDraw();
    var sm = E("rssum"); if(sm) sm.innerHTML = on ? '<i class="you-tag on">Active</i>' : '<i class=you-tag>Inactive</i>';
    var b = E("rsgo"); if(b){ b.textContent = on ? "Revoke" : "Activate"; b.className = "wk-btn " + (on ? "wk-danger" : "wk-go"); }
    if(window.__rsJail) window.__rsJail(on);
    if(window.__rsFee) window.__rsFee();
    POP.open(el);
  }
  /* a ? opens its tip on a tap or click (hover does it on a desktop); a tap anywhere else closes it */
  document.addEventListener("click", function(ev){
    var q = ev.target.closest ? ev.target.closest(".qm") : null;
    Array.prototype.forEach.call(document.querySelectorAll(".qm.open"), function(o){ if(o !== q) o.classList.remove("open"); });
    if(q){ q.classList.toggle("open"); ev.stopPropagation(); }
  });
  var rsgo = E("rsgo");
  if(rsgo) rsgo.addEventListener("click", function(){
    if(!window.__rsToggle) return;
    var p = window.__rsToggle(rsgo);
    if(p && p.then) p.then(function(ok){ if(ok) POP.close(E("rspop")); render(); });
  });
  /* the Autopilot switch opens its card: off, the card grants it; on, it shows how it stands and Revoke */
  function youAuto(){ var ab = E("atbtn"); if(ab) ab.click(); }

  /* ── YOUR MOVE: the one screen's first stage. Before the click it says what moves where, in numbers;
     after it, the 21-day cooldown the chain holds redelegated stake for; then the cycle repeats. ── */
  /* four rows on every screen, then "and N more" with an arrow that opens the whole list in place, scrolling inside the
     four rows' height, so nothing under it moves (operator, 2026-09-30) */
  var MVOPEN = {};
  function mvRows(list, cls, more, key){
    var lim = mvLim();
    var rest = list.length - lim, open = rest > 0 && !!MVOPEN[key];
    var CH = '<svg viewBox="0 0 24 24" aria-hidden=true><path d="M6 9l6 6 6-6"/></svg>';
    return '<div class="mv-rows' + (open ? ' open' : '') + '" data-k="' + key + '">' + list.map(function(r, i){
      /* a row opens its validator's card, whichever list it is in (operator, 2026-10-16) */
      /* an unstaking row (operator, 2026-11-03): only its name opens the validator; its date sits small, at one place in
         every row, the name giving way before it */
      if(r.sub) return '<div class="mv-r mv-ur' + (i >= lim ? ' mv-x' : '') + '"><u class=' + (r.c || cls) + '>' + r.rank + '</u><span title="' + esc(r.name) + '"' + (r.id ? ' data-v="' + esc(r.id) + '" role=button tabindex=0' : '') + '>' + esc(r.name) + '</span><em class=mv-un>' + r.sub + '</em><b>' + r.amt + '</b><i class=' + (r.c || cls) + '>' + r.apr + '</i></div>';
      return '<div class="mv-r' + (i >= lim ? ' mv-x' : '') + '"' + (r.id ? ' data-v="' + esc(r.id) + '" role=button tabindex=0' : '') + '><u class=' + (r.c || cls) + '>' + r.rank + '</u><span title="' + esc(r.name) + '">' + esc(r.name) + '</span><b>' + r.amt + '</b><i class=' + (r.c || cls) + '>' + r.apr + '</i></div>';
    }).join("") + '</div>' +
      (rest > 0 ? '<button type=button class=mv-more data-act=mvmore data-k="' + key + '" data-closed="' + esc('and ' + rest + ' more ' + more) + '" aria-expanded=' + open + '><span>' + (open ? 'Show fewer' : 'and ' + rest + ' more ' + more) + '</span>' + CH + '</button>' : '');
  }
  function mvLim(){ return 4; }
  /* an opened list keeps the closed list's height and scrolls in it */
  /* a phone: the headline figure and its line each stay on one row, the type stepping down only as far as the
     amount needs (operator, 2026-10-02: "+19,051.6 ATONE a year" broke onto two rows) */
  function hlFit(el){
    var phone = window.matchMedia && matchMedia("(max-width:700px)").matches;
    Array.prototype.forEach.call(el.querySelectorAll(".mv-hl>b, .mv-hl>span:not(.mv-lock), .mv-hl>.mv-lock"), function(x){
      x.style.fontSize = "";
      if(!phone || !x.clientWidth) return;
      /* a line carrying Stake more measures its words, the part that gives way, to the fraction of a pixel (any
         overflow at all draws the ellipsis): the words' own width, which a range reports in full, against their box */
      var fs = parseFloat(getComputedStyle(x).fontSize), min = x.tagName === "B" ? 16 : 10, w = x.querySelector(".mv-tx");
      var over = !w ? function(){ return x.scrollWidth > x.clientWidth + 1; } : function(){
        var rg = document.createRange(); rg.selectNodeContents(w); return rg.getBoundingClientRect().width > w.getBoundingClientRect().width + 0.05; };
      while(over() && fs > min){ fs -= 0.5; x.style.fontSize = fs + "px"; }
    });
  }
  window.addEventListener("resize", function(){ var el = E("mv-stage"); if(el) hlFit(el); });
  function mvFit(){
    var el = E("mv-stage"); if(!el) return;
    hlFit(el); fitBoxes(el);
    var lim = mvLim();
    Array.prototype.forEach.call(el.querySelectorAll(".mv-rows.open"), function(r){
      var h = 0, top = r.scrollTop; Array.prototype.slice.call(r.children, 0, lim).forEach(function(c){ h += c.offsetHeight; });
      if(h) r.style.maxHeight = h + "px";
      r.scrollTop = top; mvEnd(r);
    });
  }
  /* the list's foot fades while there is more below it; at the end it does not */
  function mvEnd(r){ r.classList.toggle("end", r.scrollTop + r.clientHeight >= r.scrollHeight - 2); }
  /* "and N more" opens the list in place, in the four rows' height, so nothing under it moves (operator, 2026-09-30).
     It used to redraw the whole stage, and the click showed no change at all (operator, 2026-10-16: "user cant know
     that now list is scrollable"): now only the list and its button change, the list glides up one row as it opens,
     and its foot fades while there is more below */
  function mvToggle(btn){
    var k = btn.dataset.k, rows = btn.previousElementSibling;
    if(!rows || !rows.classList.contains("mv-rows")){ MVOPEN[k] = !MVOPEN[k]; drawMove(); return; }
    var open = !MVOPEN[k], lim = mvLim(); MVOPEN[k] = open;
    rows.classList.toggle("open", open); rows.style.maxHeight = ""; rows.scrollTop = 0;
    btn.setAttribute("aria-expanded", open);
    var sp = btn.querySelector("span"); if(sp) sp.textContent = open ? "Show fewer" : (btn.dataset.closed || "");
    if(!open) return;
    var h = 0; Array.prototype.slice.call(rows.children, 0, lim).forEach(function(c){ h += c.offsetHeight; });
    if(h) rows.style.maxHeight = h + "px";
    mvEnd(rows);
    var step = rows.children[lim] ? rows.children[lim].offsetHeight : 0, still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if(step) requestAnimationFrame(function(){ rows.scrollTo({ top: step, behavior: still ? "auto" : "smooth" }); });
  }
  function mvSet(src, dst){
    /* the set, largest first: the wallet's validators lit (where the stake is, or comes from and goes to); no window
       tint, bracket or side label (operator, 2026-09-30) */
    var V = VALS(), n = V.length, top = V.length ? V[0][1] : 1;
    var bars = V.map(function(v, i){
      var cls = src[v[3]] ? 's' : dst[v[3]] ? 'd' : '';
      return '<i class="' + cls + '" data-v="' + esc(v[3]) + '" title="#' + (i + 1) + ' ' + esc(v[0]) + '" style="height:' + Math.round(6 + 94 * Math.sqrt(v[1] / top)) + '%"></i>';
    }).join("");
    return '<div class=mv-set><div class=mv-sh><em>The set, ' + n + ' validators, largest first</em>' + (document.documentElement.getAttribute("data-net") === "testnet" ? '' : '<em class=mv-tip>Tap any bar to set up Telegram alerts</em>') + '</div><div class=mv-bars>' + bars + '</div></div>';
  }

  function drawMove(){
    var el = E("mv-stage"); if(!el) return;
    var pos = window.__POS, a = window.__ADDR, S = setStats();
    var V = VALS(), byId = {}; V.forEach(function(v, i){ byId[v[3]] = { v: v, rank: i + 1 }; });
    var nm = function(id){ var b = byId[id]; if(b) return b.v[0]; var x = (window.__INACT || {})[id]; return x && x.m ? x.m : String(id).slice(-6); };
    var rk = function(id){ var b = byId[id]; return b ? '#' + b.rank : 'out'; };
    var rate = function(id, x){ var b = byId[id]; return b && window.__rateAfter ? window.__rateAfter(b.v[1], b.v[2], x || 0) : 0; };
    var at = window.__atInfo ? window.__atInfo() : null, auto = !!(at && at.grant);
    var day = window.__dayFull || function(){ return ""; };
    /* the example is the rule's own answer, not the set's extreme (a newcomer at the edge can quote thousands of
       percent and never receive a thing): 10,000 ATONE on the largest validator, and the same moved by the rule */
    var lo = 0, hi = 0, big = V.slice().sort(function(x, y){ return y[1] - x[1]; })[0];
    if(big && window.__planRank && window.__VDBY && window.__VDBY[big[3]]){
      lo = rate(big[3]);
      var sp = window.__planMax(function(){ return window.__planRank({ rows: [{ id: big[3], op: window.__VDBY[big[3]].op, x: 1e10, rate: lo, locked: 0, inactive: false }], total: 1e10, locked: 0 }); });
      /* no move clears 3 points (testnet today): the figure is still where the rule puts stake, the first validator
         it fills (rank n-3), so the stage never stands empty */
      hi = sp ? sp.after : 0;
      if(!hi && V.length){ var fv = V.slice().sort(function(x, y){ return y[1] - x[1]; })[V.length - 1]; hi = rate(fv[3], 1e10); }
    }
    /* what 10,000 ATONE earns in a year: on the largest validator, by the rule (Autopilot), on the smallest - each APR
       as it would be with the 10,000 on it (operator, 2026-09-30: "show smallest as well", no plain sentence) */
    var small = V.slice().sort(function(x, y){ return x[1] - y[1]; })[0], nV = V.length;
    var cmp = function(){
      if(!hi || !small) return '';
      var card = function(k, sub, r, cls){ return '<div class="mv-cc' + cls + '"><em>' + k + '</em><small>' + sub + '</small>' +
        '<b>' + one(1e4 * r) + '<i>ATONE a year</i></b><span>' + pct(r) + ' APR</span></div>'; };
      return '<div class=mv-cmp>' +
        card('Largest validator', rk(big[3]) + ' ' + esc(nm(big[3])), rate(big[3], 1e10), '') +
        card('Autopilot', '&nbsp;', hi, ' g') +
        card('Smallest validator', rk(small[3]) + ' ' + esc(nm(small[3])), rate(small[3], 1e10), '') + '</div>';
    };
    /* the title row carries the state's chip and, in the top right corner, its one action (operator, 2026-09-30) */
    var top = function(eb, chip, cls, act){ return '<div class=mv-top><h3 class=mv-h>Your move</h3><em>' + eb + '</em>' + (chip ? '<span class="mv-chip ' + cls + '">' + chip + '</span>' : '') + (act || '') + '</div>'; };
    var btn = function(a, label){ return '<button class="sv-btn go mv-go mv-tgo" type=button data-act=' + a + '>' + label + '</button>'; };
    /* Autopilot on: the corner counts down to its next run, 00:00 or 12:00 UTC (operator, 2026-10-01); the digits are
       filled by apTick() so the stage's HTML stays the same between draws */
    /* Autopilot on: no countdown in Your move's title row (operator, 2026-10-17: "no need when active once"); the corner
       holds Stake more instead, in every state, whenever the wallet holds ATONE to stake: Autopilot makes the moves,
       staking more is the reader's one action. Wide screens then drop the sentence's own Stake more link (it would say
       it twice); phones keep that link and their boxes' Stake, and do not show the corner button */
    var ACTIVE = window.__BAL && window.__BAL.uatone > 0 ? '<button class="sv-btn go mv-smore" type=button data-act=stake>Stake more<svg viewBox="0 0 24 24" aria-hidden=true><path d="M4 12h15M13 6l6 6-6 6"/></svg></button>' : '';
    /* the set chart in every state (operator, 2026-09-30): where this wallet's stake sits, lit on the set */
    var mineIds = function(){ var o = {}; (pos && pos.rows || []).forEach(function(r){ if(r.x >= 1e5 && !r.inactive) o[r.id] = 1; }); return o; };
    var nowOn = function(){
      /* dust a redelegation leaves behind (under 0.1 ATONE) is not a position */
      var rows = pos.rows.filter(function(r){ return r.x >= 1e5; }).sort(function(x, y){ return y.x - x.x; });
      /* unstakings too, tagged, their end date where the APR is (operator, 2026-11-03) */
      var d2 = function(t){ var x = new Date(t); return x.getUTCDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][x.getUTCMonth()] + ' ' + String(x.getUTCFullYear()).slice(2); };
      /* where the APR stands: its Cancel, the same card as Pro's row (operator, 2026-11-03) */
      var un = (window.__UNB || []).map(function(u, k){ return { id: u.op, rank: rk(u.op) || 'out', name: u.m, sub: '<b class=mv-unw>unstaking </b>' + d2(u.until), amt: fmt(u.amt), apr: '<button type=button class=mv-uc data-act=unbone data-u="' + k + '">Cancel</button>' }; });
      return '<div class=mv-box><div class=mv-nh><em>Now on</em>' + unbLine(true) + '</div>' + mvRows(rows.map(function(r){ return { id: r.id, rank: r.inactive ? 'out' : rk(r.id), name: r.m, amt: fmt(r.x), apr: r.inactive ? '0%' : pct(r.rate) }; }).concat(un), 'g', 'validators', 'now') + '</div>';
    };
    var you = '';
    if(a){
      var bal = window.__BAL, mine = pos && pos.rows.length, rs = !!(at && at.restake);
      /* testnet: the faucet, as the wide wallet column has it (operator, 2026-10-02: "no faucet on phone?") */
      you = '<div class=mv-you>' + balBoxes(false) + (root.getAttribute("data-net") === "testnet" ? faucetBox(a) : '') +
        '<div class=mv-ysw>' + youSwitch("youauto", "Autopilot", auto, "", !mine) + youSwitch("restakesw", "Restake", rs, "", !mine) + '</div></div>';
    }
    var h;
    if(!a){
      /* disconnected: the corner holds Activate Autopilot, greyed; on hover it says why (operator, 2026-09-30) */
      h = top('', '', '', '') +   /* no Activate Autopilot without a wallet (operator, 2026-11-03) */
        (hi ? '<div class=mv-hl><b>About ' + pct(hi) + ' APR</b><span class=mv-ref>with Autopilot, for 10,000 ATONE</span></div>' : '') + cmp() + mvSet({}, {});
    } else if(!pos){
      h = top('') + '<div class=mv-hl><b>Reading your stake…</b></div>';
    } else if(!pos.rows.length){
      /* a wallet with no ATONE to stake starts with Buy where Buy is on (operator, 2026-10-15), else with Stake ATONE */
      var none = BUY() && !(window.__BAL && window.__BAL.uatone >= 1e6);
      h = top('', 'Nothing staked', 'q', none ? btn('buy', 'Buy ATONE') : btn('stake', 'Stake ATONE')) +
        '<div class=mv-hl><b>' + (none ? 'Get ATONE to start earning' : 'Stake to start earning') + '</b>' +
        /* the cards below are each 10,000 ATONE's year, so the line names the amount as the disconnected one does
           (operator, 2026-10-17: "10k atone reference is no where like it is on disconnected state") */
        (none ? '<span>Bought from the Osmosis pool, home in one signature</span>' : hi ? '<span class=mv-ref>About ' + pct(hi) + ' APR with Autopilot, for 10,000 ATONE</span>' : '') + unbLine() + '</div>' + cmp() + mvSet({}, {});
    } else {
      var plan = planNow(pos), offer = plan && plan.after != null && plan.msgs && plan.msgs.length;
      var direct = !!(window.__canGrant && window.__canGrant());
      /* Stake more: a text link right after the state's own sentence, whenever any ATONE is available, on the screens
         with no move to make: cooling down and at its best (operator, 2026-10-15: a wallet with a little fresh stake
         beside its locked stake read At its best and lost the link; not while a move is available, the move comes first) */
      var more = window.__BAL && window.__BAL.uatone > 0 && at && at.known ? ' <button type=button class=mv-stk data-act=stake>Stake more<svg viewBox="0 0 24 24" aria-hidden=true><path d="M4 12h15M13 6l6 6-6 6"/></svg></button>' : '';
      /* the sentence under the headline; with the link, the words sit in their own box so a phone can shorten them
         and never the link */
      var line = function(t){ return more ? '<span class=mv-sline><span class=mv-tx>' + t + '</span>' + more + '</span>' : '<span>' + t + '</span>'; };
      if(offer){
        var fr = {}, to = {}, moved = 0;
        plan.msgs.forEach(function(m){ fr[m.from] = (fr[m.from] || 0) + m.amt; to[m.to] = (to[m.to] || 0) + m.amt; moved += m.amt; });
        var src = {}, dst = {};
        var fL = Object.keys(fr).sort(function(x, y){ return fr[y] - fr[x]; }).map(function(id){ src[id] = 1; return { id: id, rank: rk(id), name: nm(id), amt: fmt(fr[id]), apr: pct(rate(id)) }; });
        var tL = Object.keys(to).sort(function(x, y){ return to[y] - to[x]; }).map(function(id){ dst[id] = 1; return { id: id, rank: rk(id), name: nm(id), amt: '+' + fmt(to[id]), apr: pct(rate(id, to[id])) }; });
        var lock = pos.locked >= 1e6 ? '<div class=mv-lock>' + fmt(pos.locked) + ' ATONE is under redelegate lock until ' + day(pos.until) + '</div>' : '';
        /* stake leaving a jailed-often validator may earn less where it goes (that move has no gain test): the figure carries
           its own sign, as the path line's does, and the green and "Best today" are for a gain only (operator, 2026-12-22) */
        var less = plan.gain < 0;
        h = top(less ? '' : 'Best today', auto ? '' : 'Ready, 1 approval', 'ok', !(at && at.known) ? '' : auto ? ACTIVE : btn('opt', direct ? 'Activate Autopilot' : 'Redelegate ' + fmt(moved) + ' ATONE')) +
          '<div class=mv-hl><b class=' + (less ? 'a' : 'g') + '>' + (less ? '\u2212' : '+') + one(Math.abs(plan.gain)) + ' ATONE a year</b><span>The same ' + fmt(moved) + ' ATONE, from <i class=' + (less ? 'g' : 'a') + '>' + pct(plan.mnow != null ? plan.mnow : plan.now) + '</i> to <i class=' + (less ? 'a' : 'g') + '>' + pct(plan.mafter != null ? plan.mafter : plan.after) + '</i> APR</span>' + lock + unbLine() + '</div>' +   /* no Now on in this state: the summary stays under the sentence. The moved stake's own APR (operator, 2026-10-01) */
          '<div class=mv-flow><div class=mv-box><em>From, ' + fL.length + ' validator' + (fL.length === 1 ? '' : 's') + '</em>' + mvRows(fL, 'a', 'validators', 'from') + '</div>' +
          '<div class=mv-arr aria-hidden=true><svg viewBox="0 0 44 20"><path d="M2 10h38M32 3l8 7-8 7"/></svg></div>' +
          '<div class=mv-box><em>To, ' + tL.length + ' validator' + (tL.length === 1 ? '' : 's') + '</em>' + mvRows(tL, 'g', 'validators', 'to') + '</div></div>' +
          mvSet(src, dst);
      } else if(pos.free < 1e6 && pos.locked >= 1e6){
        var t1 = pos.until || Date.now(), t0 = t1 - 21 * 864e5, k = Math.min(21, Math.max(1, Math.ceil((Date.now() - t0) / 864e5)));
        var cells = ''; for(var i = 1; i <= 21; i++) cells += '<i' + (i <= k ? ' class=on' : '') + '></i>';
        var hist = at && at.report && at.report.history && at.report.history.length ? at.report.history[0] : null;
        /* no Day k of 21 chip (operator, 2026-10-15: "too redundant"): the 21-day strip below already counts it */
        h = top(auto ? 'Moved. Autopilot is active' : 'Moved. Cooling down', '', '', !(at && at.known) ? '' : auto ? ACTIVE : btn('youauto', 'Activate Autopilot')) +
          /* the one move open while the stake cools down: staking what sits in the wallet (operator, 2026-10-04) */
          '<div class=mv-hl><b class=g>Earning ' + pct(pos.rate) + '</b>' + line('Free to move again on <b>' + day(t1) + '</b>.') + '</div>' +
          /* the 21-day line sits beside the title, and the cycle boxes are gone (operator, 2026-11-03): the room goes to Now on */
          '<div class=mv-days><div class=mv-dh><span>Cooling down<small class=mv-dn>The chain holds redelegated stake for 21 days.</small></span><span>' + day(t0) + ' to ' + day(t1) + '</span></div><div class=mv-dc>' + cells + '</div></div>' + nowOn() +
          mvSet({}, mineIds());
      } else {
        h = top('Your stake today', 'At its best', 'ok', !(at && at.known) ? '' : auto ? ACTIVE : btn('youauto', 'Activate Autopilot')) +
          '<div class=mv-hl><b class=g>Earning ' + pct(pos.rate) + '</b>' + line('No move earns 3 APR points more today.' + (auto ? '<span class=mv-wide> Autopilot checks again every 12 hours.</span>' : '')) +
          /* the same lock note as the offer's, in the same place (operator, 2026-10-01) */
          (pos.locked >= 1e6 ? '<div class=mv-lock>' + fmt(pos.locked) + ' ATONE is under redelegate lock until ' + day(pos.until) + '</div>' : '') + '</div>' +
          nowOn() + mvSet({}, mineIds());
      }
    }
    put("mv-stage", you + h);
    mvFit();
    apTick();
  }
  /* under the state's sentence, in every state (operator, 2026-11-03): what is unstaking, in one line that never wraps,
     and Cancel - the same card as the rows above Pro's list, every entry ticked */
  function unbLine(inBox){
    var U = window.__UNB || []; if(!U.length) return '';
    var t = 0, e = 0; U.forEach(function(u){ t += u.amt; e = Math.max(e, u.until); });
    var d = window.__dayFull ? window.__dayFull(e) : '';
    if(inBox) return '<span class=mv-nu><span class=mv-nut><b>' + fmt(t) + ' ATONE</b> unstaking <b>' + d + '</b></span></span>';
    return '<span class="mv-sline mv-unb"><span class=mv-tx><b>' + fmt(t) + ' ATONE</b> unstaking <b>' + d + '</b>.</span> <button type=button class=mv-stk data-act=unbcancel>Cancel<svg viewBox="0 0 24 24" aria-hidden=true><path d="M4 12h15M13 6l6 6-6 6"/></svg></button></span>';
  }
  /* the time left to Autopilot's next run, h:mm:ss, in every countdown on the page */
  function apTick(){
    var els = document.querySelectorAll(".mv-cd"); if(!els.length) return;
    var left = Math.max(0, Math.ceil(((Math.floor(Date.now() / 432e5) + 1) * 432e5 - Date.now()) / 1000));
    var t = Math.floor(left / 3600) + ":" + ("0" + Math.floor(left % 3600 / 60)).slice(-2) + ":" + ("0" + left % 60).slice(-2);
    Array.prototype.forEach.call(els, function(e){ if(e.textContent !== t) e.textContent = t; });
  }
  setInterval(apTick, 1000);

  function render(){
    if(window.__rerate) window.__rerate();
    homeDoor();
    selfBand();
    drawHead();
    drawOne();
    if(root.getAttribute("data-sv") === "dashboard/self"){ put("sd-mstrip", wstrip()); fitBoxes(E("sd-mstrip")); }
    if(root.getAttribute("data-tab") !== "dele" || root.getAttribute("data-ui") !== "simple") return;
    var s = screen();
    if(s === "over") drawOver();
    else if(s === "sign") drawSign();
    else if(s === "prop") drawProp();
    else if(s === "act") drawAct();
    else if(s === "eco") drawEco();
    else if(s === "govs") drawGovs();
    else if(s === "props") drawProps();
    else if(s === "daos") drawDaos();
    else if(s === "cons") drawCons();
    else drawNet();
    railFit();
  }
  /* phones: every Network rail's three readouts sit on one row; a figure steps its type down until it fits its third
     (operator, 2026-10-17: "3 boxes could be in one row ... adjust sizes and fix in one row") */
  function railFit(){
    if(!(window.matchMedia && matchMedia("(max-width:620px)").matches)) return;
    Array.prototype.forEach.call(document.querySelectorAll(".sv-rail .sv-rd>b, .sv-rail .sv-rd>em"), function(x){
      if(!x.clientWidth) return;
      x.style.fontSize = "";
      var fs = parseFloat(getComputedStyle(x).fontSize), min = x.tagName === "EM" ? 6 : 10;
      while(x.scrollWidth > x.clientWidth + 1 && fs > min){ fs -= 0.25; x.style.fontSize = fs + "px"; }
    });
  }
  window.addEventListener("resize", railFit);
  function schedule(){
    if(pending) return;
    pending = true; requestAnimationFrame(function(){ pending = false; render(); });
  }

  /* The shell (shell.js) owns which dashboard view is open - it is a level-2 tab with its
     own route - and calls this with the view as the version switch has it: a simple screen,
     or the advanced one. th_svs keeps the screen for a visit that arrives with no route. */
  window.__dashView = function(ui, scr){
    if(ui === "simple"){ root.setAttribute("data-ui", "simple"); if(scr) root.setAttribute("data-svs", scr); }
    else root.removeAttribute("data-ui");
    /* this only remembers the screen */
    try{ if(scr) localStorage.setItem("th_svs", scr); }catch(e){}
    render();
  };

  function onClick(ev){
    /* phones and tablets: the whole Autopilot or Restake box answers a tap, not only its switch (operator, 2026-10-15);
       a box that cannot be used (nothing staked, no wallet) stays still */
    var swb = ev.target.closest && ev.target.closest(".mv-ysw .you-sw");
    if(swb && !ev.target.closest(".you-tg")){ var tg = swb.querySelector(".you-tg[data-act]"); if(tg) tg.click(); return; }
    if(ev.target.closest && ev.target.closest("td.ck, th.ck")) return;         /* a list's box ticks; it opens nothing */
    var t = ev.target.closest ? ev.target.closest("[data-act],[data-f],[data-v],[data-gv]") : null;
    if(!t) return;
    var act = t.dataset.act;
    if(!act && t.dataset.gv){ govCard(t.dataset.gv); return; }
    if(act === "opt"){
      /* one way in to Autopilot (operator, 2026-10-08): Activate Autopilot opens its rules first, as the Hands-free
         switch does; the rules' Activate then takes today's moves, if there are any, to the Outcome card. A wallet that
         cannot grant reads Redelegate here and signs exactly the moves the stage shows */
      var pl = planNow(window.__POS), ai = window.__atInfo ? window.__atInfo() : null;
      if(!(ai && ai.grant) && window.__canGrant && window.__canGrant()){ youAuto(); return; }
      if(pl && window.__signMoves) window.__signMoves(pl, false);
      return;
    }
    if(act === "youauto"){ youAuto(); return; }
    if(act === "connect"){ var cb = E("svconn"); if(cb) cb.click(); return; }
    if(act === "faucet"){ faucetGo(t.dataset.t); return; }
    if(act === "mvmore"){ mvToggle(t); return; }
    if(act === "restakesw"){ rsOpen(); return; }
    if(act === "wtalerts"){ if(t.getAttribute("aria-disabled") !== "true") wtOpen(); return; }
    /* Stake goes to StakePilot (operator, 2026-10-15); its "choose validators myself" link opens the manual list */
    if(act === "unbcancel"){ if(window.__cancelUnb) window.__cancelUnb(null); return; }
    if(act === "unbone"){ if(window.__cancelUnb) window.__cancelUnb(+t.dataset.u); return; }
    if(act === "stake"){ if(window.__pilot && window.__ADDR){ window.__pilot(); return; } var sb = E("stbtn"); if(sb) sb.click(); return; }
    if(act === "mint"){ if(window.__mint) window.__mint(); return; }
    if(act === "buy"){ if(BUY() && window.__buy) window.__buy(); return; }
    if(act === "activity"){ actOpen(); return; }
    if(act === "claim"){ if(window.__claim) window.__claim(); return; }
    /* Pro's Stake and Unstake in its balance boxes (phones and tablets): the cards its own buttons open */
    if(act === "prostake"){ var psb = E("stbtn"); if(psb) psb.click(); return; }
    if(act === "unstake"){ var pub = E("unbtn"); if(pub) pub.click(); return; }
    if(act === "vote"){ ev.stopPropagation(); voteSend(t, +t.dataset.pid, +t.dataset.opt); return; }
    if(act === "gfollow"){ govSend(t, { type: "atomone/v1/MsgDelegateGovernor", value: { delegator_address: window.__ADDR, governor_address: t.dataset.g } }); return; }
    if(act === "greg"){ govForm(); return; }
    if(act === "gvinact"){ GV.inopen = !GV.inopen; render(); return; }
    if(act === "gvalert"){ govAlerts(t.dataset.a); return; }
    if(act === "grclose"){ grClose(); return; }
    if(act === "grsend"){
      var gv = grVals(), gd = {}, gme = myGovRec();
      Object.keys(gv).forEach(function(k){ if(gv[k]) gd[k] = gv[k]; });
      govSend(t, { type: gme ? "atomone/v1/MsgEditGovernor" : "atomone/v1/MsgCreateGovernor", value: { address: window.__ADDR, description: gd } }, grClose);
      return;
    }
    if(act === "gstop"){ govSend(t, { type: "atomone/v1/MsgUndelegateGovernor", value: { delegator_address: window.__ADDR } }); return; }
    if(act === "bwin"){ BW = t.dataset.w === "10k" || t.dataset.w === "all" ? t.dataset.w : "100"; try{ localStorage.setItem("th_bw", BW); }catch(e){} drawAct(); return; }
    if(act === "awin"){ AW = t.dataset.w === "30d" || t.dataset.w === "all" ? t.dataset.w : "24h"; try{ localStorage.setItem("th_aw", AW); }catch(e){} drawAct(); return; }
    if(act === "pwin"){ PW = t.dataset.w === "all" ? "all" : "24h"; try{ localStorage.setItem("th_pw", PW); }catch(e){} drawProp(); return; }
    if(act === "refresh"){
      if(window.__refreshPos){ t.classList.add("busy"); window.__refreshPos().then(function(){ t.classList.remove("busy"); render(); }); }
      else { var rf = E("wrefresh"); if(rf) rf.click(); }
      return;
    }
    if(act === "autopilot"){ var ab = E("atbtn"); if(ab) ab.click(); return; }
    /* restake is part of the Autopilot grant: its setup opens with restake set to Yes */
    if(act === "restake"){ var rb = E("atbtn"); if(rb) rb.click(); setTimeout(function(){ var y = document.querySelector('#atrsk [data-r="1"]'); if(y && y.getAttribute("aria-pressed") !== "true") y.click(); }, 60); return; }
    if(act === "connect"){ var cb = E("svconn"); if(cb){ ev.stopPropagation(); cb.click(); } return; }
    if(t.dataset.v && window.__vshow) window.__vshow(t.dataset.v);
  }
  function onKey(ev){
    if(ev.key !== "Enter" && ev.key !== " ") return;
    var rt = ev.target.closest ? ev.target.closest(".sv-chip[data-route],.sv-vr[data-route]") : null;
    if(rt && window.__shellGo){ ev.preventDefault(); window.__shellGo(rt.getAttribute("data-route")); return; }
    var gv = ev.target.closest ? ev.target.closest("[data-gv]") : null;
    if(gv && ev.target === gv){ ev.preventDefault(); govCard(gv.dataset.gv); return; }
    var t = ev.target.closest ? ev.target.closest("[data-v]") : null;
    if(!t || !window.__vshow) return;
    ev.preventDefault(); window.__vshow(t.dataset.v);
  }
  sv.addEventListener("click", onClick);
  /* an open list's foot fade follows its scroll (scroll does not bubble: caught on the way down) */
  var mvs = E("mv-stage"); if(mvs) mvs.addEventListener("scroll", function(ev){ var t = ev.target; if(t && t.classList && t.classList.contains("mv-rows")) mvEnd(t); }, true);
  /* the one screen's two columns: YOU shares the dashboard's actions (claim, restake); its Autopilot
     switch opens the setup when off and the Autopilot view when on. A PATH routes like a header tab. */
  var youEl = E("you"), pathsEl = E("paths");
  /* the fold handles: an attribute on <html> each, never stored - every load starts open */
  [["youc", "data-youc", "wallet column"], ["railc", "data-railc", "paths"]].forEach(function(f){
    var h = E(f[0]); if(!h) return;
    h.addEventListener("click", function(){
      var on = !root.hasAttribute(f[1]);
      if(on) root.setAttribute(f[1], ""); else root.removeAttribute(f[1]);
      h.setAttribute("aria-expanded", on ? "false" : "true");
      h.setAttribute("aria-label", (on ? "Open the " : "Fold the ") + f[2]);
      window.dispatchEvent(new Event("resize"));      /* panes that measure their room measure again */
    });
  });
  if(youEl) youEl.addEventListener("click", function(ev){
    var t = ev.target.closest ? ev.target.closest("[data-act]") : null;
    if(t && t.dataset.act === "youauto"){ youAuto(); return; }
    onClick(ev);
  });
  if(pathsEl) pathsEl.addEventListener("click", function(ev){
    var b = ev.target.closest ? ev.target.closest("[data-route]") : null;
    if(b && window.__shellGo) window.__shellGo(b.getAttribute("data-route"));
  });
  /* a route change moves the lit path: the shell stamps the section and view on <html> */
  new MutationObserver(function(){ drawOne(); }).observe(root, { attributes: true, attributeFilter: ["data-sec", "data-sv", "data-pro"] });
  var mstrip = E("sd-mstrip"); if(mstrip) mstrip.addEventListener("click", onClick);   /* Manage's copy of the strip */
  sv.addEventListener("keydown", onKey);

  /* the pill's two controls: the address copies, the icon disconnects - no menu */
  var cp = E("svcopy"), out = E("svout"), cpT = 0;
  if(cp) cp.addEventListener("click", function(){ if(window.__ADDR && window.copyText) window.copyText(window.__ADDR, function(){
    cp.classList.add("done"); cp.title = "Copied"; clearTimeout(cpT);
    cpT = setTimeout(function(){ cp.classList.remove("done"); cp.title = "Copy address"; }, 1400); }); });
  if(out) out.addEventListener("click", function(){ if(window.__wdisconnect) window.__wdisconnect(); setTimeout(render, 0); });

  /* a theme switch redraws everything: the heat colours are chosen per theme when drawn, so a
     screen drawn at night kept night's pale inks on day's paper until the next change */
  new MutationObserver(function(){ LASTH = {}; HB.key = null; render(); }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  /* every figure follows the dashboard's own redraw, and the height ticks on its own */
  window.addEventListener("thermo:draw", schedule);
  /* a turned phone gets the other table markup at once, not at the next block */
  var rzT = 0; window.addEventListener("resize", function(){ clearTimeout(rzT); rzT = setTimeout(schedule, 150); });
  window.addEventListener("thermo:live", schedule);
  setInterval(function(){ if(root.getAttribute("data-ui") === "simple" && screen() === "over") schedule(); }, 15000);
  render();
})();
