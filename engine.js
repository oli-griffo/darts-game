/* Darts game engine. Pure logic, no DOM.
   A game is (cfg, events). Everything on screen is derived by replaying the events,
   so undo = drop the last event, and any input source (tap board, keypad, camera)
   only has to produce the same two event shapes:
     {t:'dart', seg:1..20|25, mult:0..3, x?, y?}   mult 0 = miss, seg 25 mult 2 = bullseye
     {t:'next'}                                     darts collected, next player            */
(function (root) {
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const val = d => (d.mult ? (d.seg === 25 ? 25 : d.seg) * d.mult : 0);
  const label = d => !d.mult ? 'Miss' : d.seg === 25 ? (d.mult === 2 ? 'Bull' : '25') : ({ 1: '', 2: 'D', 3: 'T' })[d.mult] + d.seg;

  /* ---------- checkout maths ---------- */
  const ALL = [];
  for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) ALL.push({ seg: n, mult: m });
  ALL.push({ seg: 25, mult: 1 }, { seg: 25, mult: 2 });
  const DOUBLES = ALL.filter(d => d.mult === 2);
  const DPREF = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 25, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];
  const finalCost = (d, dbl) => (dbl ? DPREF.indexOf(d.seg) * 3 : (d.mult === 1 ? 0 : d.mult === 3 ? 5 : 8));
  const setupCost = d => {
    if (d.seg === 25) return d.mult === 2 ? 12 : 6;
    if (d.mult === 3) return ({ 20: 0, 19: 1, 18: 2, 17: 2 })[d.seg] ?? 4;
    if (d.mult === 2) return 7;
    return d.seg >= 10 ? 1 : 2;
  };
  const memo = new Map();
  // Fewest darts first, then nicest double, then easiest set-up darts.
  function checkout(rem, darts = 3, dbl = true) {
    const key = rem + ':' + darts + ':' + dbl;
    if (memo.has(key)) return memo.get(key);
    let best = null;
    const finals = dbl ? DOUBLES : ALL;
    const consider = (setup, f) => {
      const c = finalCost(f, dbl) + setup.reduce((a, d) => a + setupCost(d), 0);
      if (!best || c < best.c) best = { c, route: [...setup].sort((a, b) => val(b) - val(a)).concat(f) };
    };
    for (let k = 1; k <= darts && !best; k++) {
      for (const f of finals) {
        const r = rem - val(f);
        if (k === 1) { if (r === 0) consider([], f); continue; }
        if (r <= 0) continue;
        for (let i = 0; i < ALL.length; i++) {
          const a = ALL[i];
          if (k === 2) { if (val(a) === r) consider([a], f); continue; }
          for (let j = i; j < ALL.length; j++) if (val(a) + val(ALL[j]) === r) consider([a, ALL[j]], f);
        }
      }
    }
    const out = best ? best.route : null;
    memo.set(key, out);
    return out;
  }
  // No finish this visit: which single dart leaves the best next visit?
  function setupShot(rem, dbl = true) {
    if (rem > 170 + 60) return { seg: 20, mult: 3 };
    let best = null;
    for (const d of ALL) {
      const L = rem - val(d);
      if (L < 2) continue;
      const co = checkout(L, 3, dbl);
      const c = co ? co.length * 60 + finalCost(co[co.length - 1], dbl) + setupCost(d) : 500 + setupCost(d) + L / 10;
      if (!best || c < best.c) best = { c, d };
    }
    return best ? best.d : { seg: 20, mult: 3 };
  }

  /* ---------- commentary (stub; can be swapped for AI later) ---------- */
  const LINES = {
    '180': ['ONE HUNDRED AND EIGHTYYY!', 'Maximum! Somebody call the neighbours.', 'Three in the bed. Frame that one.'],
    ton: ['Ton-plus. Lovely stuff.', 'Big visit, {n}. The board felt that.', 'Now we’re cooking.'],
    '26': ['26. Bed and breakfast, the most British score there is.', 'The classic 26. Tea and toast, anyone?'],
    low: ['Single figures. We’ll call that a sighter.', 'Hmm. The wall is safe, at least.'],
    miss3: ['Three misses. Is the board on the right wall?', 'All three in the surround. Bold strategy.'],
    bust: ['Bust! Back to {s}.', 'Oh no, too many. Bust.', 'Bust. Maths is hard, darts is harder.'],
    out: ['Game shot! {n} checks out on {v}.', 'That’s the leg! {v} to finish.'],
    bigout: ['WHAT a finish! {v} checkout from {n}!', 'Pub legend status: {v} out.'],
    close: ['{n} shuts the {x}s.', '{x}s closed. Door slammed.'],
    killer: ['{n} is now a KILLER. Everyone look busy.', 'Uh oh. {n} has the power.'],
    hit: ['{n} takes a life off {v}.', 'Ouch, {v} loses a life.'],
    own: ['{n} hits their own double. Self-sabotage!', 'Own goal from {n}.'],
    dead: ['{v} is OUT.', 'And {v} is gone. Pour them a consolation drink.'],
    step: ['Onto {x}.', 'Next up: {x}.'],
    win: ['{n} wins it!', 'And that’s the game. Take a bow, {n}.'],
  };
  function say(s, k, vars = {}) {
    const list = LINES[k];
    const line = list[(s.n * 7 + k.length) % list.length];
    s.feed.push({t: line.replace(/\{(\w)\}/g, (_, c) => vars[c] ?? ''), turn: s.turnId});
  }

  /* ---------- games ---------- */
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const GAMES = {
    x01: {
      name: c => String(c.start || 501),
      player: c => ({ score: c.start || 501, opened: !c.doubleIn, turnStart: c.start || 501 }),
      startTurn: (s, p) => { p.turnStart = p.score; },
      dart(s, p, d) {
        const c = s.cfg; let v = val(d);
        if (!p.opened) { if (d.mult === 2) p.opened = true; else v = 0; }
        const left = p.score - v;
        if (left < 0 || (c.doubleOut && left === 1) || (left === 0 && c.doubleOut && d.mult !== 2)) {
          p.score = p.turnStart; s.turn.over = true; s.turn.bust = true; say(s, 'bust', { s: p.score }); return;
        }
        p.score = left;
        const t = p.turnStart - p.score;
        if (left === 0) { s.winner = p.i; say(s, t >= 100 ? 'bigout' : 'out', { n: p.name, v: t }); return; }
        if (s.turn.darts.length === 3) {
          if (t === 180) say(s, '180'); else if (t >= 100) say(s, 'ton', { n: p.name });
          else if (t === 26) say(s, '26'); else if (t === 0) say(s, 'miss3'); else if (t < 10) say(s, 'low');
        }
      },
      big: p => p.score,
      sub: (p, s) => { const avg = p.darts ? ((s.cfg.start - p.score) / p.darts * 3).toFixed(1) : '0.0'; return 'avg ' + avg; },
      hint(s, p) {
        const c = s.cfg, left = 3 - s.turn.darts.length;
        if (!p.opened) return { aim: [{ seg: 20, mult: 2 }], text: 'Hit any double to start' };
        const co = checkout(p.score, left, c.doubleOut);
        if (co) return { aim: co, text: 'Checkout', checkout: true };
        if (p.score <= 170 + 60) { const d = setupShot(p.score, c.doubleOut); return { aim: [d], text: 'Leave ' + (p.score - val(d)) }; }
        return { aim: [{ seg: 20, mult: 3 }], text: 'Score big' };
      },
    },
    cricket: {
      name: () => 'Cricket',
      player: () => ({ marks: Object.fromEntries(CRICKET.map(n => [n, 0])), points: 0 }),
      dart(s, p, d) {
        if (!d.mult || !CRICKET.includes(d.seg)) return;
        const before = p.marks[d.seg], tot = before + d.mult;
        p.marks[d.seg] = Math.min(3, tot);
        const othersOpen = s.players.some(q => q !== p && q.marks[d.seg] < 3);
        if (tot > 3 && othersOpen) p.points += (tot - Math.max(3, before)) * (d.seg === 25 ? 25 : d.seg);
        if (before < 3 && tot >= 3) say(s, 'close', { n: p.name, x: d.seg === 25 ? 'Bull' : d.seg });
        const allClosed = CRICKET.every(n => p.marks[n] >= 3);
        if (allClosed && s.players.every(q => q === p || q.points <= p.points)) { s.winner = p.i; say(s, 'win', { n: p.name }); }
      },
      big: p => p.points,
      sub: p => CRICKET.filter(n => p.marks[n] >= 3).length + '/7 closed',
      hint(s, p) {
        const others = s.players.filter(q => q !== p);
        const lead = Math.max(...others.map(q => q.points));
        const scoreable = CRICKET.filter(n => p.marks[n] >= 3 && others.some(q => q.marks[n] < 3));
        const open = CRICKET.filter(n => p.marks[n] < 3);
        const t = d => (d === 25 ? { seg: 25, mult: 2 } : { seg: d, mult: 3 });
        if (scoreable.length && (p.points < lead || !open.length)) return { aim: [t(scoreable[0])], text: 'Score on ' + (scoreable[0] === 25 ? 'Bull' : scoreable[0] + 's') };
        if (open.length) return { aim: [t(open[0])], text: 'Close ' + (open[0] === 25 ? 'the Bull' : open[0] + 's') };
        return { aim: [], text: '' };
      },
    },
    clock: {
      name: () => 'Around the Clock',
      player: () => ({ target: 1 }),
      dart(s, p, d) {
        const tg = p.target > 20 ? 25 : p.target;
        if (!d.mult || d.seg !== tg) return;
        if (tg === 25) { p.target = 22; s.winner = p.i; say(s, 'win', { n: p.name }); return; }
        p.target = Math.min(21, p.target + (s.cfg.skip ? d.mult : 1));
        if (s.turn.darts.length < 3) say(s, 'step', { x: p.target > 20 ? 'the Bull' : p.target });
      },
      big: p => (p.target > 20 ? 'Bull' : p.target),
      sub: p => Math.min(20, p.target - 1) + '/21 done',
      hint: (s, p) => (p.target > 20 ? { aim: [{ seg: 25, mult: 2 }, { seg: 25, mult: 1 }], text: 'Hit the Bull to win' } : { aim: [{ seg: p.target, mult: 0 }], text: 'Any ' + p.target }),
    },
    killer: {
      name: () => 'Killer',
      player: (c, i) => ({ num: c.nums[i], lives: c.lives || 3, killer: false, out: false }),
      alive: p => !p.out,
      dart(s, p, d) {
        if (d.mult !== 2 || d.seg === 25) return;
        if (!p.killer) { if (d.seg === p.num) { p.killer = true; say(s, 'killer', { n: p.name }); } return; }
        const q = s.players.find(q => q.num === d.seg && !q.out);
        if (!q) return;
        q.lives--;
        say(s, q === p ? 'own' : 'hit', { n: p.name, v: q.name });
        if (q.lives <= 0) { q.out = true; say(s, 'dead', { v: q.name }); if (q === p) s.turn.over = true; }
        const alive = s.players.filter(x => !x.out);
        if (alive.length === 1) { s.winner = alive[0].i; say(s, 'win', { n: alive[0].name }); }
      },
      big: p => (p.out ? 'Out' : p.lives),
      sub: p => (p.out ? 'number ' + p.num : 'number ' + p.num + (p.killer ? ', killer' : '')),
      hint(s, p) {
        if (!p.killer) return { aim: [{ seg: p.num, mult: 2 }], text: 'Double ' + p.num + ' to become a killer' };
        const t = s.players.filter(q => q !== p && !q.out).sort((a, b) => a.lives - b.lives)[0];
        return t ? { aim: [{ seg: t.num, mult: 2 }], text: 'Take a life off ' + t.name } : { aim: [], text: '' };
      },
    },
  };

  /* ---------- replay ---------- */
  function newTurn() { return { darts: [], over: false, bust: false }; }
  function play(cfg, events) {
    const G = GAMES[cfg.game];
    const s = { cfg, G, players: cfg.players.map((name, i) => Object.assign({ name, i, darts: 0, visits: [] }, G.player(cfg, i))), cur: 0, round: 1, turn: newTurn(), winner: null, feed: [], n: 0, turnId: 0 };
    G.startTurn && G.startTurn(s, s.players[0]);
    for (const e of events) { s.n++; apply(s, e); }
    return s;
  }
  function endTurn(s) {
    const G = s.G, p = s.players[s.cur];
    p.darts += 3 - s.turn.darts.length; // unthrown darts count as thrown, for averages
    p.visits.push(s.turn.darts.map(label).join(' ') + (s.turn.bust ? ' (bust)' : ''));
    let i = s.cur;
    do { i = (i + 1) % s.players.length; if (i === 0) s.round++; } while (G.alive && !G.alive(s.players[i]) && i !== s.cur);
    s.cur = i; s.turn = newTurn(); s.turnId++;
    G.startTurn && G.startTurn(s, s.players[i]);
  }
  function apply(s, e) {
    if (s.winner != null) return;
    if (e.t === 'next') { endTurn(s); return; }
    if (e.t !== 'dart') return;
    if (s.turn.over) endTurn(s);
    const p = s.players[s.cur];
    const d = { seg: e.seg, mult: e.mult, x: e.x, y: e.y };
    s.turn.darts.push(d); p.darts++;
    s.G.dart(s, p, d);
    if (s.turn.darts.length >= 3 || s.winner != null) s.turn.over = true;
  }
  function hint(s) {
    if (s.winner != null) return { aim: [], text: s.players[s.winner].name + ' wins' };
    if (s.turn.over) return { aim: [], text: 'Collect your darts' };
    return s.G.hint(s, s.players[s.cur]);
  }

  // The line worth showing now: said this visit, or at the end of the last one.
  function lastLine(s) {
    const f = s.feed[s.feed.length - 1];
    return f && (f.turn === s.turnId || (!s.turn.darts.length && f.turn === s.turnId - 1)) ? f.t : '';
  }

  const api = { lastLine, ORDER, CRICKET, GAMES, val, label, checkout, setupShot, play, hint };
  if (typeof module !== 'undefined') module.exports = api; else root.Darts = api;
})(this);
