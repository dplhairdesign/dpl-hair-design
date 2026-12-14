
const SUPABASE_URL = "https://ewdysgifusmkftgqxfat.supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);

const today = new Date();
$("bookingDate").min = new Date(
  today.getTime() - today.getTimezoneOffset() * 60000
).toISOString().slice(0, 10);

async function loadServices() {
  const result = await db
    .from("services")
    .select("name,price,duration_minutes")
    .eq("is_active", true)
    .order("id");

  if (result.error) {
    $("bookingMessage").textContent =
      "Δεν ήταν δυνατή η φόρτωση υπηρεσιών. Δοκίμασε ξανά.";
    return;
  }

  $("serviceChoice").innerHTML =
    '<option value="">Επίλεξε υπηρεσία</option>' +
    (result.data || []).map(s =>
      `<option value="${s.name.replace(/[&<>"']/g, "")}">
        ${s.name} — ${Number(s.price).toFixed(2)} € (${s.duration_minutes}΄)
      </option>`
    ).join("");
}

$("bookingForm").onsubmit = async event => {
  event.preventDefault();

  const button = event.submitter;
  button.disabled = true;
  $("bookingMessage").textContent = "Αποστολή αιτήματος…";

  const date = $("bookingDate").value;
  const time = $("bookingTime").value;
  const requested = new Date(date + "T" + time + ":00");

  if (!date || !time || Number.isNaN(requested.getTime()) ||
      requested <= new Date()) {
    $("bookingMessage").textContent =
      "Επίλεξε μελλοντική ημερομηνία και ώρα.";
    button.disabled = false;
    return;
  }

  const request = {
    customer_name: $("customerName").value.trim(),
    phone: $("customerPhone").value.trim(),
    service_name: $("serviceChoice").value,
    requested_at: requested.toISOString(),
    notes: $("bookingNotes").value.trim() || null,
    status: "pending"
  };

  const result = await db.from("booking_requests").insert(request);

  if (result.error) {
    $("bookingMessage").textContent =
      "Δεν στάλθηκε το αίτημα. Δοκίμασε ξανά.";
    button.disabled = false;
    return;
  }

  $("bookingForm").reset();
  $("bookingDate").min = new Date().toISOString().slice(0, 10);
  $("bookingMessage").textContent =
    "Το αίτημά σου στάλθηκε! Θα επικοινωνήσουμε μαζί σου για επιβεβαίωση.";

  button.disabled = false;
};

loadServices();
