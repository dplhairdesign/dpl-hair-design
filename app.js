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

// Ενεργοποίηση ήχου και άδειας ειδοποιήσεων μετά από πάτημα του χρήστη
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
      console.log("Booking notifications:", status);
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

  if (!services.length) {
    const seed = [
      ["Ανδρικό κούρεμα", 12, 30],
      ["Παιδικό κούρεμα", 8, 20],
      ["Κούρεμα + γένια", 12, 40],
      ["Γένια / γενειάδα", 6, 15],
      ["Καθάρισμα αυχένα (ξυραφάκι)", 6, 10]
    ].map(x => ({
      name: x[0], price: x[1], duration_minutes: x[2], is_active: true
    }));

    let ins = await db.from("services").insert(seed);
    if (ins.error) throw ins.error;

    r = await db.from("services")
      .select("id,name,price,duration_minutes,is_active")
      .order("id");
    if (r.error) throw r.error;
    services = r.data || [];
  }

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
    // 1. Έλεγχος αν το αίτημα είναι ακόμα pending (αποφυγή διπλής έγκρισης)
    const fresh = await db.from("booking_requests")
      .select("id,status")
      .eq("id", req.id)
      .single();

    if (fresh.error) throw fresh.error;
    if (fresh.data.status !== "pending") {
      msg("requestsMsg", "Το αίτημα έχει ήδη διεκπεραιωθεί.");
      await loadBookingRequests();
      return;
    }

    // 2. Εύρεση διάρκειας και τιμής υπηρεσίας
    const matchedService = services.find(
      s => s.name.trim().toLowerCase() === String(req.service_name || "").trim().toLowerCase()
    );
    const reqDuration = matchedService ? Number(matchedService.duration_minutes) : 30;
    const reqPrice = matchedService ? Number(matchedService.price) : 0;
    const reqServiceId = matchedService ? matchedService.id : null;

    // 3. Έλεγχος σύγκρουσης με υπάρχοντα ραντεβού της ίδιας ημέρας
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

    // 4. Δημιουργία ραντεβού στον πίνακα appointments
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

    // 5. Ενημέρωση του αιτήματος σε approved
    const upd = await db.from("booking_requests")
      .update({ status: "approved" })
      .eq("id", req.id);

    if (upd.error) throw upd.error;

    msg("requestsMsg", `Το ραντεβού για ${req.customer_name} εγκρίθηκε!`);
    await loadBookingRequests();
    if ($("day").value === reqDay) {
      await loadAppointments();
    }
  } catch (e) {
    msg("requestsMsg", "Σφάλμα έγκρισης: " + e.message);
    card.querySelectorAll("button").forEach(b => b.disabled = false);
  }
}

