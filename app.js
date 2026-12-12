/* TableQR — demo application logic.
   No backend: state lives in localStorage so the guest view and the owner view
   on the same device talk to each other, exactly like the real thing will. */
(function () {
  "use strict";

  var LS = "tableqr.demo.v4";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var S = {
    rid: "sonkar", table: 5, guest: { name: "", phone: "" },
    cart: {}, sessions: [], overrides: {}, settings: {}, custom: {}, brand: {},
    staff: null, asGuest: false, pin: "",
    pay: "counter", note: "",
    fVeg: false, fNon: false, cuisine: "all", q: "",
    adTab: "orders", activeSession: null, etaPick: {}, etaMsg: {},
    shutRound: {}, askSettle: null, askVoid: null, openBill: {}, askDefaults: false,
    edMedia: [], askDel: null
  };

  /* ---------------- storage ---------------- */
  function save() {
    try {
      localStorage.setItem(LS, JSON.stringify({
        rid: S.rid, table: S.table, guest: S.guest, cart: S.cart, sessions: S.sessions,
        overrides: S.overrides, settings: S.settings, activeSession: S.activeSession,
        note: S.note, custom: S.custom, staff: S.staff, asGuest: S.asGuest, brand: S.brand
      }));
      return true;
    } catch (e) {
      return false; // private mode, or the store is full of photos
    }
  }
  function load() {
    try {
      var raw = localStorage.getItem(LS);
      if (!raw) return;
      var d = JSON.parse(raw);
      ["rid", "table", "guest", "cart", "sessions", "overrides", "settings", "activeSession",
        "note", "custom", "staff", "asGuest", "brand"]
        .forEach(function (k) { if (d[k] !== undefined && d[k] !== null) S[k] = d[k]; });
      // A demo saved before this build may name a restaurant that no longer
      // exists. Every dish edit, price and setting hangs off that id, so they
      // would all go quiet: carry them across to the restaurant that replaced
      // it. Old orders stay behind on purpose — nobody wants last month's test
      // tables back on the counter.
      var known = RESTAURANTS.some(function (x) { return x.id === S.rid; });
      if (!known) {
        var from = S.rid, to = RESTAURANTS[0].id;
        S.rid = to;
        if (S.custom[from] && !S.custom[to]) S.custom[to] = S.custom[from];
        if (S.settings[from] && !S.settings[to]) S.settings[to] = S.settings[from];
        var moved = {};
        Object.keys(S.overrides).forEach(function (k) {
          var isOld = k.indexOf(from + "/") === 0;
          var nk = isOld ? to + "/" + k.slice(from.length + 1) : k;
          if (!isOld || S.overrides[nk] === undefined) moved[nk] = S.overrides[k];
        });
        S.overrides = moved;
      }
    } catch (e) { /* ignore a corrupt or blocked store */ }
  }

  /* ---------------- model ---------------- */
  function brand() { return Object.assign({}, BRAND, S.brand || {}); }
  function rest() {
    var r = RESTAURANTS.filter(function (x) { return x.id === S.rid; })[0] || RESTAURANTS[0];
    var ov = S.settings[r.id] || {};
    return Object.assign({}, r, ov);
  }
  /* The printed menu is rest().items. On top of it the admin may add dishes of
     their own (S.custom) and edit or hide any dish (S.overrides). Hiding rather
     than erasing keeps old orders readable: a bill from last week still shows
     the dish that was taken off the menu this morning. */
  function baseItems() {
    var r = rest();
    return r.items.concat(S.custom[r.id] || []);
  }
  function allItems() {
    var r = rest();
    return baseItems().map(function (it) {
      var o = S.overrides[r.id + "/" + it.id] || {};
      return Object.assign({}, it, o);
    }).filter(function (it) { return !it.deleted; });
  }
  function items() {
    return allItems().filter(function (it) { return !it.hidden; });
  }
  function itemById(id) {
    return allItems().filter(function (i) { return i.id === id; })[0];
  }
  function isCustom(id) {
    return (S.custom[rest().id] || []).some(function (it) { return it.id === id; });
  }
  // every edit to a dish hangs off this key; rest() decides it, never S.rid,
  // which can still name a restaurant an older build had
  function ovKey(id) { return rest().id + "/" + id; }
  function money(n) {
    return rest().currency + Number(n).toLocaleString("en-IN");
  }
  function cartLines() {
    return Object.keys(S.cart).map(function (id) {
      var it = itemById(id);
      if (!it) return null;
      return { id: id, name: it.name, veg: it.veg, price: it.price, qty: S.cart[id], img: it.img };
    }).filter(Boolean);
  }
  function cartCount() {
    return cartLines().reduce(function (a, l) { return a + l.qty; }, 0);
  }
  function cartSub() {
    return cartLines().reduce(function (a, l) { return a + l.qty * l.price; }, 0);
  }
  function taxOn(sub) { return Math.round(sub * (Number(rest().taxPercent) || 0) / 100); }
  /* ---------------- table sessions ----------------
     A session is one table's visit. It opens with the first order and closes
     when the counter settles the bill. Inside it every trip to the kitchen is
     a round, so the kitchen keeps separate tickets while the guest and the
     counter read one running bill. A round that has not been accepted yet has
     no ticket in the kitchen, so more dishes fold into it instead of starting
     a new one. */
  var IDLE_MS = 3 * 60 * 60 * 1000;
  var RLABEL = {
    placed: "Waiting", accepted: "Accepted", preparing: "In the kitchen",
    ready: "Ready", served: "Served", cancelled: "Not available"
  };

  function mySessions() {
    return S.sessions.filter(function (x) { return x.rid === S.rid; });
  }
  function openSessions() {
    return mySessions().filter(function (x) { return x.status !== "closed"; });
  }
  function sessionById(id) {
    return S.sessions.filter(function (x) { return x.id === id; })[0] || null;
  }
  function sessionAt(table) {
    return openSessions().filter(function (x) { return x.table === table; })[0] || null;
  }
  function mySession() {
    var x = sessionById(S.activeSession);
    return x && x.rid === S.rid ? x : null;
  }
  function roundById(id) {
    var hit = null;
    S.sessions.forEach(function (x) {
      x.rounds.forEach(function (r) { if (r.id === id) hit = { s: x, r: r }; });
    });
    return hit;
  }
  function liveRounds(x) {
    return x.rounds.filter(function (r) { return r.status !== "cancelled"; });
  }
  function waitingRounds(x) {
    return x.rounds.filter(function (r) { return r.status === "placed"; });
  }
  function cookingRounds(x) {
    return x.rounds.filter(function (r) {
      return r.status === "accepted" || r.status === "preparing";
    }).sort(function (a, b) { return (a.readyAt || 0) - (b.readyAt || 0); });
  }
  function readyRounds(x) {
    return x.rounds.filter(function (r) { return r.status === "ready"; });
  }
  /* Every round the kitchen may see, oldest first — first in, first cooked.
     A round the counter has not accepted is deliberately absent: nobody has
     promised a time for it yet, so it is not the kitchen's work. */
  function kitchenTickets() {
    var out = [];
    openSessions().forEach(function (x) {
      x.rounds.forEach(function (r) {
        if (r.status === "accepted" || r.status === "preparing" || r.status === "ready") {
          out.push({ s: x, r: r });
        }
      });
    });
    return out.sort(function (a, b) { return a.r.placedAt - b.r.placedAt; });
  }
  function ticksOf(rd) { return rd.cooked || (rd.cooked = {}); }
  function allTicked(rd) {
    var t = ticksOf(rd);
    return rd.lines.length > 0 && rd.lines.every(function (_, i) { return !!t[i]; });
  }
  function qtyOf(r) {
    return r.lines.reduce(function (a, l) { return a + l.qty; }, 0);
  }
  function priceRound(r) {
    r.sub = r.lines.reduce(function (a, l) { return a + l.qty * l.price; }, 0);
    r.tax = taxOn(r.sub);
    r.total = r.sub + r.tax;
  }
  function sessionTotals(x) {
    var sub = liveRounds(x).reduce(function (a, r) { return a + r.sub; }, 0);
    var tax = taxOn(sub);
    return { sub: sub, tax: tax, total: sub + tax };
  }
  function stamp(x) { x.lastAt = Date.now(); }

  /* A counter edit rewrites the round in place and leaves a mark, so the guest
     sees that their table was changed and by whom. An empty round is a
     cancelled round: there is nothing left for the kitchen to cook. */
  function editLine(x, rd, i, how) {
    var hit = rd.lines[i];
    if (!hit) return;
    if (how === "inc") hit.qty += 1;
    else if (how === "dec") hit.qty -= 1;
    else hit.qty = 0;
    if (hit.qty < 1) rd.lines.splice(i, 1);
    rd.editedAt = Date.now();
    priceRound(rd);
    if (!rd.lines.length) {
      rd.status = "cancelled";
      rd.msg = "Taken off at the counter.";
    }
    stamp(x); save();
  }

  function voidRound(x, rd, why) {
    rd.status = "cancelled";
    rd.msg = why;
    rd.editedAt = Date.now();
    priceRound(rd);
    stamp(x); save();
  }

  // a table nobody has touched for hours was left behind: close it so the next
  // family does not inherit the bill
  function pruneSessions() {
    var now = Date.now(), changed = false;
    S.sessions.forEach(function (x) {
      if (x.status !== "closed" && now - (x.lastAt || x.openedAt) > IDLE_MS) {
        x.status = "closed"; x.closedAt = now; x.autoClosed = true; changed = true;
      }
    });
    if (changed) save();
  }
  function countdown(ts) {
    if (!ts) return "--";
    var ms = ts - Date.now();
    if (ms <= 0) return "any moment";
    var m = Math.floor(ms / 60000), sec = Math.floor((ms % 60000) / 1000);
    return m + ":" + (sec < 10 ? "0" : "") + sec;
  }

  /* ---------------- chrome ---------------- */
  var VIEWS = { start: "scrStart", menu: "scrMenu", cart: "scrCart", order: "scrOrder",
    staff: "scrStaff", admin: "scrAdmin" };
  function view() {
    var h = (location.hash || "").replace("#", "");
    return VIEWS[h] ? h : "start";
  }
  function go(v) {
    if (v === "start") { if (location.hash) location.hash = ""; else render(); }
    else if (location.hash.replace("#", "") === v) render();
    else location.hash = v;
    window.scrollTo(0, 0);
  }
  var toastTimer;
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("on"); }, 1700);
  }

  /* ---------------- render: router ---------------- */
  function render() {
    var v = view();
    // the counter's screens exist only for someone who signed in
    if (v === "admin" && !S.staff) { go("staff"); return; }
    if (v === "staff" && S.staff) { go("admin"); return; }
    if (v === "admin" && !myTabs()[S.adTab]) S.adTab = homeTab();

    Object.keys(VIEWS).forEach(function (k) {
      $("#" + VIEWS[k]).classList.toggle("on", k === v);
    });
    renderChrome(v);
    document.documentElement.style.setProperty("--accent", rest().accent);
    document.documentElement.style.setProperty("--accent-deep", rest().accentDeep);
    if (v === "start") renderStart();
    if (v === "menu") renderMenu();
    if (v === "cart") renderCart();
    if (v === "order") renderOrder();
    if (v === "staff") renderStaff();
    if (v === "admin") renderAdmin();
    renderCartBar(v);
  }

  /* ---------------- roles ----------------
     Guest: arrives on a table QR, sees the menu and their own table. There is
     no control anywhere on those screens that leads to the restaurant's side.
     Counter: signs in with a PIN, works the orders and the settled bills, and
     can open any table to see exactly what that guest sees.
     Kitchen: signs in on a screen by the pass and sees only what the counter
     has already accepted. No prices, no bills, no other table's money — the
     cook moves food along and nothing else.
     Admin: sets the place up — the menu, the table QR codes, the setup. The
     floor is not their job, so the orders board is not on their screen. */
  var ROLE_TABS = {
    counter: { orders: 1, settled: 1 },
    kitchen: { kds: 1 },
    admin: { menu: 1, qr: 1, setup: 1 },
  };
  var ROLE_NAME = { counter: "counter", kitchen: "kitchen", admin: "admin" };
  function myRole() { return (S.staff && S.staff.role) || "counter"; }
  function myTabs() { return ROLE_TABS[myRole()] || ROLE_TABS.counter; }
  function homeTab() {
    return myRole() === "admin" ? "menu" : myRole() === "kitchen" ? "kds" : "orders";
  }
  /* The sticky app bar, cart bar and admin bar all start below the staff bar.
     Measure it rather than hard-coding a height, or they sit a few pixels off
     and the page shows through the gap. */
  function setBarOffset() {
    var bar = $("#staffBar");
    var h = bar && !bar.hidden ? bar.offsetHeight : 0;
    document.documentElement.style.setProperty("--bar", h + "px");
  }
  window.addEventListener("resize", setBarOffset);

  function renderChrome(v) {
    var bar = $("#staffBar");
    bar.hidden = !S.staff;
    document.body.classList.toggle("staff", !!S.staff);
    document.body.classList.toggle("asguest", !!(S.staff && S.asGuest));
    if (!S.staff) { setBarOffset(); return; }
    $("#sbRole").textContent = (ROLE_NAME[myRole()] || "counter").toUpperCase();
    $("#sbWhere").textContent = S.asGuest
      ? "Table " + pad(S.table) + " · seeing what the guest sees"
      : rest().name + " · " + (ROLE_NAME[myRole()] || "counter");
    bar.classList.toggle("warn", !!S.asGuest);
    $("#sbBack").hidden = !S.asGuest;
    setBarOffset();
  }

  function staffAccounts() { return rest().staff || []; }

  function renderStaff() {
    $("#pinName").textContent = rest().name;
    $("#pinDots").innerHTML = [0, 1, 2, 3].map(function (i) {
      return '<i class="' + (i < S.pin.length ? "on" : "") + '"></i>';
    }).join("");
    var keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
    $("#pinPad").innerHTML = keys.map(function (k) {
      if (!k) return "<span></span>";
      if (k === "del") return '<button class="pk del" data-pin="del" aria-label="Delete">&#9003;</button>';
      return '<button class="pk" data-pin="' + k + '">' + k + "</button>";
    }).join("");
    $("#pinHint").innerHTML = "Demo PINs &mdash; " + staffAccounts().map(function (a) {
      return esc(a.name) + " <b>" + esc(a.pin) + "</b>";
    }).join(" &middot; ");
  }

  function pinKey(k) {
    $("#pinErr").hidden = true;
    if (k === "del") S.pin = S.pin.slice(0, -1);
    else if (S.pin.length < 4) S.pin += k;
    renderStaff();
    if (S.pin.length !== 4) return;
    var who = staffAccounts().filter(function (a) { return a.pin === S.pin; })[0];
    if (!who) {
      $("#pinErr").hidden = false;
      $("#pinDots").classList.add("bad");
      setTimeout(function () { $("#pinDots").classList.remove("bad"); S.pin = ""; renderStaff(); }, 450);
      return;
    }
    S.staff = { role: who.role, name: who.name, at: Date.now() };
    S.pin = ""; S.asGuest = false; S.adTab = homeTab();
    save(); toast("Signed in as " + who.name); go("admin");
  }

  function signOut() {
    S.staff = null; S.asGuest = false; S.pin = "";
    save(); go("staff");
  }

  // staff stepping into a table: same screens the guest has, same table
  function openTableAs(t) {
    S.table = t;
    S.asGuest = true;
    S.cart = {};
    var x = sessionAt(t);
    S.activeSession = x ? x.id : null;
    save();
    go(x ? "order" : "menu");
  }
  function backToCounter() {
    S.asGuest = false; save(); if (!myTabs()[S.adTab]) S.adTab = homeTab(); go("admin");
  }

  function renderCartBar(v) {
    var n = cartCount();
    var show = n > 0 && (v === "menu");
    $("#cartBar").classList.toggle("on", show);
    if (!show) return;
    $("#cbCount").textContent = n + (n === 1 ? " item" : " items");
    $("#cbTotal").textContent = money(cartSub()) + " · " + rest().name;
  }

  /* ---------------- 1. scan landing ---------------- */
  function renderStart() {
    var r = rest();
    $("#heroImg").src = r.hero;
    $("#heroName").textContent = r.name;
    $("#heroTag").textContent = r.tagline;
    $("#heroTable").textContent = "Table " + pad(S.table);
    $("#heroHours").textContent = "Open " + r.openHours;
    $("#footName").textContent = r.legalName;
    $("#footAddr").textContent = r.address;
    $("#footPhone").textContent = "Phone " + r.phone;
    $("#inName").value = S.guest.name || "";
    $("#inPhone").value = S.guest.phone || "";
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------------- 2. menu ---------------- */
  function renderMenu() {
    var r = rest();
    $("#mbName").textContent = r.name;
    $("#mbSub").textContent = "Table " + pad(S.table) +
      (S.guest.name ? " · " + S.guest.name : "") + " · " + r.tagline;
    $("#menuFootName").textContent = r.legalName;

    // just the two marks: every Indian guest already reads them, and two equal
    // squares balance the row far better than "Veg" next to "Non-veg"
    // mark on top, small label under it; both buttons the same width either way
    var diets = [["veg", "Veg only", '<span class="mark"></span>', S.fVeg, "veg", "Veg"],
      ["nonveg", "Non-veg only", '<span class="mark n"></span>', S.fNon, "non", "Non-veg"]];
    $("#dietSeg").innerHTML = diets.map(function (d) {
      return '<button class="' + d[4] + '" data-diet="' + d[0] + '" aria-pressed="' + d[3] +
        '" aria-label="' + d[1] + '" title="' + d[1] + '">' + d[2] +
        '<span class="lb">' + d[5] + "</span></button>";
    }).join("");

    var all = items();
    var anyDiet = S.fVeg === S.fNon; // neither picked, or both picked: show everything
    function passes(it) {
      if (!anyDiet && S.fVeg && !it.veg) return false;
      if (!anyDiet && S.fNon && it.veg) return false;
      if (S.q) {
        var q = S.q.toLowerCase();
        if ((it.name + " " + it.desc).toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    }

    // kitchen dropdown, with the count each one would actually give you
    var cuis = {};
    r.categories.forEach(function (c) { cuis[c.cuisine] = true; });
    var clist = [["all", "All kitchens"]].concat(Object.keys(cuis).map(function (k) {
      return [k, CUISINES[k] || k];
    }));
    var tick = '<svg class="tk" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l5 5L20 6"/></svg>';
    $("#kitchenMenu").innerHTML = clist.map(function (c) {
      var n = all.filter(function (it) {
        return passes(it) && (c[0] === "all" || it.cuisine === c[0]);
      }).length;
      return '<button role="option" data-kitchen="' + c[0] + '" aria-selected="' +
        (S.cuisine === c[0]) + '">' + tick + '<span class="n">' + esc(c[1]) +
        '</span><span class="c">' + n + "</span></button>";
    }).join("");
    var picked = clist.filter(function (c) { return c[0] === S.cuisine; })[0] || clist[0];
    $("#kitchenLabel").textContent = picked[1];
    $("#kitchenBtn").classList.toggle("picked", S.cuisine !== "all");

    var shown = all.filter(function (it) {
      return passes(it) && (S.cuisine === "all" || it.cuisine === S.cuisine);
    });

    var cats = r.categories.filter(function (c) {
      return shown.some(function (i) { return i.cat === c.id; });
    });
    $("#catChips").innerHTML = cats.map(function (c) {
      var n = shown.filter(function (i) { return i.cat === c.id; }).length;
      return '<button class="chip" data-jump="cat-' + c.id + '">' + esc(c.name) +
        ' <span class="faint">' + n + "</span></button>";
    }).join("");

    var html = "";
    var plain = !S.q && anyDiet && S.cuisine === "all";
    if (plain) {
      var best = all.filter(function (i) { return i.tags.indexOf("b") >= 0 && i.available; }).slice(0, 10);
      if (best.length) {
        html += '<div class="sec"><div class="sechead"><h3>Most ordered</h3>' +
          "<span>what people usually order</span></div><div class=\"rail\">" +
          best.map(railCard).join("") + "</div></div>";
      }
    }
    if (!shown.length) {
      html += '<div class="empty">Nothing matches that.<br>Try another filter or clear the search.</div>';
    }
    cats.forEach(function (c) {
      var list = shown.filter(function (i) { return i.cat === c.id; })
        .sort(function (a, b) { return a.order - b.order; });
      html += '<section class="catsec" id="cat-' + c.id + '"><div class="cathead"><h3>' +
        esc(c.name) + '</h3><span class="cnt">' + list.length +
        (list.length === 1 ? " dish" : " dishes") + "</span></div>" +
        '<div class="items">' + list.map(itemRow).join("") + "</div></section>";
    });
    $("#menuBody").innerHTML = html;
  }

  function markFor(it) { return '<span class="mark' + (it.veg ? "" : " n") + '" aria-label="' + (it.veg ? "Veg" : "Non-veg") + '"></span>'; }
  function tagsFor(it) {
    return it.tags.map(function (t) {
      return TAG_LABEL[t] ? '<span class="tag ' + t + '">' + TAG_LABEL[t] + "</span>" : "";
    }).join("");
  }
  function picFor(it) {
    return it.img
      ? '<img loading="lazy" src="' + it.img + '" alt="' + esc(it.name) + '">'
      : '<span class="noimg big">' + esc((it.name || "?").charAt(0)) + "</span>";
  }
  function railCard(it) {
    return '<button class="railcard" data-open="' + it.id + '">' +
      picFor(it) +
      '<div class="b"><div class="tagrow">' + markFor(it) + "</div>" +
      '<div class="nm">' + esc(it.name) + "</div>" +
      '<div class="pr">' + money(it.price) + "</div></div></button>";
  }
  function itemRow(it) {
    var q = S.cart[it.id] || 0;
    var act = !it.available
      ? '<div class="soldout">Finished today</div>'
      : q
        ? '<div class="stepper"><button data-dec="' + it.id + '" aria-label="One less">−</button>' +
          "<span>" + q + '</span><button data-inc="' + it.id + '" aria-label="One more">+</button></div>'
        : '<button class="addbtn" data-add="' + it.id + '">ADD</button>';
    return '<div class="item' + (it.available ? "" : " off") + '">' +
      '<button class="txt" data-open="' + it.id + '" style="background:none;text-align:left">' +
      '<div class="tagrow">' + markFor(it) + tagsFor(it) + "</div>" +
      '<div class="nm">' + esc(it.name) + "</div>" +
      '<div class="pr">' + money(it.price) + "</div>" +
      '<div class="ds">' + esc(it.desc) + "</div></button>" +
      '<div class="pic"><button class="shot" data-photos="' + it.id + '" aria-label="See photos of ' +
      esc(it.name) + '">' + picFor(it) +
      ((it.media || []).length > 1
        ? '<span class="n"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><path d=\"M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9Zm3 5a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm0 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z\"/></svg>' + it.media.length + "</span>"
        : "") +
      '</button><div class="act">' + act + "</div></div></div>";
  }

  /* ---------------- dish sheet ---------------- */
  /* ---------------- dish photos ----------------
     One strip of slides per dish: photos and short muted clips. Swipe it in the
     sheet, or tap a slide to see it full screen and swipe there. Everything is
     driven by it.media, so a dish with one picture behaves exactly as before. */
  var LB = { media: [], name: "" };

  function slideHTML(m, name, cls) {
    var inner = m.video
      ? '<video muted loop playsinline preload="metadata" src="' + m.src + '"></video>' +
        '<span class="play">&#9654; Clip</span>'
      : '<img loading="lazy" src="' + m.src + '" alt="' + esc(name) + '">';
    return '<div class="' + cls + '">' + inner + "</div>";
  }

  // keep the dots and the counter in step with the strip, and only let the
  // clip that is actually on screen play
  function watchStrip(track, onIndex) {
    var last = -1;
    function sync() {
      var w = track.clientWidth || 1;
      var i = Math.round(track.scrollLeft / w);
      if (i === last) return;
      last = i;
      Array.prototype.forEach.call(track.children, function (slide, n) {
        var v = slide.querySelector("video");
        if (!v) return;
        if (n === i) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        else { v.pause(); v.currentTime = 0; }
      });
      onIndex(i);
    }
    track.addEventListener("scroll", function () {
      clearTimeout(track._t);
      track._t = setTimeout(sync, 60);
    });
    sync();
  }

  function galleryHTML(it) {
    if (!it.media || !it.media.length) {
      return '<div class="gal none"><span class="noimg big">' +
        esc((it.name || "?").charAt(0)) + "</span></div>";
    }
    var slides = it.media.map(function (m) { return slideHTML(m, it.name, "slide"); }).join("");
    var dots = it.media.length > 1
      ? '<div class="dots" id="galDots">' + it.media.map(function (m, i) {
          return '<i class="' + (i ? "" : "on") + '"></i>';
        }).join("") + "</div>"
      : "";
    return '<div class="gal"><div class="track" id="galTrack" data-zoom="1">' + slides +
      "</div>" + dots + '<span class="zoomhint">Tap to enlarge</span></div>';
  }

  function wireGallery(it) {
    var track = $("#galTrack"), dots = $("#galDots");
    if (!track) return;
    watchStrip(track, function (i) {
      if (!dots) return;
      Array.prototype.forEach.call(dots.children, function (d, n) {
        d.classList.toggle("on", n === i);
      });
    });
    track.addEventListener("click", function () {
      openLightbox(it, Math.round(track.scrollLeft / (track.clientWidth || 1)));
    });
  }

  function openLightbox(it, idx) {
    if (!it.media || !it.media.length) return false;
    LB.media = it.media;
    var box = $("#lightbox"), track = $("#lbTrack");
    track.innerHTML = it.media.map(function (m) {
      return slideHTML(m, it.name, "lbslide");
    }).join("");
    box.hidden = false;
    track.scrollLeft = (idx || 0) * track.clientWidth;
    watchStrip(track, function (i) {
      $("#lbCount").textContent = it.media.length > 1
        ? (i + 1) + " / " + it.media.length : "";
      $("#lbPrev").disabled = i <= 0;
      $("#lbNext").disabled = i >= it.media.length - 1;
    });
    $("#lbPrev").hidden = $("#lbNext").hidden = it.media.length < 2;
    return true;
  }

  function closeLightbox() {
    var box = $("#lightbox");
    if (!box || box.hidden) return false;
    Array.prototype.forEach.call(box.querySelectorAll("video"), function (v) { v.pause(); });
    box.hidden = true;
    $("#lbTrack").innerHTML = "";
    return true;
  }

  function lbStep(d) {
    var t = $("#lbTrack");
    t.scrollBy({ left: d * t.clientWidth, behavior: "smooth" });
  }

  function openSheet(id) {
    var it = itemById(id);
    if (!it) return;
    var q = S.cart[id] || 0;
    $("#sheetBody").innerHTML =
      galleryHTML(it) +
      '<div class="body"><div class="tagrow">' + markFor(it) + tagsFor(it) + "</div>" +
      "<h2>" + esc(it.name) + "</h2>" +
      '<p class="muted" style="margin:0;font-size:14px">' + esc(it.desc) + "</p>" +
      '<div class="kv"><div>Price<b>' + money(it.price) + "</b></div>" +
      "<div>Kitchen time<b>~" + it.prep + " min</b></div>" +
      "<div>Served<b>" + (it.veg ? "Vegetarian" : "Contains meat") + "</b></div></div>" +
      (it.available ? "" : '<div class="note"><b>Not available</b><p>The counter has marked this finished for today.</p></div>') +
      "</div>" +
      '<div class="sheetfoot">' +
      (it.available
        ? '<div class="qtybox"><button data-sdec="' + id + '">−</button><span id="sq">' +
          (q || 1) + '</span><button data-sinc="' + id + '">+</button></div>' +
          '<button class="btn primary" style="flex:1" data-sadd="' + id + '">Add to order</button>'
        : '<button class="btn ghost block" data-close="1">Close</button>') +
      "</div>";
    $("#sheet").classList.add("on");
    $("#scrim").classList.add("on");
    wireGallery(it);
  }
  function closeSheet() {
    var sheet = $("#sheet");
    Array.prototype.forEach.call(sheet.querySelectorAll("video"), function (v) { v.pause(); });
    sheet.classList.remove("on", "dragging");
    sheet.style.transform = "";
    $("#scrim").classList.remove("on");
  }

  /* The sheet closes three ways: the handle at the top, a flick down on it, or
     a tap on the dimmed background. The drag only starts when the sheet is
     scrolled to the top, so reading a long dish still scrolls normally. */
  function wireSheetClose() {
    var sheet = $("#sheet"), start = null, dy = 0;

    function begin(y, el) {
      if (sheet.scrollTop > 0) return;
      if (el && el.closest && el.closest(".track")) return; // the photo strip swipes sideways
      start = y; dy = 0;
    }
    function move(y) {
      if (start === null) return;
      dy = y - start;
      if (dy <= 0) { sheet.style.transform = ""; return; }
      sheet.classList.add("dragging");
      sheet.style.transform = "translateX(-50%) translateY(" + dy + "px)";
    }
    function end() {
      if (start === null) return;
      var far = dy > 90;
      start = null;
      sheet.classList.remove("dragging");
      sheet.style.transform = "";
      if (far) closeSheet();
    }

    sheet.addEventListener("touchstart", function (e) {
      begin(e.touches[0].clientY, e.target);
    }, { passive: true });
    sheet.addEventListener("touchmove", function (e) {
      move(e.touches[0].clientY);
    }, { passive: true });
    sheet.addEventListener("touchend", end);
    sheet.addEventListener("touchcancel", end);

    // the handle also drags with a mouse, for anyone looking on a laptop
    $("#sheetGrab").addEventListener("mousedown", function (e) {
      e.preventDefault(); begin(e.clientY, null);
      function mm(ev) { move(ev.clientY); }
      function mu() {
        document.removeEventListener("mousemove", mm);
        document.removeEventListener("mouseup", mu);
        end();
      }
      document.addEventListener("mousemove", mm);
      document.addEventListener("mouseup", mu);
    });
    $("#sheetGrab").addEventListener("click", function () {
      if (dy > 6) return; // that was a drag, not a tap
      closeSheet();
    });
  }

  /* ---------------- 3. cart ---------------- */
  function renderCart() {
    var r = rest();
    $("#cartTable").innerHTML = "Table <b>" + pad(S.table) + "</b>";
    var lines = cartLines();
    if (!lines.length) {
      $("#cartBody").innerHTML =
        '<div class="empty">Your order is empty.<br><br>' +
        '<button class="btn primary" data-nav="menu">Open the menu</button></div>';
      return;
    }
    var sub = cartSub(), tax = taxOn(sub), total = sub + tax;
    var html = '<div class="card"><div class="hd">' + lines.length +
      (lines.length === 1 ? " dish" : " dishes") + "</div>" +
      lines.map(function (l) {
        return '<div class="cline">' + markFor(l) +
          '<div class="nm">' + esc(l.name) + "<small>" + money(l.price) + " each</small></div>" +
          '<div class="st"><div class="stepper"><button data-dec="' + l.id + '">−</button><span>' +
          l.qty + '</span><button data-inc="' + l.id + '">+</button></div></div>' +
          '<div class="amt">' + money(l.price * l.qty) + "</div></div>";
      }).join("") +
      '<div style="padding:12px 15px"><button class="btn ghost block" data-nav="menu">Add more items</button></div></div>';

    html += '<div class="card"><div class="hd">Note for the kitchen</div>' +
      '<div style="padding:13px 15px"><label class="field" style="margin:0">' +
      '<span>Anything they should know? <i class="opt">optional</i></span>' +
      '<textarea id="inNote" rows="2" placeholder="Less spicy, no onion, one plate extra…">' +
      esc(S.note) + "</textarea></label></div></div>";

    html += '<div class="card"><div class="hd">Bill</div><div class="bill">' +
      '<div class="bline"><span>Item total</span><span>' + money(sub) + "</span></div>" +
      '<div class="bline"><span>' + esc(r.taxLabel) + "</span><span>" + money(tax) + "</span></div>" +
      '<div class="bline total"><span>To pay now</span><span>' + money(total) + "</span></div>" +
      (function () {
        var x = sessionAt(S.table), had = x ? sessionTotals(x).total : 0;
        return had
          ? '<div class="bline"><span>Already on table ' + pad(S.table) + "</span><span>" +
            money(had) + "</span></div>" +
            '<div class="bline total"><span>Table total after this</span><span>' +
            money(had + total) + "</span></div>"
          : "";
      })() + "</div>" +
      '<div class="payopts">' +
      payOpt("counter", "Pay at the counter", "Order now, settle the bill when you leave.") +
      (r.onlinePayment ? payOpt("online", "Pay now by UPI", "Demo only in this build. No money moves.") : "") +
      "</div></div>";

    var open = sessionAt(S.table);
    var joins = open ? waitingRounds(open).length : 0;
    var label = !open ? "Send order to the kitchen"
      : open.status === "billing" ? "Reopen the table and send"
      : joins ? "Add to the round waiting at the counter"
      : "Send round " + (open.rounds.length + 1) + " to the kitchen";
    html += '<div style="height:84px"></div>' +
      '<div class="stickyfoot"><button class="btn primary block" id="placeBtn">' +
      label + " · " + money(total) + "</button></div>";
    $("#cartBody").innerHTML = html;
  }
  function payOpt(id, title, sub) {
    return '<button class="payopt" data-pay="' + id + '" aria-pressed="' + (S.pay === id) + '">' +
      '<span class="rad"></span><span><b>' + title + "</b><small>" + sub + "</small></span></button>";
  }

  function placeOrder() {
    var lines = cartLines();
    if (!lines.length) return;

    var x = sessionAt(S.table);
    if (!x) {
      x = {
        id: "S" + (S.sessions.length + 1), rid: S.rid, table: S.table,
        name: S.guest.name || "", phone: S.guest.phone || "", pay: S.pay,
        status: "open", openedAt: Date.now(), lastAt: Date.now(), closedAt: null,
        rounds: []
      };
      S.sessions.push(x);
    }
    if (x.status === "billing") x.status = "open"; // asked for the bill, then wanted more
    if (S.guest.name && !x.name) x.name = S.guest.name;
    if (S.guest.phone && !x.phone) x.phone = S.guest.phone;
    x.pay = S.pay;

    var fresh = lines.map(function (l) {
      return { id: l.id, name: l.name, qty: l.qty, price: l.price, veg: l.veg };
    });

    // nothing has gone to the kitchen for a round still waiting to be accepted,
    // so the new dishes join it and the counter still sees one ticket
    var open = waitingRounds(x).pop();
    if (open) {
      fresh.forEach(function (n) {
        var same = open.lines.filter(function (l) {
          return l.id && n.id ? l.id === n.id : l.name === n.name && l.price === n.price;
        })[0];
        if (same) same.qty += n.qty; else open.lines.push(n);
      });
      if (S.note) open.note = open.note ? open.note + " · " + S.note : S.note;
      open.addedAt = Date.now();
      priceRound(open);
    } else {
      var r = {
        id: x.id + "-R" + (x.rounds.length + 1), no: x.rounds.length + 1,
        lines: fresh, note: S.note || "", status: "placed",
        placedAt: Date.now(), acceptedAt: null, readyAt: null, eta: null, msg: ""
      };
      priceRound(r);
      x.rounds.push(r);
    }

    stamp(x);
    S.activeSession = x.id;
    S.cart = {}; S.note = "";
    save();
    go("order");
    toast(open ? "Added to your order" : "Round " + x.rounds.length + " sent to the kitchen");
  }

  /* ---------------- 4. order status ----------------
     One page for the whole visit: every round with its own state and its own
     clock, and under them the single bill the guest actually pays. */
  function renderOrder() {
    pruneSessions();
    var x = mySession();
    if (!x || !x.rounds.length) {
      $("#orderBody").innerHTML = '<div class="empty">No order yet.<br><br>' +
        '<button class="btn primary" data-nav="menu">Open the menu</button></div>';
      return;
    }
    var r = rest(), t = sessionTotals(x);
    var closed = x.status === "closed";
    var cooking = cookingRounds(x), waiting = waitingRounds(x), plated = readyRounds(x);

    var icon = "&#9203;", head, sub;
    if (closed) {
      icon = x.voided ? "&#10005;" : "&#10003;";
      head = x.voided ? "Order cancelled" : x.autoClosed ? "Table closed" : "Bill settled";
      sub = x.voided
        ? "The counter cancelled this order. Ask them if you would like to order again."
        : "Thank you. Please come again.";
    } else if (plated.length) {
      /* Cooked and on the pass. Saying "served" here while the plates are
         still in the kitchen is the one thing that would make the guest
         distrust this screen. */
      icon = "&#10003;";
      head = plated.length === 1 ? "Round " + plated[0].no + " is ready" : "Your food is ready";
      sub = "It is on its way to your table.";
    } else if (cooking.length) {
      head = "Round " + cooking[0].no + " arriving";
      sub = 'in <b class="cd" data-cd="' + cooking[0].id + '">' + countdown(cooking[0].readyAt) + "</b>";
    } else if (waiting.length) {
      head = "Sent to the counter";
      sub = "They are confirming how long it will take.";
    } else if (!liveRounds(x).length) {
      icon = "&#10005;";
      head = "Nothing on the way";
      sub = "The counter could not make what you ordered. Pick something else.";
    } else {
      icon = "&#10003;";
      head = "Everything served";
      sub = x.status === "billing" ? "Your bill is on its way." : "Enjoy your meal.";
    }

    var html = '<div class="ohero"><div class="tick' + (closed ? "" : " wait") + '">' + icon + "</div>" +
      "<h2>" + head + "</h2>" +
      '<p class="muted" style="margin:0;font-size:14.5px">' + sub + "</p>" +
      '<p class="ohint">Table ' + pad(x.table) + (x.name ? " · " + esc(x.name) : "") +
      " · " + x.rounds.length + (x.rounds.length === 1 ? " round" : " rounds") + "</p></div>";

    if (x.status === "billing") {
      html += '<div class="note"><b>Bill requested</b><p>Someone is bringing it to your table. ' +
        "Changed your mind? You can still order more.</p></div>";
    }

    html += '<div class="rounds">' + x.rounds.slice().reverse().map(function (rd) {
      var done = rd.status === "served" || rd.status === "cancelled";
      var shut = S.shutRound[rd.id] === undefined ? done : S.shutRound[rd.id];
      var when = rd.status === "placed"
        ? "Sent at " + fmtTime(rd.placedAt) + " · waiting for the counter"
        : rd.status === "cancelled"
          ? "The counter could not make this"
          : rd.status === "served"
            ? "Served · ordered at " + fmtTime(rd.placedAt)
            : rd.status === "ready"
              ? "Ready · on its way to your table"
              : 'Ready about ' + fmtTime(rd.readyAt) + ' · <b class="cd" data-cd="' + rd.id +
                '">' + countdown(rd.readyAt) + "</b> to go";

      var body = shut ? "" :
        '<div class="rbody"><div class="rwhen">' + when + "</div>" +
        rd.lines.map(function (l) {
          return '<div class="cline">' + markFor(l) + '<div class="nm">' + esc(l.name) + "</div>" +
            '<div class="amt">' + l.qty + " × " + money(l.price) + "</div></div>";
        }).join("") +
        (rd.note ? '<div class="rnote"><b>Your note:</b> ' + esc(rd.note) + "</div>" : "") +
        (rd.editedAt && rd.status !== "cancelled"
          ? '<div class="rnote from"><b>Changed at the counter</b> · ' +
            fmtTime(rd.editedAt) + "</div>" : "") +
        (rd.msg ? '<div class="rnote from"><b>From the counter:</b> ' + esc(rd.msg) + "</div>" : "") +
        "</div>";

      return '<div class="rnd ' + rd.status + (shut ? " shut" : "") + '">' +
        '<button class="rhd" data-rtoggle="' + rd.id + '" aria-expanded="' + !shut + '">' +
        "<b>Round " + rd.no + "</b>" +
        '<span class="pill ' + rd.status + '">' + RLABEL[rd.status] + "</span>" +
        '<span class="q">' + qtyOf(rd) + (qtyOf(rd) === 1 ? " item" : " items") + "</span>" +
        '<span class="amt">' + money(rd.sub) + "</span>" +
        '<span class="chv"></span></button>' + body + "</div>";
    }).join("") + "</div>";

    html += '<div class="card"><div class="hd">' + (closed ? "Bill" : "Your running bill") + "</div>" +
      '<div class="bill">' +
      (liveRounds(x).length
        ? liveRounds(x).map(function (rd) {
            return '<div class="bline"><span>Round ' + rd.no + " · " + qtyOf(rd) +
              (qtyOf(rd) === 1 ? " item" : " items") + "</span><span>" + money(rd.sub) +
              "</span></div>";
          }).join("")
        : '<div class="bline"><span>Nothing confirmed yet</span><span>—</span></div>') +
      '<div class="bline"><span>' + esc(r.taxLabel) + "</span><span>" + money(t.tax) + "</span></div>" +
      '<div class="bline total"><span>' + (closed ? "Paid" : "Total so far") + "</span><span>" +
      money(t.total) + "</span></div>" +
      '<div class="bline"><span>Payment</span><span>' +
      (x.pay === "online" ? "Paid by UPI (demo)" : "At the counter") + "</span></div></div></div>";

    html += '<div class="ofoot">';
    if (closed) {
      html += '<button class="btn primary block" data-newsession="1">Start a new order</button>';
    } else if (x.status === "billing") {
      html += '<button class="btn primary block" data-reopen="' + x.id + '">Need something else?</button>';
    } else {
      html += '<button class="btn primary block" data-nav="menu">+ Add more items</button>' +
        '<button class="btn ghost block" data-bill="' + x.id + '">Ask for the bill</button>';
    }
    html += "</div>";

    $("#orderBody").innerHTML = html;
  }

  function fmtTime(ts) {
    var d = new Date(ts);
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
  }
  function dayLabel(ts) {
    var k = dayKey(ts), now = Date.now();
    if (k === dayKey(now)) return "Today";
    if (k === dayKey(now - 86400000)) return "Yesterday";
    var d = new Date(ts);
    return d.toLocaleDateString("en-IN", {
      weekday: "short", day: "numeric", month: "short",
      year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    });
  }

  function ago(ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? "just now" : m + " min ago";
  }

  /* ---------------- 5. owner panel ---------------- */

  function renderAdmin() {
    var r = rest();
    // the guard again, here where the work happens: a hidden tab is not a lock
    if (!myTabs()[S.adTab]) S.adTab = homeTab();
    $("#adName").textContent = r.name + " · " + (ROLE_NAME[myRole()] || "counter");
    $$("#adTabs button").forEach(function (b) {
      // a tab nobody in this role uses is not drawn at all
      b.hidden = !myTabs()[b.dataset.tab];
      b.setAttribute("aria-selected", String(b.dataset.tab === S.adTab));
    });
    if (S.adTab === "kds") return renderKds();
    if (S.adTab === "orders") return renderAdOrders();
    if (S.adTab === "settled") return renderAdSettled();
    if (S.adTab === "menu") return renderAdMenu();
    if (S.adTab === "qr") return renderAdQR();
    renderAdSetup();
  }

  /* The counter can step into any table, not only the ones that have ordered:
     a guest may be asking about a dish, or the staff may be taking the order
     on their own tablet. */
  function tableStrip() {
    var n = rest().tableCount, out = "";
    for (var t = 1; t <= n; t++) {
      var x = sessionAt(t);
      var cls = x ? (waitingRounds(x).length ? "new" : "busy") : "free";
      out += '<button class="tchip ' + cls + '" data-table="' + t + '">' +
        "<b>" + pad(t) + "</b><i>" + (x ? money(sessionTotals(x).total) : "free") + "</i></button>";
    }
    return '<div class="tstrip"><div class="th">Tables &mdash; tap one to see what that ' +
      "guest sees</div><div class=\"row\">" + out + "</div></div>";
  }

  /* ---------------- 6. the kitchen screen ----------------
     A cook reads this from a step away, with wet hands, in a hurry. So: big
     type, one card per round, oldest at the top, and only two things to press.
     What is deliberately missing is money — a price on this screen would be
     noise at best and a distraction at worst. */
  function renderKds() {
    pruneSessions();
    var all = kitchenTickets();
    var cooking = all.filter(function (t) { return t.r.status !== "ready"; });
    var ready = all.filter(function (t) { return t.r.status === "ready"; });

    if (!all.length) {
      $("#adminBody").innerHTML = '<div class="empty">Nothing in the kitchen.<br>' +
        "A round lands here the moment the counter accepts it.</div>";
      return;
    }
    $("#adminBody").innerHTML =
      '<div class="kdsbar"><b>' + cooking.length +
      (cooking.length === 1 ? " round to cook" : " rounds to cook") + "</b>" +
      (ready.length ? "<span>" + ready.length + " waiting to be picked up</span>" : "") +
      "</div>" +
      (cooking.length ? '<div class="kdsgrid">' + cooking.map(kdsCard).join("") + "</div>" : "") +
      (ready.length
        ? '<div class="kdshd">Ready &mdash; the counter takes it from here</div>' +
          '<div class="kdsgrid">' + ready.map(kdsCard).join("") + "</div>"
        : "") +
      '<div style="height:28px"></div>';
  }

  /* "86" is what a kitchen says for we have run out, but it is American slang
     and would stop a cook here dead. The word is the point: the cook knows
     first, and one tap greys the dish out on every table's phone. */
  function kOffBtn(id) {
    var it = itemById(id), off = it && it.available === false;
    return '<button class="koff' + (off ? " is" : "") + '" data-avail="' + esc(id) +
      '" title="' + (off ? "Put it back on the menu" : "Finished for today") + '">' +
      (off ? "Off" : "Out") + "</button>";
  }

  function kdsCard(t) {
    var x = t.s, rd = t.r, done = rd.status === "ready";
    /* readyAt is the time the counter promised the table. Past it and the card
       turns, because that promise is the only clock that matters here. */
    var late = !done && rd.readyAt && Date.now() > rd.readyAt;
    var ticks = ticksOf(rd);

    var lines = rd.lines.map(function (l, li) {
      var on = !!ticks[li];
      return '<div class="kline' + (on ? " on" : "") + '">' +
        '<button class="ktick" data-cook="' + rd.id + ":" + li + '" aria-pressed="' + on +
        '" aria-label="' + (on ? "Not plated yet: " : "Plated: ") + esc(l.name) + '">' +
        '<span class="bx"></span>' +
        '<span class="q">' + l.qty + "\u00d7</span>" +
        '<span class="n">' + markFor(l) + " " + esc(l.name) + "</span></button>" +
        (l.id ? kOffBtn(l.id) : "") +
        "</div>";
    }).join("");

    var act = rd.status === "accepted"
      ? '<button class="btn primary big" data-step="' + rd.id + ':preparing">Start cooking</button>'
      : rd.status === "preparing"
        ? '<button class="btn primary big" data-step="' + rd.id + ':ready">Mark ready</button>'
        : '<button class="btn ghost" data-step="' + rd.id + ':preparing">Back to cooking</button>';

    return '<div class="kcard ' + rd.status + (late ? " late" : "") + '">' +
      '<div class="khead"><div class="tbadge"><small>TABLE</small><b>' + pad(x.table) + "</b></div>" +
      '<div class="kwho"><b>Round ' + rd.no + "</b><small>sent " + ago(rd.placedAt) +
      (rd.eta ? " \u00b7 promised " + rd.eta + " min" : "") + "</small></div>" +
      (done
        ? '<span class="pill ready">Ready</span>'
        : late ? '<span class="pill late">Past the time</span>' : "") +
      "</div>" +
      '<div class="klines">' + lines + "</div>" +
      (rd.note ? '<div class="knote"><b>Note:</b> ' + esc(rd.note) + "</div>" : "") +
      '<div class="kact">' + act + "</div></div>";
  }

  function renderAdOrders() {
    pruneSessions();
    var live = openSessions().slice().sort(function (a, b) {
      return (b.lastAt || b.openedAt) - (a.lastAt || a.openedAt);
    });
    if (!live.length) {
      $("#adminBody").innerHTML = tableStrip() + '<div class="empty">No tables open.<br>' +
        "Open a table above, send an order, and it lands here.<br><br>" +
        "Bills already paid are in <b>Settled</b>.</div>";
      return;
    }
    $("#adminBody").innerHTML = tableStrip() + live.map(sessionCard).join("") +
      '<div style="height:24px"></div>';
  }

  /* Yesterday's money, not today's work. Newest day first, newest bill first
     inside it, with the day's takings on the bar so the owner can read the
     evening off one line. */
  function renderAdSettled() {
    pruneSessions();
    var done = mySessions().filter(function (x) { return x.status === "closed"; })
      .sort(function (a, b) { return (b.closedAt || 0) - (a.closedAt || 0); });

    if (!done.length) {
      $("#adminBody").innerHTML = '<div class="empty">Nothing settled yet.<br>' +
        "A table moves here the moment you free it.</div>";
      return;
    }

    var days = [], seen = {};
    done.forEach(function (x) {
      var k = dayKey(x.closedAt);
      if (!seen[k]) { seen[k] = { key: k, at: x.closedAt, bills: [] }; days.push(seen[k]); }
      seen[k].bills.push(x);
    });

    $("#adminBody").innerHTML = days.map(function (d) {
      var take = d.bills.reduce(function (a, x) { return a + sessionTotals(x).total; }, 0);
      // a cancelled table is not a bill: counting it makes the day read wrong
      var paid = d.bills.filter(function (x) { return !x.voided; }).length;
      var gone = d.bills.length - paid;
      return '<div class="daybar"><b>' + dayLabel(d.at) + "</b><span>" + paid +
        (paid === 1 ? " bill" : " bills") + (gone ? " \u00b7 " + gone + " cancelled" : "") +
        '</span><span class="amt">' + money(take) + "</span></div>" +
        d.bills.map(billCard).join("");
    }).join("") + '<div style="height:24px"></div>';
  }

  function billCard(x) {
    var t = sessionTotals(x), open = !!S.openBill[x.id];
    var live = liveRounds(x).length, dropped = x.rounds.length - live;
    var how = x.voided ? "cancelled at the counter"
      : x.autoClosed ? "closed automatically after 3 hours" : "settled at the counter";
    var lines = [], idx = {};
    liveRounds(x).forEach(function (rd) {
      rd.lines.forEach(function (l) {
        var k = (l.id || l.name) + "@" + l.price;
        if (idx[k] === undefined) { idx[k] = lines.length; lines.push({ n: l.name, q: 0, p: l.price }); }
        lines[idx[k]].q += l.qty;
      });
    });

    return '<div class="bill' + (x.voided ? " void" : "") + '">' +
      '<button class="bhd" data-sbill="' + x.id + '" aria-expanded="' + open + '">' +
      "<b>Table " + pad(x.table) + "</b>" +
      '<span class="w">' + esc(x.name || "Guest") + "</span>" +
      (x.voided ? '<span class="btag">cancelled</span>' : "") +
      '<span class="t">' + fmtTime(x.closedAt) + "</span>" +
      '<span class="amt">' + money(t.total) + "</span></button>" +
      (open
        ? '<div class="blines">' + (lines.length
            ? lines.map(function (l) {
                return '<div class="bl"><span class="q">' + l.q + '\u00d7</span><span class="n">' +
                  esc(l.n) + '</span><span class="a">' + money(l.q * l.p) + "</span></div>";
              }).join("")
            : '<div class="bl"><span class="n">Nothing was served.</span></div>') +
          '<div class="bl sum"><span class="n">' + esc(rest().taxLabel) + '</span><span class="a">' +
          money(t.tax) + "</span></div>" +
          '<div class="bfoot">' + live +
          (live === 1 ? " round" : " rounds") +
          (dropped ? " \u00b7 " + dropped + " cancelled" : "") + " \u00b7 " +
          (x.phone ? esc(x.phone) + " \u00b7 " : "") + how + "</div></div>"
        : "") + "</div>";
  }

  /* One card per table, not per order: the rounds sit inside it and the bill
     at the foot is the whole visit. */
  function sessionCard(x) {
    var t = sessionTotals(x);
    var pending = waitingRounds(x).length;
    var cooking = cookingRounds(x);
    var plated = readyRounds(x);
    var pill = x.status === "billing"
      ? '<span class="pill placed">Bill asked</span>'
      : pending
        ? '<span class="pill placed">' + pending + " new</span>"
        : plated.length
          ? '<span class="pill ready">Ready to serve</span>'
          : cooking.length
            ? '<span class="pill accepted">Cooking</span>'
            : liveRounds(x).length
              ? '<span class="pill served">All served</span>'
              : '<span class="pill cancelled">Nothing confirmed</span>';

    var rounds = x.rounds.map(function (rd) {
      return '<div class="rblk ' + rd.status + '">' +
        '<div class="rbar"><b>Round ' + rd.no + "</b>" +
        '<span class="pill ' + rd.status + '">' + RLABEL[rd.status] + "</span>" +
        '<span class="t">' + (rd.status === "placed" ? ago(rd.placedAt) : fmtTime(rd.placedAt)) +
        "</span></div>" +
        '<div class="oklines">' + rd.lines.map(function (l, li) {
          return '<div class="okline"><span class="q">' + l.qty + '×</span>' +
            '<span class="n">' + markFor(l) + " " + esc(l.name) + "</span>" +
            '<span class="a">' + money(l.qty * l.price) + "</span>" +
            (canEdit(x, rd)
              ? '<span class="ed">' +
                '<button class="mini" data-cline="' + rd.id + ":" + li +
                ':dec" aria-label="One less ' + esc(l.name) + '">&minus;</button>' +
                '<button class="mini" data-cline="' + rd.id + ":" + li +
                ':inc" aria-label="One more ' + esc(l.name) + '">+</button>' +
                '<button class="mini x" data-cline="' + rd.id + ":" + li +
                ':rm" aria-label="Take ' + esc(l.name) + ' off">&#10005;</button></span>'
              : "") + "</div>";
        }).join("") + "</div>" +
        (rd.note ? '<div class="oknote"><b>Note:</b> ' + esc(rd.note) + "</div>" : "") +
        (rd.eta ? '<div class="oknote">Told the table: ready in ' + rd.eta + " minutes" +
          (rd.msg ? " · “" + esc(rd.msg) + "”" : "") + "</div>" : "") +
        roundActions(x, rd) + "</div>";
    }).join("");

    var asking = S.askSettle === x.id, voiding = S.askVoid === x.id;
    var foot;
    if (voiding) {
      foot = '<div class="okfoot ask"><span class="tot">Cancel every round on table ' +
        pad(x.table) + "?</span>" +
        '<button class="btn ghost" data-voidtable="' + x.id + ':no">No, keep it</button>' +
        '<button class="btn danger" data-voidtable="' + x.id +
        ':yes">Yes, cancel the table</button></div>';
    } else {
      foot = '<div class="okfoot"><span class="tot">' + money(t.total) + "</span>" +
        '<button class="btn ghost" data-table="' + x.table + '">Open table view</button>' +
        (asking
          ? '<button class="btn ghost" data-settle="' + x.id + ':no">Keep open</button>' +
            '<button class="btn primary" data-settle="' + x.id + ':yes">Confirm · free table ' +
            pad(x.table) + "</button>"
          : '<button class="btn ghost" data-voidtable="' + x.id + ':ask">Cancel table</button>' +
            '<button class="btn ' + (x.status === "billing" ? "primary" : "ghost") +
            '" data-settle="' + x.id + ':ask">Settle &amp; free table</button>') +
        "</div>";
    }

    return '<div class="okcard' + (pending || x.status === "billing" ? " new" : "") + '">' +
      '<div class="okhead"><div class="tbadge"><small>TABLE</small><b>' + pad(x.table) + "</b></div>" +
      '<div class="who"><b>' + esc(x.name || "Guest") + "</b><small>" +
      (x.phone ? esc(x.phone) + " · " : "") + "open " + ago(x.openedAt) + " · " +
      x.rounds.length + (x.rounds.length === 1 ? " round" : " rounds") + "</small></div>" +
      pill + "</div>" + rounds + foot + "</div>";
  }

  /* The guest cannot unsend an order; the counter can undo anything. Somebody
     says "drop the second one" and this is where it happens, whatever stage
     the kitchen is at. */
  function canEdit(x, rd) {
    return x.status !== "closed" && rd.status !== "cancelled";
  }

  function roundActions(x, rd) {
    if (!canEdit(x, rd)) return "";
    if (rd.status === "placed") {
      var cur = S.etaPick[rd.id] || suggestEta(rd);
      return '<div class="etarow">' + [10, 15, 20, 30].map(function (m) {
        return '<button class="etabtn" data-eta="' + rd.id + ":" + m + '" aria-pressed="' +
          (cur === m) + '">' + m + " min</button>";
      }).join("") + "</div>" +
        '<div class="msgrow"><input id="msg-' + rd.id + '" type="text" data-msg="' + rd.id +
        '" value="' + esc(S.etaMsg[rd.id] || "") + '" placeholder="Message for the table (optional)"></div>' +
        '<div class="ract"><button class="btn ghost" data-reject="' + rd.id + '">Reject</button>' +
        '<button class="btn primary" data-accept="' + rd.id + '">Accept · ' + cur + " min</button></div>";
    }
    /* The kitchen screen normally moves a round from accepted to ready. The
       counter keeps the same buttons anyway, so a place with one screen and
       no kitchen display works exactly as it did before. */
    var next = rd.status === "accepted"
      ? '<button class="btn ghost" data-step="' + rd.id + ':preparing">Start cooking</button>'
      : rd.status === "preparing"
        ? '<button class="btn ghost" data-step="' + rd.id + ':served">Mark served</button>'
        : rd.status === "ready"
          ? '<button class="btn primary" data-step="' + rd.id + ':served">Serve it</button>'
          : "";
    return '<div class="ract"><button class="btn ghost" data-vround="' + rd.id +
      '">Cancel round</button>' + next + "</div>";
  }

  function suggestEta(o) {
    var mx = 0;
    o.lines.forEach(function (l) {
      var it = itemById(slugOf(l.name));
      var p = it ? it.prep : 15;
      if (p > mx) mx = p;
    });
    return mx <= 10 ? 10 : mx <= 15 ? 15 : mx <= 18 ? 20 : 30;
  }
  function slugOf(name) {
    var found = items().filter(function (i) { return i.name === name; })[0];
    return found ? found.id : "";
  }

  function thumbFor(it, cls) {
    return it.img
      ? '<img loading="lazy" class="' + cls + '" src="' + it.img + '" alt="">'
      : '<span class="noimg ' + cls + '">' + esc((it.name || "?").charAt(0)) + "</span>";
  }

  function renderAdMenu() {
    var r = rest();
    var gone = allItems().filter(function (it) { return it.hidden; });
    var html = '<div class="hint">Add a dish, change one, or take one off the menu. ' +
      "The guest menu follows at once &mdash; no app update, no reprint. The switch " +
      "beside the price is <b>on the menu today</b>: turn it off when the kitchen runs " +
      "out and the dish greys out for the guest as <i>Not available</i>, without " +
      "leaving the menu.</div>" +
      '<div class="mtools"><button class="btn primary" data-newdish="1">+ Add a dish</button>' +
      '<span class="faint">' + items().length + " on the menu" +
      (gone.length ? " · " + gone.length + " taken off" : "") + "</span></div>";

    r.categories.forEach(function (c) {
      var list = items().filter(function (i) { return i.cat === c.id; });
      if (!list.length) return;
      html += '<div class="card"><div class="hd">' + esc(c.name) + "</div>" +
        list.map(function (it) {
          var off = it.available === false;
          return '<div class="mrow' + (off ? " offday" : "") + '">' + thumbFor(it, "th") +
            '<div class="n">' + esc(it.name) + "<small>" + (it.veg ? "Veg" : "Non-veg") +
            " · ~" + it.prep + " min" + (isCustom(it.id) ? " · added here" : "") +
            (off ? ' <b class="so">off today</b>' : "") + "</small></div>" +
            '<input type="number" value="' + it.price + '" data-price="' + it.id + '" aria-label="Price">' +
            '<button class="sw" data-avail="' + it.id + '" aria-pressed="' + (it.available !== false) +
            '" aria-label="Available today"></button>' +
            '<button class="edit" data-edit="' + it.id + '" aria-label="Edit ' + esc(it.name) +
            '">Edit</button></div>';
        }).join("") + "</div>";
    });

    if (gone.length) {
      html += '<div class="card"><div class="hd">Taken off the menu</div>' +
        '<div class="hint" style="margin:11px 15px">Old bills still show these dishes. ' +
        "Put one back whenever you want, or delete it for good.</div>" +
        gone.map(function (it) {
          var asking = S.askDel === it.id;
          return '<div class="mrow' + (asking ? " asking" : "") + '">' + thumbFor(it, "th") +
            '<div class="n">' + esc(it.name) + "<small>" +
            (asking
              ? "Delete for good? Only a demo reset brings it back."
              : money(it.price) + (isCustom(it.id) ? " · added here" : "")) +
            "</small></div>" +
            (asking
              ? '<button class="edit" data-deloff="' + it.id + ':no">Keep</button>' +
                '<button class="edit del" data-deloff="' + it.id + ':yes">Delete</button>'
              : '<button class="edit" data-deloff="' + it.id + ':ask">Delete</button>' +
                '<button class="edit" data-restore="' + it.id + '">Put back</button>') +
            "</div>";
        }).join("") + "</div>";
    }

    $("#adminBody").innerHTML = html + '<div style="height:24px"></div>';
  }

  /* One dish, one form. A dish that came with the menu is never erased: it is
     hidden, so every bill that already names it still reads correctly. */
  /* ---------------- dish photos ----------------
     No server to upload to, so a dropped photo is shrunk in the browser and
     kept with the dish. A phone camera file is three or four megabytes and
     localStorage holds about five in total, so every photo goes through the
     canvas first: longest side 1000px, JPEG at 0.72, which lands around 60-90KB
     and still fills a phone screen in the lightbox. */
  var MAX_PHOTOS = 6;
  var PHOTO_SIDE = 1000;
  var PHOTO_Q = 0.72;

  function shrinkPhoto(file, done) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var w = im.width, h = im.height;
        var k = Math.min(1, PHOTO_SIDE / Math.max(w, h));
        var c = document.createElement("canvas");
        c.width = Math.round(w * k);
        c.height = Math.round(h * k);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        try {
          done(c.toDataURL("image/jpeg", PHOTO_Q));
        } catch (e) {
          done(null); // a photo the browser will not re-encode
        }
      };
      im.onerror = function () { done(null); };
      im.src = fr.result;
    };
    fr.onerror = function () { done(null); };
    fr.readAsDataURL(file);
  }

  function addPhotos(files) {
    var list = [].slice.call(files || []);
    var pics = list.filter(function (f) { return /^image\//.test(f.type); });
    if (!pics.length) {
      toast(list.length ? "Photos only \u2014 JPG or PNG" : "Nothing to add");
      return;
    }
    var room = MAX_PHOTOS - S.edMedia.length;
    if (room <= 0) { toast("Six photos is the limit"); return; }
    var take = pics.slice(0, room);
    if (pics.length > room) toast("Only the first " + room + " fit");
    var left = take.length;
    take.forEach(function (f) {
      shrinkPhoto(f, function (src) {
        if (src) S.edMedia.push({ src: src, video: false });
        left -= 1;
        if (!left) renderEdPhotos();
      });
    });
  }

  function edPhotosHTML() {
    var tiles = S.edMedia.map(function (m, i) {
      return '<div class="ephoto' + (i ? "" : " main") + '">' +
        (m.video
          ? '<video src="' + esc(m.src) + '" muted></video>'
          : '<img src="' + esc(m.src) + '" alt="">') +
        (i ? '<button class="pmain" data-edmain="' + i + '" title="Use on the menu row">' +
          "Make first</button>" : '<span class="plbl">On the menu</span>') +
        '<button class="prm" data-edrm="' + i + '" aria-label="Remove photo">&#10005;</button>' +
        "</div>";
    }).join("");
    return tiles +
      (S.edMedia.length < MAX_PHOTOS
        ? '<button class="edrop" id="edDrop"><b>Drag photos here</b>' +
          "<small>or tap to choose \u00b7 up to " + MAX_PHOTOS + "</small></button>"
        : "");
  }

  function renderEdPhotos() {
    var box = $("#edPhotos");
    if (!box) return;
    box.innerHTML = edPhotosHTML();
    wireDrop();
  }

  function wireDrop() {
    var z = $("#edDrop");
    if (!z) return;
    z.addEventListener("click", function () { $("#edFile").click(); });
    ["dragenter", "dragover"].forEach(function (ev) {
      z.addEventListener(ev, function (e) {
        e.preventDefault(); e.stopPropagation(); z.classList.add("over");
      });
    });
    ["dragleave", "dragend"].forEach(function (ev) {
      z.addEventListener(ev, function () { z.classList.remove("over"); });
    });
    z.addEventListener("drop", function (e) {
      e.preventDefault(); e.stopPropagation(); z.classList.remove("over");
      addPhotos(e.dataTransfer && e.dataTransfer.files);
    });
  }

  function openEditor(id) {
    var r = rest();
    var it = id ? itemById(id) : null;
    var mine = id ? isCustom(id) : true;
    S.edMedia = it && it.media && it.media.length
      ? it.media.slice()
      : it && it.img ? [{ src: it.img, video: false }] : [];
    var cats = r.categories.map(function (c) {
      return '<option value="' + c.id + '"' +
        (it && it.cat === c.id ? " selected" : "") + ">" + esc(c.name) + "</option>";
    }).join("");

    $("#sheetBody").innerHTML =
      '<div class="edform"><h2>' + (it ? "Edit dish" : "Add a dish") + "</h2>" +
      '<label class="field"><span>Name</span><input id="edName" type="text" value="' +
      esc(it ? it.name : "") + '" placeholder="Veg Momos"></label>' +
      '<div class="two">' +
      '<label class="field"><span>Price</span><input id="edPrice" type="number" min="0" value="' +
      (it ? it.price : 0) + '"></label>' +
      '<label class="field"><span>Kitchen time (min)</span><input id="edPrep" type="number" min="1" value="' +
      (it ? it.prep : 10) + '"></label></div>' +
      '<div class="two">' +
      '<label class="field"><span>Category</span><select id="edCat">' + cats + "</select></label>" +
      '<label class="field"><span>Food type</span><select id="edVeg">' +
      '<option value="veg"' + (!it || it.veg ? " selected" : "") + ">Veg</option>" +
      '<option value="non"' + (it && !it.veg ? " selected" : "") + ">Non-veg</option>" +
      "</select></label></div>" +
      '<label class="field"><span>Description</span><textarea id="edDesc" rows="2" ' +
      'placeholder="What is in it, in one line">' + esc(it ? it.desc : "") + "</textarea></label>" +
      '<div class="field"><span>Photos <i class="opt">the first one shows on the menu ' +
      'row</i></span><div class="edphotos" id="edPhotos">' + edPhotosHTML() + "</div>" +
      '<input id="edFile" type="file" accept="image/*" multiple hidden></div>' +
      '<label class="field"><span>Or a file already in images/, or a link</span>' +
      '<input id="edImg" type="text" value="" placeholder="images/veg-momos.jpg"></label>' +
      '<div class="swrow"><div>On the menu today<small>Turn off when the kitchen runs out</small></div>' +
      '<button class="sw" id="edAvail" aria-pressed="' + (!it || it.available !== false) + '"></button></div>' +
      "</div>" +
      '<div class="sheetfoot">' +
      (it ? '<button class="btn ghost" data-deldish="' + id + '">' +
        (mine ? "Delete" : "Take off") + "</button>" : "") +
      '<button class="btn primary" style="flex:1" data-savedish="' + (id || "") + '">' +
      (it ? "Save changes" : "Add to the menu") + "</button></div>";

    $("#sheet").classList.add("on");
    $("#scrim").classList.add("on");
    wireDrop();
    $("#edFile").addEventListener("change", function () {
      addPhotos(this.files);
      this.value = "";
    });
    // a path or a link typed in joins the same list
    $("#edImg").addEventListener("change", function () {
      var v = this.value.trim();
      if (!v) return;
      if (S.edMedia.length >= MAX_PHOTOS) { toast("Six photos is the limit"); return; }
      S.edMedia.push({ src: v, video: /\.(mp4|webm)$/i.test(v) });
      this.value = "";
      renderEdPhotos();
    });
  }

  function saveDish(id) {
    var r = rest();
    var it = id ? itemById(id) : null;
    var v = {
      name: $("#edName").value.trim(),
      price: Math.max(0, Number($("#edPrice").value) || 0),
      prep: Math.max(1, Number($("#edPrep").value) || 10),
      desc: $("#edDesc").value.trim(),
      cat: $("#edCat").value,
      veg: $("#edVeg").value === "veg",
      img: S.edMedia[0] ? S.edMedia[0].src : "",
      available: $("#edAvail").getAttribute("aria-pressed") === "true",
      hidden: false
    };
    if (!v.name) { toast("Give the dish a name"); return; }
    if (!(v.price >= 1)) { toast("Give the dish a price"); return; }
    var cat = r.categories.filter(function (c) { return c.id === v.cat; })[0];
    v.cuisine = cat ? cat.cuisine : "snacks";
    v.media = S.edMedia.slice();

    if (id) {
      S.overrides[r.id + "/" + id] = Object.assign({}, S.overrides[r.id + "/" + id], v);
    } else {
      var nid = "x" + Date.now().toString(36);
      S.custom[r.id] = (S.custom[r.id] || []).concat([
        Object.assign({ id: nid, tags: ["n"], order: 999 }, v)
      ]);
    }
    if (!save()) {
      toast("No room left for photos in this demo \u2014 remove one and save again");
      return;
    }
    closeSheet(); toast(id ? "Dish updated" : "Added to the menu");
    renderAdMenu();
  }

  /* "Take off" keeps a dish readable on old bills. This is the other door:
     the dish leaves every screen. One added here is erased; one that came with
     the menu is marked so the file can still ship it without it coming back. */
  function purgeDish(id) {
    var r = rest(), k = ovKey(id), name = (itemById(id) || {}).name || "The dish";
    if (isCustom(id)) {
      S.custom[r.id] = (S.custom[r.id] || []).filter(function (it) { return it.id !== id; });
      var keep = {};
      Object.keys(S.overrides).forEach(function (kk) {
        if (kk !== k) keep[kk] = S.overrides[kk];
      });
      S.overrides = keep;
    } else {
      S.overrides[k] = Object.assign({}, S.overrides[k], { hidden: true, deleted: true });
    }
    S.askDel = null;
    save(); toast(name + " is gone"); renderAdMenu();
  }

  function removeDish(id) {
    var r = rest();
    if (isCustom(id)) {
      S.custom[r.id] = (S.custom[r.id] || []).filter(function (it) { return it.id !== id; });
    } else {
      S.overrides[r.id + "/" + id] =
        Object.assign({}, S.overrides[r.id + "/" + id], { hidden: true });
    }
    save(); closeSheet(); toast("Off the menu"); renderAdMenu();
  }

  function qrImg(url, cell) {
    try {
      var qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      return qr.createImgTag(cell, cell);
    } catch (e) {
      return '<div style="padding:30px;color:#999;font-size:11px">QR</div>';
    }
  }
  function tableUrl(t) {
    return location.origin + location.pathname + "?r=" + rest().id + "&t=" + t;
  }

  // one card, blown up: big enough to scan from the other side of the table
  function openQR(t) {
    var r = rest();
    $("#qrBoxCard").innerHTML =
      '<div class="ttl">' + esc(r.name) + "</div>" +
      '<div class="sb">Scan to see the menu and order</div>' +
      qrImg(tableUrl(t), 8) +
      '<div class="tb">TABLE ' + pad(t) + "</div>" + brandStrip();
    $("#qrBox").hidden = false;
  }
  function closeQR() {
    var b = $("#qrBox");
    if (!b || b.hidden) return false;
    b.hidden = true;
    return true;
  }

  function renderAdQR() {
    var r = rest();
    var base = location.origin + location.pathname;
    var html = '<div class="hint">Print one card per table. The QR carries the table number, so ' +
      "every order arrives tagged &mdash; table 03&rsquo;s code always means table 03. " +
      "Tap any card to show it full size for scanning.</div>" +
      '<div class="qrgrid">';
    for (var t = 1; t <= r.tableCount; t++) {
      html += '<button class="qrcard" data-qr="' + t + '" aria-label="Table ' + pad(t) +
        ' QR code"><div class="ttl">' + esc(r.name) + "</div>" +
        '<div class="sb">Scan to order</div>' + qrImg(tableUrl(t), 4) +
        '<div class="tb">TABLE ' + pad(t) + "</div>" + brandStrip() + "</button>";
    }
    html += "</div>" +
      '<div class="urlline">Each code opens<br><b>' + esc(base) + "?r=" + esc(r.id) + "&amp;t=3</b>" +
      "<br><br>Staff sign in at<br><b>" + esc(base) + "#staff</b>, never from a table code.</div>" +
      '<div style="padding:0 16px 30px"><button class="btn ghost block" data-tables="1">' +
      "Change how many tables</button></div>";
    $("#adminBody").innerHTML = html;
  }

  /* Everything a guest reads is typed here, so the same build can be shown to
     the next restaurant without a trace of the last one. */
  function trow(key, label, hint, value, attr) {
    return '<label class="srow col"><div class="n">' + esc(label) +
      (hint ? "<small>" + esc(hint) + "</small>" : "") + "</div>" +
      '<input type="text" data-sets="' + key + '" value="' + esc(value || "") +
      '"' + (attr || "") + "></label>";
  }
  function brow(key, label, hint, value) {
    return '<label class="srow col"><div class="n">' + esc(label) +
      (hint ? "<small>" + esc(hint) + "</small>" : "") + "</div>" +
      '<input type="text" data-setb="' + key + '" value="' + esc(value || "") + '"></label>';
  }
  function nrow(key, label, hint, value, min, max) {
    return '<label class="srow"><div class="n">' + esc(label) +
      (hint ? "<small>" + esc(hint) + "</small>" : "") + "</div>" +
      '<input type="number" data-set="' + key + '" data-min="' + min +
      '" data-max="' + (max || 9999) + '" value="' + value + '"></label>';
  }

  function renderAdSetup() {
    var r = rest(), b = brand();
    $("#adminBody").innerHTML =
      '<div class="hint">Type over anything here and the guest screens follow at ' +
      "once. Nothing is tied to the restaurant this demo was built for.</div>" +

      '<div class="card"><div class="hd">The restaurant</div>' +
      trow("name", "Short name", "In the app bar and the QR cards", r.name) +
      trow("legalName", "Full name", "On the welcome screen and the bill", r.legalName) +
      trow("tagline", "Tagline", "One line under the name", r.tagline) +
      trow("address", "Address", "", r.address) +
      trow("phone", "Phone", "", r.phone) +
      trow("openHours", "Open hours", "e.g. 11:00 am - 11:00 pm", r.openHours) +
      "</div>" +

      '<div class="card"><div class="hd">Bill and tables</div>' +
      trow("currency", "Currency symbol", "", r.currency) +
      nrow("taxPercent", "Tax on the bill", "Percent added at checkout", r.taxPercent, 0, 50) +
      trow("taxLabel", "Tax label", "How it reads on the bill", r.taxLabel) +
      nrow("tableCount", "Tables", "One QR code per table", r.tableCount, 1, 60) +
      '<div class="srow"><div class="n">Online payment<small>Off by default. Turn on only ' +
      "when a real gateway is connected.</small></div>" +
      '<button class="sw" data-set-toggle="onlinePayment" aria-pressed="' + !!r.onlinePayment +
      '"></button></div>' +
      "</div>" +

      '<div class="card"><div class="hd">Look</div>' +
      trow("hero", "Welcome photo", "A file in images/ or a link", r.hero) +
      '<div class="srow"><div class="n">Accent colour<small>Buttons, prices, highlights</small></div>' +
      '<input class="col" type="color" data-sets="accent" value="' + esc(r.accent) + '"></div>' +
      '<div class="srow"><div class="n">Deeper accent<small>Gradients and pressed buttons</small></div>' +
      '<input class="col" type="color" data-sets="accentDeep" value="' + esc(r.accentDeep) + '"></div>' +
      "</div>" +

      '<div class="card"><div class="hd">Your brand on the printed cards</div>' +
      '<div class="hint" style="margin:11px 15px">This is what a guest reads at the ' +
      "bottom of the table card, and how anyone who wants the same software finds you.</div>" +
      brow("name", "Business name", "", b.name) +
      brow("site", "Website", "No https:// needed", b.site) +
      '<div class="brandpv">' + brandStrip() + "</div>" +
      "</div>" +

      '<div class="card"><div class="hd">Default</div>' +
      '<div class="hint" style="margin:11px 15px">Puts every field above back to what ' +
      "this build ships with &mdash; the name, the bill, the tables, the photo and the " +
      "colours. Orders and the menu are left alone.</div>" +
      '<div class="dfrow">' + (S.askDefaults
        ? '<button class="btn ghost" data-defaults="no">Keep my changes</button>' +
          '<button class="btn danger" data-defaults="yes">Yes, reset</button>'
        : '<button class="btn ghost block" data-defaults="ask">Reset to default</button>') +
      "</div></div>" +

      '<div class="card"><div class="hd">Demo</div>' +
      '<div style="padding:13px 15px"><button class="btn ghost block" data-reset="1">' +
      "Clear all demo orders and edits</button></div></div>" +
      '<div class="foot">Photographs in this demo are stock images used as placeholders.<br>' +
      "The restaurant's own dish photos replace them before launch.</div>";
  }

  function brandStrip() {
    var b = brand();
    if (!b.name && !b.site) return "";
    return '<div class="qrbrand"><b>' + esc(b.name) + "</b>" +
      (b.site ? "<span>" + esc(b.site) + "</span>" : "") + "</div>";
  }

  /* ---------------- events ---------------- */
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-open],[data-add],[data-inc],[data-dec],[data-sinc],[data-sdec]," +
      "[data-sadd],[data-close],[data-nav],[data-jump],[data-diet],[data-cuisine],[data-pay]," +
      "[data-accept],[data-reject],[data-step],[data-eta],[data-avail],[data-reset],"+
      "[data-cook],"+
      "[data-kitchen],[data-photos],[data-rtoggle],[data-settle],[data-bill]," +
      "[data-reopen],[data-newsession],[data-pin],[data-table],[data-edit]," +
      "[data-cline],[data-vround],[data-voidtable],[data-sbill],[data-defaults]," +
      "[data-edrm],[data-edmain],[data-deloff]," +
      "[data-newdish],[data-savedish],[data-deldish],[data-restore],[data-qr]," +
      "[data-tables]");
    if (!t) return;
    var d = t.dataset;

    if (d.open) { openSheet(d.open); return; }
    if (d.photos) {
      var pit = itemById(d.photos);
      if (pit && !openLightbox(pit, 0)) openSheet(pit.id); // no photos yet: open the dish
      return;
    }
    if (d.close) { closeSheet(); return; }
    if (d.add) { S.cart[d.add] = 1; save(); toast("Added"); rerenderLight(); return; }
    if (d.inc) { S.cart[d.inc] = (S.cart[d.inc] || 0) + 1; save(); rerenderLight(); return; }
    if (d.dec) {
      S.cart[d.dec] = (S.cart[d.dec] || 0) - 1;
      if (S.cart[d.dec] <= 0) delete S.cart[d.dec];
      save(); rerenderLight(); return;
    }
    if (d.sinc || d.sdec) {
      var sq = $("#sq");
      var n = Number(sq.textContent) + (d.sinc ? 1 : -1);
      sq.textContent = Math.max(1, n);
      return;
    }
    if (d.sadd) {
      S.cart[d.sadd] = Number($("#sq").textContent) || 1;
      save(); closeSheet(); toast("Added to your order"); render(); return;
    }
    if (d.nav) { go(d.nav); return; }
    if (d.jump) {
      var el = document.getElementById(d.jump);
      if (el) {
        var head = document.querySelector("#scrMenu .menuhead");
        var off = (head ? head.offsetHeight : 0) + 8;
        window.scrollTo({ top: Math.max(0, el.offsetTop - off), behavior: "smooth" });
      }
      return;
    }
    if (d.diet) {
      if (d.diet === "veg") S.fVeg = !S.fVeg; else S.fNon = !S.fNon;
      renderMenu(); return;
    }
    if (d.cuisine) { S.cuisine = d.cuisine; renderMenu(); return; }
    if (d.pay) { S.pay = d.pay; save(); renderCart(); return; }
    if (d.kitchen) { S.cuisine = d.kitchen; kitchenOpen(false); renderMenu(); return; }

    if (d.eta) {
      var p = d.eta.split(":");
      S.etaPick[p[0]] = Number(p[1]);
      renderAdOrders(); return;
    }
    if (d.accept) {
      var h = roundById(d.accept);
      if (h) {
        h.r.status = "accepted";
        h.r.eta = S.etaPick[h.r.id] || suggestEta(h.r);
        h.r.acceptedAt = Date.now();
        h.r.readyAt = h.r.acceptedAt + h.r.eta * 60000;
        var mi = $("#msg-" + h.r.id);
        h.r.msg = (mi ? mi.value : (S.etaMsg[h.r.id] || "")).trim();
        S.etaMsg[h.r.id] = "";
        stamp(h.s); save();
        toast("Table " + pad(h.s.table) + " told: " + h.r.eta + " min");
        renderAdOrders();
      }
      return;
    }
    if (d.reject) {
      var h2 = roundById(d.reject);
      if (h2) {
        h2.r.status = "cancelled";
        h2.r.msg = "Sorry, we cannot make this right now.";
        stamp(h2.s); save(); renderAdOrders();
      }
      return;
    }
    if (d.cline) {
      var cp = d.cline.split(":"), hc = roundById(cp[0]);
      if (hc && canEdit(hc.s, hc.r)) {
        editLine(hc.s, hc.r, Number(cp[1]), cp[2]);
        renderAdOrders();
      }
      return;
    }
    if (d.vround) {
      var hv = roundById(d.vround);
      if (hv && canEdit(hv.s, hv.r)) {
        voidRound(hv.s, hv.r, "Cancelled at the counter.");
        toast("Round " + hv.r.no + " cancelled");
        renderAdOrders();
      }
      return;
    }
    if (d.voidtable) {
      var vp = d.voidtable.split(":"), vx = sessionById(vp[0]);
      if (!vx) return;
      if (vp[1] === "ask") { S.askVoid = vx.id; renderAdOrders(); return; }
      if (vp[1] === "no") { S.askVoid = null; renderAdOrders(); return; }
      vx.rounds.forEach(function (rd) {
        if (rd.status !== "cancelled") voidRound(vx, rd, "Cancelled at the counter.");
      });
      vx.status = "closed"; vx.closedAt = Date.now(); vx.autoClosed = false; vx.voided = true;
      S.askVoid = null; save();
      toast("Table " + pad(vx.table) + " cancelled");
      renderAdOrders(); return;
    }
    if (d.edrm !== undefined) {
      S.edMedia.splice(Number(d.edrm), 1);
      renderEdPhotos(); return;
    }
    if (d.edmain !== undefined) {
      var mv = S.edMedia.splice(Number(d.edmain), 1)[0];
      S.edMedia.unshift(mv);
      renderEdPhotos(); return;
    }
    if (d.defaults) {
      if (d.defaults === "ask") { S.askDefaults = true; renderAdSetup(); return; }
      S.askDefaults = false;
      if (d.defaults === "yes") {
        var rd0 = rest();
        var keep = {};
        Object.keys(S.settings).forEach(function (k) {
          if (k !== rd0.id) keep[k] = S.settings[k];
        });
        S.settings = keep;
        save();
        var fresh = rest();
        document.documentElement.style.setProperty("--accent", fresh.accent);
        document.documentElement.style.setProperty("--accent-deep", fresh.accentDeep);
        $("#adName").textContent = fresh.name + " \u00b7 " +
          (S.staff && S.staff.role === "admin" ? "admin" : "counter");
        renderChrome("admin"); // the bar at the top carries the name too
        toast("Setup is back to default");
      }
      renderAdSetup(); return;
    }
    if (d.sbill) {
      S.openBill[d.sbill] = !S.openBill[d.sbill];
      renderAdSettled(); return;
    }
    if (d.step) {
      var q = d.step.split(":");
      var h3 = roundById(q[0]);
      if (h3) {
        /* The ticks and the status say the same thing, so move them together:
           ready means every dish is plated, and sending it back to the pans
           clears the board rather than leaving it one tap from ready again. */
        if (q[1] === "ready") {
          h3.r.cooked = {};
          h3.r.lines.forEach(function (_, i) { h3.r.cooked[i] = true; });
        } else if (q[1] === "preparing" && h3.r.status === "ready") {
          h3.r.cooked = {};
        }
        h3.r.status = q[1];
        stamp(h3.s); save(); renderAdmin();
      }
      return;
    }
    if (d.rtoggle) {
      var cur = S.shutRound[d.rtoggle];
      var hr = roundById(d.rtoggle);
      var shutNow = cur === undefined
        ? (hr && (hr.r.status === "served" || hr.r.status === "cancelled"))
        : cur;
      S.shutRound[d.rtoggle] = !shutNow;
      renderOrder(); return;
    }
    if (d.settle) {
      var sp = d.settle.split(":"), sx = sessionById(sp[0]);
      if (!sx) return;
      if (sp[1] === "ask") { S.askSettle = sx.id; renderAdOrders(); return; }
      if (sp[1] === "no") { S.askSettle = null; renderAdOrders(); return; }
      sx.status = "closed"; sx.closedAt = Date.now(); sx.autoClosed = false;
      S.askSettle = null; save();
      toast("Table " + pad(sx.table) + " is free");
      renderAdOrders(); return;
    }
    if (d.bill) {
      var bx = sessionById(d.bill);
      if (bx) { bx.status = "billing"; stamp(bx); save(); toast("The counter is bringing your bill"); renderOrder(); }
      return;
    }
    if (d.reopen) {
      var rx = sessionById(d.reopen);
      if (rx) { rx.status = "open"; stamp(rx); save(); }
      go("menu"); return;
    }
    if (d.newsession) { S.activeSession = null; save(); go("menu"); return; }

    if (d.pin) { pinKey(d.pin); return; }
    if (d.qr) { openQR(Number(d.qr)); return; }
    if (d.table) { closeQR(); openTableAs(Number(d.table)); return; }
    if (d.newdish) { openEditor(null); return; }
    if (d.edit) { openEditor(d.edit); return; }
    if (d.savedish !== undefined) { saveDish(d.savedish || null); return; }
    if (d.deldish) { removeDish(d.deldish); return; }
    if (d.restore) {
      var rk = ovKey(d.restore);
      S.overrides[rk] = Object.assign({}, S.overrides[rk], { hidden: false });
      S.askDel = null;
      save(); toast("Back on the menu"); renderAdMenu(); return;
    }
    if (d.deloff) {
      var dp = d.deloff.split(":");
      if (dp[1] === "ask") { S.askDel = dp[0]; renderAdMenu(); return; }
      if (dp[1] === "no") { S.askDel = null; renderAdMenu(); return; }
      purgeDish(dp[0]); return;
    }
    /* One dish plated. The cook ticks as the plates leave the pass, and the
       round calls itself ready when the last one goes — one less thing to
       remember at the busiest moment. */
    if (d.cook) {
      var cp = d.cook.split(":"), ch = roundById(cp[0]);
      if (!ch) return;
      var ti = Number(cp[1]), tk = ticksOf(ch.r);
      if (tk[ti]) delete tk[ti]; else tk[ti] = true;
      if (allTicked(ch.r) && ch.r.status !== "ready") {
        ch.r.status = "ready";
        toast("Table " + pad(ch.s.table) + " \u00b7 round " + ch.r.no + " is ready");
      } else if (!allTicked(ch.r) && ch.r.status === "ready") {
        ch.r.status = "preparing";
      } else if (ch.r.status === "accepted") {
        ch.r.status = "preparing";
      }
      stamp(ch.s); save(); renderKds(); return;
    }
    if (d.avail) {
      var key = ovKey(d.avail);
      var cur = itemById(d.avail);
      var on = !(cur.available !== false);
      S.overrides[key] = Object.assign({}, S.overrides[key], { available: on });
      save();
      toast(cur.name + (on ? " is back on" : " is off for today"));
      renderAdmin(); return;
    }
    if (d.tables) { S.adTab = "setup"; renderAdmin(); return; }
    if (d.reset) {
      S.sessions = []; S.overrides = {}; S.settings = {}; S.cart = {}; S.custom = {};
      S.brand = {}; S.activeSession = null; S.askSettle = null; S.shutRound = {};
      save(); toast("Demo reset"); render(); return;
    }
  });

  document.addEventListener("click", function (e) {
    var sw = e.target.closest("#edAvail");
    if (!sw) return;
    sw.setAttribute("aria-pressed", String(sw.getAttribute("aria-pressed") !== "true"));
  });

  function kitchenOpen(on) {
    var w = $("#kselWrap"), m = $("#kitchenMenu");
    if (!w || !m) return;
    if (on === undefined) on = m.hidden;
    m.hidden = !on;
    w.setAttribute("data-open", String(on));
    $("#kitchenBtn").setAttribute("aria-expanded", String(on));
  }

  function rerenderLight() {
    if (view() === "menu") { renderMenu(); renderCartBar("menu"); }
    else if (view() === "cart") { renderCart(); }
  }

  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.price) {
      var key = ovKey(t.dataset.price);
      // a dish on the menu always costs something: a blank box, a zero or
      // letters keep the price it had, so no guest is ever offered free food
      var was = (itemById(t.dataset.price) || {}).price || 0;
      var want = Math.round(Number(t.value));
      if (!(want >= 1)) want = was;
      t.value = want;
      S.overrides[key] = Object.assign({}, S.overrides[key], { price: want });
      save(); toast("Price updated");
      return;
    }
    if (t.dataset.set) {
      var r = rest();
      var min = Number(t.dataset.min || 1);
      var max = Number(t.dataset.max || 9999);
      // a slip of the finger during a demo should not print 300 QR cards
      var n = Math.min(max, Math.max(min, Number(t.value) || 0));
      t.value = n;
      S.settings[r.id] = Object.assign({}, S.settings[r.id]);
      S.settings[r.id][t.dataset.set] = n;
      save(); clampTable(); toast("Saved");
      return;
    }
    if (t.dataset.sets) {
      var r2 = rest(), k = t.dataset.sets;
      S.settings[r2.id] = Object.assign({}, S.settings[r2.id]);
      S.settings[r2.id][k] = t.value.trim();
      save();
      if (k === "accent" || k === "accentDeep") {
        document.documentElement.style.setProperty(
          k === "accent" ? "--accent" : "--accent-deep", t.value);
      }
      if (k === "name") $("#adName").textContent = t.value.trim() + " · " +
        (S.staff && S.staff.role === "admin" ? "admin" : "counter");
      toast("Saved");
      return;
    }
    if (t.dataset.setb) {
      S.brand = Object.assign({}, S.brand);
      S.brand[t.dataset.setb] = t.value.trim();
      save(); toast("Saved");
      renderAdSetup();
      return;
    }
    if (t.id === "inNote") { S.note = t.value; save(); }
  });
  document.addEventListener("input", function (e) {
    if (e.target.dataset && e.target.dataset.msg) S.etaMsg[e.target.dataset.msg] = e.target.value;
    if (e.target.id === "inNote") S.note = e.target.value;
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-set-toggle]");
    if (!t) return;
    var r = rest();
    S.settings[r.id] = Object.assign({}, S.settings[r.id]);
    S.settings[r.id][t.dataset.setToggle] = !r[t.dataset.setToggle];
    save(); renderAdSetup();
  });

  $("#scrim").addEventListener("click", closeSheet);
  wireSheetClose();
  $("#goMenu").addEventListener("click", function () {
    S.guest.name = $("#inName").value.trim();
    S.guest.phone = $("#inPhone").value.trim();
    save(); go("menu");
  });
  $("#cartBack").addEventListener("click", function () { go("menu"); });
  $("#cbGo").addEventListener("click", function () { go("cart"); });
  $("#btnSearch").addEventListener("click", function () {
    var w = $("#searchWrap");
    w.hidden = !w.hidden;
    if (!w.hidden) $("#inSearch").focus();
    else { S.q = ""; $("#inSearch").value = ""; renderMenu(); }
  });
  $("#inSearch").addEventListener("input", function () { S.q = this.value.trim(); renderMenu(); });
  $("#qrBoxClose").addEventListener("click", closeQR);
  $("#qrBox").addEventListener("click", function (e) {
    if (e.target === this || e.target.classList.contains("qbwrap")) closeQR();
  });
  $("#lbClose").addEventListener("click", closeLightbox);
  $("#lbPrev").addEventListener("click", function () { lbStep(-1); });
  $("#lbNext").addEventListener("click", function () { lbStep(1); });
  $("#lbTrack").addEventListener("click", function (e) {
    if (e.target === this) closeLightbox();
  });
  $("#kitchenBtn").addEventListener("click", function (e) { e.stopPropagation(); kitchenOpen(); });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#kselWrap")) kitchenOpen(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      kitchenOpen(false);
      if (closeQR() || closeLightbox()) return;
      closeSheet(); return;
    }
    if (!$("#lightbox").hidden) {
      if (e.key === "ArrowLeft") lbStep(-1);
      if (e.key === "ArrowRight") lbStep(1);
    }
  });
  document.addEventListener("click", function (e) {
    if (e.target.id === "placeBtn") placeOrder();
  });
  $$("#adTabs button").forEach(function (b) {
    b.addEventListener("click", function () { S.adTab = b.dataset.tab; renderAdmin(); });
  });
  $("#sbOut").addEventListener("click", signOut);
  $("#sbBack").addEventListener("click", backToCounter);
  setInterval(function () {
    if (view() !== "order") return;
    $$("[data-cd]").forEach(function (el) {
      var h = roundById(el.dataset.cd);
      if (h) el.textContent = countdown(h.r.readyAt);
    });
  }, 1000);

  window.addEventListener("hashchange", render);
  window.addEventListener("storage", function (e) {
    if (e.key === LS) { load(); render(); }
  });

  /* ---------------- boot ----------------
     The restaurant and the table come from the QR code only (?r= and ?t=).
     A guest has nothing to pick: one deployment serves one restaurant. */
  function clampTable() {
    var n = rest().tableCount;
    if (!(S.table >= 1) || S.table > n) S.table = 1;
  }

  load();
  try {
    var qs = new URLSearchParams(location.search);
    if (qs.get("r") && RESTAURANTS.some(function (r) { return r.id === qs.get("r"); })) S.rid = qs.get("r");
    if (qs.get("t")) S.table = Math.max(1, Number(qs.get("t")) || 1);
  } catch (e) { /* no query string here */ }
  clampTable();
  render();
})();
