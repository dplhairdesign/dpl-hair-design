
const SUPABASE_URL = "https://ewdysgifusmkftgqxfat.supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
let services = [];
let bookingChannel = null;
let notificationAudio = null;

const now = new Date();
$("day").value = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

const msg = (id, s) => $(id).textContent = s;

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
    }, payload => {
      const request = payload.new;
      playBookingSound();

      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("DPL Hair Design", {
          body: "Νέο αίτημα ραντεβού από " + request.customer_name
        });
      }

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

async function loadAppointments() {
  let [start, end] = dateRange($("day").value);
  let r = await db.from("appointments")
    .select("id,customer_name,phone,service_name,service_price,starts_at,status,notes")
    .gte("starts_at", start)
    .lt("starts_at", end)
    .order("starts_at");

  if (r.error) throw r.error;

  let rows = r.data || [];
  $("count").textContent = rows.length;
  $("dayLabel").textContent = new Date($("day").value + "T12:00:00")
    .toLocaleDateString("el-GR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    });

  $("appointments").innerHTML = rows.map(a =>
    `<article class="appointment">
      <time>${time(a.starts_at)}</time>
      <div>
        <strong>${esc(a.customer_name)}</strong>
        <small>${esc(a.service_name)} · ${Number(a.service_price || 0).toFixed(2)} €${a.phone ? " · " + esc(a.phone) : ""}${a.notes ? " · " + esc(a.notes) : ""}</small>
        <button type="button" class="delete" data-del="${a.id}">Διαγραφή</button>
      </div>
      <span class="tag ${a.status === "pending" ? "pending" : "confirmed"}">${a.status === "pending" ? "Εκκρεμεί" : "Επιβεβαιωμένο"}</span>
    </article>`
  ).join("");

  $("empty").hidden = rows.length > 0;

  document.querySelectorAll("[data-del]").forEach(b => {
    b.onclick = async () => {
      if (confirm("Να διαγραφεί το ραντεβού;")) {
        let d = await db.from("appointments").delete().eq("id", b.dataset.del);
        if (d.error) alert(d.error.message);
        else loadAppointments();
      }
    };
  });
}

async function refresh() {
  await loadServices();
  await loadAppointments();
}

function show(on) {
  $("loginPanel").hidden = on;
  $("app").hidden = !on;
  $("connectionLabel").textContent = on ? "Συνδεδεμένο online" : "Απαιτείται σύνδεση";
}

$("loginForm").onsubmit = async e => {
  e.preventDefault();
  msg("loginMsg", "Γίνεται σύνδεση…");
  let r = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value
  });
  if (r.error) msg("loginMsg", "Σφάλμα σύνδεσης: " + r.error.message);
};

$("logout").onclick = async () => {
  let r = await db.auth.signOut();
  if (r.error) alert(r.error.message);
};

$("day").onchange = () => loadAppointments().catch(e => alert(e.message));

$("appointmentForm").onsubmit = async e => {
  e.preventDefault();
  msg("appointmentMsg", "Αποθήκευση…");

  let s = services.find(x => String(x.id) === $("service").value);
  if (!s) {
    msg("appointmentMsg", "Δεν υπάρχει ενεργή υπηρεσία.");
    return;
  }

  let starts = new Date($("day").value + "T" + $("time").value + ":00").toISOString();

  let r = await db.from("appointments").insert({
    customer_name: $("customer").value.trim(),
    phone: $("phone").value.trim() || null,
    service_id: s.id,
    service_name: s.name,
    service_price: s.price,
    starts_at: starts,
    status: $("status").value,
    notes: $("notes").value.trim() || null
  });

  if (r.error) {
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

  let r = id
    ? await db.from("services").update(v).eq("id", id)
    : await db.from("services").insert(v);

  if (r.error) {
    msg("serviceMsg", "Σφάλμα: " + r.error.message);
    return;
  }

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
    try {
      await refresh();
    } catch (e) {
      alert("Σφάλμα φόρτωσης: " + e.message);
    }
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
    try {
      await refresh();
    } catch (e) {
      alert(e.message);
    }
  }
})();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
