
/* =====================================
   TIRUPUR CITY CABS
   DRIVER DASHBOARD
===================================== */

// IMPORTANT:
// Use the SAME Supabase URL and publishable key
// from your existing script.js.

const SUPABASE_URL = "https://qqgkkjzvppvnepfzqjct.supabase.co";
const SUPABASE_KEY = "sb_publishable_PNNe7gIE8EKbbH6qY1QuNg_M7Upc_Qb";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);


// ELEMENTS

const loginSection = document.getElementById("loginSection");
const dashboardSection = document.getElementById("dashboardSection");

const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

const logoutBtn = document.getElementById("logoutBtn");
const refreshBtn = document.getElementById("refreshBtn");

const bookingList = document.getElementById("bookingList");


// DRIVER LOGIN

loginForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const email = document.getElementById("driverEmail").value.trim();
    const password = document.getElementById("driverPassword").value;

    const loginBtn = document.getElementById("loginBtn");

    loginBtn.disabled = true;
    loginBtn.textContent = "Logging in...";

    loginMessage.textContent = "";

    try {

        const { data, error } =
            await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

        if (error) throw error;

        if (data.user.id !== "687c8615-c3cf-470d-9a71-dd06da1e8cb7") {
            await supabaseClient.auth.signOut();
            throw new Error("This account is not authorized as a driver.");
        }

        showDashboard();

    } catch (error) {

        loginMessage.textContent = error.message;
        loginMessage.style.color = "red";

    } finally {

        loginBtn.disabled = false;
        loginBtn.textContent = "Login";

    }

});


// SHOW DASHBOARD

function showDashboard() {

    loginSection.hidden = true;
    dashboardSection.hidden = false;

    loadBookings();

}


// LOAD BOOKINGS

async function loadBookings() {

    bookingList.innerHTML =
        '<p class="loading-message">Loading bookings...</p>';

    try {

        const { data, error } = await supabaseClient
            .from("bookings")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) throw error;

        updateStats(data);

        renderBookings(data);

    } catch (error) {

        bookingList.textContent =
            "Unable to load bookings: " + error.message;

    }

}


// UPDATE STATISTICS

function updateStats(bookings) {

    document.getElementById("pendingCount").textContent =
        bookings.filter(b => b.booking_status === "pending").length;

    document.getElementById("acceptedCount").textContent =
        bookings.filter(b => b.booking_status === "accepted").length;

    document.getElementById("completedCount").textContent =
        bookings.filter(b => b.booking_status === "completed").length;

}


// DISPLAY BOOKINGS

function renderBookings(bookings) {

    bookingList.replaceChildren();

    if (!bookings.length) {

        bookingList.textContent = "No bookings available.";
        return;

    }

    bookings.forEach(booking => {

        const card = document.createElement("div");
        card.className = "booking-card";

        const title = document.createElement("h3");
        title.textContent = "Booking #" + booking.id;

        const status = document.createElement("span");
        status.className = "status-label";
        status.textContent = booking.booking_status;

        const details = document.createElement("div");
        details.className = "booking-details";

        const fields = [
            ["Customer", booking.customer_name],
            ["Phone", booking.customer_phone],
            ["Pickup", booking.pickup_location],
            ["Drop", booking.drop_location],
            ["Trip Type", booking.trip_type],
            ["Car", booking.car_category],
            ["Date", booking.travel_date],
            ["Time", booking.travel_time],
            ["Distance", booking.distance_km + " km"],
            ["Fare", "₹" + booking.estimated_fare]
        ];

        fields.forEach(([label, value]) => {

            const p = document.createElement("p");
            p.textContent = label + ": " + (value ?? "Not available");
            details.appendChild(p);

        });

        const actions = document.createElement("div");
        actions.className = "booking-actions";

        if (booking.booking_status === "pending") {

            actions.append(
                createActionButton("Accept", "accept-btn", () =>
                    updateBookingStatus(booking.id, "accepted")
                ),
                createActionButton("Reject", "reject-btn", () =>
                    updateBookingStatus(booking.id, "rejected")
                )
            );

        }

        if (booking.booking_status === "accepted") {

            actions.append(
                createActionButton("Complete Trip", "complete-btn", () =>
                    updateBookingStatus(booking.id, "completed")
                )
            );

        }

        if (booking.pickup_latitude && booking.pickup_longitude) {

            const mapButton = document.createElement("button");
            mapButton.className = "map-btn";
            mapButton.textContent = "Navigate to Pickup";

            mapButton.addEventListener("click", () => {

                const url =
                    `https://www.google.com/maps/dir/?api=1&destination=${booking.pickup_latitude},${booking.pickup_longitude}&travelmode=driving`;

                window.open(url, "_blank");

            });

            actions.appendChild(mapButton);

        }

        card.append(title, status, details, actions);
        bookingList.appendChild(card);

    });

}


// CREATE ACTION BUTTON

function createActionButton(label, className, callback) {

    const button = document.createElement("button");

    button.textContent = label;
    button.className = className;

    button.addEventListener("click", callback);

    return button;

}


// UPDATE BOOKING STATUS

async function updateBookingStatus(id, status) {

    if (!confirm("Are you sure you want to " + status + " this booking?")) {
        return;
    }

    try {

        const { error } = await supabaseClient
            .from("bookings")
            .update({ booking_status: status })
            .eq("id", id);

        if (error) throw error;

        alert("Booking status updated successfully!");

        loadBookings();

    } catch (error) {

        alert("Update failed: " + error.message);

    }

}


// REFRESH

refreshBtn.addEventListener("click", loadBookings);


// LOGOUT

logoutBtn.addEventListener("click", async function () {

    await supabaseClient.auth.signOut();

    dashboardSection.hidden = true;
    loginSection.hidden = false;

});


// CHECK EXISTING SESSION

async function checkSession() {

    const { data } = await supabaseClient.auth.getSession();

    if (data.session) {

        if (data.session.user.id === "687c8615-c3cf-470d-9a71-dd06da1e8cb7") {
            showDashboard();
        } else {
            await supabaseClient.auth.signOut();
        }

    }

}

checkSession();
