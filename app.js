import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, addDoc, onSnapshot, deleteDoc, doc, updateDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

/* ---------------- Firebase ---------------- */
const firebaseConfig = {
  apiKey: "AIzaSyAVWKuFWXmq_ikAyoWtcDf-ae92by5c9Dw",
  authDomain: "my-day2day-activities.firebaseapp.com",
  projectId: "my-day2day-activities",
  storageBucket: "my-day2day-activities.firebasestorage.app",
  messagingSenderId: "514343701940",
  appId: "1:514343701940:web:9bf9c17353dae846a736e1"
};
const app = initializeApp(firebaseConfig);

// Offline cache so the app opens fast and works with weak mobile network
let db;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
  });
} catch (e) {
  db = getFirestore(app);
}

/* ---------------- Config ---------------- */
const PAGES = [
  { id: "dashboard",   label: "Dashboard",        short: "Home",  icon: "📊" },
  { id: "goals",       label: "My Goals",         short: "Goals", icon: "🎯", color: "#F59E0B", ph: "Ex: 10kg thagali" },
  { id: "activities",  label: "Daily Activities", short: "Daily", icon: "✅", color: "#10B981", ph: "Ex: Gym ki vellali" },
  { id: "dates",       label: "Important Dates",  short: "Dates", icon: "📅", color: "#EC4899", ph: "Ex: Amma Birthday" },
  { id: "commitments", label: "Commitments",      short: "Deals", icon: "🤝", color: "#8B5CF6", ph: "Ex: Ramesh ki 5000 ivvali" },
  { id: "ideas",       label: "New Ideas",        short: "Ideas", icon: "💡", color: "#06B6D4", ph: "Ex: Kotha App Idea" }
];
const COLS = PAGES.filter(p => p.id !== "dashboard");
const PRI_ORDER = { High: 0, Medium: 1, Low: 2 };

const state = { data: {}, q: "", filter: {}, page: "dashboard" };
COLS.forEach(c => { state.data[c.id] = []; state.filter[c.id] = "all"; });

/* ---------------- Helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const todayStr = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const addDays = (str, n) => { const d = new Date(str + "T00:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA"); };
const fmtDate = s => { try { return new Date(s + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return s; } };
const pageById = id => PAGES.find(p => p.id === id);

let toastTimer;
function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}
function banner(msg) { const b = $("#banner"); b.textContent = msg; b.hidden = !msg; }

/* ---------------- Build UI shell ---------------- */
$("#todayDate").textContent = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

$("#sideNav").innerHTML = PAGES.map(p =>
  `<button class="nav-btn" data-page="${p.id}"><span>${p.icon}</span>${p.label}<span class="cnt" data-cnt="${p.id}" hidden></span></button>`
).join("");

$("#tabBar").innerHTML = PAGES.map(p =>
  `<button class="tab" data-page="${p.id}" aria-label="${p.label}"><span class="t-ico">${p.icon}</span>${p.short}</button>`
).join("");

$("#dynamicPages").innerHTML = COLS.map(p => `
  <section class="page" id="page-${p.id}" hidden>
    <div class="card">
      <h2>${p.icon} ${p.label}</h2>
      <form class="add" data-col="${p.id}" autocomplete="off">
        <input name="text" placeholder="${esc(p.ph)}" required maxlength="200" enterkeyhint="done">
        <input name="date" type="date" aria-label="Date">
        <select name="priority" aria-label="Priority">
          <option value="High">🔴 High</option>
          <option value="Medium" selected>🟡 Medium</option>
          <option value="Low">🟢 Low</option>
        </select>
        <button class="btn" type="submit">+ Add</button>
      </form>
      <div class="chips" data-col="${p.id}">
        <button class="chip-btn on" data-f="all">All</button>
        <button class="chip-btn" data-f="pending">Pending</button>
        <button class="chip-btn" data-f="done">Done</button>
      </div>
      <ul class="list" id="list-${p.id}"></ul>
    </div>
  </section>`).join("");

/* ---------------- Navigation ---------------- */
function show(page) {
  if (!pageById(page)) page = "dashboard";
  state.page = page;
  PAGES.forEach(p => { $("#page-" + p.id).hidden = p.id !== page; });
  document.querySelectorAll("[data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  history.replaceState(null, "", "#" + page);
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderAll();
}
document.addEventListener("click", e => {
  const nav = e.target.closest("[data-page]");
  if (nav) return show(nav.dataset.page);

  const f = e.target.closest(".chip-btn");
  if (f) {
    const col = f.closest(".chips").dataset.col;
    state.filter[col] = f.dataset.f;
    f.parentElement.querySelectorAll(".chip-btn").forEach(b => b.classList.toggle("on", b === f));
    return renderList(col);
  }

  const act = e.target.closest("[data-act]");
  if (act) {
    const li = act.closest(".item");
    const { col, id } = li.dataset;
    if (act.dataset.act === "toggle") {
      const cur = state.data[col].find(x => x.id === id);
      updateDoc(doc(db, col, id), { done: !(cur && cur.done) }).catch(onWriteError);
    }
    if (act.dataset.act === "del" && confirm("Delete cheyala?")) {
      deleteDoc(doc(db, col, id)).catch(onWriteError);
    }
  }
});

/* ---------------- Add ---------------- */
document.addEventListener("submit", e => {
  const form = e.target.closest("form.add");
  if (!form) return;
  e.preventDefault();
  const col = form.dataset.col;
  const text = form.text.value.trim();
  if (!text) return;
  const item = {
    text,
    date: form.date.value || todayStr(),
    priority: form.priority.value,
    done: false,
    time: Date.now()
  };
  // Don't await: with offline cache the promise only resolves once the server confirms.
  addDoc(collection(db, col), item).catch(onWriteError);
  form.text.value = ""; form.date.value = "";
  toast("Added ✓");
});

function onWriteError(err) {
  console.error(err);
  toast("Save avvaledu: " + (err.code || err.message));
}

/* ---------------- Search ---------------- */
$("#globalSearch").addEventListener("input", e => { state.q = e.target.value.trim().toLowerCase(); renderAll(); });

/* ---------------- Rendering ---------------- */
function itemHTML(d, col, showCol = false) {
  const p = pageById(col);
  const t = todayStr();
  let tag = "";
  if (!d.done && d.date < t) tag = `<span class="badge b-over">Overdue</span>`;
  else if (!d.done && d.date === t) tag = `<span class="badge b-today">Today</span>`;
  const pri = String(d.priority || "Medium");
  return `<li class="item ${d.done ? "is-done" : ""}" data-col="${col}" data-id="${esc(d.id)}" style="--c:${p.color}">
    <button class="check" data-act="toggle" aria-label="${d.done ? "Undo" : "Mark done"}">✓</button>
    <div class="body">
      <div class="title">${esc(d.text)}</div>
      <div class="meta">
        <span>📅 ${esc(fmtDate(d.date))}</span>
        <span class="badge b-${pri.toLowerCase()}">${esc(pri)}</span>
        ${tag}
        ${showCol ? `<span class="badge b-col">${p.icon} ${p.short}</span>` : ""}
      </div>
    </div>
    <button class="icon-btn" data-act="del" aria-label="Delete">🗑</button>
  </li>`;
}

const matches = d => !state.q || String(d.text).toLowerCase().includes(state.q);

function renderList(col) {
  const f = state.filter[col];
  const items = state.data[col]
    .filter(matches)
    .filter(d => f === "all" || (f === "done" ? d.done : !d.done))
    .sort((a, b) => (a.done - b.done) || (b.time - a.time));
  $("#list-" + col).innerHTML = items.length
    ? items.map(d => itemHTML(d, col)).join("")
    : `<li class="empty">Inka emi levu - Add chey 👆</li>`;
}

function renderDashboard() {
  const all = COLS.flatMap(c => state.data[c.id].map(d => ({ ...d, _col: c.id })));
  const total = all.length, done = all.filter(d => d.done).length, pending = total - done;
  const prog = total ? Math.round(done / total * 100) : 0;

  $("#totalCount").textContent = total;
  $("#pendingCount").textContent = pending;
  $("#doneCount").textContent = done;
  $("#progressCount").textContent = prog + "%";
  $("#progressBar").style.width = prog + "%";
  $("#progressText").textContent = prog === 100 && total
    ? "🎉 Anni complete! Super Anil! You are unstoppable!"
    : prog > 0 ? `${done} / ${total} complete ayayi - Keep going! 🔥`
    : "Inka start cheyaledu - Okati add chey";

  const high = all.filter(d => !d.done && d.priority === "High").sort((a, b) => a.date.localeCompare(b.date));
  $("#dashList").innerHTML = high.length
    ? high.map(d => itemHTML(d, d._col, true)).join("")
    : `<li class="empty">High Priority pending emi levu - Good! 👍</li>`;

  const limit = addDays(todayStr(), 7);
  const soon = all.filter(d => !d.done && d.date <= limit).sort((a, b) => a.date.localeCompare(b.date));
  $("#soonList").innerHTML = soon.length
    ? soon.map(d => itemHTML(d, d._col, true)).join("")
    : `<li class="empty">Next 7 days lo emi levu 🎯</li>`;

  $("#catList").innerHTML = COLS.map(c => {
    const arr = state.data[c.id], dn = arr.filter(d => d.done).length;
    const pc = arr.length ? Math.round(dn / arr.length * 100) : 0;
    return `<div class="cat"><span>${c.icon} ${c.short}</span>
      <div class="bar"><div class="bar-fill" style="width:${pc}%;background:${c.color}"></div></div>
      <small>${dn}/${arr.length}</small></div>`;
  }).join("");

  // search results (dashboard only)
  const sc = $("#searchCard");
  if (state.q) {
    const res = all.filter(matches).sort((a, b) => b.time - a.time);
    sc.hidden = false;
    $("#searchList").innerHTML = res.length ? res.map(d => itemHTML(d, d._col, true)).join("") : `<li class="empty">Em dorakaledu</li>`;
  } else sc.hidden = true;

  // sidebar pending counters
  COLS.forEach(c => {
    const n = state.data[c.id].filter(d => !d.done).length;
    const el = $(`[data-cnt="${c.id}"]`);
    el.textContent = n; el.hidden = !n;
  });
}

function renderAll() {
  COLS.forEach(c => renderList(c.id));
  renderDashboard();
}

/* ---------------- Live data ---------------- */
COLS.forEach(c => {
  onSnapshot(collection(db, c.id),
    snap => {
      state.data[c.id] = snap.docs.map(d => {
        const x = d.data();
        return { id: d.id, text: x.text ?? "", date: x.date || todayStr(), priority: x.priority || "Medium", done: !!x.done, time: x.time || 0 };
      });
      banner("");
      renderAll();
    },
    err => {
      console.error(err);
      banner(err.code === "permission-denied"
        ? "⚠️ Firebase rules data ni block chestunnayi (permission-denied). Firebase Console → Firestore → Rules check chey."
        : "⚠️ Firebase connect avvaledu: " + (err.code || err.message));
    });
});

/* ---------------- PWA ---------------- */
let deferredPrompt;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); deferredPrompt = e; $("#installBtn").hidden = false;
});
$("#installBtn").addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt(); await deferredPrompt.userChoice;
  deferredPrompt = null; $("#installBtn").hidden = true;
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(console.error));
}

show(location.hash.slice(1) || "dashboard");
