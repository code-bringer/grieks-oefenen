/* ============================================================
 * Grieks Oefenen — app logica
 * Vanilla JS, geen build-stap. Alle data in localStorage.
 * ============================================================ */
(function () {
  "use strict";

  // ---------- constanten ----------
  var STORE_KEY = "grieks_v1";
  var SESSION_SIZE = 15;          // "leer 15 woorden per keer"
  var LEVEL_XP = 120;             // XP per niveau
  var BOX_DAYS = [0, 0, 1, 2, 4, 7]; // Leitner: index = box (1..5)
  var DAY = 86400000;

  var PRAISE = ["Goed!", "Top!", "Prima!", "Mooi!", "Knap!", "Helemaal goed!", "Perfect!", "Sterk!"];

  var BADGES = [
    { id: "first", ico: "🐣", name: "Eerste woord", desc: "Beantwoord 1 woord", test: function (s) { return s.totalAnswered >= 1; } },
    { id: "streak10", ico: "⚡", name: "10 op rij", desc: "Reeks van 10 goed", test: function (s) { return s.bestStreak >= 10; } },
    { id: "streak25", ico: "🌩️", name: "25 op rij", desc: "Reeks van 25 goed", test: function (s) { return s.bestStreak >= 25; } },
    { id: "perfect", ico: "💎", name: "Foutloos", desc: "Sessie zonder fouten", test: function (s) { return s.perfectSessions >= 1; } },
    { id: "c100", ico: "💯", name: "100 goed", desc: "100 goede antwoorden", test: function (s) { return s.totalCorrect >= 100; } },
    { id: "c500", ico: "🏆", name: "500 goed", desc: "500 goede antwoorden", test: function (s) { return s.totalCorrect >= 500; } },
    { id: "daily7", ico: "🔥", name: "Week op rij", desc: "7 dagen achter elkaar", test: function (s) { return s.maxDaily >= 7; } },
    { id: "lvl5", ico: "⭐", name: "Niveau 5", desc: "Bereik niveau 5", test: function (s) { return levelFromXp(s.xp) >= 5; } },
    { id: "lvl10", ico: "🌟", name: "Niveau 10", desc: "Bereik niveau 10", test: function (s) { return levelFromXp(s.xp) >= 10; } },
    { id: "mq2", ico: "📜", name: "Kwartaal 2 af", desc: "Alle woorden K2 beheerst", test: function (s, st) { return quarterMastered(2); } },
    { id: "mq3", ico: "📜", name: "Kwartaal 3 af", desc: "Alle woorden K3 beheerst", test: function (s, st) { return quarterMastered(3); } },
    { id: "mq4", ico: "📜", name: "Kwartaal 4 af", desc: "Alle woorden K4 beheerst", test: function (s, st) { return quarterMastered(4); } },
  ];

  // ---------- woord-index ----------
  var WORDS = window.VOCAB.map(function (w, i) {
    var groups = [w.grp].concat(w.also || []);
    return {
      id: w.gr + "|" + (w.info || "") + "|" + i, // uniek, ook bij dubbele gr/info
      gr: w.gr, info: w.info || "", nl: w.nl, ex: w.ex || "",
      basic: !!w.basic, grp: w.grp, groups: groups,
      accept: buildAccept(w.nl),
    };
  });
  var WORD_BY_ID = {};
  WORDS.forEach(function (w) { WORD_BY_ID[w.id] = w; });

  // ---------- storage ----------
  var DB = load();

  function freshDB() {
    return {
      progress: {}, // id -> {box,due,seen,correct,wrong,last}
      stats: {
        xp: 0, totalAnswered: 0, totalCorrect: 0, bestStreak: 0,
        daily: 0, maxDaily: 0, lastDay: null, perfectSessions: 0,
        history: {}, // "yyyy-mm-dd" -> {a,c}
        earned: {},  // badgeId -> true
      },
      settings: { sound: true, motion: true, scope: window.GROUP_ORDER.slice(), basicOnly: false },
    };
  }
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return freshDB();
      var d = JSON.parse(raw);
      var base = freshDB();
      d.progress = d.progress || base.progress;
      d.stats = Object.assign(base.stats, d.stats || {});
      d.settings = Object.assign(base.settings, d.settings || {});
      return d;
    } catch (e) { return freshDB(); }
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(DB)); } catch (e) {} }

  // ---------- antwoord-normalisatie ----------
  function norm(s) {
    return (s || "")
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "") // accenten weg
      .replace(/^(de|het|een|'t)\s+/g, "")              // lidwoord vooraan weg
      .replace(/[^a-zα-ω\s]/g, " ")           // leestekens weg
      .replace(/\s+/g, " ").trim();
  }
  function buildAccept(nl) {
    var set = {};
    var noParen = nl.replace(/\([^)]*\)/g, " ");
    function add(x) { var n = norm(x); if (n) set[n] = true; }
    add(noParen);
    noParen.split(/[,/]/).forEach(add);
    nl.split(/[,/]/).forEach(add); // ook met parenthese-inhoud
    return Object.keys(set);
  }
  function lev(a, b) {
    var m = a.length, n = b.length, i, j;
    if (!m) return n; if (!n) return m;
    var prev = []; for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      var cur = [i];
      for (j = 1; j <= n; j++) {
        cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1]
          : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
      }
      prev = cur;
    }
    return prev[n];
  }
  // -> {ok:bool, fuzzy:bool}
  function checkAnswer(typed, word) {
    var t = norm(typed);
    if (!t) return { ok: false, fuzzy: false };
    var acc = word.accept, i;
    for (i = 0; i < acc.length; i++) if (t === acc[i]) return { ok: true, fuzzy: false };
    for (i = 0; i < acc.length; i++) {
      var a = acc[i];
      var tol = a.length <= 4 ? 0 : a.length <= 7 ? 1 : 2;
      if (lev(t, a) <= tol) return { ok: true, fuzzy: true };
    }
    return { ok: false, fuzzy: false };
  }

  // ---------- niveau ----------
  function levelFromXp(xp) { return Math.floor(xp / LEVEL_XP) + 1; }

  // ---------- datum ----------
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  // ---------- scope / pool ----------
  function poolFor(scope, basicOnly) {
    var sel = {}; scope.forEach(function (g) { sel[g] = true; });
    return WORDS.filter(function (w) {
      if (basicOnly && !w.basic) return false;
      return w.groups.some(function (g) { return sel[g]; });
    });
  }
  function quarterMastered(q) {
    var groups = window.QUARTERS[q].groups;
    var ws = WORDS.filter(function (w) { return w.groups.some(function (g) { return groups.indexOf(g) >= 0; }); });
    if (!ws.length) return false;
    return ws.every(function (w) { var p = DB.progress[w.id]; return p && p.box >= 5; });
  }
  function groupMastery(g) {
    var ws = WORDS.filter(function (w) { return w.groups.indexOf(g) >= 0; });
    if (!ws.length) return 0;
    var sum = 0;
    ws.forEach(function (w) { var p = DB.progress[w.id]; sum += p ? p.box : 0; });
    return Math.round((sum / (ws.length * 5)) * 100);
  }

  // ---------- session bouwen ----------
  function buildQueue(mode, scope, basicOnly) {
    var pool = poolFor(scope, basicOnly);
    var now = Date.now();
    if (mode === "practice") {
      return shuffle(pool.slice()).slice(0, SESSION_SIZE);
    }
    // learn: SRS
    var due = [], fresh = [], future = [];
    pool.forEach(function (w) {
      var p = DB.progress[w.id];
      if (!p) fresh.push(w);
      else if (p.due <= now) due.push({ w: w, due: p.due });
      else future.push({ w: w, due: p.due });
    });
    due.sort(function (a, b) { return a.due - b.due; });
    var q = due.map(function (x) { return x.w; }).concat(fresh);
    if (q.length === 0) { // niets te herhalen: kijk vooruit
      future.sort(function (a, b) { return a.due - b.due; });
      q = future.map(function (x) { return x.w; });
    }
    return q.slice(0, SESSION_SIZE);
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- SRS update ----------
  function recordAnswer(word, correct) {
    var now = Date.now();
    var p = DB.progress[word.id] || { box: 0, due: now, seen: 0, correct: 0, wrong: 0, last: 0 };
    p.seen++;
    p.last = now;
    if (correct) { p.correct++; p.box = Math.min(5, (p.box || 0) + 1); }
    else { p.wrong++; p.box = 1; }
    p.due = now + BOX_DAYS[p.box] * DAY;
    DB.progress[word.id] = p;
  }

  // ---------- dag/streak + history ----------
  function touchDay() {
    var t = todayKey();
    var st = DB.stats;
    if (st.lastDay !== t) {
      if (st.lastDay && isYesterday(st.lastDay, t)) st.daily++;
      else st.daily = 1;
      st.lastDay = t;
      st.maxDaily = Math.max(st.maxDaily, st.daily);
    }
    if (!st.history[t]) st.history[t] = { a: 0, c: 0 };
  }
  function isYesterday(prev, today) {
    var p = new Date(prev), c = new Date(today);
    return Math.round((c - p) / DAY) === 1;
  }

  // ============================================================
  //  EFFECTEN: confetti, geluid, drijvende XP
  // ============================================================
  var canvas = document.getElementById("fx");
  var ctx = canvas.getContext("2d");
  var particles = [], rafOn = false;
  function resizeFx() { canvas.width = innerWidth; canvas.height = innerHeight; }
  addEventListener("resize", resizeFx); resizeFx();

  function reducedMotion() {
    return !DB.settings.motion ||
      (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function confetti(x, y, n) {
    if (reducedMotion()) return;
    var colors = ["#7c5cff", "#00d4ff", "#2ee6a6", "#ffd166", "#ff5c7a"];
    for (var i = 0; i < (n || 60); i++) {
      var ang = Math.random() * Math.PI * 2, sp = 4 + Math.random() * 7;
      particles.push({
        x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4,
        g: 0.18 + Math.random() * 0.1, life: 60 + Math.random() * 30,
        size: 5 + Math.random() * 6, color: colors[i % colors.length],
        rot: Math.random() * 6, vr: (Math.random() - .5) * .4,
      });
    }
    if (!rafOn) { rafOn = true; requestAnimationFrame(tick); }
  }
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.vy += p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life--;
      if (p.life <= 0 || p.y > canvas.height + 40) { particles.splice(i, 1); continue; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 30));
      ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
    if (particles.length) requestAnimationFrame(tick);
    else { rafOn = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }

  var audioCtx = null;
  function beep(seq) {
    if (!DB.settings.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      var t0 = audioCtx.currentTime;
      seq.forEach(function (note, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = note.type || "sine"; o.frequency.value = note.f;
        var st = t0 + i * (note.dur || 0.12);
        g.gain.setValueAtTime(0.0001, st);
        g.gain.exponentialRampToValueAtTime(0.25, st + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, st + (note.dur || 0.12));
        o.connect(g); g.connect(audioCtx.destination);
        o.start(st); o.stop(st + (note.dur || 0.12));
      });
    } catch (e) {}
  }
  var SND = {
    good: function () { beep([{ f: 660 }, { f: 880 }]); },
    bad: function () { beep([{ f: 200, type: "square", dur: 0.18 }]); },
    level: function () { beep([{ f: 523 }, { f: 659 }, { f: 784 }, { f: 1047, dur: 0.25 }]); },
  };

  function floatXp(container, text) {
    var el = document.createElement("div");
    el.className = "float-xp"; el.textContent = text;
    el.style.left = "50%"; el.style.top = "30%"; el.style.transform = "translateX(-50%)";
    container.appendChild(el);
    setTimeout(function () { el.remove(); }, 1000);
  }

  // ============================================================
  //  HUD
  // ============================================================
  function renderHud() {
    var st = DB.stats, lvl = levelFromXp(st.xp);
    var inLvl = st.xp % LEVEL_XP;
    document.getElementById("hudLevel").textContent = lvl;
    document.getElementById("hudXpFill").style.width = (inLvl / LEVEL_XP * 100) + "%";
    document.getElementById("hudXpLabel").textContent = inLvl + " / " + LEVEL_XP + " XP";
    document.getElementById("hudDaily").textContent = st.daily || 0;
  }
  function sr(msg) { document.getElementById("sr").textContent = msg; }

  // ============================================================
  //  ROUTER / VIEWS
  // ============================================================
  var view = document.getElementById("view");
  document.getElementById("homeBtn").addEventListener("click", renderHome);

  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }
  function esc(s) { return (s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // ---------- HOME ----------
  function renderHome() {
    renderHud();
    var dueCount = countDue();
    var v = el('<div></div>');
    v.appendChild(el(
      '<div>' +
      '<h1>Γειά! Klaar om te oefenen?</h1>' +
      '<p class="sub">Grieks → Nederlands. Typ de betekenis. Kies hieronder wat je wilt leren.</p>' +
      '</div>'
    ));

    // modus-keuze
    var modes = el('<div class="mode-grid"></div>');
    var learn = el(
      '<button class="mode" id="mLearn">' +
      '<span class="big-ico">🧠</span>' +
      '<span class="t">Leren</span>' +
      '<span class="d">Slim herhalen (spaced repetition). De app kiest de woorden die je moet oefenen.</span>' +
      '<span class="badge">' + dueCount + ' te herhalen</span>' +
      '</button>'
    );
    var practice = el(
      '<button class="mode" id="mPractice">' +
      '<span class="big-ico">🎯</span>' +
      '<span class="t">Oefenen</span>' +
      '<span class="d">Willekeurige woorden uit je selectie. Goed voor een snelle ronde.</span>' +
      '</button>'
    );
    modes.appendChild(learn); modes.appendChild(practice);

    var card = el('<div class="card"></div>');
    card.appendChild(modes);

    // scope
    card.appendChild(el('<div class="section-label">Welke stof?</div>'));
    var qRow = el('<div class="chips" id="qChips"></div>');
    Object.keys(window.QUARTERS).forEach(function (q) {
      var info = window.QUARTERS[q];
      var allOn = info.groups.every(function (g) { return DB.settings.scope.indexOf(g) >= 0; });
      var c = el('<button class="chip' + (allOn ? ' on' : '') + '" data-q="' + q + '">' + info.label +
        '<small>' + info.groups.join(" · ") + '</small></button>');
      qRow.appendChild(c);
    });
    card.appendChild(qRow);

    card.appendChild(el('<div class="section-label">Of kies losse groepen</div>'));
    var gRow = el('<div class="chips" id="gChips"></div>');
    window.GROUP_ORDER.forEach(function (g) {
      var on = DB.settings.scope.indexOf(g) >= 0;
      var m = groupMastery(g);
      gRow.appendChild(el('<button class="chip' + (on ? ' on' : '') + '" data-g="' + g + '">' + g +
        '<small>' + m + '% beheerst</small></button>'));
    });
    card.appendChild(gRow);

    var opts = el('<div class="row spread" style="margin-top:18px"></div>');
    opts.appendChild(el(
      '<label class="switch"><input type="checkbox" id="basicOnly"' +
      (DB.settings.basicOnly ? ' checked' : '') + '><span class="track"></span>Alleen basiswoorden</label>'
    ));
    opts.appendChild(el('<span class="muted" id="poolCount"></span>'));
    card.appendChild(opts);

    v.appendChild(card);

    // snelle links
    var links = el('<div class="btn-row" style="margin-top:16px"></div>');
    links.appendChild(el('<button class="btn secondary" id="toStats">📊 Mijn statistieken</button>'));
    links.appendChild(el('<button class="btn ghost" id="toSettings">⚙️ Instellingen</button>'));
    v.appendChild(links);

    view.innerHTML = ""; view.appendChild(v);

    // handlers
    function updatePool() {
      var n = poolFor(DB.settings.scope, DB.settings.basicOnly).length;
      document.getElementById("poolCount").textContent = n + " woorden geselecteerd";
      learn.querySelector(".badge").textContent = countDue() + " te herhalen";
      document.getElementById("mLearn").disabled = n === 0;
      document.getElementById("mPractice").disabled = n === 0;
    }
    qRow.querySelectorAll(".chip").forEach(function (c) {
      c.addEventListener("click", function () {
        var groups = window.QUARTERS[c.dataset.q].groups;
        var allOn = groups.every(function (g) { return DB.settings.scope.indexOf(g) >= 0; });
        groups.forEach(function (g) {
          var i = DB.settings.scope.indexOf(g);
          if (allOn) { if (i >= 0) DB.settings.scope.splice(i, 1); }
          else if (i < 0) DB.settings.scope.push(g);
        });
        save(); renderHome();
      });
    });
    gRow.querySelectorAll(".chip").forEach(function (c) {
      c.addEventListener("click", function () {
        var g = c.dataset.g, i = DB.settings.scope.indexOf(g);
        if (i >= 0) DB.settings.scope.splice(i, 1); else DB.settings.scope.push(g);
        save(); c.classList.toggle("on"); updatePool();
        // werk kwartaal-chips bij
        qRow.querySelectorAll(".chip").forEach(function (qc) {
          var on = window.QUARTERS[qc.dataset.q].groups.every(function (gg) { return DB.settings.scope.indexOf(gg) >= 0; });
          qc.classList.toggle("on", on);
        });
      });
    });
    document.getElementById("basicOnly").addEventListener("change", function (e) {
      DB.settings.basicOnly = e.target.checked; save(); updatePool();
    });
    learn.addEventListener("click", function () { startSession("learn"); });
    practice.addEventListener("click", function () { startSession("practice"); });
    document.getElementById("toStats").addEventListener("click", renderStats);
    document.getElementById("toSettings").addEventListener("click", renderSettings);
    updatePool();
  }

  function countDue() {
    var pool = poolFor(DB.settings.scope, DB.settings.basicOnly), now = Date.now(), n = 0;
    pool.forEach(function (w) { var p = DB.progress[w.id]; if (!p || p.due <= now) n++; });
    return n;
  }

  // ---------- QUIZ ----------
  var S = null;
  function startSession(mode) {
    var q = buildQueue(mode, DB.settings.scope, DB.settings.basicOnly);
    if (!q.length) { renderHome(); return; }
    S = { mode: mode, queue: q, idx: 0, correct: 0, wrong: 0, streak: 0, xpGained: 0, phase: "answer" };
    touchDay(); save();
    renderQuiz();
  }

  function renderQuiz() {
    renderHud();
    var w = S.queue[S.idx];
    var total = S.queue.length;
    var v = el('<div class="quiz-wrap"></div>');

    v.appendChild(el(
      '<div>' +
      '<div class="session-meta">' +
      '<span>' + (S.mode === "learn" ? "🧠 Leren" : "🎯 Oefenen") + " · woord " + (S.idx + 1) + " / " + total + '</span>' +
      '<span class="streak-pill">🔥 reeks ' + S.streak + '</span>' +
      '</div>' +
      '<div class="progress"><div style="width:' + (S.idx / total * 100) + '%"></div></div>' +
      '</div>'
    ));

    var qcard = el(
      '<div class="card qcard">' +
      (w.basic ? '<span class="basis-tag">★ basiswoord</span>' : '') +
      '<span class="group-tag">' + w.grp + '</span>' +
      '<div class="prompt-word greek">' + esc(w.gr) + '</div>' +
      (w.info ? '<div class="prompt-info">' + esc(w.info) + '</div>' : '') +
      '<div class="prompt-hint">Wat betekent dit?</div>' +
      '<form class="answer-form" id="ansForm" autocomplete="off">' +
      '<input class="answer-input" id="ans" type="text" inputmode="text" ' +
      'autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="typ de betekenis…" />' +
      '<div class="feedback" id="fb"></div>' +
      '<button class="btn big" id="submitBtn" type="submit">Controleer</button>' +
      '<button class="btn ghost" id="dunno" type="button">Weet ik niet</button>' +
      '</form>' +
      '</div>'
    );
    v.appendChild(qcard);

    view.innerHTML = ""; view.appendChild(v);

    var input = document.getElementById("ans");
    var form = document.getElementById("ansForm");
    var dunno = document.getElementById("dunno");
    input.focus();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (S.phase === "answer") doCheck(input.value, qcard);
      else next();
    });
    dunno.addEventListener("click", function () {
      if (S.phase === "answer") { reveal(false, "", qcard); }
    });
  }

  function doCheck(value, qcard) {
    var w = S.queue[S.idx];
    var res = checkAnswer(value, w);
    reveal(res.ok, res.fuzzy ? "spelling" : "", qcard);
  }

  function reveal(correct, note, qcard) {
    S.phase = "reveal";
    var w = S.queue[S.idx];
    var fb = document.getElementById("fb");
    var input = document.getElementById("ans");
    var submit = document.getElementById("submitBtn");
    var dunno = document.getElementById("dunno");
    input.blur(); input.disabled = true; dunno.style.display = "none";

    // bookkeeping
    recordAnswer(w, correct);
    var st = DB.stats;
    st.totalAnswered++;
    var day = st.history[st.lastDay]; if (day) day.a++;
    if (correct) {
      S.correct++; S.streak++; st.totalCorrect++;
      st.bestStreak = Math.max(st.bestStreak, S.streak);
      if (day) day.c++;
      var gain = 10 + Math.min(S.streak, 12) * 2;
      var lvlBefore = levelFromXp(st.xp);
      st.xp += gain; S.xpGained += gain;
      var lvlAfter = levelFromXp(st.xp);
      qcard.classList.add("flash-good");
      fb.className = "feedback good";
      fb.innerHTML = (note === "spelling" ? "Bijna perfect (let op spelling) — " : "") +
        PRAISE[Math.floor(Math.random() * PRAISE.length)] +
        ' <span class="correct-answer">' + esc(w.nl) + "</span>";
      SND.good();
      confetti(innerWidth / 2, innerHeight * 0.42, 70);
      floatXp(qcard, "+" + gain + " XP");
      sr("Goed. " + w.nl);
      if (lvlAfter > lvlBefore) levelUp(lvlAfter);
    } else {
      S.wrong++; S.streak = 0;
      qcard.classList.add("flash-bad");
      fb.className = "feedback bad";
      fb.innerHTML = "Helaas — het is: <span class='correct-answer'>" + esc(w.nl) + "</span>";
      SND.bad();
      sr("Fout. Het juiste antwoord is " + w.nl);
    }
    if (w.ex) fb.innerHTML += '<div class="example">' + esc(w.ex) + "</div>";

    setTimeout(function () { qcard.classList.remove("flash-good", "flash-bad"); }, 600);

    submit.textContent = (S.idx + 1 >= S.queue.length) ? "Klaar →" : "Volgende →";
    submit.focus();
    renderHud();
    save();
  }

  function next() {
    S.idx++;
    if (S.idx >= S.queue.length) { finishSession(); return; }
    S.phase = "answer";
    renderQuiz();
  }

  function finishSession() {
    var st = DB.stats;
    var perfect = S.wrong === 0 && S.queue.length >= 10;
    if (perfect) st.perfectSessions++;
    var before = pickEarned();
    save();
    var newBadges = checkBadges(before);

    var pct = Math.round(S.correct / S.queue.length * 100);
    var emoji = pct === 100 ? "🏆" : pct >= 80 ? "🎉" : pct >= 50 ? "👍" : "💪";
    var v = el('<div></div>');
    var card = el(
      '<div class="card" style="text-align:center">' +
      '<div style="font-size:3.4rem">' + emoji + "</div>" +
      "<h1>Sessie klaar!</h1>" +
      '<p class="sub">Je had <b>' + S.correct + " / " + S.queue.length + "</b> goed (" + pct + "%)." +
      (perfect ? " Foutloos! 💎" : "") + "</p>" +
      '<div class="stat-grid">' +
      stat(S.correct, "goed") + stat(S.wrong, "fout") +
      stat("+" + sessionXp(), "XP verdiend") + stat("🔥 " + st.daily, "dagen op rij") +
      "</div></div>"
    );
    v.appendChild(card);

    if (newBadges.length) {
      var bc = el('<div class="card"><h2>Nieuwe badge' + (newBadges.length > 1 ? "s" : "") + "! 🎖️</h2></div>");
      var grid = el('<div class="badges"></div>');
      newBadges.forEach(function (b) {
        grid.appendChild(el('<div class="badge-card earned"><div class="bico">' + b.ico +
          '</div><div class="bname">' + b.name + '</div><div class="bdesc">' + b.desc + "</div></div>"));
      });
      bc.appendChild(grid); v.appendChild(bc);
    }

    var row = el('<div class="btn-row" style="margin-top:16px"></div>');
    row.appendChild(el('<button class="btn good" id="again">Nog een ronde</button>'));
    row.appendChild(el('<button class="btn secondary" id="toStats2">📊 Statistieken</button>'));
    row.appendChild(el('<button class="btn ghost" id="home2">Naar start</button>'));
    v.appendChild(row);

    view.innerHTML = ""; view.appendChild(v);
    if (newBadges.length) { SND.level(); confetti(innerWidth / 2, innerHeight / 2, 120); }
    else confetti(innerWidth / 2, innerHeight * 0.3, 80);

    var mode = S.mode;
    document.getElementById("again").addEventListener("click", function () { startSession(mode); });
    document.getElementById("toStats2").addEventListener("click", renderStats);
    document.getElementById("home2").addEventListener("click", renderHome);
    renderHud();
  }
  function sessionXp() { return S.xpGained; }

  function levelUp(lvl) {
    SND.level();
    confetti(innerWidth / 2, innerHeight / 2, 130);
    var ov = el(
      '<div class="overlay"><div class="pop">' +
      '<div class="big-ico">🎉</div><h2>Niveau ' + lvl + '!</h2>' +
      '<p class="muted">Lekker bezig — ga zo door!</p>' +
      '<button class="btn" id="ovOk">Verder</button>' +
      '</div></div>'
    );
    document.body.appendChild(ov);
    function close() { ov.remove(); var b = document.getElementById("submitBtn"); if (b) b.focus(); }
    ov.querySelector("#ovOk").addEventListener("click", close);
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    setTimeout(close, 2600);
  }
  function stat(v, l) { return '<div class="stat"><div class="v">' + v + '</div><div class="l">' + l + "</div></div>"; }

  function pickEarned() { return Object.assign({}, DB.stats.earned); }
  function checkBadges(before) {
    var got = [];
    BADGES.forEach(function (b) {
      if (DB.stats.earned[b.id]) return;
      if (b.test(DB.stats, DB.progress)) { DB.stats.earned[b.id] = true; got.push(b); }
    });
    if (got.length) save();
    return got;
  }

  // ---------- STATS ----------
  function renderStats() {
    renderHud();
    var st = DB.stats;
    var acc = st.totalAnswered ? Math.round(st.totalCorrect / st.totalAnswered * 100) : 0;
    var lvl = levelFromXp(st.xp);
    var learned = Object.keys(DB.progress).length;
    var mastered = Object.keys(DB.progress).filter(function (k) { return DB.progress[k].box >= 5; }).length;

    var v = el('<div></div>');
    v.appendChild(el('<h1>📊 Jouw voortgang</h1>'));

    var s1 = el('<div class="card"></div>');
    s1.appendChild(el(
      '<div class="stat-grid">' +
      stat("⭐ " + lvl, "niveau") +
      stat(st.xp, "totale XP") +
      stat(acc + "%", "nauwkeurigheid") +
      stat(st.totalAnswered, "vragen gedaan") +
      stat(st.bestStreak, "beste reeks") +
      stat("🔥 " + st.daily, "dagen op rij") +
      stat(learned + " / " + WORDS.length, "woorden gezien") +
      stat(mastered, "woorden beheerst") +
      "</div>"
    ));
    v.appendChild(s1);

    // beheersing per groep
    var s2 = el('<div class="card"><h2>Beheersing per groep</h2></div>');
    window.GROUP_ORDER.forEach(function (g) {
      var m = groupMastery(g);
      s2.appendChild(el(
        '<div class="mastery-row"><span class="name">' + g + '</span>' +
        '<span class="mastery-bar"><div style="width:' + m + '%"></div></span>' +
        '<span class="pct">' + m + "%</span></div>"
      ));
    });
    v.appendChild(s2);

    // historie (laatste 14 dagen)
    var hist = lastDays(14);
    var maxA = Math.max.apply(null, hist.map(function (d) { return d.a; }).concat([1]));
    var s3 = el('<div class="card"><h2>Laatste 14 dagen</h2></div>');
    var spark = el('<div class="spark"></div>');
    hist.forEach(function (d) {
      var h = Math.round(d.a / maxA * 100);
      spark.appendChild(el('<div class="bar" style="height:' + h + '%" title="' + d.key + ': ' + d.a + ' vragen, ' + d.c + ' goed"><span>' + d.key.slice(8) + "</span></div>"));
    });
    s3.appendChild(spark);
    s3.appendChild(el('<div style="height:20px"></div>'));
    v.appendChild(s3);

    // badges
    var s4 = el('<div class="card"><h2>Badges</h2></div>');
    var grid = el('<div class="badges"></div>');
    BADGES.forEach(function (b) {
      var earned = !!st.earned[b.id];
      grid.appendChild(el('<div class="badge-card' + (earned ? " earned" : "") + '"><div class="bico">' +
        (earned ? b.ico : "🔒") + '</div><div class="bname">' + b.name + '</div><div class="bdesc">' + b.desc + "</div></div>"));
    });
    s4.appendChild(grid);
    v.appendChild(s4);

    var row = el('<div class="btn-row" style="margin-top:16px"></div>');
    row.appendChild(el('<button class="btn" id="backHome">← Terug</button>'));
    row.appendChild(el('<button class="btn ghost" id="toSettings3">⚙️ Instellingen</button>'));
    v.appendChild(row);

    view.innerHTML = ""; view.appendChild(v);
    document.getElementById("backHome").addEventListener("click", renderHome);
    document.getElementById("toSettings3").addEventListener("click", renderSettings);
  }
  function lastDays(n) {
    var out = [], now = new Date();
    for (var i = n - 1; i >= 0; i--) {
      var d = new Date(now.getTime() - i * DAY);
      var key = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
      var h = DB.stats.history[key] || { a: 0, c: 0 };
      out.push({ key: key, a: h.a, c: h.c });
    }
    return out;
  }

  // ---------- SETTINGS ----------
  function renderSettings() {
    var v = el('<div></div>');
    v.appendChild(el('<h1>⚙️ Instellingen</h1>'));
    var card = el('<div class="card"></div>');
    card.appendChild(el(
      '<div class="row spread" style="margin-bottom:14px"><label class="switch"><input type="checkbox" id="setSound"' +
      (DB.settings.sound ? " checked" : "") + '><span class="track"></span>Geluidseffecten</label></div>'
    ));
    card.appendChild(el(
      '<div class="row spread" style="margin-bottom:14px"><label class="switch"><input type="checkbox" id="setMotion"' +
      (DB.settings.motion ? " checked" : "") + '><span class="track"></span>Animaties / confetti</label></div>'
    ));
    v.appendChild(card);

    var data = el('<div class="card"><h2>Gegevens</h2><p class="muted">Je voortgang staat alleen op dit apparaat (in de browser). Maak een back-up of zet hem over naar een ander apparaat.</p></div>');
    var row = el('<div class="btn-row"></div>');
    row.appendChild(el('<button class="btn secondary" id="exp">⬇️ Exporteer voortgang</button>'));
    row.appendChild(el('<button class="btn secondary" id="imp">⬆️ Importeer</button>'));
    row.appendChild(el('<button class="btn ghost" id="reset">🗑️ Wis alles</button>'));
    data.appendChild(row);
    data.appendChild(el('<input type="file" id="impFile" accept="application/json" style="display:none">'));
    v.appendChild(data);

    v.appendChild(el('<div class="btn-row" style="margin-top:16px"><button class="btn" id="backHome">← Terug</button></div>'));

    view.innerHTML = ""; view.appendChild(v);

    document.getElementById("setSound").addEventListener("change", function (e) { DB.settings.sound = e.target.checked; save(); });
    document.getElementById("setMotion").addEventListener("change", function (e) { DB.settings.motion = e.target.checked; save(); });
    document.getElementById("backHome").addEventListener("click", renderHome);
    document.getElementById("exp").addEventListener("click", exportData);
    document.getElementById("imp").addEventListener("click", function () { document.getElementById("impFile").click(); });
    document.getElementById("impFile").addEventListener("change", importData);
    document.getElementById("reset").addEventListener("click", function () {
      if (confirm("Weet je het zeker? Alle voortgang, XP en badges worden gewist.")) {
        DB = freshDB(); save(); renderHud(); renderHome();
      }
    });
  }
  function exportData() {
    var blob = new Blob([JSON.stringify(DB, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "grieks-voortgang.json";
    a.click(); URL.revokeObjectURL(a.href);
  }
  function importData(e) {
    var f = e.target.files[0]; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d.stats || !d.progress) throw new Error("ongeldig");
        localStorage.setItem(STORE_KEY, JSON.stringify(d));
        DB = load(); renderHud(); alert("Voortgang geïmporteerd!"); renderStats();
      } catch (err) { alert("Kon dit bestand niet lezen."); }
    };
    r.readAsText(f);
  }

  // ---------- start ----------
  if ("serviceWorker" in navigator) {
    addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  renderHud();
  renderHome();
})();
