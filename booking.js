const SUPABASE_URL = "https://ewdysgifusmkftgqxfat.supabase.co";
const SUPABASE_KEY = "sb_publishable_WKizL952vdmV97b9ACPXOA_5Y0r4u-q";

const $ = id => document.getElementById(id);

async function startBookingPage() {
  const message = $("bookingMessage");

  try {
    if (!window.supabase) {
      throw new Error("Δεν φορτώθηκε η βιβλιοθήκη Supabase.");
    }

    const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

    const today = new Date();
    $("bookingDate").min = new Date(
      today.getTime() - today.getTimezoneOffset() * 60000
    ).toISOString().slice(0, 10);

    message.textContent = "Φόρτωση υπηρεσιών…";

    const result = await db
      .from("services")
      .select("name,price,duration_minutes")
      .eq("is_active", true)
      .order("id");

    if (result.error) throw result.error;

    const select = $("serviceChoice");
    select.innerHTML = '<option value="">Επίλεξε υπηρεσία</option>';

    (result.data || []).forEach(service => {
      const option = document.createElement("option");
      option.value = service.name;
      option.textContent =
        `${service.name} — ${Number(service.price).toFixed(2)} € (${service.duration_minutes}΄)`;
      select.appendChild(option);
    });

    message.textContent = result.data.length
      ? ""
      : "Δεν υπάρχουν ενεργές υπηρεσίες στη βάση.";

    $("bookingForm").onsubmit = async event => {
      event.preventDefault();

      const button = event.submitter;
      button.disabled = true;
      message.textContent = "Αποστολή αιτήματος…";

      try {
        const date = $("bookingDate").value;
        const time = $("bookingTime").value;
        const requested = new Date(date + "T" + time + ":00");

        if (!date || !time || Number.isNaN(requested.getTime()) ||
            requested <= new Date()) {
          throw new Error("Επίλεξε μελλοντική ημερομηνία και ώρα.");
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
        message.textContent =
          "Το αίτημά σου στάλθηκε! Θα επικοινωνήσουμε μαζί σου για επιβεβαίωση.";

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
