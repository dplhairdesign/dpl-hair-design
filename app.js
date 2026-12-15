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
  return new Date(iso).toLocaleTimeString("el-GR", {
    hour: "2-digit", minute: "2-digit"
  });
}

function formatReqDate(iso) {
  return new Date(iso).toLocaleDateString("el-GR", {
    weekday: "short", day: "numeric", month: "short"
  });
}

function localDayFromIso(iso) {
  const d = new Date(iso);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

document.addEventListener("click", async () => {
  try {
    if (!notificationAudio) {
      notificationAudio = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (notificationAudio.state === "suspended") {
      await notificationAudio.resume();
    }
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
  } catch (e) {
    console.log("Ειδοποιήσεις:", e);
  }
}, { once: true });

function playBookingSound() {
  if (!notificationAudio || notificationAudio.state !== "running") return;
  const oscillator = notificationAudio.createOscillator();
  const gain = notificationAudio.createGain();
  oscillator.connect(gain);
  gain.connect(notificationAudio.destination);
  oscillator.frequency.value = 880;
  gain.gain.value = 0.18;
  oscillator.start();
  oscillator.stop(notificationAudio.currentTime + 0.45);
}

function enableBookingAlerts() {
  if (bookingChannel) return;
  bookingChannel = db.channel("new-booking-requests")
    .on("postgres_changes", {
      event: "INSERT",
      schema: "public",
      table: "booking_requests"
    }, async payload => {
      const request = payload.new;
      playBookingSound();
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("DPL Hair Design", {
          body: "Νέο αίτημα ραντεβού από " + request.customer_name
        });
      }
      await loadBookingRequests();
      alert("Νέο αίτημα ραντεβού από " + request.customer_name);
    })
    .subscribe(status => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        $("connectionLabel").textContent = "Πρόβλημα ειδοποιήσεων";
      }
    });
}

async function loadServices() {
  let r = await db.from("services")
    .select("id,name,price,duration_minutes,is_active")
    .order("id");
  if (r.error) throw r.error;
  services = r.data || [];

  $("service").innerHTML = services
    .filter(s => s.is_active)
    .map(s => `<option value="${s.id}">${esc(s.name)} — ${Number(s.price).toFixed(2)} € · ${s.duration_minutes}΄</option>`)
    .join("");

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
      $("serviceId").value = s.id;
      $("serviceName").value = s.name;
      $("servicePrice").value = s.price;
      $("serviceDuration").value = s.duration_minutes;
      $("serviceActive").checked = s.is_active;
      $("saveService").textContent = "Ενημέρωση υπηρεσίας";
      $("serviceForm").scrollIntoView({ behavior: "smooth", block: "center" });
    };
  });
}

async function loadBookingRequests() {
  let r = await db.from("booking_requests")
    .select("id,customer_name,phone,service_name,requested_at,notes,status,created_at")
    .eq("status", "pending")
    .order("requested_at", { ascending: true });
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

  document.querySelectorAll("[data-approve]").forEach(b => {
    b.onclick = () => handleApproveRequest(b.dataset.approve, b);
  });
  document.querySelectorAll("[data-reject]").forEach(b => {
    b.onclick = () => handleRejectRequest(b.dataset.reject, b);
  });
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
    if (fresh.data.status !== "pending") {
      msg("requestsMsg", "Το αίτημα έχει ήδη διεκπεραιωθεί.");
      await loadBookingRequests();
      return;
    }

    const matchedService = services.find(
      s => s.name.trim().toLowerCase() === String(req.service_name || "").trim().toLowerCase()
    );
    const reqDuration = matchedService ? Number(matchedService.duration_minutes) : 30;
    const reqPrice = matchedService ? Number(matchedService.price) : 0;
    const reqServiceId = matchedService ? matchedService.id : null;

    const reqDay = localDayFromIso(req.requested_at);
    const [dayStart, dayEnd] = dateRange(reqDay);
    const existing = await db.from("appointments")
      .select("id,customer_name,service_name,starts_at,status")
      .gte("starts_at", dayStart)
      .lt("starts_at", dayEnd);
    if (existing.error) throw existing.error;

    const reqStartMs = new Date(req.requested_at).getTime();
    const reqEndMs = reqStartMs + reqDuration * 60000;

    const conflict = (existing.data || []).find(a => {
      const aService = services.find(
        s => s.name.trim().toLowerCase() === String(a.service_name || "").trim().toLowerCase()
      );
      const aDur = aService ? Number(aService.duration_minutes) : 30;
      const aStartMs = new Date(a.starts_at).getTime();
      const aEndMs = aStartMs + aDur * 60000;
      return reqStartMs < aEndMs && reqEndMs > aStartMs;
    });

    if (conflict) {
      const ok = confirm(
        `Προσοχή! Υπάρχει ήδη ραντεβού στις ${time(conflict.starts_at)} (${conflict.customer_name} - ${conflict.service_name}) που συμπίπτει χρονικά.\n\nΘέλεις να εγκρίνεις παρ' όλα αυτά το αίτημα;`
      );
      if (!ok) {
        msg("requestsMsg", "Η έγκριση ακυρώθηκε λόγω σύγκρουσης ώρας.");
        card.querySelectorAll("button").forEach(b => b.disabled = false);
        return;
      }
    }

    const ins = await db.from("appointments").insert({
      customer_name: req.customer_name,
      phone: req.phone || null,
      service_id: reqServiceId,
      service_name: req.service_name,
      service_price: reqPrice,
      starts_at: req.requested_at,
      status: "confirmed",
      notes: req.notes || null
    });
    if (ins.error) throw ins.error;

    const upd = await db.from("booking_requests").update({ status: "approved" }).eq("id", req.id);
    if (upd.error) throw upd.error;

    msg("requestsMsg", `Το ραντεβού για ${req.customer_name} εγκρίθηκε!`);
    await loadBookingRequests();
    if ($("day").value === reqDay) await loadAppointments();
  } catch (e) {
    msg("requestsMsg", "Σφάλμα έγκρισης: " + e.message);
    card.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

async function handleRejectRequest(reqId, btn) {
  const req = pendingRequests.find(x => String(x.id) === String(reqId));
  if (!req) return;
  if (!confirm(`Να απορριφθεί το αίτημα του/της ${req.customer_name};`)) return;

  const card = btn.closest("article");
  card.querySelectorAll("button").forEach(b => b.disabled = true);
  msg("requestsMsg", "Ενημέρωση…");

  try {
    const upd = await db.from("booking_requests").update({ status: "rejected" }).eq("id", req.id);
    if (upd.error) throw upd.error;
    msg("requestsMsg", `Το αίτημα του/της ${req.customer_name} απορρίφθηκε.`);
    await loadBookingRequests();
  } catch (e) {
    msg("requestsMsg", "Σφάλμα απόρριψης: " + e.message);
    card.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

const OFFLINE_QUEUE_KEY = "dpl_offline_appointments_v1";
const OFFLINE_CACHE_KEY = "dpl_offline_cache_v1";

function getOfflineQueue() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || "[]"); } catch (_) { return []; }
}

function setOfflineQueue(list) {
  try { localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list)); } catch (_) {}
}

function saveOfflineCache(patch) {
  try {
    const prev = JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || "{}");
    localStorage.setItem(OFFLINE_CACHE_KEY, JSON.stringify(Object.assign(prev, patch)));
  } catch (_) {}
}

function readOfflineCache() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_CACHE_KEY) || "{}"); } catch (_) { return {}; }
}

async function updateMonthRevenue(dayVal) {
  try {
    if (!navigator.onLine) return;
    const parts = dayVal.split("-");
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const firstDay = new Date(y, m - 1, 1, 0, 0, 0).toISOString();
    const nextMonth = new Date(y, m, 1, 0, 0, 0).toISOString();

    const r = await db.from("appointments")
      .select("service_price,status")
      .gte("starts_at", firstDay)
      .lt("starts_at", nextMonth);

    if (r.error) return;
    const total = (r.data || [])
      .filter(a => a.status !== "cancelled")
      .reduce((sum, a) => sum + Number(a.service_price || 0), 0);

    if ($("monthRevenue")) $("monthRevenue").textContent = total.toFixed(2) + " €";
  } catch (_) {}
}

async function moveAppointment(appt) {
  const curDay = localDayFromIso(appt.starts_at);
  const curTime = new Date(appt.starts_at).toTimeString().slice(0, 5);

  const newDay = prompt(`Νέα ημερομηνία για ${appt.customer_name} (μορφή ΕΕΕΕ-ΜΜ-ΗΗ):`, curDay);
  if (!newDay) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDay.trim())) {
    alert("Λάθος μορφή ημερομηνίας. Χρησιμοποίησε ΕΕΕΕ-ΜΜ-ΗΗ (π.χ. 2026-12-16).");
    return;
  }

  const newTime = prompt(`Νέα ώρα για ${appt.customer_name} (μορφή ΩΩ:ΛΛ):`, curTime);
  if (!newTime) return;
  if (!/^\d{2}:\d{2}$/.test(newTime.trim())) {
    alert("Λάθος μορφή ώρας. Χρησιμοποίησε ΩΩ:ΛΛ (π.χ. 10:30).");
    return;
  }

  const newStarts = new Date(newDay.trim() + "T" + newTime.trim() + ":00");
  if (Number.isNaN(newStarts.getTime())) {
    alert("Μη έγκυρη ημερομηνία ή ώρα.");
    return;
  }

  try {
    const [dStart, dEnd] = dateRange(newDay.trim());
    const existing = await db.from("appointments")
      .select("id,customer_name,service_name,starts_at")
      .gte("starts_at", dStart).lt("starts_at", dEnd);

    const aSrv = services.find(s => s.name.trim().toLowerCase() === String(appt.service_name || "").trim().toLowerCase());
    const dur = aSrv ? Number(aSrv.duration_minutes) : 30;
    const startMs = newStarts.getTime();
    const endMs = startMs + dur * 60000;

    const conflict = (existing.data || []).find(other => {
      if (String(other.id) === String(appt.id)) return false;
      const oSrv = services.find(s => s.name.trim().toLowerCase() === String(other.service_name || "").trim().toLowerCase());
      const oDur = oSrv ? Number(oSrv.duration_minutes) : 30;
      const oStart = new Date(other.starts_at).getTime();
      const oEnd = oStart + oDur * 60000;
      return startMs < oEnd && endMs > oStart;
    });

    if (conflict) {
      const ok = confirm(`Προσοχή! Υπάρχει ήδη ραντεβού στις ${time(conflict.starts_at)} (${conflict.customer_name}). Να μεταφερθεί παρ' όλα αυτά;`);
      if (!ok) return;
    }

    const upd = await db.from("appointments")
      .update({ starts_at: newStarts.toISOString() })
      .eq("id", appt.id);

    if (upd.error) throw upd.error;
    msg("appointmentMsg", `Το ραντεβού μεταφέρθηκε (${newDay.trim()} στις ${newTime.trim()}).`);
    await loadAppointments();
  } catch (e) {
    alert("Σφάλμα μεταφοράς: " + e.message);
  }
}

async function loadAppointments() {
  const dayVal = $("day").value;
  let [start, end] = dateRange(dayVal);
  let rows = [];

  try {
    if (!navigator.onLine) throw new Error("offline");
    let r = await db.from("appointments")
      .select("id,customer_name,phone,service_name,service_price,starts_at,status,notes")
      .gte("starts_at", start).lt("starts_at", end).order("starts_at");
    if (r.error) throw r.error;
    rows = r.data || [];
    const cache = readOfflineCache();
    cache["appts_" + dayVal] = rows;
    saveOfflineCache(cache);
  } catch (_) {
    const cache = readOfflineCache();
    rows = cache["appts_" + dayVal] || [];
  }

  const queuedForDay = getOfflineQueue().filter(q => localDayFromIso(q.starts_at) === dayVal);
  const combined = rows.concat(queuedForDay).sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));

  $("count").textContent = combined.length;
  const dayTotal = combined.reduce((sum, a) => sum + Number(a.service_price || 0), 0);
  if ($("dayRevenue")) $("dayRevenue").textContent = dayTotal.toFixed(2) + " €";
  updateMonthRevenue(dayVal);

  $("dayLabel").textContent = new Date(dayVal + "T12:00:00")
    .toLocaleDateString("el-GR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  $("appointments").innerHTML = combined.map(a => {
    const isOffline = Boolean(a._offlineId);
    const delAttr = isOffline ? `data-del-offline="${a._offlineId}"` : `data-del="${a.id}"`;
    const moveBtn = isOffline ? "" : `<button type="button" class="secondary" data-move="${a.id}">Μεταφορά</button>`;
    const tagText = isOffline ? "Offline · Αναμονή" : (a.status === "pending" ? "Εκκρεμεί" : "Επιβεβαιωμένο");
    const tagClass = isOffline ? "pending" : (a.status === "pending" ? "pending" : "confirmed");
    return `<article class="appointment">
      <time>${time(a.starts_at)}</time>
      <div>
        <strong>${esc(a.customer_name)}</strong>
        <small>${esc(a.service_name)} · ${Number(a.service_price || 0).toFixed(2)} €${a.phone ? " · " + esc(a.phone) : ""}${a.notes ? " · " + esc(a.notes) : ""}</small>
        <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap;">
          ${moveBtn}
          <button type="button" class="delete" ${delAttr}>Διαγραφή</button>
        </div>
      </div>
      <span class="tag ${tagClass}">${tagText}</span>
    </article>`;
  }).join("");

  $("empty").hidden = combined.length > 0;

  document.querySelectorAll("[data-move]").forEach(b => {
    b.onclick = () => {
      if (!navigator.onLine) {
        alert("Η μεταφορά ραντεβού απαιτεί σύνδεση στο Internet.");
        return;
      }
      const appt = combined.find(x => String(x.id) === String(b.dataset.move));
      if (appt) moveAppointment(appt);
    };
  });

  document.querySelectorAll("[data-del]").forEach(b => {
    b.onclick = async () => {
      if (!navigator.onLine) {
        alert("Η διαγραφή αποθηκευμένων online ραντεβού απαιτεί σύνδεση στο Internet.");
        return;
      }
      if (confirm("Να διαγραφεί το ραντεβού;")) {
        let d = await db.from("appointments").delete().eq("id", b.dataset.del);
        if (d.error) alert(d.error.message);
        else loadAppointments();
      }
    };
  });

  document.querySelectorAll("[data-del-offline]").forEach(b => {
    b.onclick = async () => {
      if (confirm("Να διαγραφεί το offline ραντεβού;")) {
        const next = getOfflineQueue().filter(x => x._offlineId !== b.dataset.delOffline);
        setOfflineQueue(next);
        await loadAppointments();
      }
    };
  });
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

$("logout").onclick = async () => {
  let r = await db.auth.signOut();
  if (r.error) alert(r.error.message);
};

$("refreshRequests").onclick = () => {
  msg("requestsMsg", "Ανανέωση…");
  loadBookingRequests().then(() => msg("requestsMsg", "")).catch(e => msg("requestsMsg", "Σφάλμα: " + e.message));
};

$("day").onchange = () => loadAppointments().catch(e => alert(e.message));

$("appointmentForm").onsubmit = async e => {
  e.preventDefault();
  msg("appointmentMsg", "Αποθήκευση…");
  let s = services.find(x => String(x.id) === $("service").value);
  if (!s) {
    const cachedServices = readOfflineCache().services || [];
    s = cachedServices.find(x => String(x.id) === $("service").value);
  }
  if (!s) { msg("appointmentMsg", "Δεν υπάρχει ενεργή υπηρεσία."); return; }

  let starts = new Date($("day").value + "T" + $("time").value + ":00").toISOString();
  const payload = {
    customer_name: $("customer").value.trim(),
    phone: $("phone").value.trim() || null,
    service_id: s.id,
    service_name: s.name,
    service_price: s.price,
    starts_at: starts,
    status: $("status").value,
    notes: $("notes").value.trim() || null
  };

  if (!navigator.onLine) {
    const q = getOfflineQueue();
    q.push(Object.assign({ _offlineId: "off_" + Date.now() }, payload));
    setOfflineQueue(q);
    e.target.reset();
    $("time").value = "09:00";
    msg("appointmentMsg", "Αποθηκεύτηκε offline! Θα συγχρονιστεί μόλις βρεθεί Internet.");
    await loadAppointments();
    return;
  }

  let r = await db.from("appointments").insert(payload);
  if (r.error) {
    if (!navigator.onLine || String(r.error.message || "").toLowerCase().includes("fetch")) {
      const q = getOfflineQueue();
      q.push(Object.assign({ _offlineId: "off_" + Date.now() }, payload));
      setOfflineQueue(q);
      e.target.reset();
      $("time").value = "09:00";
      msg("appointmentMsg", "Χάθηκε η σύνδεση — αποθηκεύτηκε offline για αυτόματο συγχρονισμό.");
      await loadAppointments();
      return;
    }
    msg("appointmentMsg", "Σφάλμα: " + r.error.message);
    return;
  }

  e.target.reset();
  $("time").value = "09:00";
  msg("appointmentMsg", "Το ραντεβού αποθηκεύτηκε online.");
  await loadAppointments();
};

$("serviceForm").onsubmit = async e => {
  e.preventDefault();
  msg("serviceMsg", "Αποθήκευση…");
  let id = $("serviceId").value;
  let v = {
    name: $("serviceName").value.trim(),
    price: Number($("servicePrice").value),
    duration_minutes: Number($("serviceDuration").value),
    is_active: $("serviceActive").checked
  };
  let r = id ? await db.from("services").update(v).eq("id", id) : await db.from("services").insert(v);
  if (r.error) { msg("serviceMsg", "Σφάλμα: " + r.error.message); return; }
  e.target.reset();
  $("serviceId").value = "";
  $("saveService").textContent = "Αποθήκευση υπηρεσίας";
  msg("serviceMsg", "Η υπηρεσία αποθηκεύτηκε.");
  await loadServices();
};

$("clearService").onclick = () => {
  $("serviceForm").reset();
  $("serviceId").value = "";
  $("saveService").textContent = "Αποθήκευση υπηρεσίας";
  msg("serviceMsg", "");
};

db.auth.onAuthStateChange(async (_event, session) => {
  show(!!session);
  if (session) {
    enableBookingAlerts();
    try { await refresh(); } catch (e) { alert("Σφάλμα φόρτωσης: " + e.message); }
  } else if (bookingChannel) {
    db.removeChannel(bookingChannel);
    bookingChannel = null;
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
  if (r.error) throw r.error;
  let rows = r.data || [];

  if (!rows.length) {
    const seed = [];
    WEEKDAYS.forEach(w => {
      if (!w.open) {
        seed.push({ weekday: w.day, start_time: "09:00", end_time: "14:00", is_open: false });
      } else {
        seed.push({ weekday: w.day, start_time: w.s1, end_time: w.e1, is_open: true });
        if (w.s2 && w.e2) {
          seed.push({ weekday: w.day, start_time: w.s2, end_time: w.e2, is_open: true });
        }
      }
    });
    const ins = await db.from("business_hours").insert(seed);
    if (!ins.error) {
      r = await db.from("business_hours").select("id,weekday,start_time,end_time,is_open").order("id");
      rows = r.data || [];
    }
  }

  const list = $("hoursList");
  list.style.display = "grid";
  list.style.gridTemplateColumns = "repeat(auto-fit, minmax(260px, 1fr))";
  list.style.gap = "12px";

  list.innerHTML = WEEKDAYS.map(w => {
    const dayRows = rows.filter(x => Number(x.weekday) === w.day);
    const isOpen = dayRows.length ? dayRows.some(x => x.is_open) : w.open;
    const openShifts = dayRows.filter(x => x.is_open);
    const s1 = openShifts[0] ? String(openShifts[0].start_time).slice(0, 5) : w.s1;
    const e1 = openShifts[0] ? String(openShifts[0].end_time).slice(0, 5) : w.e1;
    const s2 = openShifts[1] ? String(openShifts[1].start_time).slice(0, 5) : (dayRows.length ? "" : w.s2);
    const e2 = openShifts[1] ? String(openShifts[1].end_time).slice(0, 5) : (dayRows.length ? "" : w.e2);

    return `<div class="service-item" data-weekday="${w.day}" style="display:grid;gap:8px;min-width:0;width:100%;box-sizing:border-box;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${w.name}</strong>
        <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" class="hr-open" ${isOpen ? "checked" : ""}> Ανοιχτό</label>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <label style="min-width:0;">1η βάρδια Από<input type="time" class="hr-s1" value="${s1}" style="width:100%;box-sizing:border-box;"></label>
        <label style="min-width:0;">Έως<input type="time" class="hr-e1" value="${e1}" style="width:100%;box-sizing:border-box;"></label>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <label style="min-width:0;">2η βάρδια Από<input type="time" class="hr-s2" value="${s2}" style="width:100%;box-sizing:border-box;"></label>
        <label style="min-width:0;">Έως<input type="time" class="hr-e2" value="${e2}" style="width:100%;box-sizing:border-box;"></label>
      </div>
    </div>`;
  }).join("");
}


$("hoursForm").onsubmit = async e => {
  e.preventDefault();
  msg("hoursMsg", "Αποθήκευση ωραρίου…");

  try {
    const newRows = [];
    document.querySelectorAll("[data-weekday]").forEach(el => {
      const day = Number(el.dataset.weekday);
      const isOpen = el.querySelector(".hr-open").checked;
      const s1 = el.querySelector(".hr-s1").value;
      const e1 = el.querySelector(".hr-e1").value;
      const s2 = el.querySelector(".hr-s2").value;
      const e2 = el.querySelector(".hr-e2").value;

      if (!isOpen) {
        newRows.push({ weekday: day, start_time: "09:00", end_time: "14:00", is_open: false });
      } else {
        if (s1 && e1 && e1 > s1) {
          newRows.push({ weekday: day, start_time: s1, end_time: e1, is_open: true });
        }
        if (s2 && e2 && e2 > s2) {
          newRows.push({ weekday: day, start_time: s2, end_time: e2, is_open: true });
        }
        if (!newRows.some(r => r.weekday === day)) {
          throw new Error("Συμπλήρωσε έγκυρη 1η βάρδια για όλες τις ανοιχτές ημέρες.");
        }
      }
    });

    const del = await db.from("business_hours").delete().gte("id", 0);
    if (del.error) throw del.error;

    const ins = await db.from("business_hours").insert(newRows);
    if (ins.error) throw ins.error;

    msg("hoursMsg", "Το ωράριο αποθηκεύτηκε!");
    await loadBusinessHours();
  } catch (err) {
    msg("hoursMsg", "Σφάλμα: " + err.message);
  }
};

let allClients = [];

async function loadClients() {
  const [appRes, cliRes] = await Promise.all([
    db.from("appointments").select("customer_name,phone,service_name,starts_at,status,notes").order("starts_at", { ascending: false }),
    db.from("clients").select("id,name,phone,notes,created_at").order("name")
  ]);

  if (appRes.error) throw appRes.error;

  const map = new Map();

  (cliRes.data || []).forEach(c => {
    const rawName = String(c.name || "").trim();
    const rawPhone = String(c.phone || "").trim();
    const key = rawPhone ? rawPhone.replace(/\s+/g, "") : rawName.toLowerCase();
    if (!key) return;

    map.set(key, {
      clientId: c.id,
      name: rawName,
      phone: rawPhone,
      visits: 0,
      lastDate: null,
      services: [],
      notes: c.notes ? [String(c.notes).trim()] : []
    });
  });

  (appRes.data || []).forEach(a => {
    const rawName = String(a.customer_name || "").trim();
    const rawPhone = String(a.phone || "").trim();
    const key = rawPhone ? rawPhone.replace(/\s+/g, "") : rawName.toLowerCase();
    if (!key) return;

    if (!map.has(key)) {
      map.set(key, {
        clientId: null,
        name: rawName,
        phone: rawPhone,
        visits: 0,
        lastDate: a.starts_at,
        services: [],
        notes: []
      });
    }

    const c = map.get(key);
    c.visits += 1;
    if (!c.lastDate) c.lastDate = a.starts_at;
    if (!c.name && rawName) c.name = rawName;
    if (!c.phone && rawPhone) c.phone = rawPhone;
    if (a.service_name && !c.services.includes(a.service_name)) {
      c.services.push(a.service_name);
    }
    if (a.notes && !c.notes.includes(a.notes)) {
      c.notes.push(a.notes);
    }
  });

  allClients = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, "el"));
  renderClients($("clientSearch") ? $("clientSearch").value : "");
}

function renderClients(query) {
function getHiddenClients() {
  try { return JSON.parse(localStorage.getItem("dpl_hidden_clients_v1") || "[]"); } catch (_) { return []; }
}

function addHiddenClient(key) {
  const list = getHiddenClients();
  if (!list.includes(key)) {
    list.push(key);
    try { localStorage.setItem("dpl_hidden_clients_v1", JSON.stringify(list)); } catch (_) {}
  }
}

function renderClients(query) {
  const q = String(query || "").trim().toLowerCase();
  const hiddenKeys = getHiddenClients();

  const filtered = allClients.filter(c => {
    const key = c.phone ? c.phone.replace(/\s+/g, "") : c.name.toLowerCase();
    if (!c.clientId && hiddenKeys.includes(key)) return false;
    return c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q);
  });

  if ($("clientsCount")) $("clientsCount").textContent = filtered.length;
  if ($("clientsEmpty")) $("clientsEmpty").hidden = filtered.length > 0;

  if ($("clientList")) {
    $("clientList").innerHTML = filtered.map((c, idx) => {
      const lastStr = c.lastDate
        ? " · Τελευταία: " + new Date(c.lastDate).toLocaleDateString("el-GR", { day: "numeric", month: "short", year: "numeric" })
        : "";
      const key = c.phone ? c.phone.replace(/\s+/g, "") : c.name.toLowerCase();
      return `<div class="service-item" style="display:grid;gap:4px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <strong>${esc(c.name)}</strong>
          <div style="display:flex;gap:6px;">
            <button type="button" class="secondary" data-book-client="${idx}">＋ Ραντεβού</button>
            <button type="button" class="delete" data-del-any-client="${idx}">Διαγραφή</button>
          </div>
        </div>
        <small>${c.phone ? esc(c.phone) + " · " : ""}${c.visits} ${c.visits === 1 ? "επίσκεψη" : "επισκέψεις"}${lastStr}</small>
        ${c.services.length ? `<small>Υπηρεσίες: ${esc(c.services.join(", "))}</small>` : ""}
        ${c.notes.length ? `<small>Σημειώσεις: ${esc(c.notes.join(" | "))}</small>` : ""}
      </div>`;
    }).join("");

    document.querySelectorAll("[data-book-client]").forEach(btn => {
      btn.onclick = () => {
        const client = filtered[Number(btn.dataset.bookClient)];
        if (!client) return;
        $("customer").value = client.name;
        $("phone").value = client.phone;
        if (typeof openPage === "function") openPage("appointments");
        $("appointmentForm").scrollIntoView({ behavior: "smooth", block: "center" });
      };
    });

    document.querySelectorAll("[data-del-any-client]").forEach(btn => {
      btn.onclick = async () => {
        const client = filtered[Number(btn.dataset.delAnyClient)];
        if (!client) return;
        if (!confirm(`Να διαγραφεί ο πελάτης «${client.name}» από το πελατολόγιο;`)) return;

        const key = client.phone ? client.phone.replace(/\s+/g, "") : client.name.toLowerCase();
        addHiddenClient(key);

        if (client.clientId) {
          const del = await db.from("clients").delete().eq("id", client.clientId);
          if (del.error) {
            alert("Σφάλμα διαγραφής: " + del.error.message);
            return;
          }
        }

        msg("clientMsg", "Ο πελάτης αφαιρέθηκε από το πελατολόγιο.");
        await loadClients();
      };
    });
  }
}

if ($("clientSearch")) {
  $("clientSearch").oninput = e => renderClients(e.target.value);
}

if ($("clientForm")) {
  $("clientForm").onsubmit = async e => {
    e.preventDefault();
    msg("clientMsg", "Αποθήκευση πελάτη…");

    const name = $("newClientName").value.trim();
    const phone = $("newClientPhone").value.trim() || null;
    const notes = $("newClientNotes").value.trim() || null;

    const ins = await db.from("clients").insert({ name, phone, notes });
    if (ins.error) {
      msg("clientMsg", "Σφάλμα: " + ins.error.message);
      return;
    }

    e.target.reset();
    msg("clientMsg", "Ο πελάτης προστέθηκε!");
    await loadClients();
  };
}

if ($("specialIsOpen")) {
  $("specialIsOpen").onchange = () => {
    $("specialTimeFields").hidden = !$("specialIsOpen").checked;
  };
}

async function loadSpecialDays() {
  const r = await db.from("special_days")
    .select("id,special_date,label,is_open,start_time,end_time")
    .order("special_date", { ascending: true });

  if (r.error) throw r.error;
  const rows = r.data || [];

  if ($("specialEmpty")) $("specialEmpty").hidden = rows.length > 0;
  if ($("specialDaysList")) {
    $("specialDaysList").innerHTML = rows.map(d => {
      const dateStr = new Date(d.special_date + "T12:00:00").toLocaleDateString("el-GR", {
        weekday: "short", day: "numeric", month: "short", year: "numeric"
      });
      const statusText = d.is_open
        ? `Ειδικό ωράριο: ${String(d.start_time || "").slice(0, 5)} – ${String(d.end_time || "").slice(0, 5)}`
        : "Κλειστά";
      return `<div class="service-item" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div>
          <strong>${dateStr}${d.label ? " · " + esc(d.label) : ""}</strong>
          <small style="display:block;">${statusText}</small>
        </div>
        <button type="button" class="delete" data-del-special="${d.id}">Διαγραφή</button>
      </div>`;
    }).join("");

    document.querySelectorAll("[data-del-special]").forEach(btn => {
      btn.onclick = async () => {
        if (confirm("Να διαγραφεί αυτή η εξαίρεση;")) {
          const del = await db.from("special_days").delete().eq("id", btn.dataset.delSpecial);
          if (del.error) alert(del.error.message);
          else await loadSpecialDays();
        }
      };
    });
  }
}

if ($("specialDayForm")) {
  $("specialDayForm").onsubmit = async e => {
    e.preventDefault();
    msg("specialMsg", "Αποθήκευση…");

    const special_date = $("specialDate").value;
    const label = $("specialLabel").value.trim() || null;
    const is_open = $("specialIsOpen").checked;
    const start_time = is_open ? $("specialStart").value : null;
    const end_time = is_open ? $("specialEnd").value : null;

    if (is_open && (!start_time || !end_time || end_time <= start_time)) {
      msg("specialMsg", "Συμπλήρωσε έγκυρο ωράριο (Από – Έως).");
      return;
    }

    const up = await db.from("special_days").upsert(
      { special_date, label, is_open, start_time, end_time },
      { onConflict: "special_date" }
    );

    if (up.error) {
      msg("specialMsg", "Σφάλμα: " + up.error.message);
      return;
    }

    e.target.reset();
    $("specialTimeFields").hidden = true;
    msg("specialMsg", "Η εξαίρεση αποθηκεύτηκε!");
    await loadSpecialDays();
  };
}

let knownRequestIds = null;
let pollingTimer = null;

async function unlockAudioAndAlerts(playTest) {
  try {
    if (!notificationAudio) {
      notificationAudio = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (notificationAudio.state === "suspended") {
      await notificationAudio.resume();
    }
    if ("Notification" in window && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    if (playTest) {
      playBookingSound();
      msg("requestsMsg", "Ο ήχος ειδοποιήσεων είναι ενεργός!");
    }
  } catch (e) {
    if (playTest) msg("requestsMsg", "Δεν υποστηρίζεται ήχος σε αυτόν τον browser.");
  }
}

if ($("testSoundBtn")) {
  $("testSoundBtn").onclick = () => unlockAudioAndAlerts(true);
}

async function pollNewBookingRequests() {
  if ($("app").hidden) return;
  try {
    const r = await db.from("booking_requests")
      .select("id,customer_name,status")
      .eq("status", "pending");
    if (r.error) return;

    const current = r.data || [];
    const currentIds = new Set(current.map(x => String(x.id)));

    if (knownRequestIds === null) {
      knownRequestIds = currentIds;
      return;
    }

    const newlyArrived = current.filter(x => !knownRequestIds.has(String(x.id)));
    knownRequestIds = currentIds;

    if (newlyArrived.length > 0) {
      playBookingSound();
      await loadBookingRequests();
      const names = newlyArrived.map(x => x.customer_name).join(", ");
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("DPL Hair Design", { body: "Νέο αίτημα ραντεβού από " + names });
      }
      msg("requestsMsg", "🔔 Νέο αίτημα ραντεβού από: " + names);
    }
  } catch (_) {}
}

if (!pollingTimer) {
  pollingTimer = setInterval(pollNewBookingRequests, 20000);
}

async function syncOfflineAppointments() {
  if (!navigator.onLine) return;
  const queue = getOfflineQueue();
  if (!queue.length) return;

  const remaining = [];
  let syncedCount = 0;

  for (const item of queue) {
    try {
      const reqDay = localDayFromIso(item.starts_at);
      const [dayStart, dayEnd] = dateRange(reqDay);
      const existing = await db.from("appointments")
        .select("customer_name,service_name,starts_at")
        .gte("starts_at", dayStart).lt("starts_at", dayEnd);

      const sService = services.find(x => String(x.id) === String(item.service_id));
      const dur = sService ? Number(sService.duration_minutes) : 30;
      const startMs = new Date(item.starts_at).getTime();
      const endMs = startMs + dur * 60000;

      const conflict = (existing.data || []).find(a => {
        const aSrv = services.find(x => x.name.trim().toLowerCase() === String(a.service_name || "").trim().toLowerCase());
        const aDur = aSrv ? Number(aSrv.duration_minutes) : 30;
        const aStart = new Date(a.starts_at).getTime();
        const aEnd = aStart + aDur * 60000;
        return startMs < aEnd && endMs > aStart;
      });

      if (conflict) {
        const ok = confirm(
          `Συγχρονισμός Offline: Το ραντεβού για ${item.customer_name} (${time(item.starts_at)}) συμπίπτει με ήδη υπάρχον online ραντεβού (${conflict.customer_name} στις ${time(conflict.starts_at)}).\n\nΝα περαστεί παρ' όλα αυτά;`
        );
        if (!ok) continue;
      }

      const clean = {
        customer_name: item.customer_name,
        phone: item.phone,
        service_id: item.service_id,
        service_name: item.service_name,
        service_price: item.service_price,
        starts_at: item.starts_at,
        status: item.status,
        notes: item.notes
      };

      const ins = await db.from("appointments").insert(clean);
      if (ins.error) {
        remaining.push(item);
      } else {
        syncedCount += 1;
      }
    } catch (_) {
      remaining.push(item);
    }
  }

  setOfflineQueue(remaining);
  if (syncedCount > 0) {
    msg("appointmentMsg", `Συγχρονίστηκαν ${syncedCount} offline ραντεβού!`);
    await loadAppointments();
    await loadClients();
  }
}

function updateNetworkStatus() {
  if (!$("connectionLabel")) return;
  const qLen = getOfflineQueue().length;
  if (!navigator.onLine) {
    $("connectionLabel").textContent = qLen ? `Εκτός σύνδεσης (${qLen} σε αναμονή)` : "Εκτός σύνδεσης (Offline)";
  } else {
    $("connectionLabel").textContent = "Συνδεδεμένο online";
    if (qLen > 0) syncOfflineAppointments();
  }
}

window.addEventListener("online", updateNetworkStatus);
window.addEventListener("offline", updateNetworkStatus);
setTimeout(updateNetworkStatus, 2500);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

