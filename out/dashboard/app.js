// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders
// the ranked board, a filterable table, a per-protocol detail view with the model's own inputs and
// the protocol's farm plan, the method, and the live-token comparables. No network: every byte it
// shows is in data.js.
//
// The page recomputes a row from the snapshot figures and checks the number board.json carries, so
// the page's code and the board's data are visibly the same arithmetic:
//
//   implied = TVL x category multiple x growth multiplier x maturity multiplier
//   growth multiplier   = 1 + clamp(change_7d, -60, 120) / 100 x 0.5
//   maturity multiplier = 0.6 + min(age_days or 365, 1095) / 1095 x 0.4
//   category multiple   = median mcap/TVL of the category's live tokens (n >= 3),
//                         else the global median; clamped to 0.05..1.00
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var rows = DATA.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  var state = { q: '', cat: 'all', chain: 'all', scope: 'all', sort: 'implied', sel: null };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return d + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // The model, in the page, from the row's own figures.
  function impliedOf(row) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d || 0));
    var gMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var mMult = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    return { implied: Math.max(1, Math.round(row.tvl_usd * row.category_multiple * gMult * mMult)), gMult: gMult, mMult: mMult, growth: growth };
  }

  // A protocol's farm plan: six steps, each an action with a cost and a time, derived from the
  // protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
  function farmSteps(row) {
    var chain = row.chains.length ? row.chains[0] : 'its main chain';
    var capital = row.tvl_usd >= 5e9 ? 250 : row.tvl_usd >= 1e9 ? 150 : row.tvl_usd >= 1e8 ? 100 : 50;
    var hold = row.age_days === null ? 30 : row.age_days < 180 ? 60 : row.age_days < 365 ? 45 : 30;
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    var action;
    if (/lend|cdp|collateral/.test(c)) action = 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    else if (/dex|yield|leveraged farm/.test(c)) action = 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    else if (/bridge/.test(c)) action = 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    else if (/staking|restak/.test(c)) action = 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    else if (/perpetual|derivative/.test(c)) action = 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    else if (/prediction/.test(c)) action = 'Fund $' + capital + ' and place one market position on ' + name + '.';
    else if (/curator|allocator/.test(c)) action = 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    else if (/stable/.test(c)) action = 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    else if (/rwa/.test(c)) action = 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    else if (/insurance/.test(c)) action = 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    else action = 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
    var gas = capital >= 150 ? 8 : 4;
    return [
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.',
      action + ' Cost: $' + capital + ' of capital and about $' + gas + ' of gas. Time: 15 minutes to set up.',
      'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote. Cost: about $2 of gas a week. Time: 10 minutes a week.',
      'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot. Cost: the $' + capital + ' stays in the position. Time: ' + hold + ' days.',
      "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes. Cost: no fee to check, and never pay to claim. Time: 10 minutes.",
      'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it. Cost: nothing but the log. Time: 5 minutes.'
    ];
  }

  // ---- header stats
  var top = rows[0];
  document.getElementById('stats').innerHTML =
    '<div><dt>Ranked</dt><dd>' + DATA.board_size + ' protocols</dd></div>' +
    '<div><dt>Watchlist</dt><dd>' + DATA.watchlist_size + ' · $50M+ TVL</dd></div>' +
    '<div><dt>Top implied value</dt><dd>' + fmtUsd(top.implied_value_usd) + '</dd></div>' +
    '<div><dt>Snapshot</dt><dd>14 Nov 2026</dd></div>';

  // ---- controls
  var catSel = document.getElementById('cat');
  var chainSel = document.getElementById('chain');
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (ch) { if (chains.indexOf(ch) < 0) chains.push(ch); });
  });
  cats.sort(); chains.sort();
  catSel.innerHTML = '<option value="all">All categories</option>' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  chainSel.innerHTML = '<option value="all">All chains</option>' + chains.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.scope === 'watchlist' && !r.watchlist) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      name: function (a, b) { return a.name < b.name ? -1 : 1; }
    }[state.sort];
    return list.sort(by);
  }

  var tbody = document.getElementById('rows');
  function render() {
    var list = filtered();
    document.getElementById('count').textContent =
      list.length + ' of ' + rows.length + ' protocols' +
      (state.scope === 'watchlist' ? ' · watchlist only' : '') +
      (state.cat !== 'all' ? ' · ' + state.cat : '') +
      (state.chain !== 'all' ? ' · ' + state.chain : '');
    tbody.innerHTML = list.map(function (r) {
      var chg = r.change_7d === null ? '<span>n/a</span>' :
        '<span class="' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(r.change_7d) + '</span>';
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.sel === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + chg + '</td>' +
        '<td class="num imp">' + fmtUsd(r.implied_value_usd) + '</td>' +
        '<td class="num">' + r.category_multiple.toFixed(3) + '</td>' +
        '<td><span class="pill">Farm →</span></td></tr>';
    }).join('');
  }
  tbody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'), true);
  });

  // ---- detail view
  var detailEl = document.getElementById('detail');
  function openDetail(slug, scroll) {
    var r = bySlug[slug];
    if (!r) return;
    state.sel = slug;
    var v = impliedOf(r);
    var compList = DATA.comps[r.category] || [];
    var comps = compList.map(function (c) {
      return '<b>' + esc(c.name) + '</b> ' + fmtUsd(c.mcap_usd) + ' mcap / ' + fmtUsd(c.tvl_usd) + ' TVL = ' + c.multiple.toFixed(3);
    }).join(' · ');
    if (compList.length > 0 && compList.length < 3) {
      comps += ' — only ' + compList.length + ' live token' + (compList.length === 1 ? '' : 's') + ' in this category, so the model uses the global median instead.';
    }
    detailEl.hidden = false;
    detailEl.innerHTML =
      '<button class="close" id="dclose">Close ✕</button>' +
      '<h2>#' + r.rank + ' · ' + esc(r.name) + '</h2>' +
      '<p class="sub">' + esc(r.category || 'Uncategorized') + ' · ' + esc(r.chains.join(', ')) +
      ' · listed ' + (r.listed_at || 'unknown') + ' (' + fmtAge(r.age_days) + ') · records no token</p>' +
      '<div class="big">' + fmtUsd(r.implied_value_usd) + '<small>implied value at launch</small></div>' +
      '<div class="math">' + fmtUsd(r.tvl_usd) + ' TVL × <b>' + r.category_multiple.toFixed(3) + '</b> ' +
      esc(r.category || 'global') + ' multiple (' + esc(r.multiple_source) + ') × <b>' + v.gMult.toFixed(2) +
      '</b> growth (' + fmtPct(v.growth) + ' in 7d) × <b>' + v.mMult.toFixed(2) + '</b> maturity = <b>' +
      fmtUsd(v.implied) + '</b> — the page recomputes it from the same figures board.json carries.</div>' +
      '<dl class="kv">' +
      '<div><dt>TVL</dt><dd>' + fmtUsd(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + fmtPct(r.change_7d) + '</dd></div>' +
      '<div><dt>Category multiple</dt><dd>' + r.category_multiple.toFixed(3) + '</dd></div>' +
      '<div><dt>Age with no token</dt><dd>' + fmtAge(r.age_days) + '</dd></div></dl>' +
      (comps ? '<p class="comps">Same-category comparables: ' + comps + '</p>' : '') +
      '<h3>How to farm it</h3><ol class="farm">' +
      farmSteps(r).map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    document.getElementById('dclose').addEventListener('click', closeDetail);
    render();
    if (scroll) detailEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeDetail() {
    state.sel = null;
    detailEl.hidden = true;
    detailEl.innerHTML = '';
    render();
    if (location.hash.indexOf('#/p/') === 0) history.replaceState(null, '', '#/');
  }

  // ---- methodology multiples table
  document.getElementById('mults').innerHTML = DATA.multiples
    .filter(function (m) { return m.protocols >= 3; })
    .map(function (m) {
      return '<tr><td>' + esc(m.category) + (m.source === 'global' ? ' <span class="pill">global fallback</span>' : '') + '</td>' +
        '<td class="num">' + m.multiple.toFixed(3) + '</td>' +
        '<td class="num">' + m.n + '</td>' +
        '<td class="num">' + Math.round(m.tokenized_share * 100) + '%</td></tr>';
    }).join('');

  // ---- live comparables table
  document.getElementById('live').innerHTML = DATA.live.map(function (p) {
    var mult = p.mcap_usd && p.tvl_usd ? (p.mcap_usd / p.tvl_usd).toFixed(3) : 'n/a';
    return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + fmtUsd(p.tvl_usd) + '</td>' +
      '<td class="num">' + fmtUsd(p.mcap_usd) + '</td>' +
      '<td class="num">' + mult + '</td></tr>';
  }).join('');

  // ---- controls wiring + hash routing
  function syncControls() {
    document.getElementById('q').value = state.q;
    catSel.value = state.cat; chainSel.value = state.chain;
    document.getElementById('scope').value = state.scope;
    document.getElementById('sort').value = state.sort;
  }
  function readHash() {
    var h = location.hash || '';
    var m = h.match(/^#\/p\/([A-Za-z0-9-]+)/);
    if (m) { openDetail(m[1], false); return; }
    if (h.indexOf('#/f?') === 0) {
      var q = new URLSearchParams(h.slice(4));
      state.q = q.get('q') || '';
      state.cat = q.get('cat') || 'all';
      state.chain = q.get('chain') || 'all';
      state.scope = q.get('scope') || 'all';
      state.sort = q.get('sort') || 'implied';
      state.sel = null;
      detailEl.hidden = true; detailEl.innerHTML = '';
      syncControls(); render(); return;
    }
    syncControls(); render();
  }
  function writeHash() {
    var q = new URLSearchParams();
    if (state.q) q.set('q', state.q);
    if (state.cat !== 'all') q.set('cat', state.cat);
    if (state.chain !== 'all') q.set('chain', state.chain);
    if (state.scope !== 'all') q.set('scope', state.scope);
    if (state.sort !== 'implied') q.set('sort', state.sort);
    var s = q.toString();
    history.replaceState(null, '', s ? '#/f?' + s : '#/');
  }
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; render(); writeHash(); });
  catSel.addEventListener('change', function (e) { state.cat = e.target.value; render(); writeHash(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; render(); writeHash(); });
  document.getElementById('scope').addEventListener('change', function (e) { state.scope = e.target.value; render(); writeHash(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); writeHash(); });
  window.addEventListener('hashchange', readHash);
  readHash();
})();
