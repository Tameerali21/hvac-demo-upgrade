/* ============================================================
   ARIA — Solstice Heating & Air demo chat widget
   Demo sales assistant. Zero external requests. localStorage only.
   ============================================================ */
(function(){
"use strict";

/* ---------- business config (?biz=&tagline=&city=&address=&phone=) ---------- */
var qs = new URLSearchParams(location.search);
var BIZ      = qs.get("biz")      || "Solstice Heating & Air";
var TAGLINE  = qs.get("tagline")  || "Heating · Cooling · 24/7";
var CITY     = qs.get("city")     || "Phoenix, AZ";
var ADDRESS  = qs.get("addr") || qs.get("address")  || "4208 E Cactus Rd, Phoenix, AZ 85032";
var PHONE    = qs.get("phone")    || "(602) 555-0164";
var HOST     = "Aria";
var LEAD_KEY = "nmc_hvac_leads";
var FAST     = qs.get("fast") === "1";
var refPrefix = BIZ.replace(/^the\s+/i,"").split(/\s+/).filter(function(w){return /^[A-Za-z]/.test(w);}).slice(0,2).map(function(w){return w[0].toUpperCase();}).join("");

/* ---------- page personalization ---------- */
function setText(id, v){ var el = document.getElementById(id); if(el) el.textContent = v; }
setText("nav-biz", BIZ); setText("nav-tagline", TAGLINE); setText("foot-biz", BIZ); setText("foot-city", CITY);
setText("addr-biz", BIZ);
setText("addr-line", ADDRESS); setText("strip-addr", ADDRESS);
setText("phone-line", PHONE); setText("strip-phone", PHONE);
setText("eyebrow-city", CITY); setText("hero-city", CITY.split(",")[0]);
/* tap-to-call binding (fleet standard, 2026-10-18): every tel: CTA follows ?phone=,
   digits-only in the href so an injected param can't smuggle markup/JS. */
document.querySelectorAll('#call-cta, #strip-phone, #phone-line, a[data-biz="phone"]').forEach(function (el) {
  el.setAttribute('href', 'tel:' + String(PHONE).replace(/[^+\d]/g, ''));
});
setText("maya-name", HOST); setText("maya-avatar-letter", HOST[0]);
setText("maya-credit", BIZ + " · " + CITY);
document.title = BIZ + " — AC Repair, Install & 24/7 Emergency in " + CITY;

/* ---------- deep personalization: ?services= ?hours= ----------
   services: pipe-separated REAL service names -> rendered into the services grid (max 8).
   hours: pipe-separated "Day(s): time" pairs -> rendered into the hours table (max 6).
   Graceful fallback: the page keeps its built-in fictional content when a param is absent. */
(function () {
  var svc = qs.get("services");
  if (svc) {
    var items = svc.split("|").map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 8);
    var grid = document.querySelector("#services .menu-grid, #practice .menu-grid");
    if (grid && items.length) {
      grid.innerHTML = items.map(function (name) {
        return '<div class="menu-card"><div class="cat">Service</div><h3>' + esc(name) + '</h3>' +
          '<p>Offered at ' + esc(BIZ) + ' &mdash; ask ' + esc(HOST) + ' below for details &amp; pricing.</p></div>';
      }).join("");
    }
  }
  var hrs = qs.get("hours");
  if (hrs) {
    var rows = hrs.split("|").map(function (s) { return s.trim(); }).filter(function (s) { return s; }).slice(0, 6);
    var table = document.querySelector("table.hours");
    if (table && rows.length) {
      var chatCell = null;
      Array.prototype.forEach.call(table.rows, function (r) {
        if (/chat/i.test(r.textContent) && r.cells[1]) chatCell = r.cells[1].innerHTML;
      });
      var html = rows.map(function (r) {
        var i = r.indexOf(":");
        var day = (i > 0 ? r.slice(0, i) : r).trim();
        var time = (i > 0 ? r.slice(i + 1) : "").trim();
        return "<tr><td>" + esc(day) + "</td><td>" + esc(time) + "</td></tr>";
      }).join("");
      if (chatCell) html += "<tr><td>Chat with " + esc(HOST) + "</td><td>" + chatCell + "</td></tr>";
      table.innerHTML = html;
    }
  }
})();


/* ---------- DOM ---------- */
var bubble = document.getElementById("maya-bubble"),
    panel  = document.getElementById("maya-panel"),
    msgs   = document.getElementById("maya-msgs"),
    chipsEl= document.getElementById("maya-chips"),
    inputEl= document.getElementById("maya-input"),
    sendBtn= document.getElementById("maya-send"),
    closeBtn= document.getElementById("maya-close"),
    unreadEl= document.getElementById("maya-unread");

/* ---------- state ---------- */
var step = { flow:null, i:0, data:{} };   // current guided flow
var leads = [];
try { leads = JSON.parse(localStorage.getItem(LEAD_KEY) || "[]"); } catch(e){ leads = []; }
var hasUnread = false, opened = false;

function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function digits(s){ return String(s||"").replace(/\D/g,""); }

/* ---------- tap-to-call helper (fleet standard, 2026-10-18) ----------
   href is digits-and-plus-only (XSS-safe even from a hostile ?phone= param);
   the visible text reuses the normal phone escaping. */
function callLinkHtml() {
  var href = 'tel:' + String(PHONE).replace(/[^+\d]/g, '');
  return '<a class="call-link" href="' + esc(href) + '">&#128222; Call ' + esc(PHONE) + '</a>';
}

/* word-start keyword match (proven standard, 2026-10-03): "loCATed" must not
   trip a "cat" keyword, "recall" must not trip "call", "anywhere" must not trip
   "where". Prefix keywords like 'schedul'/'estim' still match
   'schedule'/'estimate'; phrases keep substring match. */
function escRe(s){ return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function has(t){
  var words = Array.prototype.slice.call(arguments, 1);
  return words.some(function(w){ return new RegExp("(^|[^a-z])" + escRe(w)).test(t); });
}

/* ---------- lead persistence ---------- */
function saveLead(l){
  l.biz = BIZ; l.at = new Date().toISOString();
  leads.push(l);
  try { localStorage.setItem(LEAD_KEY, JSON.stringify(leads)); } catch(e){}
  renderInbox(); /* keep the prospect-visible inbox panel live */
}

/* ---------- captured-leads inbox preview (prospect-visible panel) ----------
   The after-hours card promises "Saved to your dashboard" — this panel makes
   that claim visible on the page. Reads localStorage only, everything escaped. */
var inboxEls = null;
function inboxDom(){
  if(!inboxEls){
    var p = document.getElementById("inbox-panel"),
        l = document.getElementById("inbox-list"),
        t = document.getElementById("inbox-toggle"),
        c = document.getElementById("inbox-count");
    if(!p || !l || !t) return null;
    inboxEls = { panel:p, list:l, toggle:t, count:c };
  }
  return inboxEls;
}
function fmtLeadTime(iso){
  try {
    var d = new Date(iso);
    if(isNaN(d.getTime())) return iso || "";
    return d.toLocaleString(undefined, { dateStyle:"medium", timeStyle:"short" });
  } catch(e){ return iso || ""; }
}
function renderInbox(){
  var dom = inboxDom();
  if(!dom) return;
  if(dom.count) dom.count.textContent = String(leads.length);
  if(!leads.length){
    dom.list.innerHTML = '<div class="inbox-empty"><b>No leads yet</b> &mdash; try the &#127769; 11:42 PM after-hours flow in the chat &mdash; the captured lead will appear right here.</div>';
    return;
  }
  dom.list.innerHTML = leads.slice().reverse().map(function(l){
    var when = l.at
      ? '<time datetime="'+esc(l.at)+'">'+esc(fmtLeadTime(l.at))+'</time>'
      : '&mdash;';
    var detail = (l.details && l.details !== "—" && l.details !== "-")
      ? '<div class="lead-detail">&ldquo;'+esc(l.details)+'&rdquo;</div>'
      : "";
    return '<div class="lead-row">' +
      '<span class="lead-name">'+esc(l.name || "—")+'</span>' +
      '<span class="lead-tag">'+esc(l.topic || "Lead")+'</span>' +
      '<span class="lead-phone">'+esc(l.phone || "—")+'</span>' +
      '<span class="lead-src">'+esc(l.source || "")+'</span>' +
      '<div class="lead-when">Captured '+when+'</div>' +
      detail +
      '</div>';
  }).join("");
}

/* ---------- rendering ---------- */
function scrollDown(){ msgs.scrollTop = msgs.scrollHeight; }
function botRow(inner, cls){
  var row = document.createElement("div"); row.className = "mrow bot";
  row.innerHTML = '<div class="mavatar">'+esc(HOST[0])+'</div><div class="bubble '+(cls||"")+'">'+inner+'</div>';
  msgs.appendChild(row); scrollDown(); return row;
}
function userRow(text){
  var row = document.createElement("div"); row.className = "mrow user";
  row.innerHTML = '<div class="bubble">'+esc(text)+'</div>';
  msgs.appendChild(row); scrollDown();
}
function typingRow(){
  var row = document.createElement("div"); row.className = "mrow bot";
  row.innerHTML = '<div class="mavatar">'+esc(HOST[0])+'</div><div class="bubble typing"><i></i><i></i><i></i></div>';
  msgs.appendChild(row); scrollDown(); return row;
}
function say(html, cb, cls){
  var t = FAST ? 0 : 320 + Math.random()*380;
  var tr = typingRow();
  setTimeout(function(){ tr.remove(); botRow(html, cls); if(cb) cb(); }, t);
}
function sayMany(parts, done, cls){
  var i = 0;
  (function next(){ if(i >= parts.length){ if(done) done(); return; } say(parts[i++], next, cls); })();
}
function setChips(list){
  chipsEl.innerHTML = "";
  (list||[]).forEach(function(c){
    var b = document.createElement("button");
    b.className = "chip"; b.textContent = c.label;
    b.onclick = function(){ userSays(c.value || c.label, c.silent); };
    chipsEl.appendChild(b);
  });
}
function setStars(cb){
  chipsEl.innerHTML = "";
  var wrap = document.createElement("div"); wrap.className = "stars-row";
  for(var i=1;i<=5;i++){
    (function(n){
      var s = document.createElement("button"); s.className = "star-btn"; s.textContent = "⭐";
      s.onmouseenter = function(){ paint(n); };
      s.onclick = function(){ setChips([]); userRow(n + " stars"); cb(n); };
      wrap.appendChild(s);
    })(i);
  }
  function paint(n){ Array.prototype.forEach.call(wrap.children, function(s,idx){ s.classList.toggle("lit", idx < n); }); }
  chipsEl.appendChild(wrap);
}
function noticeRow(html){ var row = document.createElement("div"); row.className = "mrow bot"; row.innerHTML = '<div class="mavatar">'+esc(HOST[0])+'</div><div class="notice">'+html+'</div>'; msgs.appendChild(row); scrollDown(); }
function dashcard(rows){
  var html = '<div class="dashcard"><div class="dl-head">📋 Saved to your dashboard</div>';
  rows.forEach(function(r){ html += '<div class="dl-row"><span>'+esc(r[0])+':</span> <b>'+esc(r[1])+'</b></div>'; });
  html += '</div>';
  var row = document.createElement("div"); row.className = "mrow bot";
  row.innerHTML = '<div class="mavatar">'+esc(HOST[0])+'</div>'+html;
  msgs.appendChild(row); scrollDown();
}
function markUnread(){ if(opened) return; hasUnread = true; unreadEl.classList.remove("hidden"); }

/* ---------- panel open/close ---------- */
function openPanel(){ panel.classList.add("open"); bubble.classList.add("hidden"); opened = true; hasUnread = false; unreadEl.classList.add("hidden"); setTimeout(function(){ inputEl.focus(); }, 300); }
function closePanel(){ panel.classList.remove("open"); bubble.classList.remove("hidden"); }
bubble.addEventListener("click", openPanel);
closeBtn.addEventListener("click", closePanel);

/* ---------- content builders ---------- */
function hoursHtml(){
  return "Our hours at <b>"+esc(BIZ)+"</b>:<br>Mon–Fri · <b>7 AM – 7 PM</b><br>Saturday · <b>8 AM – 5 PM</b><br>Sunday · emergency line only<br><br>And honestly? The chat never closes — I'm here 24/7. 🚨";
}
function servicesHtml(){
  return "Here's what we do, with honest pricing:<br><br>❄️ <b>AC Repair</b> — $89 diagnostic (waived with repair)<br>🏠 <b>System Replacement</b> — from $4,900, free in-home quote<br>🔧 <b>Seasonal Tune-Up</b> — $129, 42-point inspection<br>🛡️ <b>Comfort Club</b> — $18/mo, priority dispatch<br>🌬️ <b>Duct Cleaning</b> — from $249<br>💨 <b>Indoor Air Quality</b> — free assessment<br>♨️ <b>Heat Pump Install</b> — from $5,400<br>🌡️ <b>Smart Thermostat</b> — from $199<br><br>Which one caught your eye?";
}
function repairHtml(){
  return "Warm air, dead compressor, weird noises, frozen coils — we've seen it all. 👍<br><br>Our diagnostic is <b>$89</b>, and it's <b>waived entirely</b> if you go ahead with the repair. Most fixes are done same-day.<br><br>Want me to book a tech visit?";
}
function installHtml(){
  return "Full system replacement <b>from $4,900</b>, installed — and we size it with a real load calculation, not a rule-of-thumb guess.<br><br>Every install includes a <b>10-year parts warranty</b> and a free in-home quote in writing — no pressure, no games.<br><br>Want the 20-second ballpark estimate, or book the free quote visit?";
}
function tuneupHtml(){
  return "Our <b>$129</b> seasonal tune-up is a 42-point inspection — refrigerant, coils, capacitors, airflow, the works. It's how we catch the $18 failure before it becomes a $400 emergency in August. 🛠️<br><br>Or join <b>Comfort Club at $18/mo</b>: two tune-ups a year, priority dispatch, 15% off repairs.<br><br>Shall I book a tune-up slot?";
}
function ductHtml(){
  return "Duct cleaning <b>from $249</b> — dust, dander and desert out of your air stream, camera-verified so you actually see the before and after. 🌬️<br><br>Want me to schedule it?";
}
function airHtml(){
  return "Our indoor air quality assessment is <b>free</b> — filtration, humidity and fresh-air check, especially good for allergy-prone homes. 💨<br><br>Want to add it to a tech visit?";
}
function pricesHtml(){
  return "Quick price guide, all in writing before any work:<br><br>❄️ AC Repair — <b>$89</b> diagnostic, waived with repair<br>🏠 Full Replacement — <b>from $4,900</b><br>🔧 Tune-Up — <b>$129</b> · Comfort Club <b>$18/mo</b><br>🌬️ Duct Cleaning — <b>from $249</b><br>🌡️ Smart Thermostat — <b>from $199</b><br><br>For an exact number on a new system, my ballpark estimator takes 20 seconds — say <b>quote</b>. 🙂";
}

/* ============================================================
   FLOW 1 — service booking
   ============================================================ */
var REASONS = ["AC repair","New system install","Tune-up","Duct cleaning","Air quality","Free quote"];
var DAYS = ["Tomorrow","Thursday","Friday","Saturday"];
var TIMES = ["8:00 AM","10:30 AM","1:00 PM","3:30 PM"];
function startBooking(prefill){
  step = { flow:"booking", i:0, data:{} };
  if(prefill){ step.data.reason = prefill; step.i = 1; askName(); return; }
  say("Of course — let's get a tech to you. 👍", function(){
    say("What's the visit for?", function(){
      setChips(REASONS.map(function(r){ return {label:r, value:r}; }));
    });
  });
}
function askName(){
  step.i = 1;
  say("Great — and what's your name?", function(){ setChips([]); });
}
function askPhone(){
  step.i = 2;
  say("Nice to meet you, <b>"+esc(step.data.name)+"</b>! Want text updates when the tech is on the way? Drop your number — or skip it.", function(){
    setChips([{label:"Skip", value:"__skip"}]);
  });
}
function askDay(){
  step.i = 3;
  say("Perfect. Which day works?", function(){
    setChips(DAYS.map(function(d){ return {label:d, value:d}; }));
  });
}
function askTime(){
  step.i = 4;
  say("And a time window for <b>"+esc(step.data.day)+"</b>?", function(){
    setChips(TIMES.map(function(t){ return {label:t, value:t}; }));
  });
}
function confirmBooking(){
  var ref = refPrefix + "-" + Math.floor(1000 + Math.random()*9000);
  step.data.ref = ref;
  sayMany([
    "✅ <b>You're booked!</b>",
    "🧊 <b>"+esc(step.data.reason)+"</b><br>📅 "+esc(step.data.day)+" at "+esc(step.data.time)+"<br>👤 "+esc(step.data.name)+"<br>🔖 Ref: <span class='ref'>"+ref+"</span>"
  ], function(){
    var extra = step.data.phone ? "We'll text <b>"+esc(step.data.phone)+"</b> when the tech is on the way. " : "";
    say(extra + "Please clear a path to the unit if you can — see you soon! 😊<br><br>Prefer to talk it through? " + callLinkHtml(), function(){
      setChips([{label:"Book another", value:"book another"}]);
      step = { flow:null, i:0, data:{} };
    });
  });
}
function bookingStep(text){
  var d = step.data;
  if(step.i === 0){
    var t = text.toLowerCase(), reason = null;
    if(has(t, "repair", "fix", "broken", "not cool", "warm air", "warm", "not working", "leak", "noise", "frozen")) reason = "AC repair";
    else if(has(t, "install", "replac", "new system", "heat pump")) reason = "New system install";
    else if(has(t, "tune up", "tune-up", "tuneup", "mainten", "check up", "check-up", "checkup", "club")) reason = "Tune-up";
    else if(has(t, "duct")) reason = "Duct cleaning";
    else if(has(t, "air quality", "filter", "allerg", "humid")) reason = "Air quality";
    else if(has(t, "quote", "estim")){ startQuote(); return; }
    if(!reason){ say("I can book: <b>"+REASONS.join("</b>, <b>")+"</b> — which one is it?", function(){ setChips(REASONS.map(function(r){return {label:r,value:r};})); }); return; }
    d.reason = reason; askName(); return;
  }
  if(step.i === 1){
    var nm = text.trim();
    if(!nm || nm.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = nm; askPhone(); return;
  }
  if(step.i === 2){
    if(text !== "__skip"){
      var dg = digits(text);
      if(dg.length < 7){ say("Hmm, that doesn't look like a real number — could you double-check it? Or tap Skip below."); return; }
      d.phone = text.trim();
    }
    askDay(); return;
  }
  if(step.i === 3){ d.day = text; askTime(); return; }
  if(step.i === 4){ d.time = text; confirmBooking(); return; }
}

/* ============================================================
   FLOW 2 — emergency / after-hours lead capture (with urgency flag)
   ============================================================ */
function startAfterHours(){
  step = { flow:"afterhours", i:0, data:{ urgency:"Priority" } };
  noticeRow("🚨 <b>It's 11:42 PM</b> — still 96°F outside, and your AC just quit.<br>I'm <b>"+esc(HOST)+"</b>, "+esc(BIZ)+"'s comfort coordinator, and I'm still here. This is exactly what our 24/7 line is for.");
  setTimeout(function(){
    say("First — is this a <b>no-cooling emergency</b>?", function(){
      setChips([
        {label:"No cooling at all", value:"No cooling at all"},
        {label:"Blowing warm air", value:"Blowing warm air"},
        {label:"Strange noises", value:"Strange noises"},
        {label:"Water leak", value:"Water leak"}
      ]);
    });
  }, FAST ? 0 : 600);
}
function afterHoursStep(text){
  var d = step.data;
  if(step.i === 0){
    d.issue = text;
    d.urgency = (/no cooling/i.test(text)) ? "HIGH — no cooling" : "Priority";
    step.i = 1;
    say(d.urgency.indexOf("HIGH") === 0
        ? "Okay — flagged as a <b>HIGH-urgency no-cooling</b> call. Our on-call tech gets paged immediately. Who am I sending them to?"
        : "Got it — <b>"+esc(text)+"</b>. Flagged for priority dispatch. Who am I sending the tech to?",
      function(){ setChips([]); });
    return;
  }
  if(step.i === 1){
    var nm = text.trim();
    if(!nm || nm.length > 40 || /\d/.test(nm)){ say("Just the name for the dispatch — letters are fine 🙂"); return; }
    d.name = nm; step.i = 2;
    say("Thanks, <b>"+esc(nm)+"</b>. What's the best number to reach you on right now?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    var dg = digits(text);
    if(dg.length < 7){ say("That doesn't look like a real number — and I really need to reach you tonight. Could you check it?"); return; }
    d.phone = text.trim(); step.i = 3;
    saveLead({ name:d.name, phone:d.phone, issue:d.issue, urgency:d.urgency, captured:"11:42 PM (after hours)", kind:"emergency",
      topic:d.issue, details:"After-hours emergency — " + d.urgency, source:"after-hours 11:42 PM" });
    sayMany([
      "✅ <b>You're on the board.</b> Our on-call tech is paged and will call <b>"+esc(d.phone)+"</b> within minutes — not in the morning, <i>now</i>. 🧊",
    ], function(){
      dashcard([["New lead", d.name],["Phone", d.phone],["Issue", d.issue],["Urgency", d.urgency],["Captured", "11:42 PM (after hours)"]]);
      setTimeout(function(){
        say("See that card? That's what the owner wakes up to — <i>every midnight breakdown becomes a morning dispatch, not a customer lost to the company with the 24/7 line.</i> 💪", function(){
          setChips([{label:"Back to chat", value:"hi"}]);
          step = { flow:null, i:0, data:{} };
        });
      }, FAST ? 0 : 700);
    });
    return;
  }
}

/* ============================================================
   FLOW 3 — free quote estimator
   ============================================================ */
var QUOTE_RANGES = {
  "Under 1,500 sq ft":  ["$4,900","$6,500"],
  "1,500–2,500 sq ft":  ["$5,900","$7,900"],
  "2,500–3,500 sq ft":  ["$6,900","$9,200"],
  "Over 3,500 sq ft":   ["$8,400","$11,500"]
};
function startQuote(){
  step = { flow:"quote", i:0, data:{} };
  say("Love it — let's ballpark it in 20 seconds. 🏠<br>Roughly how big is your home?", function(){
    setChips(Object.keys(QUOTE_RANGES).map(function(k){ return {label:k, value:k}; }));
  });
}
function quoteStep(text){
  var d = step.data;
  if(step.i === 0){
    d.size = text; step.i = 1;
    say("And how old is your current system?", function(){
      setChips(["Under 8 years","8–12 years","12–15 years","15+ or not sure"].map(function(a){ return {label:a, value:a}; }));
    });
    return;
  }
  if(step.i === 1){
    d.age = text; step.i = 2;
    say("Last one — what are you thinking?", function(){
      setChips(["Full replacement","New install","Just exploring"].map(function(a){ return {label:a, value:a}; }));
    });
    return;
  }
  if(step.i === 2){
    d.intent = text;
    var r = QUOTE_RANGES[d.size] || QUOTE_RANGES["1,500–2,500 sq ft"];
    var line = (d.intent === "Just exploring")
      ? "For a <b>"+esc(d.size)+"</b> home, a full replacement typically lands <b>"+r[0]+" – "+r[1]+"</b> installed."
      : "Ballpark for <b>"+esc(d.intent.toLowerCase())+"</b> on a <b>"+esc(d.size)+"</b> home: <b>"+r[0]+" – "+r[1]+"</b> installed, 10-year warranty included.";
    var note = (/15\+|12–15/.test(d.age))
      ? "At "+esc(d.age)+", you're right in the replacement window — repairs start costing more than they're worth around here."
      : "Your current system may still have life in it — a $129 tune-up could buy you time.";
    sayMany([line, note + "<br><br>And remember: a <b>free in-home visit</b> nails it to the dollar — 20 minutes, in writing, zero pressure. 📝"], function(){
      setChips([{label:"Book free quote", value:"book"},{label:"Talk to "+HOST, value:"hi"}]);
      step = { flow:null, i:0, data:{} };
    });
    return;
  }
}

/* ============================================================
   FLOW 4 — review request
   ============================================================ */
function startReview(){
  step = { flow:"review", i:0, data:{} };
  say("We'd love your feedback! How many stars for "+esc(BIZ)+"?", function(){ setStars(function(n){ reviewStep(n); }); });
}
function reviewStep(n){
  if(step.i === 0){
    step.i = 1;
    step.data.rating = n;
    if(n === 5){
      say("That's wonderful — thank you! 🙏 Would you mind sharing it on Google? It helps neighbors find us.", function(){
        var row = document.createElement("div"); row.className = "mrow bot";
        row.innerHTML = '<div class="mavatar">'+esc(HOST[0])+'</div><div class="bubble"><a class="gbtn" href="#" onclick="return false">⭐ Leave a Google review</a></div>';
        msgs.appendChild(row); scrollDown();
        setTimeout(function(){ say("Either way — thank you for choosing "+esc(BIZ)+". Stay cool out there! ❄️", function(){ step = {flow:null,i:0,data:{}}; setChips([]); }); }, FAST?0:800);
      });
      return;
    }
    say("Thank you for being honest — "+n+" stars tells us something needs fixing. What could we have done better?", function(){ setChips([]); });
    return;
  }
  if(step.i === 1){
    saveLead({ name:"(review feedback)", phone:"—", topic:"Private feedback", details:text0(), source:"review routing",
      kind:"review-feedback", rating:step.data.rating, feedback:text0(), note:"private, not posted" });
    say("Noted — and I'm sorry we missed the mark. 🙏 Our service manager will <b>personally follow up</b> within one business day to make this right.<br><br>Thank you for giving us the chance to fix it.", function(){
      step = { flow:null, i:0, data:{} }; setChips([]);
    });
    return;
  }
}
function text0(){ return lastUserText; }
var lastUserText = "";

/* ============================================================
   FLOW 5 — 60-sec comfort quiz (lead-capture pilot, fleet port 2026-10-23)
   HONESTY (hard rule): Aria promises a personalized comfort plan plus an
   exact written quote AT THE VISIT — NEVER invented firm prices, outcomes,
   guarantees, or availability.
   Router audit 2026-10-23: NO hvac router keyword starts with 'qui', and no
   existing keyword is a prefix of the chip value 'quiz', so the quiz chip can
   never be hijacked (the real-estate 'buy'/'buyer' word-start prefix bug class
   is N/A on this router). */
var QUIZ_CONCERNS = ["No cooling","No heating","Rising bills","Weird noises","Tune-up"];
var QUIZ_TIMELINES = ["Right now — emergency","This week","This month","Just planning"];

function quizCanon(t, options){
  var tl = t.toLowerCase();
  for(var i = 0; i < options.length; i++){ if(tl === options[i].toLowerCase()) return options[i]; }
  return t.trim().slice(0, 60); /* free text accepted, length-capped */
}
function startQuiz(){
  step = { flow:"quiz", i:0, data:{} };
  say("The <b>60-second comfort quiz!</b> 🧲<br><br>Three quick questions and I'll build your <b>comfort profile</b> — then I'll put together a <b>personalized comfort plan</b>. No spam, no guesswork.<br><br><b>What's your top comfort concern?</b>", function(){
    setChips(QUIZ_CONCERNS.map(function(c){ return {label:c, value:c}; }));
  });
}
function quizStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.concern = quizCanon(t, QUIZ_CONCERNS); step.i = 1;
    say("Got it — <b>"+esc(d.concern)+"</b>. 🧲<br><br><b>When</b> do you want it sorted?", function(){
      setChips(QUIZ_TIMELINES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.timeline = quizCanon(t, QUIZ_TIMELINES); step.i = 2;
    say("Noted — <b>"+esc(d.timeline)+"</b> it is. 🧲<br><br><b>What's your name</b> for the comfort profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your comfort plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishQuiz(); return;
  }
}
function finishQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Comfort quiz — qualified lead",
    details: "Concern " + q.concern + " · Timeline " + q.timeline,
    source: "comfort quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🧲<br><br>Here's your comfort profile:", function(){
    dashcard([["Concern", q.concern],["Timeline", q.timeline]]);
    say("I'll put together your <b>personalized comfort plan</b> and send it to your number. At your visit our tech gives you an <b>exact written quote</b> before any work starts — <b>no surprise bills</b>, ever.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}

/* ============================================================
   FLOW 6 — 60-sec consult-prep quiz (fleet second-quiz port, 2026-10-29)
   HONESTY (hard rule): Aria promises a personalized comfort plan built
   around the visitor's priority, plus what to have ready for the visit —
   NEVER invented prices, outcomes, guarantees, or availability.
   Router audit 2026-10-29: the 'prep quiz' trigger MUST sit BEFORE the
   comfort-quiz trigger — 'prep quiz' contains 'quiz', and the comfort
   quiz's word-start 'quiz' match would otherwise hijack it into the
   comfort quiz (the real-estate 'buy'/'buyer' word-start prefix bug class,
   2026-10-20). Bare 'prep' alone triggers nothing. */
var PREP_PRIORS = ["First time here", "Had service before", "On a maintenance plan"];
var PREP_PRIORITIES = ["Lower energy bills", "Even temperatures", "Fewer breakdowns", "Cleaner air"];

function startPrepQuiz(){
  step = { flow:"prep", i:0, data:{} };
  say("The <b>60-second consult-prep quiz!</b> 📋<br><br>Two quick questions and I'll build your <b>consult-prep profile</b> — then I'll put together a <b>personalized comfort plan</b> built around what matters most to you, plus what to have ready for your visit. No spam, no guesswork.<br><br><b>First: what's your HVAC service history?</b>", function(){
    setChips(PREP_PRIORS.map(function(c){ return {label:c, value:c}; }));
  });
}
function prepStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.prior = quizCanon(t, PREP_PRIORS); step.i = 1;
    say("Got it — <b>"+esc(d.prior)+"</b>. 📋<br><br><b>What matters most</b> for your visit?", function(){
      setChips(PREP_PRIORITIES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.priority = quizCanon(t, PREP_PRIORITIES); step.i = 2;
    say("Noted — <b>"+esc(d.priority)+"</b> it is. 📋<br><br><b>What's your name</b> for the consult-prep profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your comfort plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishPrepQuiz(); return;
  }
}
function finishPrepQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Consult-prep quiz — qualified lead",
    details: "Prior " + q.prior + " · Priority " + q.priority,
    source: "consult-prep quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 📋<br><br>Here's your consult-prep profile:", function(){
    dashcard([["Prior", q.prior],["Priority", q.priority]]);
    say("I'll put together a <b>personalized comfort plan</b> built around your priority and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}

/* ============================================================
   FLOW 7 — 60-sec winter-ready quiz (fleet third-quiz port, 2026-11-03)
   HONESTY (hard rule): Aria promises a personalized winter-ready plan built
   around the visitor's worry, plus what to have ready for the visit, and the
   tech confirms the actual tune-up slot on the call — NEVER invented prices,
   availability, slots held, outcomes, or guarantees.
   Router audit 2026-11-03: the 'winter quiz' trigger MUST sit BEFORE both the
   prep-quiz trigger and the comfort-quiz trigger — the chip value 'winter
   quiz' contains 'quiz', so the comfort quiz's word-start 'quiz' match would
   otherwise hijack it into the comfort quiz (the real-estate 'buy'/'buyer'
   word-start prefix bug class, 2026-10-20). Audit: 'winter' is not any
   existing router keyword and no existing keyword is a prefix of 'winter
   quiz'; bare 'winter' alone triggers nothing; bare 'quiz' still starts the
   comfort quiz; 'prep quiz' still starts the prep quiz. */
var WINTER_HEATINGS = ["Furnace", "Heat pump", "Boiler / radiators", "Not sure"];
var WINTER_WORRIES = ["Cold rooms", "High heating bills", "Breakdown risk", "Just a check-up"];

function startWinterQuiz(){
  step = { flow:"winter", i:0, data:{} };
  say("The <b>60-second winter-ready quiz!</b> 🔥<br><br>Two quick questions and I'll build your <b>winter-ready profile</b> — then I'll put together a <b>personalized winter-ready plan</b> built around your biggest winter worry, plus what to have ready for your visit. No spam, no guesswork.<br><br><b>First: what heats your home?</b>", function(){
    setChips(WINTER_HEATINGS.map(function(c){ return {label:c, value:c}; }));
  });
}
function winterStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.heating = quizCanon(t, WINTER_HEATINGS); step.i = 1;
    say("Got it — <b>"+esc(d.heating)+"</b>. 🔥<br><br><b>What's your biggest winter worry?</b>", function(){
      setChips(WINTER_WORRIES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.worry = quizCanon(t, WINTER_WORRIES); step.i = 2;
    say("Noted — <b>"+esc(d.worry)+"</b> it is. 🔥<br><br><b>What's your name</b> for the winter-ready profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your winter-ready plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishWinterQuiz(); return;
  }
}
function finishWinterQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Winter-ready quiz — qualified lead",
    details: "Heating " + q.heating + " · Worry " + q.worry,
    source: "winter quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🔥<br><br>Here's your winter-ready profile:", function(){
    dashcard([["Heating", q.heating],["Worry", q.worry]]);
    say("I'll put together a <b>personalized winter-ready plan</b> built around your worry and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual tune-up slot with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}

/* ============================================================
   FLOW 8 — 60-sec energy-savings quiz (fleet fourth-quiz port, 2026-11-08)
   HONESTY (hard rule): Aria promises a personalized energy-savings plan built
   around the visitor's bills and system age, plus what to have ready for the
   visit, and the tech confirms the actual savings estimate on the call —
   NEVER invented savings amounts, prices, availability, slots held,
   outcomes, or guarantees.
   Router audit 2026-11-08 (amended 2026-11-13): the 'energy quiz' trigger
   MUST sit BEFORE the winter-quiz trigger (and therefore before prep and
   comfort), AFTER the replacement-quiz trigger — the chip value 'energy
   quiz' contains 'quiz', so the comfort quiz's word-start 'quiz' match
   would otherwise hijack it into the comfort quiz (the real-estate
   'buy'/'buyer' word-start prefix bug class, 2026-10-20).
   Audit: 'energy' is not any existing router keyword and no existing keyword
   is a prefix of 'energy quiz' ('emergency'/'estim' do not match); bare
   'energy' alone triggers nothing; bare 'quiz' still starts the comfort
   quiz; 'winter quiz'/'prep quiz' still start their quizzes. */
var ENERGY_BILLS = ["Under $150/mo", "$150–$250/mo", "$250–$400/mo", "Over $400/mo"];
var ENERGY_AGES = ["Under 5 years", "5–10 years", "10–15 years", "15+ years"];

function startEnergyQuiz(){
  step = { flow:"energy", i:0, data:{} };
  say("The <b>60-second energy-savings quiz!</b> ⚡<br><br>Two quick questions and I'll build your <b>energy-savings profile</b> — then I'll put together a <b>personalized energy-savings plan</b> built around your bills and your system's age, plus what to have ready for your visit. No spam, no guesswork.<br><br><b>First: what do your energy bills run each month?</b>", function(){
    setChips(ENERGY_BILLS.map(function(c){ return {label:c, value:c}; }));
  });
}
function energyStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.bills = quizCanon(t, ENERGY_BILLS); step.i = 1;
    say("Got it — <b>"+esc(d.bills)+"</b>. ⚡<br><br><b>How old is your system?</b>", function(){
      setChips(ENERGY_AGES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.age = quizCanon(t, ENERGY_AGES); step.i = 2;
    say("Noted — <b>"+esc(d.age)+"</b> it is. ⚡<br><br><b>What's your name</b> for the energy-savings profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your energy-savings plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishEnergyQuiz(); return;
  }
}
function finishEnergyQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Energy-savings quiz — qualified lead",
    details: "Bills " + q.bills + " · Age " + q.age,
    source: "energy quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> ⚡<br><br>Here's your energy-savings profile:", function(){
    dashcard([["Bills", q.bills],["Age", q.age]]);
    say("I'll put together a <b>personalized energy-savings plan</b> built around your bills and your system's age and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual savings estimate with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}

/* ============================================================
   FLOW 9 — 60-sec replacement quiz (fleet fifth-quiz port, 2026-11-13)
   HONESTY (hard rule): Aria promises a personalized replacement plan built
   around the visitor's system + age, and the tech confirms the actual
   replacement quote on the call — NEVER invented prices, outcomes,
   availability, slots held, or guarantees.
   Router audit 2026-11-13: the 'replacement quiz' trigger MUST sit FIRST,
   before the energy-quiz trigger (and therefore before winter, prep and
   comfort) — the chip value 'replacement quiz' contains 'quiz', so the
   comfort quiz's word-start 'quiz' match would otherwise hijack it into the
   comfort quiz (the real-estate 'buy'/'buyer' bug class, 2026-10-20).
   Audit: 'replacement' is not any existing router keyword above the quiz
   triggers (emergency/location/book/quote/review keywords do not match
   'replacement quiz' / 'replace quiz'); the install branch `has(t,
   "replac", "new system", "install", "heat pump")` sits BELOW the quiz
   triggers, so bare 'replacement' / 'replace' / 'new system' still reach
   installHtml(); bare 'replacement' alone triggers nothing in the quiz
   triggers; bare 'quiz' still starts the comfort quiz; 'energy quiz' /
   'winter quiz' / 'prep quiz' still start theirs. */
var REPLACEMENT_SYSTEMS = ["Repairs every year", "Runs fine, just old", "Struggles in summer heat", "Not sure — never checked"];
var REPLACEMENT_AGES = ["Under 8 years", "8–12 years", "12–15 years", "15+ years"];

function startReplacementQuiz(){
  step = { flow:"replacement", i:0, data:{} };
  say("The <b>60-second replacement quiz!</b> 🏠<br><br>Two quick questions and I'll build your <b>replacement profile</b> — then I'll put together a <b>personalized replacement plan</b> built around your system and its age. No spam, no guesswork.<br><br><b>First: how's your current system holding up?</b>", function(){
    setChips(REPLACEMENT_SYSTEMS.map(function(c){ return {label:c, value:c}; }));
  });
}
function replacementStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.system = quizCanon(t, REPLACEMENT_SYSTEMS); step.i = 1;
    say("Got it — <b>"+esc(d.system)+"</b>. 🏠<br><br><b>How old is your system?</b>", function(){
      setChips(REPLACEMENT_AGES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.age = quizCanon(t, REPLACEMENT_AGES); step.i = 2;
    say("Noted — <b>"+esc(d.age)+"</b> it is. 🏠<br><br><b>What's your name</b> for the replacement profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your replacement plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishReplacementQuiz(); return;
  }
}
function finishReplacementQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Replacement quiz — qualified lead",
    details: "System " + q.system + " · Age " + q.age,
    source: "replacement quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🏠<br><br>Here's your replacement profile:", function(){
    dashcard([["System", q.system],["Age", q.age]]);
    say("I'll put together a <b>personalized replacement plan</b> built around your system and its age and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual replacement quote with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}


/* ============================================================
   FLOW 10 — 60-sec maintenance quiz (fleet sixth-quiz port, 2026-11-18)
   HONESTY (hard rule): Aria promises a personalized maintenance plan built
   around the visitor's system + last tune-up, and the tech confirms the
   actual tune-up details on the call — NEVER invented prices, outcomes,
   availability, slots held, or guarantees.
   Router audit 2026-11-18: the 'maintenance quiz' trigger MUST sit FIRST,
   before the replacement-quiz trigger (and therefore before energy, winter,
   prep and comfort) — the chip value 'maintenance quiz' contains 'quiz', so
   the comfort quiz's word-start 'quiz' match would otherwise hijack it into
   the comfort quiz (the real-estate 'buy'/'buyer' bug class, 2026-10-20).
   Audit: 'maintenance quiz' contains 'quiz' so the comfort quiz's word-start
   'quiz' match would otherwise hijack it; no earlier branch
   (emergency/location/book/quote/review) matches it; the tune-up branch
   keyword 'mainten' sits BELOW the quiz triggers, so bare 'maintenance' /
   'tune-up' / 'tune up' / 'comfort club' still reach tuneupHtml(), never the
   quiz; bare 'quiz' still starts the comfort quiz; 'replacement quiz' /
   'energy quiz' / 'winter quiz' / 'prep quiz' still start theirs. */
var MAINTENANCE_SYSTEMS = ["Central AC", "Furnace", "Heat pump", "Whole system"];
var MAINTENANCE_LAST = ["Never had one", "Over a year ago", "Within the last year", "Just had one"];

function startMaintenanceQuiz(){
  step = { flow:"maintenance", i:0, data:{} };
  say("The <b>60-second maintenance quiz!</b> 🔧<br><br>Two quick questions and I'll build your <b>maintenance profile</b> — then I'll put together a <b>personalized maintenance plan</b> built around your system and your last tune-up. No spam, no guesswork.<br><br><b>First: what system do you have?</b>", function(){
    setChips(MAINTENANCE_SYSTEMS.map(function(c){ return {label:c, value:c}; }));
  });
}
function maintenanceStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.system = quizCanon(t, MAINTENANCE_SYSTEMS); step.i = 1;
    say("Got it — <b>"+esc(d.system)+"</b>. 🔧<br><br><b>When was your last tune-up?</b>", function(){
      setChips(MAINTENANCE_LAST.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.last = quizCanon(t, MAINTENANCE_LAST); step.i = 2;
    say("Noted — <b>"+esc(d.last)+"</b> it is. 🔧<br><br><b>What's your name</b> for the maintenance profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your maintenance plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishMaintenanceQuiz(); return;
  }
}
function finishMaintenanceQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Maintenance quiz — qualified lead",
    details: "System " + q.system + " · Last tune-up " + q.last,
    source: "maintenance quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🔧<br><br>Here's your maintenance profile:", function(){
    dashcard([["System", q.system],["Last tune-up", q.last]]);
    say("I'll put together a <b>personalized maintenance plan</b> built around your system and your last tune-up and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual tune-up details with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}


/* ============================================================
   FLOW 11 — 60-sec duct & airflow quiz (fleet seventh-quiz port, 2026-12-01)
   HONESTY (hard rule): Aria promises a personalized duct & airflow plan built
   around the visitor's airflow issue + last cleaning, and the tech confirms the
   actual duct details on the call — NEVER invented prices, availability, slots
   held, outcomes, or guarantees.
   Router audit 2026-12-01: the 'duct quiz' trigger MUST sit FIRST, before the
   maintenance-quiz trigger (and therefore before replacement, energy, winter,
   prep and comfort) — the chip value 'duct quiz' contains 'quiz', so the
   comfort quiz's word-start 'quiz' match would otherwise hijack it into the
   comfort quiz (the real-estate 'buy'/'buyer' bug class, 2026-10-20).
   Audit: no earlier branch (emergency/location/book/quote/review) matches
   'duct quiz' / 'airflow quiz'; the duct info branch keyword 'duct' sits BELOW
   the quiz triggers, so bare 'duct' / 'duct cleaning' still reach ductHtml(),
   never the quiz; bare 'airflow' alone triggers nothing; bare 'quiz' still
   starts the comfort quiz; 'maintenance quiz' / 'replacement quiz' /
   'energy quiz' / 'winter quiz' / 'prep quiz' still start theirs. */
var DUCT_AIRFLOWS = ["Some rooms too hot/cold", "Weak airflow", "Dusty vents", "High energy bills"];
var DUCT_LASTS = ["Never had one", "Over 2 years ago", "Within the last year", "Just had one"];

function startDuctQuiz(){
  step = { flow:"duct", i:0, data:{} };
  say("The <b>60-second duct & airflow quiz!</b> 🌬️<br><br>Two quick questions and I'll build your <b>duct & airflow profile</b> — then I'll put together a <b>personalized duct & airflow plan</b> built around your airflow issue and your last cleaning. No spam, no guesswork.<br><br><b>First: what's your airflow issue?</b>", function(){
    setChips(DUCT_AIRFLOWS.map(function(c){ return {label:c, value:c}; }));
  });
}
function ductStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.airflow = quizCanon(t, DUCT_AIRFLOWS); step.i = 1;
    say("Got it — <b>"+esc(d.airflow)+"</b>. 🌬️<br><br><b>When was your last duct cleaning or inspection?</b>", function(){
      setChips(DUCT_LASTS.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.last = quizCanon(t, DUCT_LASTS); step.i = 2;
    say("Noted — <b>"+esc(d.last)+"</b> it is. 🌬️<br><br><b>What's your name</b> for the duct & airflow profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your duct & airflow plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishDuctQuiz(); return;
  }
}
function finishDuctQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Duct quiz — qualified lead",
    details: "Airflow " + q.airflow + " · Last cleaning " + q.last,
    source: "duct quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🌬️<br><br>Here's your duct & airflow profile:", function(){
    dashcard([["Airflow", q.airflow],["Last cleaning", q.last]]);
    say("I'll put together a <b>personalized duct & airflow plan</b> built around your airflow issue and your last cleaning and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual duct details with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}


/* ============================================================
   FLOW 12 — 60-sec thermostat quiz (fleet eighth-quiz port, 2026-12-06)
   HONESTY (hard rule): Aria promises a personalized thermostat plan built
   around the visitor's thermostat + what bugs them most, and the tech
   confirms the actual thermostat details on the call — NEVER invented
   prices, availability, slots held, outcomes, or guarantees.
   Router audit 2026-12-06: the 'thermostat quiz' trigger MUST sit FIRST,
   before the duct-quiz trigger (and therefore before maintenance,
   replacement, energy, winter, prep and comfort) — the chip value
   'thermostat quiz' contains 'quiz', so the comfort quiz's word-start
   'quiz' match would otherwise hijack it into the comfort quiz (the
   real-estate 'buy'/'buyer' bug class, 2026-10-20).
   Audit — candidates considered: 'thermostat quiz' (WINNER, cleanest),
   'air-quality quiz', 'furnace quiz', 'heat-pump quiz', 'filter quiz',
   'humidity quiz', 'zoning quiz', 'emergency quiz', 'tune-up quiz',
   'AC quiz'. 'thermostat' appears in NO router branch (only in the
   services/pricing copy "Smart Thermostat — from $199"), so bare
   'thermostat' / 'smart thermostat' fall through to the graceful fallback,
   never another quiz; it is not a Q1 chip of any existing quiz and not a
   booking reason. 'air-quality quiz' is likewise trigger-clean but blurs
   into the air-quality info branch + booking reason ('air quality',
   'filter', 'allerg', 'humid'); 'furnace quiz' is trigger-clean but blurs
   into the winter quiz's 'Furnace' Q1 chip; 'heat-pump quiz' blurs into the
   install branch + booking reason ('heat pump'); 'filter quiz' /
   'humidity quiz' blur into the air-quality info branch and are narrower;
   'zoning quiz' is trigger-clean but low-intent; 'emergency quiz' is
   REJECTED — 'emergency' is an earlier branch (after-hours) and would
   hijack it; 'tune-up quiz' is REJECTED — already an alias of the
   maintenance-quiz trigger; 'AC quiz' is REJECTED — ambiguous, 'ac died'
   is an emergency-branch keyword. Bare 'quiz' still starts the comfort
   quiz; 'duct quiz' / 'maintenance quiz' / 'replacement quiz' /
   'energy quiz' / 'winter quiz' / 'prep quiz' still start theirs. */
var THERMOSTAT_SETUPS = ["Old manual dial", "Basic programmable", "Smart thermostat already", "Not sure what I have"];
var THERMOSTAT_PAINS = ["Can't control it remotely", "Rooms never match the setting", "Schedule is a hassle", "Bills still too high"];

function startThermostatQuiz(){
  step = { flow:"thermostat", i:0, data:{} };
  say("The <b>60-second thermostat quiz!</b> 🌡️<br><br>Two quick questions and I'll build your <b>thermostat profile</b> — then I'll put together a <b>personalized thermostat plan</b> built around your thermostat and what bugs you most about it. No spam, no guesswork.<br><br><b>First: what kind of thermostat do you have?</b>", function(){
    setChips(THERMOSTAT_SETUPS.map(function(c){ return {label:c, value:c}; }));
  });
}
function thermostatStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.setup = quizCanon(t, THERMOSTAT_SETUPS); step.i = 1;
    say("Got it — <b>"+esc(d.setup)+"</b>. 🌡️<br><br><b>What bugs you most about it?</b>", function(){
      setChips(THERMOSTAT_PAINS.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.pain = quizCanon(t, THERMOSTAT_PAINS); step.i = 2;
    say("Noted — <b>"+esc(d.pain)+"</b> it is. 🌡️<br><br><b>What's your name</b> for the thermostat profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your thermostat plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishThermostatQuiz(); return;
  }
}
function finishThermostatQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Thermostat quiz — qualified lead",
    details: "Setup " + q.setup + " · Pain " + q.pain,
    source: "thermostat quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🌡️<br><br>Here's your thermostat profile:", function(){
    dashcard([["Setup", q.setup],["Pain", q.pain]]);
    say("I'll put together a <b>personalized thermostat plan</b> built around your thermostat and what bugs you most about it and send it to your number — plus what to have ready for the visit (your system's age and any recent bills, if you have them handy), so the visit is all signal, no guesswork. On the call, our tech confirms the actual thermostat details with you — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}


/* ============================================================
   FLOW 13 — 60-sec mini-split quiz (fleet ninth-quiz port, 2026-12-11)
   HONESTY (hard rule): Aria promises a personalized mini-split plan built
   around the visitor's space + priority, the tech confirms the actual
   space/system details on the call, and the exact written quote comes
   AT THE VISIT — NEVER invented prices, availability, slots held,
   outcomes, or guarantees.
   Router audit 2026-12-11: the 'mini-split quiz' trigger MUST sit FIRST,
   before the thermostat-quiz trigger (and therefore before duct,
   maintenance, replacement, energy, winter, prep and comfort) — the chip
   value 'mini-split quiz' contains 'quiz', so the comfort quiz's word-start
   'quiz' match would otherwise hijack it into the comfort quiz (the
   real-estate 'buy'/'buyer' bug class, 2026-10-20). Aliases 'mini split
   quiz' and 'ductless quiz' ride the same trigger. Audit: 'mini-split',
   'mini split' and 'ductless' appear in NO router branch and nowhere in
   index.html ('split' hits in widget.js are String.split calls only); no
   earlier branch (emergency/location/book/quote/review) matches
   'mini-split quiz' / 'mini split quiz' / 'ductless quiz'; bare
   'mini-split' / 'mini split' fall through to the graceful fallback,
   never the quiz; bare 'ductless' reaches the duct info branch
   the "duct" keyword BELOW the quiz triggers (word-start prefix match) and
   shows ductHtml(), never the quiz — but 'ductless quiz' is caught by
   this trigger first, while 'duct quiz' still starts the duct quiz;
   bare 'quiz' still starts the comfort quiz; 'thermostat quiz' /
   'duct quiz' / 'maintenance quiz' / 'replacement quiz' / 'energy quiz' /
   'winter quiz' / 'prep quiz' still start theirs. Q1/Q2 chips are
   distinct from every existing quiz's chips. */
var MINISPLIT_SPACES = ["Room addition", "Garage or workshop", "Sunroom", "Whole home, no ducts"];
var MINISPLIT_PRIORITIES = ["Cooling first", "Heating too", "Quiet comfort", "Lower bills"];

function startMiniSplitQuiz(){
  step = { flow:"minisplit", i:0, data:{} };
  say("The <b>60-second mini-split quiz!</b> 🌀<br><br>Two quick questions and I'll build your <b>mini-split profile</b> — then I'll put together a <b>personalized mini-split plan</b> built around your space and what matters most to you. No spam, no guesswork.<br><br><b>First: which space are you thinking about?</b>", function(){
    setChips(MINISPLIT_SPACES.map(function(c){ return {label:c, value:c}; }));
  });
}
function miniSplitStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.space = quizCanon(t, MINISPLIT_SPACES); step.i = 1;
    say("Got it — <b>"+esc(d.space)+"</b>. 🌀<br><br><b>What matters most to you?</b>", function(){
      setChips(MINISPLIT_PRIORITIES.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.priority = quizCanon(t, MINISPLIT_PRIORITIES); step.i = 2;
    say("Noted — <b>"+esc(d.priority)+"</b> it is. 🌀<br><br><b>What's your name</b> for the mini-split profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your mini-split plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishMiniSplitQuiz(); return;
  }
}
function finishMiniSplitQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Mini-split quiz — qualified lead",
    details: "Space " + q.space + " · Priority " + q.priority,
    source: "mini-split quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 🌀<br><br>Here's your mini-split profile:", function(){
    dashcard([["Space", q.space],["Priority", q.priority]]);
    say("I'll put together a <b>personalized mini-split plan</b> built around your space and what matters most to you and send it to your number — plus what to have ready for the visit (the room's size and where you'd picture the indoor unit, if you have a spot in mind), so the visit is all signal, no guesswork. On the call, our tech confirms the actual space and system details with you, and your exact written quote comes at the visit — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}


/* ============================================================
   FLOW 14 — 60-sec air-quality quiz (fleet tenth-quiz port, 2026-12-16)
   HONESTY (hard rule): Aria promises a personalized air-quality plan built
   around the visitor's concern + duration, the tech confirms the actual
   filtration/humidity/fresh-air details on the call, and the exact written
   quote comes AT THE VISIT if anything is recommended — NEVER invented
   prices, availability, slots held, outcomes (no allergy-relief promises),
   guarantees, or product names.
   Router audit 2026-12-16: the 'air-quality quiz' trigger MUST sit FIRST,
   before the mini-split-quiz trigger (and therefore before thermostat,
   duct, maintenance, replacement, energy, winter, prep and comfort) — the
   chip value 'air-quality quiz' contains 'quiz', so the comfort quiz's
   word-start 'quiz' match would otherwise hijack it into the comfort quiz
   (the real-estate 'buy'/'buyer' bug class, 2026-10-20). Alias
   'air quality quiz' rides the same trigger. Audit — candidates
   considered: 'air-quality quiz' (WINNER: the service is already claimed
   on the page — Indoor Air Quality free assessment card + airHtml branch;
   trigger-clean because the air-info branch keyword 'air quality' sits
   BELOW the quiz triggers), 'furnace quiz' (blurs into the winter quiz's
   Q1 chip 'Furnace' + maintenance Q1), 'heat-pump quiz' (blurs into the
   install branch + booking reason 'heat pump'), 'filter quiz' /
   'humidity quiz' (blur into the air-info branch and are narrower),
   'zoning quiz' (trigger-clean but low-intent), 'humidifier quiz' /
   'purifier quiz' / 'ventilation quiz' (zero hits, but products the page
   never claims). No earlier branch (emergency/location/book/quote/review)
   matches 'air-quality quiz' / 'air quality quiz'; bare 'air quality'
   still reaches airHtml() via the air-info branch below the quiz
   triggers; bare 'air-quality' falls through to the graceful fallback
   (has() word-start: 'air quality' does not match the hyphenated form);
   bare 'quiz' still starts the comfort quiz; 'mini-split quiz' /
   'thermostat quiz' / 'duct quiz' / 'maintenance quiz' /
   'replacement quiz' / 'energy quiz' / 'winter quiz' / 'prep quiz' still
   start theirs. Booking reason 'Air quality' is safe because booking
   flow dispatch runs before the router triggers. Q1/Q2 chips are distinct
   from every existing quiz's chips. */
var AIRQUALITY_CONCERNS = ["Allergies or dust", "Stale or stuffy rooms", "Dry or humid air", "Pet odors"];
var AIRQUALITY_DURATIONS = ["Just noticed it", "A few weeks", "A few months", "Over a year"];

function startAirQualityQuiz(){
  step = { flow:"airquality", i:0, data:{} };
  say("The <b>60-second air-quality quiz!</b> 💨<br><br>Two quick questions and I'll build your <b>air-quality profile</b> — then I'll put together a <b>personalized air-quality plan</b> built around your concern and how long it's been on your mind. No spam, no guesswork.<br><br><b>First: what's bothering you most about your indoor air?</b>", function(){
    setChips(AIRQUALITY_CONCERNS.map(function(c){ return {label:c, value:c}; }));
  });
}
function airQualityStep(text){
  var t = text.trim(), d = step.data;
  if(step.i === 0){
    d.concern = quizCanon(t, AIRQUALITY_CONCERNS); step.i = 1;
    say("Got it — <b>"+esc(d.concern)+"</b>. 💨<br><br><b>How long has it been on your mind?</b>", function(){
      setChips(AIRQUALITY_DURATIONS.map(function(x){ return {label:x, value:x}; }));
    });
    return;
  }
  if(step.i === 1){
    d.duration = quizCanon(t, AIRQUALITY_DURATIONS); step.i = 2;
    say("Noted — <b>"+esc(d.duration)+"</b> it is. 💨<br><br><b>What's your name</b> for the air-quality profile?", function(){ setChips([]); });
    return;
  }
  if(step.i === 2){
    if(t.length < 2 || t.length > 40){ say("Just your name is fine — 2 to 40 characters 🙂"); return; }
    d.name = t; step.i = 3;
    var first = t.split(" ")[0]; first = first.charAt(0).toUpperCase() + first.slice(1);
    say("Thanks, <b>"+esc(first)+"</b>! And the best <b>number</b> to send your air-quality plan to?", function(){ setChips([]); });
    return;
  }
  if(step.i === 3){
    var dg = digits(text);
    if(dg.length < 7){ say("Hmm, that doesn't look like a complete number — mind double-checking it? <i>(digits only is fine)</i>"); return; }
    d.phone = t;
    finishAirQualityQuiz(); return;
  }
}
function finishAirQualityQuiz(){
  var q = step.data;
  saveLead({
    name: q.name,
    phone: q.phone,
    topic: "Air-quality quiz — qualified lead",
    details: "Concern " + q.concern + " · Duration " + q.duration,
    source: "air-quality quiz"
  });
  step = { flow:null, i:0, data:{} }; /* back to idle before the card renders */
  say("✅ <b>Quiz complete!</b> 💨<br><br>Here's your air-quality profile:", function(){
    dashcard([["Concern", q.concern],["Duration", q.duration]]);
    say("I'll put together a <b>personalized air-quality plan</b> built around your concern and how long it's been on your mind and send it to your number — plus what to have ready for the visit (when it bothers you most and any rooms that feel worst, if you have a sense of it), so the visit is all signal, no guesswork. On the call, our tech confirms the actual filtration, humidity and fresh-air details with you, and if anything is recommended, your exact written quote comes at the visit — no guessing, no pressure.<br><br>That's the whole point — <b>every breakdown becomes a same-day fix</b>, not a customer lost to the company with the 24/7 line. ❄️<br><br>Anything else I can help with?", function(){
      setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
    });
  });
}

/* ============================================================
   router
   ============================================================ */
function route(text){
  var t = text.toLowerCase();
  if(step.flow === "booking")    { bookingStep(text); return; }
  if(step.flow === "afterhours"){ afterHoursStep(text); return; }
  if(step.flow === "quote")     { quoteStep(text); return; }
  if(step.flow === "review")    { reviewStep(parseInt(text,10) || 0); return; }
  if(step.flow === "quiz")      { quizStep(text); return; }
  if(step.flow === "prep")      { prepStep(text); return; }
  if(step.flow === "winter")    { winterStep(text); return; }
  if(step.flow === "energy")    { energyStep(text); return; }
  if(step.flow === "replacement"){ replacementStep(text); return; }
  if(step.flow === "maintenance"){ maintenanceStep(text); return; }
  if(step.flow === "duct"){ ductStep(text); return; }
  if(step.flow === "thermostat"){ thermostatStep(text); return; }
  if(step.flow === "minisplit"){ miniSplitStep(text); return; }
  if(step.flow === "airquality"){ airQualityStep(text); return; }

  if(has(t, "emergency", "midnight", "after hour", "after-hour", "closed right now", "11:42", "no cool", "no-cool", "a/c died", "ac died", "unit died", "108")){ startAfterHours(); return; }
  /* location branch runs before service branches (word-start matching fixes the
     "loCATed"-style substring class; "anywhere" no longer trips "where") */
  if(has(t, "where", "location", "address", "park", "direction")){ say("You'll find us at <b>"+esc(ADDRESS)+"</b> 📍 — but honestly, our techs come to <i>you</i> anywhere in "+esc(CITY)+".<br><br>" + callLinkHtml() + " — we're happy to help anytime.<br><br>Want me to book a visit?", function(){ setChips([{label:"Book service", value:"book"}]); }); return; }
  if(has(t, "book", "appoint", "schedul", "service call", "send a tech", "tech visit", "visit") && !/book another/.test(t)){ startBooking(); return; }
  if(/book another/.test(t)){ startBooking(); return; }
  if(has(t, "quote", "estim", "ballpark")){ startQuote(); return; }
  if(has(t, "review", "rate us", "stars", "feedback")){ startReview(); return; }
  /* 60-sec thermostat quiz: trigger FIRST, before the duct-quiz trigger
     (and therefore before maintenance, replacement, energy, winter, prep and
     comfort) — the chip value 'thermostat quiz' contains 'quiz', so the comfort
     quiz's word-start 'quiz' match would otherwise hijack it into the comfort
     quiz (the real-estate 'buy'/'buyer' bug class, 2026-10-20). Audit: no
     earlier branch (emergency/location/book/quote/review) matches 'thermostat
     quiz' / 'smart thermostat quiz'; 'thermostat' is not a router keyword, so
     bare 'thermostat' / 'smart thermostat' fall through to the graceful
     fallback, never the quiz; bare 'quiz' still starts the comfort quiz;
     'duct quiz' / 'maintenance quiz' / 'replacement quiz' / 'energy quiz' /
     'winter quiz' / 'prep quiz' still start theirs. */
  /* 60-sec mini-split quiz: trigger FIRST, before the thermostat-quiz
     trigger (and therefore before duct, maintenance, replacement, energy,
     winter, prep and comfort) — the chip value 'mini-split quiz' contains
     'quiz', so the comfort quiz's word-start 'quiz' match would otherwise
     hijack it into the comfort quiz (the real-estate 'buy'/'buyer' bug
     class, 2026-10-20). Audit: no earlier branch
     (emergency/location/book/quote/review) matches 'mini-split quiz' /
     'mini split quiz' / 'ductless quiz'; 'mini-split' / 'mini split' /
     'ductless' are not router keywords ('split' hits are String.split
     calls only), so bare 'mini-split' / 'mini split' fall through to the
     graceful fallback and bare 'ductless' reaches the duct info branch
     the "duct" keyword below, never the quiz; 'ductless quiz' is caught here
     first while 'duct quiz' still starts the duct quiz; bare 'quiz' still
     starts the comfort quiz; 'thermostat quiz' / 'duct quiz' /
     'maintenance quiz' / 'replacement quiz' / 'energy quiz' /
     'winter quiz' / 'prep quiz' still start theirs. */
  /* 60-sec air-quality quiz: trigger FIRST, before the mini-split-quiz
     trigger (and therefore before thermostat, duct, maintenance,
     replacement, energy, winter, prep and comfort) — the chip value
     'air-quality quiz' contains 'quiz', so the comfort quiz's word-start
     'quiz' match would otherwise hijack it into the comfort quiz (the
     real-estate 'buy'/'buyer' bug class, 2026-10-20). Audit: no earlier
     branch (emergency/location/book/quote/review) matches
     'air-quality quiz' / 'air quality quiz'; the air-info branch keyword
     'air quality' sits BELOW the quiz triggers, so bare 'air quality'
     still reaches airHtml(), never the quiz, while 'air quality quiz' is
     caught here first; bare 'air-quality' falls through to the graceful
     fallback (has() word-start: 'air quality' does not match the
     hyphenated form); bare 'quiz' still starts the comfort quiz;
     'mini-split quiz' / 'thermostat quiz' / 'duct quiz' /
     'maintenance quiz' / 'replacement quiz' / 'energy quiz' /
     'winter quiz' / 'prep quiz' still start theirs. Booking reason
     'Air quality' is safe because booking flow dispatch runs before the
     router triggers. */
  if(has(t, "air-quality quiz", "air quality quiz")){ startAirQualityQuiz(); return; }
  if(has(t, "mini-split quiz", "mini split quiz", "ductless quiz")){ startMiniSplitQuiz(); return; }
  if(has(t, "thermostat quiz", "smart thermostat quiz")){ startThermostatQuiz(); return; }
  /* 60-sec duct & airflow quiz: trigger FIRST, before the maintenance-quiz
     trigger (and therefore before replacement, energy, winter, prep and
     comfort) — the chip value 'duct quiz' contains 'quiz', so the comfort
     quiz's word-start 'quiz' match would otherwise hijack it into the comfort
     quiz (the real-estate 'buy'/'buyer' bug class, 2026-10-20). Audit: no
     earlier branch (emergency/location/book/quote/review) matches 'duct quiz'
     / 'airflow quiz'; the duct info branch keyword 'duct' sits BELOW the quiz
     triggers, so bare 'duct' / 'duct cleaning' still reach ductHtml(), never
     the quiz; bare 'airflow' alone triggers nothing; bare 'quiz' still starts
     the comfort quiz; 'maintenance quiz' / 'replacement quiz' / 'energy quiz'
     / 'winter quiz' / 'prep quiz' still start theirs. */
  if(has(t, "duct quiz", "airflow quiz")){ startDuctQuiz(); return; }
  /* 60-sec maintenance quiz: trigger FIRST, before the replacement-quiz
     trigger (and therefore before energy, winter, prep and comfort) — the
     chip value 'maintenance quiz' contains 'quiz', so the comfort quiz's
     word-start 'quiz' match would otherwise hijack it into the comfort quiz
     (the real-estate 'buy'/'buyer' bug class, 2026-10-20). Audit:
     'maintenance quiz' contains 'quiz' so the comfort quiz's word-start
     'quiz' match would otherwise hijack it; no earlier branch
     (emergency/location/book/quote/review) matches it; the tune-up branch
     keyword 'mainten' sits BELOW the quiz triggers, so bare 'maintenance' /
     'tune-up' / 'tune up' / 'comfort club' still reach tuneupHtml(), never
     the quiz; bare 'quiz' still starts the comfort quiz; 'replacement quiz' /
     'energy quiz' / 'winter quiz' / 'prep quiz' still start theirs. */
  if(has(t, "maintenance quiz", "tune-up quiz")){ startMaintenanceQuiz(); return; }
  /* 60-sec replacement quiz: trigger FIRST, before the energy-quiz trigger
     (and therefore before winter, prep and comfort) — the chip value
     'replacement quiz' contains 'quiz', so the comfort quiz's word-start
     'quiz' match would otherwise hijack it into the comfort quiz (the
     real-estate 'buy'/'buyer' bug class, 2026-10-20). Audit: 'replacement'
     is not any existing router keyword above the quiz triggers
     (emergency/location/book/quote/review keywords do not match); the
     install branch (keyword 'replac') sits BELOW the quiz triggers, so
     bare 'replacement' / 'replace' / 'new system' still reach installHtml();
     bare 'replacement' alone triggers nothing here; bare 'quiz' still starts
     the comfort quiz; 'energy quiz'/'winter quiz'/'prep quiz' still start
     theirs. */
  if(has(t, "replacement quiz", "replace quiz")){ startReplacementQuiz(); return; }
  /* 60-sec energy-savings quiz: trigger BEFORE the winter-quiz trigger
     (after the replacement-quiz trigger, and therefore before prep and
     contains 'quiz', so the comfort quiz's word-start 'quiz' match would
     otherwise hijack it into the comfort quiz (the real-estate 'buy'/'buyer'
     bug class, 2026-10-20). Audit: 'energy' is not any existing router
     keyword and no existing keyword is a prefix of 'energy quiz'
     ('emergency'/'estim' do not match); bare 'energy' alone triggers
     nothing; bare 'quiz' still starts the comfort quiz; 'winter quiz'/'prep
     quiz' still start their quizzes. */
  if(has(t, "energy quiz", "energy-savings quiz")){ startEnergyQuiz(); return; }
  /* 60-sec winter-ready quiz: trigger BEFORE both the prep-quiz trigger and
     the comfort-quiz trigger — the chip value 'winter quiz' contains 'quiz',
     so the comfort quiz's word-start 'quiz' match would otherwise hijack it
     into the comfort quiz (the real-estate 'buy'/'buyer' bug class,
     2026-10-20). Audit: 'winter' is not any existing router keyword and no
     existing keyword is a prefix of 'winter quiz'; bare 'winter' alone
     triggers nothing; bare 'quiz' still starts the comfort quiz; 'prep quiz'
     still starts the prep quiz. */
  if(has(t, "winter quiz", "winter-ready quiz")){ startWinterQuiz(); return; }
  /* 60-sec consult-prep quiz: trigger BEFORE the comfort-quiz trigger — the chip
     value 'prep quiz' contains 'quiz', so the comfort quiz's word-start 'quiz'
     match would otherwise hijack it into the comfort quiz (the real-estate
     'buy'/'buyer' bug class, 2026-10-20). Bare 'prep' alone triggers nothing. */
  if(has(t, "prep quiz", "consult prep quiz")){ startPrepQuiz(); return; }
  /* 60-sec comfort quiz: word-start keywords only — audited 2026-10-23: NO hvac
     router keyword starts with 'qui', and no existing keyword is a prefix of the
     chip value 'quiz', so the quiz chip can never be hijacked (the real-estate
     'buy'/'buyer' word-start prefix bug class is N/A on this router). */
  if(has(t, "quiz", "comfort quiz", "match me")){ startQuiz(); return; }
  if(has(t, "replac", "new system", "install", "heat pump")){ say(installHtml(), function(){ setChips([{label:"Free quote estimate", value:"quote"},{label:"Book service", value:"book"}]); }); return; }
  if(has(t, "repair", "fix", "broken", "not cool", "warm air", "not working", "leak", "noise", "frozen", "died")){ say(repairHtml(), function(){ setChips([{label:"Book a tech visit", value:"book"},{label:"Pricing", value:"pricing"}]); }); return; }
  if(has(t, "tune up", "tune-up", "tuneup", "mainten", "check up", "check-up", "checkup", "comfort club")){ say(tuneupHtml(), function(){ setChips([{label:"Book tune-up", value:"book"},{label:"Comfort Club info", value:"tune-up"}]); }); return; }
  if(has(t, "duct")){ say(ductHtml(), function(){ setChips([{label:"Book service", value:"book"}]); }); return; }
  if(has(t, "air quality", "filter", "allerg", "humid")){ say(airHtml(), function(){ setChips([{label:"Book service", value:"book"}]); }); return; }
  if(has(t, "price", "cost", "how much", "pricing")){ say(pricesHtml(), function(){ setChips([{label:"Free quote estimate", value:"quote"}]); }); return; }
  if(has(t, "hour", "open", "close", "when do you")){ say(hoursHtml()); return; }
  if(has(t, "human", "real person", "speak", "talk to someone", "call") || (has(t, "phone") && !/skip/.test(t))){ say("You can reach a human anytime — " + callLinkHtml() + " 📞 on our 24/7 emergency line. Or I can keep helping right here — what's up?"); return; }
  if(has(t, "thank", "thanks", "thx")){ say("Anytime! 😊 Anything else — booking, pricing, or a quote estimate?"); return; }
  if(has(t, "goodbye", "good night") || /\bbye\b/.test(t)){ say("Stay cool out there! ❄️ I'll be here whenever you need "+esc(BIZ)+"."); setChips([]); step={flow:null,i:0,data:{}}; return; }
  if(/\b(hi|hello|hey)\b/.test(t) || /^yo$/.test(t)){ say("Hey! 👋 What can I do for you — book a tech, pricing, or a free quote estimate?", function(){ setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"🚨 Emergency",value:"emergency"}]); }); return; }

  /* graceful fallback */
  say("Hmm, I want to make sure I get this right — I'm best with <b>booking a tech</b>, <b>pricing &amp; services</b>, <b>free quote estimates</b>, and <b>emergencies</b>. Which one is it? 🤔", function(){
    setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"AC repair pricing",value:"repair pricing"},{label:"🚨 Emergency",value:"emergency"}]);
  });
}

function userSays(text, silent){
  if(!silent) userRow(text);
  lastUserText = text;
  if(FAST){ route(text); return; }
  var t = 250 + Math.random()*300;
  setTimeout(function(){ route(text); }, t);
}

/* ---------- input wiring ---------- */
function sendInput(){ var v = inputEl.value.trim(); if(!v) return; inputEl.value = ""; userSays(v); }
sendBtn.addEventListener("click", sendInput);
inputEl.addEventListener("keydown", function(e){ if(e.key === "Enter") sendInput(); });

/* ---------- CTA buttons on the page ---------- */
document.querySelectorAll("[data-action]").forEach(function(el){
  el.addEventListener("click", function(e){
    e.preventDefault();
    var a = el.getAttribute("data-action");
    openPanel();
    if(a === "book") startBooking();
    else if(a === "quote") startQuote();
    else if(a === "emergency") startAfterHours();
  });
});

/* ---------- captured-leads inbox toggle (prospect-visible "Saved to your dashboard") ---------- */
var idom = inboxDom();
if(idom){
  renderInbox();
  idom.toggle.addEventListener("click", function(){
    var isHidden = idom.panel.hasAttribute("hidden");
    if(isHidden){ idom.panel.removeAttribute("hidden"); renderInbox(); }
    else { idom.panel.setAttribute("hidden", ""); }
    idom.toggle.setAttribute("aria-expanded", isHidden ? "true" : "false");
  });
}

/* ---------- greeting ---------- */
function greet(){
  sayMany([
    "Hi there! ❄️ I'm <b>"+esc(HOST)+"</b>, the comfort coordinator at <b>"+esc(BIZ)+"</b>.",
    "I can book a tech visit, answer pricing questions, run a free quote estimate — and if your AC dies at midnight, I'm still here. 🚨<br><br>How can I help?"
  ], function(){
    setChips([{label:"Book service",value:"book"},{label:"Free quote estimate",value:"quote"},{label:"AC repair pricing",value:"repair pricing"},{label:"🚨 Emergency",value:"emergency"},{label:"🧲 60-sec comfort quiz",value:"quiz"},{label:"📋 60-sec consult-prep quiz",value:"prep quiz"},{label:"🔥 60-sec winter-ready quiz",value:"winter quiz"},{label:"⚡ 60-sec energy-savings quiz",value:"energy quiz"},{label:"🏠 60-sec replacement quiz",value:"replacement quiz"},{label:"🔧 60-sec maintenance quiz",value:"maintenance quiz"},{label:"🌬️ 60-sec duct & airflow quiz",value:"duct quiz"},{label:"🌡️ 60-sec thermostat quiz",value:"thermostat quiz"},{label:"🌀 60-sec mini-split quiz",value:"mini-split quiz"},{label:"💨 60-sec air-quality quiz",value:"air-quality quiz"}]);
  });
  setTimeout(function(){ markUnread(); }, FAST ? 100 : 2500);
}
setTimeout(greet, FAST ? 50 : 900);

/* ---------- test hooks ---------- */
window.__maya = {
  open: openPanel, close: closePanel, say: userSays, send: userSays,
  state: function(){ return { step: step, leads: leads }; },
  saveLead: saveLead, renderInbox: renderInbox,
  getLeads: function(){ return leads; },
  clearLeads: function(){ leads = []; try{ localStorage.removeItem(LEAD_KEY); }catch(e){} renderInbox(); },
  leadKey: LEAD_KEY, host: HOST, biz: BIZ
};
window.__clearLeads = function(){ leads = []; try{ localStorage.removeItem(LEAD_KEY); }catch(e){} renderInbox(); };

})();
