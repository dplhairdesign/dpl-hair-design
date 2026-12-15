const SUPABASE_URL = "https://ewdysgifusmkftgqxfat." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
let services = [];
let pendingRequests = [];
let bookingChannel = null;
let notificationAudio = null;

const now = new Date();
$("day").value = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "'"
}[c]));

const msg = (id, s) => { if ($(id)) $(id).textContent = s; };

function dateRange(d) {
  let a = new Date(d + "T00:00:00");
  let b = new Date(d + "T00:00:00");
  b.setDate(b.getDate() + 1);
  return [a.toISOString(), b.toISOString()];
}

function time(iso) {
  return new Date(iso).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" });
}

function formatReqDate(iso) {
  return new Date(iso).toLocaleDateString("el-GR", { weekday: "short", day: "numeric", month: "short" });
}

function localDayFromIso(iso) {
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

document.addEventListener("click", async () => {
  try {
    if (!notificationAudio) notificationAudio = new (window.AudioContext || window.webkitAudioContext)();
    if (notificationAudio.state === "suspended") await notificationAudio.resume();
    if ("Notification" in window && Notification.permission === "default") await Notification.requestPermission();
  } catch (_) {}
}, { once: true });

function playBookingSound() {
  if (!notificationAudio || notificationAudio.state !== "running") return;
  const o = notificationAudio.createOscillator();
  const g = notificationAudio.createGain();
  o.connect(g); g.connect(notificationAudio.destination);
  o.frequency.value = 880; g.gain.value = 0.18;
  o.start(); o.stop(notificationAudio.currentTime + 0.45);
}

function enableBookingAlerts() {
  if (bookingChannel) return;
  bookingChannel = db.channel("new-booking-requests")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "booking_requests" }, async payload => {
      playBookingSound();
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("DPL Hair Design", { body: "Νέο αίτημα ραντεβού από " + payload.new.customer_name });
      }
      await loadBookingRequests();
      alert("Νέο αίτημα ραντεβού από " + payload.new.customer_name);
    }).subscribe();
}

async function loadServices() {
  let r = await db.from("services").select("id,name,price,duration_minutes,is_active").order("id");
  if (r.error) throw r.error;
  services = r.data || [];

  $("service").innerHTML = services.filter(s => s.is_active)
    .map(s => `<option value="${s.id}">${esc(s.name)} — ${Number(s.price).toFixed(2)} € · ${s.duration_minutes}΄</option>`).join("");

  $("serviceList").innerHTML = services.map(s =>
    `<div class="service-item ${s.is_active ? "" : "inactive"}">
      <strong>${esc(s.name)}</strong>
      <span>${Number(s.price).toFixed(2)} €</span>
      <small>${s.duration_minutes} λεπτά · ${s.is_active ? "Ενεργή" : "Ανενεργή"}</small>
      <button type="button" data-edit="${s.id}">Επεξεργασία</button>
    </div>`
  ).join("");

  document.querySelectorAll("[data-edit]").forEach(b => {
    b.onclick = () => {
      let s = services.find(x => String(x.id) === b.dataset.edit);
      $("serviceId").value = s.id; $("serviceName").value = s.name;
      $("servicePrice").value = s.price; $("serviceDuration").value = s.duration_minutes;
      $("serviceActive").checked = s.is_active;
      $("saveService").textContent = "Ενημέρωση υπηρεσίας";
      $("serviceForm").scrollIntoView({ behavior: "smooth", block: "center" });
    };
  });
}

async function loadBookingRequests() {
  let r = await db.from("booking_requests")
    .select("id,customer_name,phone,service_name,requested_at,notes,status,created_at")
    .eq("status", "pending").order("requested_at", { ascending: true });
  if (r.error) throw r.error;

  pendingRequests = r.data || [];
  $("requestsCount").textContent = pendingRequests.length;

  $("bookingRequests").innerHTML = pendingRequests.map(req =>
    `<article class="appointment">
      <time>${time(req.requested_at)}</time>
      <div>
        <strong>${esc(req.customer_name)}</strong>
        <small>${formatReqDate(req.requested_at)} · ${esc(req.service_name)}${req.phone ? " · " + esc(req.phone) : ""}${req.notes ? " · " + esc(req.notes) : ""}</small>
        <div class="actions" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="primary" data-approve="${req.id}">✓ Έγκριση</button>
          <button type="button" class="delete" data-reject="${req.id}">✕ Απόρριψη</button>
        </div>
      </div>
      <span class="tag pending">Αίτημα</span>
    </article>`
  ).join("");

  $("requestsEmpty").hidden = pendingRequests.length > 0;
  document.querySelectorAll("[data-approve]").forEach(b => { b.onclick = () => handleApproveRequest(b.dataset.approve, b); });
  document.querySelectorAll("[data-reject]").forEach(b => { b.onclick = () => handleRejectRequest(b.dataset.reject, b); });
}
async function handleApproveRequest(reqId, btn) {
  const req = pendingRequests.find(x => String(x.id) === String(reqId));
  if (!req) return;
  const card = btn.closest("article");
  card.querySelectorAll("button").forEach(b => b.disabled = true);
  msg("requestsMsg", "Έλεγχος διαθεσιμότητας…");
  try {
    const fresh = await db.from("booking_requests").select("id,status").eq("id", req.id).single();
    if (fresh.error) throw fresh.error;
    if (fresh.data.status !== "pending") { msg("requestsMsg", "Το αίτημα έχει ήδη διεκπεραιωθεί."); await loadBookingRequests(); return; }

    const srv = services.find(s => s.name.trim().toLowerCase() === String(req.service_name || "").trim().toLowerCase());
    const reqDur = srv ? Number(srv.duration_minutes) : 30;
    const reqPrice = srv ? Number(srv.price) : 0;
    const reqDay = localDayFromIso(req.requested_at);
    const [dStart, dEnd] = dateRange(reqDay);
    const existing = await db.from("appointments").select("id,customer_name,service_name,starts_at").gte("starts_at", dStart).lt("starts_at", dEnd);
    const reqStartMs = new Date(req.requested_at).getTime();
    const reqEndMs = reqStartMs + reqDur * 60000;

    const conflict = (existing.data || []).find(a => {
      const aS = services.find(s => s.name.trim().toLowerCase() === String(a.service_name || "").trim().toLowerCase());
      const aD = aS ? Number(aS.duration_minutes) : 30;
      const aStart = new Date(a.starts_at).getTime();
      return reqStartMs < (aStart + aD * 60000) && reqEndMs > aStart;
    });

    if (conflict && !confirm(`Υπάρχει ήδη ραντεβού στις ${time(conflict.starts_at)} (${conflict.customer_name}). Να εγκριθεί παρ' όλα αυτά;`)) {
      msg("requestsMsg", "Η έγκριση ακυρώθηκε."); card.querySelectorAll("button").forEach(b => b.disabled = false); return;
    }

    const ins = await db.from("appointments").insert({
      customer_name: req.customer_name, phone: req.phone || null, service_id: srv ? srv.id : null,
      service_name: req.service_name, service_price: reqPrice, starts_at: req.requested_at, status: "confirmed", notes: req.notes || null
    });
    if (ins.error) throw ins.error;
    await db.from("booking_requests").update({ status: "approved" }).eq("id", req.id);
    msg("requestsMsg", `Το ραντεβού για ${req.customer_name} εγκρίθηκε!`);
    await loadBookingRequests();
    if ($("day").value === reqDay) await loadAppointments();
  } catch (e) {
    msg("requestsMsg", "Σφάλμα: " + e.message); card.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

async function handleRejectRequest(reqId, btn) {
  const req = pendingRequests.find(x => String(x.id) === String(reqId));
  if (!req || !confirm(`Να απορριφθεί το αίτημα του/της ${req.customer_name};`)) return;
  const card = btn.closest("article");
  card.querySelectorAll("button").forEach(b => b.disabled = true);
  try {
    await db.from("booking_requests").update({ status: "rejected" }).eq("id", req.id);
    msg("requestsMsg", "Το αίτημα απορρίφθηκε.");
    await loadBookingRequests();
  } catch (e) {
    msg("requestsMsg", "Σφάλμα: " + e.message); card.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

const OFFLINE_QUEUE_KEY = "dpl_offline_appointments_v1";
const OFFLINE_CACHE_KEY = "dpl_offline_cache_v1";
const getOfflineQueue = () => { try { return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]"); } catch (_) { return []; } };
const setOfflineQueue = l => { try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(l)); } catch (_) {} };
const readOfflineCache = () => { try { return JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || "{}"); } catch (_) { return {}; } };
const saveOfflineCache = p => { try { localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(Object.assign(readOfflineCache(), p))); } catch (_) {} };

async function moveAppointment(appt) {
  const curDay = localDayFromIso(appt.starts_at);
  const curTime = new Date(appt.starts_at).toTimeString().slice(0, 5);
  const newDay = prompt(`Νέα ημερομηνία (ΕΕΕΕ-ΜΜ-ΗΗ):`, curDay);
  if (!newDay || !/^\d{4}-\d{2}-\d{2}$/.test(newDay.trim())) return;
  const newTime = prompt(`Νέα ώρα (ΩΩ:ΛΛ):`, curTime);
  if (!newTime || !/^\d{2}:\d{2}$/.test(newTime.trim())) return;
  const newStarts = new Date(newDay.trim() + "T" + newTime.trim() + ":00");
  if (Number.isNaN(newStarts.getTime())) return;
  const upd = await db.from("appointments").update({ starts_at: newStarts.toISOString() }).eq("id", appt.id);
  if (upd.error) alert(upd.error.message);
  else { msg("appointmentMsg", "Το ραντεβού μεταφέρθηκε."); await loadAppointments(); }
}

async function loadAppointments() {
  const dayVal = $("day").value;
  let [start, end] = dateRange(dayVal);
  let rows = [];
  try {
    if (!navigator.onLine) throw new Error("offline");
    let r = await db.from("appointments").select("id,customer_name,phone,service_name,service_price,starts_at,status,notes")
      .gte("starts_at", start).lt("starts_at", end).order("starts_at");
    if (r.error) throw r.error;
    rows = r.data || [];
    saveOfflineCache({ ["appts_" + dayVal]: rows });
  } catch (_) { rows = readOfflineCache()["appts_" + dayVal] || []; }

  const queued = getOfflineQueue().filter(q => localDayFromIso(q.starts_at) === dayVal);
  const combined = rows.concat(queued).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));

  $("count").textContent = combined.length;
  const dayTotal = combined.reduce((sum, a) => sum + Number(a.service_price || 0), 0);
  if ($("dayRevenue")) $("dayRevenue").textContent = dayTotal.toFixed(2) + " €";
  $("dayLabel").textContent = new Date(dayVal + "T12:00:00").toLocaleDateString("el-GR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  $("appointments").innerHTML = combined.map(a => {
    const isOff = Boolean(a._offlineId);
    return `<article class="appointment"><time>${time(a.starts_at)}</time><div><strong>${esc(a.customer_name)}</strong>
      <small>${esc(a.service_name)} · ${Number(a.service_price || 0).toFixed(2)} €${a.phone ? " · " + esc(a.phone) : ""}${a.notes ? " · " + esc(a.notes) : ""}</small>
      <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">
        ${isOff ? "" : `<button type="button" class="secondary" data-move="${a.id}">Μεταφορά</button>`}
        <button type="button" class="delete" ${isOff ? `data-del-offline="${a._offlineId}"` : `data-del="${a.id}"`}>Διαγραφή</button>
      </div></div><span class="tag ${isOff || a.status === "pending" ? "pending" : "confirmed"}">${isOff ? "Offline" : (a.status === "pending" ? "Εκκρεμεί" : "Επιβεβαιωμένο")}</span></article>`;
  }).join("");

  $("empty").hidden = combined.length > 0;
  document.querySelectorAll("[data-move]").forEach(b => { b.onclick = () => { const a = combined.find(x => String(x.id) === String(b.dataset.move)); if (a) moveAppointment(a); }; });
  document.querySelectorAll("[data-del]").forEach(b => { b.onclick = async () => { if (confirm("Να διαγραφεί το ραντεβού;")) { await db.from("appointments").delete().eq("id", b.dataset.del); loadAppointments(); } }; });
  document.querySelectorAll("[data-del-offline]").forEach(b => { b.onclick = async () => { if (confirm("Να διαγραφεί;")) { setOfflineQueue(getOfflineQueue().filter(x => x._offlineId !== b.dataset.delOffline)); loadAppointments(); } }; });
}
async function refresh() {
  await loadServices();
  await loadBookingRequests();
  await loadAppointments();
  await loadBusinessHours();
  await loadSpecialDays();
  await loadClients();
}

function show(on) {
  $("loginPanel").hidden = on;
  $("app").hidden = !on;
  $("connectionLabel").textContent = on ? "Συνδεδεμένο online" : "Απαιτείται σύνδεση";
}

$("loginForm").onsubmit = async e => {
  e.preventDefault();
  msg("loginMsg", "Γίνεται σύνδεση…");
  let r = await db.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
  if (r.error) msg("loginMsg", "Σφάλμα σύνδεσης: " + r.error.message);
};

$("logout").onclick = async () => { await db.auth.signOut(); };
$("refreshRequests").onclick = () => { msg("requestsMsg", "Ανανέωση…"); loadBookingRequests().then(() => msg("requestsMsg", "")).catch(e => msg("requestsMsg", e.message)); };
$("day").onchange = () => loadAppointments().catch(e => alert(e.message));

$("appointmentForm").onsubmit = async e => {
  e.preventDefault();
  msg("appointmentMsg", "Αποθήκευση…");
  let s = services.find(x => String(x.id) === $("service").value);
  if (!s) { msg("appointmentMsg", "Δεν υπάρχει ενεργή υπηρεσία."); return; }
  const payload = {
    customer_name: $("customer").value.trim(), phone: $("phone").value.trim() || null,
    service_id: s.id, service_name: s.name, service_price: s.price,
    starts_at: new Date($("day").value + "T" + $("time").value + ":00").toISOString(),
    status: $("status").value, notes: $("notes").value.trim() || null
  };
  if (!navigator.onLine) {
    const q = getOfflineQueue(); q.push(Object.assign({ _offlineId: "off_" + Date.now() }, payload)); setOfflineQueue(q);
    e.target.reset(); $("time").value = "09:00"; msg("appointmentMsg", "Αποθηκεύτηκε offline!"); await loadAppointments(); return;
  }
  let r = await db.from("appointments").insert(payload);
  if (r.error) { msg("appointmentMsg", "Σφάλμα: " + r.error.message); return; }
  e.target.reset(); $("time").value = "09:00"; msg("appointmentMsg", "Το ραντεβού αποθηκεύτηκε."); await loadAppointments();
};

$("serviceForm").onsubmit = async e => {
  e.preventDefault();
  let id = $("serviceId").value;
  let v = { name: $("serviceName").value.trim(), price: Number($("servicePrice").value), duration_minutes: Number($("serviceDuration").value), is_active: $("serviceActive").checked };
  let r = id ? await db.from("services").update(v).eq("id", id) : await db.from("services").insert(v);
  if (r.error) { msg("serviceMsg", "Σφάλμα: " + r.error.message); return; }
  e.target.reset(); $("serviceId").value = ""; $("saveService").textContent = "Αποθήκευση υπηρεσίας"; msg("serviceMsg", "Η υπηρεσία αποθηκεύτηκε."); await loadServices();
};

$("clearService").onclick = () => { $("serviceForm").reset(); $("serviceId").value = ""; $("saveService").textContent = "Αποθήκευση υπηρεσίας"; msg("serviceMsg", ""); };

const WEEKDAYS = [
  { day: 1, name: "Δευτέρα", s1: "09:00", e1: "14:00", s2: "17:00", e2: "21:00", open: true },
  { day: 2, name: "Τρίτη", s1: "09:00", e1: "14:00", s2: "17:00", e2: "21:00", open: true },
  { day: 3, name: "Τετάρτη", s1: "09:00", e1: "14:00", s2: "", e2: "", open: true },
  { day: 4, name: "Πέμπτη", s1: "09:00", e1: "14:00", s2: "17:00", e2: "21:00", open: true },
  { day: 5, name: "Παρασκευή", s1: "09:00", e1: "14:00", s2: "17:00", e2: "21:00", open: true },
  { day: 6, name: "Σάββατο", s1: "09:00", e1: "14:00", s2: "", e2: "", open: true },
  { day: 0, name: "Κυριακή", s1: "09:00", e1: "14:00", s2: "", e2: "", open: false }
];

async function loadBusinessHours() {
  let r = await db.from("business_hours").select("id,weekday,start_time,end_time,is_open").order("id");
  let rows = r.data || [];
  const list = $("hoursList");
  list.style.display = "grid"; list.style.gridTemplateColumns = "1fr"; list.style.gap = "10px";
  list.innerHTML = WEEKDAYS.map(w => {
    const dayRows = rows.filter(x => Number(x.weekday) === w.day);
    const isOpen = dayRows.length ? dayRows.some(x => x.is_open) : w.open;
    const openShifts = dayRows.filter(x => x.is_open);
    const s1 = openShifts[0] ? String(openShifts[0].start_time).slice(0, 5) : w.s1;
    const e1 = openShifts[0] ? String(openShifts[0].end_time).slice(0, 5) : w.e1;
    const s2 = openShifts[1] ? String(openShifts[1].start_time).slice(0, 5) : (dayRows.length ? "" : w.s2);
    const e2 = openShifts[1] ? String(openShifts[1].end_time).slice(0, 5) : (dayRows.length ? "" : w.e2);
    return `<div class="service-item" data-weekday="${w.day}" style="display:grid;gap:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;"><strong>${w.name}</strong>
      <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" class="hr-open" ${isOpen ? "checked" : ""}> Ανοιχτό</label></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"><label>1η βάρδια Από<input type="time" class="hr-s1" value="${s1}"></label><label>Έως<input type="time" class="hr-e1" value="${e1}"></label></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"><label>2η βάρδια Από<input type="time" class="hr-s2" value="${s2}"></label><label>Έως<input type="time" class="hr-e2" value="${e2}"></label></div></div>`;
  }).join("");
}

$("hoursForm").onsubmit = async e => {
  e.preventDefault();
  msg("hoursMsg", "Αποθήκευση…");
  const newRows = [];
  document.querySelectorAll("[data-weekday]").forEach(el => {
    const day = Number(el.dataset.weekday);
    const isOpen = el.querySelector(".hr-open").checked;
    const s1 = el.querySelector(".hr-s1").value, e1 = el.querySelector(".hr-e1").value;
    const s2 = el.querySelector(".hr-s2").value, e2 = el.querySelector(".hr-e2").value;
    if (!isOpen) newRows.push({ weekday: day, start_time: "09:00", end_time: "14:00", is_open: false });
    else {
      if (s1 && e1 && e1 > s1) newRows.push({ weekday: day, start_time: s1, end_time: e1, is_open: true });
      if (s2 && e2 && e2 > s2) newRows.push({ weekday: day, start_time: s2, end_time: e2, is_open: true });
    }
  });
  await db.from("business_hours").delete().gte("id", 0);
  const ins = await db.from("business_hours").insert(newRows);
  msg("hoursMsg", ins.error ? "Σφάλμα: " + ins.error.message : "Το ωράριο αποθηκεύτηκε!");
  await loadBusinessHours();
};

if ($("specialIsOpen")) $("specialIsOpen").onchange = () => { $("specialTimeFields").hidden = !$("specialIsOpen").checked; };

async function loadSpecialDays() {
  const r = await db.from("special_days").select("id,special_date,label,is_open,start_time,end_time").order("special_date");
  const rows = r.data || [];
  if ($("specialEmpty")) $("specialEmpty").hidden = rows.length > 0;
  if ($("specialDaysList")) {
    $("specialDaysList").innerHTML = rows.map(d => `<div class="service-item" style="display:flex;justify-content:space-between;align-items:center;">
      <div><strong>${d.special_date}${d.label ? " · " + esc(d.label) : ""}</strong><small style="display:block;">${d.is_open ? String(d.start_time).slice(0,5) + "–" + String(d.end_time).slice(0,5) : "Κλειστά"}</small></div>
      <button type="button" class="delete" data-del-special="${d.id}">Διαγραφή</button></div>`).join("");
    document.querySelectorAll("[data-del-special]").forEach(b => { b.onclick = async () => { if (confirm("Να διαγραφεί;")) { await db.from("special_days").delete().eq("id", b.dataset.delSpecial); loadSpecialDays(); } }; });
  }
}

if ($("specialDayForm")) {
  $("specialDayForm").onsubmit = async e => {
    e.preventDefault();
    const is_open = $("specialIsOpen").checked;
    const up = await db.from("special_days").upsert({
      special_date: $("specialDate").value, label: $("specialLabel").value.trim() || null,
      is_open, start_time: is_open ? $("specialStart").value : null, end_time: is_open ? $("specialEnd").value : null
    }, { onConflict: "special_date" });
    msg("specialMsg", up.error ? "Σφάλμα: " + up.error.message : "Αποθηκεύτηκε!");
    e.target.reset(); $("specialTimeFields").hidden = true; await loadSpecialDays();
  };
}

let allClients = [];
const getHiddenClients = () => { try { return JSON.parse(localStorage.getItem("dpl_hidden_clients_v1") || "[]"); } catch (_) { return []; } };
const addHiddenClient = k => { const l = getHiddenClients(); if (!l.includes(k)) { l.push(k); try { localStorage.setItem("dpl_hidden_clients_v1", JSON.stringify(l)); } catch (_) {} } };

async function loadClients() {
  const [appRes, cliRes] = await Promise.all([
    db.from("appointments").select("customer_name,phone,service_name,starts_at,notes").order("starts_at", { ascending: false }),
    db.from("clients").select("id,name,phone,notes").order("name")
  ]);
  const map = new Map();
  (cliRes.data || []).forEach(c => {
    const k = c.phone ? c.phone.replace(/\s+/g, "") : c.name.toLowerCase();
    if (k) map.set(k, { clientId: c.id, name: c.name, phone: c.phone || "", visits: 0, lastDate: null, services: [], notes: c.notes ? [c.notes] : [] });
  });
  (appRes.data || []).forEach(a => {
    const k = a.phone ? a.phone.replace(/\s+/g, "") : String(a.customer_name || "").toLowerCase();
    if (!k) return;
    if (!map.has(k)) map.set(k, { clientId: null, name: a.customer_name, phone: a.phone || "", visits: 0, lastDate: a.starts_at, services: [], notes: [] });
    const c = map.get(k); c.visits += 1; if (!c.lastDate) c.lastDate = a.starts_at;
    if (a.service_name && !c.services.includes(a.service_name)) c.services.push(a.service_name);
    if (a.notes && !c.notes.includes(a.notes)) c.notes.push(a.notes);
  });
  allClients = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "el"));
  renderClients($("clientSearch") ? $("clientSearch").value : "");
}

function renderClients(query) {
  const q = String(query || "").trim().toLowerCase();
  const hidden = getHiddenClients();
  const filtered = allClients.filter(c => {
    const k = c.phone ? c.phone.replace(/\s+/g, "") : c.name.toLowerCase();
    if (!c.clientId && hidden.includes(k)) return false;
    return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
  });
  if ($("clientsCount")) $("clientsCount").textContent = filtered.length;
  if ($("clientsEmpty")) $("clientsEmpty").hidden = filtered.length > 0;
  if ($("clientList")) {
    $("clientList").innerHTML = filtered.map((c, idx) =>
      `<div class="service-item" style="display:grid;gap:4px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>${esc(c.name)}</strong>
          <div style="display:flex;gap:6px;">
            <button type="button" class="secondary" data-book-client="${idx}">＋ Ραντεβού</button>
            <button type="button" class="delete" data-del-any-client="${idx}">Διαγραφή</button>
          </div>
        </div>
        <small>${c.phone ? esc(c.phone) + " · " : ""}${c.visits} επισκέψεις</small>
      </div>`
    ).join("");

    document.querySelectorAll("[data-book-client]").forEach(btn => {
      btn.onclick = () => {
        const c = filtered[Number(btn.dataset.bookClient)];
        if (!c) return;
        $("customer").value = c.name;
        $("phone").value = c.phone;
        if (typeof openPage === "function") openPage("appointments");
      };
    });

    document.querySelectorAll("[data-del-any-client]").forEach(btn => {
      btn.onclick = async () => {
        const c = filtered[Number(btn.dataset.delAnyClient)];
        if (!c || !confirm(`Να διαγραφεί ο πελάτης «${c.name}»;`)) return;
        const k = c.phone ? c.phone.replace(/\s+/g, "") : c.name.toLowerCase();
        addHiddenClient(k);
        if (c.clientId) await db.from("clients").delete().eq("id", c.clientId);
        msg("clientMsg", "Ο πελάτης διαγράφηκε.");
        await loadClients();
      };
    });
  }
}

if ($("clientSearch")) $("clientSearch").oninput = e => renderClients(e.target.value);

if ($("clientForm")) {
  $("clientForm").onsubmit = async e => {
    e.preventDefault();
    const ins = await db.from("clients").insert({
      name: $("newClientName").value.trim(),
      phone: $("newClientPhone").value.trim() || null,
      notes: $("newClientNotes").value.trim() || null
    });
    msg("clientMsg", ins.error ? "Σφάλμα: " + ins.error.message : "Ο πελάτης προστέθηκε!");
    e.target.reset();
    await loadClients();
  };
}

db.auth.onAuthStateChange(async (_e, session) => {
  show(!!session);
  if (session) {
    enableBookingAlerts();
    try { await refresh(); } catch (e) { alert(e.message); }
  }
});

(async () => {
  let r = await db.auth.getSession();
  show(!!r.data.session);
  if (r.data.session) {
    enableBookingAlerts();
    try { await refresh(); } catch (e) { alert(e.message); }
  }
})();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

