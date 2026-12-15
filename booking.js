const SUPABASE_URL = "https://ewdysgifusmkftgqxfat." + "supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";

const $ = id => document.getElementById(id);

const DEFAULT_HOURS = [
  { weekday: 1, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 1, start_time: "17:00", end_time: "21:00", is_open: true },
  { weekday: 2, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 2, start_time: "17:00", end_time: "21:00", is_open: true },
  { weekday: 3, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 4, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 4, start_time: "17:00", end_time: "21:00", is_open: true },
  { weekday: 5, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 5, start_time: "17:00", end_time: "21:00", is_open: true },
  { weekday: 6, start_time: "09:00", end_time: "14:00", is_open: true },
  { weekday: 0, start_time: "09:00", end_time: "14:00", is_open: false }
];

function timeToMinutes(t) {
  const parts = String(t || "00:00").split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function minutesToTime(mins) {
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
}

function dateRange(d) {
  const a = new Date(d + "T00:00:00");
  const b = new Date(d + "T00:00:00");
  b.setDate(b.getDate() + 1);
  return [a.toISOString(), b.toISOString()];
}

async function startBookingPage() {
  const message = $("bookingMessage");
  const select = $("serviceChoice");
  const dateInput = $("bookingDate");
  const timeSelect = $("bookingTime");

  try {
    if (!window.supabase) {
      throw new Error("Δεν φορτώθηκε η βιβλιοθήκη Supabase.");
    }

    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    const today = new Date();
    const minDay = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    dateInput.min = minDay;
    dateInput.value = minDay;

    message.textContent = "Φόρτωση υπηρεσιών και ωραρίου…";

    const [srvRes, hrsRes, spcRes] = await Promise.all([
      db.from("services").select("name,price,duration_minutes").eq("is_active", true).order("id"),
      db.from("business_hours").select("weekday,start_time,end_time,is_open").order("id"),
      db.from("special_days").select("special_date,label,is_open,start_time,end_time").gte("special_date", minDay)
    ]);

    if (srvRes.error) throw srvRes.error;

    const services = srvRes.data || [];
    const hoursRows = (!hrsRes.error && hrsRes.data && hrsRes.data.length) ? hrsRes.data : DEFAULT_HOURS;
    const specialRows = (!spcRes.error && spcRes.data) ? spcRes.data : [];

    select.innerHTML = '<option value="">Επίλεξε υπηρεσία</option>';
    services.forEach(service => {
      const option = document.createElement("option");
      option.value = service.name;
      option.textContent = `${service.name} — ${Number(service.price).toFixed(2)} € (${service.duration_minutes}΄)`;
      select.appendChild(option);
    });

    if (services.length) {
      select.value = services[0].name;
    }

    message.textContent = services.length ? "" : "Δεν υπάρχουν ενεργές υπηρεσίες στη βάση.";

    async function updateAvailableTimes() {
      const dateVal = dateInput.value;
      const serviceName = select.value;

      if (!dateVal || !serviceName) {
        timeSelect.innerHTML = '<option value="">Επίλεξε υπηρεσία & ημερομηνία</option>';
        timeSelect.disabled = true;
        return;
      }

      const chosenService = services.find(s => s.name === serviceName);
      const duration = chosenService ? Number(chosenService.duration_minutes) : 30;

      const special = specialRows.find(s => s.special_date === dateVal);
      let dayShifts = [];

      if (special) {
        if (!special.is_open) {
          const reason = special.label ? ` (${special.label})` : "";
          timeSelect.innerHTML = `<option value="">Το κατάστημα είναι κλειστό${reason}</option>`;
          timeSelect.disabled = true;
          return;
        }
        dayShifts = [{ start_time: special.start_time, end_time: special.end_time, is_open: true }];
      } else {
        const weekday = new Date(dateVal + "T12:00:00").getDay();
        dayShifts = hoursRows.filter(h => Number(h.weekday) === weekday && h.is_open);
      }

      if (!dayShifts.length) {
        timeSelect.innerHTML = '<option value="">Το κατάστημα είναι κλειστό αυτή την ημέρα</option>';
        timeSelect.disabled = true;
        return;
      }

      timeSelect.innerHTML = '<option value="">Έλεγχος διαθεσιμότητας…</option>';
      timeSelect.disabled = true;

      try {
        const [startIso, endIso] = dateRange(dateVal);

        const [appRes, reqRes] = await Promise.all([
          db.from("appointments").select("starts_at,service_name").gte("starts_at", startIso).lt("starts_at", endIso),
          db.from("booking_requests").select("requested_at,service_name").eq("status", "pending").gte("requested_at", startIso).lt("requested_at", endIso)
        ]);

        const busyIntervals = [];

        (appRes.data || []).forEach(a => {
          const srv = services.find(s => s.name.trim().toLowerCase() === String(a.service_name || "").trim().toLowerCase());
          const dur = srv ? Number(srv.duration_minutes) : 30;
          const sMs = new Date(a.starts_at).getTime();
          busyIntervals.push({ start: sMs, end: sMs + dur * 60000 });
        });

        (reqRes.data || []).forEach(r => {
          const srv = services.find(s => s.name.trim().toLowerCase() === String(r.service_name || "").trim().toLowerCase());
          const dur = srv ? Number(srv.duration_minutes) : 30;
          const sMs = new Date(r.requested_at).getTime();
          busyIntervals.push({ start: sMs, end: sMs + dur * 60000 });
        });

        const nowMs = Date.now();
        const availableSlots = [];

        dayShifts.forEach(shift => {
          const openMin = timeToMinutes(shift.start_time);
          const closeMin = timeToMinutes(shift.end_time);

          for (let m = openMin; m + duration <= closeMin; m += 15) {
            const slotStr = minutesToTime(m);
            const slotStartMs = new Date(dateVal + "T" + slotStr + ":00").getTime();
            const slotEndMs = slotStartMs + duration * 60000;

            if (slotStartMs <= nowMs) continue;

            const hasConflict = busyIntervals.some(b => slotStartMs < b.end && slotEndMs > b.start);
            if (!hasConflict) {
              availableSlots.push(slotStr);
            }
          }
        });

        if (!availableSlots.length) {
          timeSelect.innerHTML = '<option value="">Δεν υπάρχουν διαθέσιμες ώρες για αυτή την ημέρα</option>';
          timeSelect.disabled = true;
        } else {
          timeSelect.innerHTML = '<option value="">Επίλεξε διαθέσιμη ώρα</option>' +
            availableSlots.map(t => `<option value="${t}">${t}</option>`).join("");
          timeSelect.disabled = false;
        }
      } catch (err) {
        timeSelect.innerHTML = '<option value="">Σφάλμα ελέγχου ωρών</option>';
        timeSelect.disabled = true;
      }
    }

    select.onchange = updateAvailableTimes;
    dateInput.onchange = updateAvailableTimes;
    await updateAvailableTimes();

    $("bookingForm").onsubmit = async event => {
      event.preventDefault();

      const button = event.submitter;
      button.disabled = true;
      message.textContent = "Αποστολή αιτήματος…";

      try {
        const date = dateInput.value;
        const time = timeSelect.value;
        const requested = new Date(date + "T" + time + ":00");

        if (!date || !time || Number.isNaN(requested.getTime()) || requested <= new Date()) {
          throw new Error("Επίλεξε έγκυρη διαθέσιμη ημερομηνία και ώρα.");
        }

        const request = {
          customer_name: $("customerName").value.trim(),
          phone: $("customerPhone").value.trim(),
          service_name: select.value,
          requested_at: requested.toISOString(),
          notes: $("bookingNotes").value.trim() || null,
          status: "pending"
        };

        const saved = await db.from("booking_requests").insert(request);
        if (saved.error) throw saved.error;

        $("bookingForm").reset();
        dateInput.value = minDay;
        if (services.length) select.value = services[0].name;
        await updateAvailableTimes();

        message.textContent = "Το αίτημά σου στάλθηκε! Θα επικοινωνήσουμε μαζί σου για επιβεβαίωση.";
      } catch (error) {
        message.textContent = "Σφάλμα: " + error.message;
      } finally {
        button.disabled = false;
      }
    };

  } catch (error) {
    message.textContent = "Σφάλμα φόρτωσης: " + error.message;
  }
}

startBookingPage();
let deferredInstallPrompt = null;

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true) {
  if ($("installBox")) $("installBox").hidden = true;
}

if ($("installAppBtn")) {
  $("installAppBtn").onclick = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === "accepted" && $("installBox")) {
        $("installBox").hidden = true;
      }
      deferredInstallPrompt = null;
      return;
    }

    const hint = $("installHint");
    if (hint) {
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      hint.textContent = isIOS
        ? "Για iPhone: Πάτα το κουμπί Κοινοποίηση (κάτω στη μέση) και μετά «Προσθήκη στην οθόνη Αφετηρίας»."
        : "Για εγκατάσταση: Πάτα τις 3 τελείες πάνω δεξιά στον browser και επίλεξε «Εγκατάσταση εφαρμογής» ή «Προσθήκη στην αρχική οθόνη».";
      hint.hidden = false;
    }
  };
}
