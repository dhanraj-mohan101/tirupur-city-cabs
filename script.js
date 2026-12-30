// ========================================
// SUPABASE CONNECTION
// ========================================

const SUPABASE_URL = "https://qqgkkjzvppvnepfzqjct.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_PNNe7gIE8EKbbH6qY1QuNg_M7Upc_Qb";

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

console.log("Supabase Connected Successfully!");


// ========================================
// MOBILE MENU
// ========================================

const menuToggle = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");

if (menuToggle && navLinks) {
    menuToggle.addEventListener("click", () => {
        const isOpen = navLinks.classList.toggle("active");

        menuToggle.innerHTML = isOpen
            ? "<p>Menu</p> ✕"
            : "<p>Menu</p> ☰";

        menuToggle.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.querySelectorAll("a").forEach(link => {
        link.addEventListener("click", () => {
            navLinks.classList.remove("active");
            menuToggle.innerHTML = "<p>Menu</p> ☰";
            menuToggle.setAttribute("aria-expanded", "false");
        });
    });
}


// ========================================
// BOOKING FORM & DATE PICKER
// ========================================

const bookingForm = document.getElementById("bookingForm");
const travelDate = document.getElementById("travelDate");

if (travelDate && typeof flatpickr !== "undefined") {
    const today = new Date();

    const localDate = new Date(
        today.getTime() - today.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    travelDate.min = localDate;

    flatpickr(travelDate, {
        dateFormat: "Y-m-d",
        altInput: true,
        altInputClass: "travel-date-display",
        altFormat: "d-m-Y",
        minDate: "today",
        disableMobile: true,
        allowInput: false
    });
}


// ========================================
// ROUTE MAP VARIABLES
// ========================================

let routeMap = null;
let routeLayer = null;
let pickupMarker = null;
let dropMarker = null;
let routeRequestController = null;


// ========================================
// FARE CALCULATOR VARIABLES
// ========================================

let currentDistance = 0;


// ========================================
// PHOTON LOCATION AUTOCOMPLETE
// ========================================

function setupLocationSearch(inputId, suggestionsId) {

    const input = document.getElementById(inputId);
    const suggestions = document.getElementById(suggestionsId);

    if (!input || !suggestions) return;

    let timer;
    let controller;

    input.addEventListener("input", () => {

        clearTimeout(timer);
        if (controller) controller.abort();

        input.dataset.lat = "";
        input.dataset.lon = "";

        hideRoutePreview();

        suggestions.replaceChildren();

        const query = input.value.trim();

        if (query.length < 3) return;

        timer = setTimeout(async () => {

            if (controller) controller.abort();

            controller = new AbortController();

            try {

                const url = new URL("https://photon.komoot.io/api/");

                url.search = new URLSearchParams({
                    q: query,
                    lat: "11.1085",
                    lon: "77.3411",
                    limit: "6",
                    lang: "en"
                });

                const response = await fetch(url, {
                    signal: controller.signal
                });

                if (!response.ok) {
                    throw new Error("Location search failed");
                }

                const data = await response.json();

                suggestions.replaceChildren();

                if (!data.features || data.features.length === 0) {
                    suggestions.textContent = "No locations found.";
                    return;
                }

                data.features.forEach(place => {

                    const button = document.createElement("button");

                    button.type = "button";
                    button.className = "location-result";

                    const p = place.properties;

                    const placeName = [...new Set([
                        p.name,
                        p.street,
                        p.suburb,
                        p.city || p.town || p.village || p.county,
                        p.state
                    ].filter(Boolean))].join(", ");

                    if (!placeName) return;

                    button.textContent = placeName;

                    button.addEventListener("click", () => {

                        input.value = placeName;

                        input.dataset.lon =
                            String(place.geometry.coordinates[0]);

                        input.dataset.lat =
                            place.geometry.coordinates[1];

                        // Mark manual pickup selection as ready
                        if (inputId === "pickup") {
                            pickupLocationReady = true;
                        }

                        suggestions.replaceChildren();

                        updateRouteMap();
                    });

                    suggestions.appendChild(button);
                });

            } catch (error) {

                if (error.name !== "AbortError") {

                    console.error("Location search error:", error);

                    suggestions.textContent =
                        "Unable to search. Please try again.";
                }
            }

        }, 900);
    });
}


// ========================================
// CURRENT GPS PICKUP LOCATION
// ========================================

const currentLocationButton =
    document.getElementById("useCurrentLocation");

let pickupLocationReady = false;


function getAccurateCurrentPosition() {

    return new Promise((resolve, reject) => {

        let bestPosition = null;
        let watchId = null;
        let finished = false;

        function finish() {

            if (finished) return;

            finished = true;

            if (watchId !== null) {
                navigator.geolocation.clearWatch(watchId);
            }

            if (
                bestPosition &&
                bestPosition.coords.accuracy <= 500
            ) {
                resolve(bestPosition);
            } else {
                reject(new Error("Accurate GPS location unavailable"));
            }
        }

        watchId = navigator.geolocation.watchPosition(

            position => {

                console.log(
                    "GPS accuracy:",
                    position.coords.accuracy
                );

                if (
                    !bestPosition ||
                    position.coords.accuracy <
                    bestPosition.coords.accuracy
                ) {
                    bestPosition = position;
                }

                if (position.coords.accuracy <= 50) {
                    finish();
                }
            },

            error => {

                console.error("GPS error:", error);

                if (!bestPosition && !finished) {

                    finished = true;

                    if (watchId !== null) {
                        navigator.geolocation.clearWatch(watchId);
                    }

                    reject(error);
                }
            },

            {
                enableHighAccuracy: true,
                maximumAge: 0,
                timeout: 20000
            }
        );

        setTimeout(finish, 15000);
    });
}

async function setCurrentPickupLocation(showAlert = true) {

    const pickupInput = document.getElementById("pickup");
    const pickupSuggestions =
        document.getElementById("pickupSuggestions");

    if (!pickupInput) return false;

    if (!navigator.geolocation) {

        pickupLocationReady = false;

        pickupInput.value = "";
        pickupInput.dataset.lat = "";
        pickupInput.dataset.lon = "";

        if (showAlert) {
            alert("GPS is not available in this browser.");
        }

        return false;
    }

    if (currentLocationButton) {
        currentLocationButton.disabled = true;
        currentLocationButton.textContent =
            "📍 Detecting Location...";
    }

    pickupLocationReady = false;

    pickupInput.value = "📍 Current location...";

    try {

        const position = await getAccurateCurrentPosition();

        // Stop GPS from overwriting a manually edited pickup.
        if (pickupInput.value !== "📍 Current location...") {
            return false;
        }

        const lat = position.coords.latitude;
        const lon = position.coords.longitude;

        pickupInput.dataset.lat = String(lat);
        pickupInput.dataset.lon = String(lon);

        pickupInput.value = "Current Location";

        pickupSuggestions?.replaceChildren();

        pickupLocationReady = true;

        console.log("Pickup GPS:", lat, lon);
        console.log("Pickup accuracy:", position.coords.accuracy);

        hideRoutePreview();
        updateRouteMap();

        return true;

    } catch (error) {

        console.error("Pickup GPS error:", error);

        if (pickupInput.value === "📍 Current location...") {
            pickupInput.value = "";
            pickupInput.dataset.lat = "";
            pickupInput.dataset.lon = "";
        }

        if (showAlert) {
            alert(
                "Unable to detect your current location. Please enable GPS and try again."
            );
        }

        return false;

    } finally {

        if (currentLocationButton) {
            currentLocationButton.disabled = false;
            currentLocationButton.innerHTML =
                "📍 Use My Current Location";
        }
    }
}

// Automatically detect pickup GPS.

document.addEventListener("DOMContentLoaded", () => {
    setCurrentPickupLocation(false);
});

// Allow customer to retry GPS detection.
currentLocationButton?.addEventListener("click", () => {
    setCurrentPickupLocation(true);
});

// Initialize location search.
setupLocationSearch("pickup", "pickupSuggestions");
setupLocationSearch("drop", "dropSuggestions");
// ========================================
// HIDE ROUTE AND FARE PREVIEW
// ========================================

function hideRoutePreview() {

    const preview = document.getElementById("routePreview");
    const distanceText = document.getElementById("routeDistance");

    const farePreview = document.getElementById("farePreview");
    const estimatedFare = document.getElementById("estimatedFare");

    currentDistance = 0;

    if (preview) {
        preview.classList.remove("show");
    }

    if (distanceText) {
        distanceText.textContent = "Select Pickup & Drop";
    }

    if (farePreview) {
        farePreview.classList.remove("show");
    }

    if (estimatedFare) {
        estimatedFare.textContent = "₹0";
    }

    if (routeRequestController) {
        routeRequestController.abort();
        routeRequestController = null;
    }
}

// ========================================
// UPDATE ROUTE MAP
// ========================================

async function updateRouteMap() {

    const pickup = document.getElementById("pickup");
    const drop = document.getElementById("drop");

    const preview = document.getElementById("routePreview");
    const distanceText = document.getElementById("routeDistance");

    if (!pickup || !drop || !preview || !distanceText) return;

    const pickupLat = Number(pickup.dataset.lat);
    const pickupLon = Number(pickup.dataset.lon);

    const dropLat = Number(drop.dataset.lat);
    const dropLon = Number(drop.dataset.lon);

    if (
        !pickup.dataset.lat ||
        !pickup.dataset.lon ||
        !drop.dataset.lat ||
        !drop.dataset.lon ||
        ![
            pickupLat,
            pickupLon,
            dropLat,
            dropLon
        ].every(Number.isFinite)
    ) {
        return;
    }

    if (typeof L === "undefined") {
        console.error("Leaflet library not loaded.");
        distanceText.textContent = "Map unavailable";
        currentDistance = 0;

        document.getElementById("farePreview")
            ?.classList.remove("show");
        return;
    }

    preview.classList.add("show");

    // Reset previous route distance.
    currentDistance = 0;

    document.getElementById("farePreview")
        ?.classList.remove("show");

    distanceText.textContent = "Calculating route...";

    if (routeRequestController) {
        routeRequestController.abort();
    }

    const controller = new AbortController();
    routeRequestController = controller;

    try {

        // Initialize map only once.

        if (!routeMap) {

            const routeMapElement =
                document.getElementById("routeMap");

            if (!routeMapElement) {
                throw new Error("Route map container was not found.");
            }

            routeMap = L.map(routeMapElement, {
                dragging: true,
                touchZoom: true,
                scrollWheelZoom: true,
                doubleClickZoom: true,
                boxZoom: true,
                keyboard: true
            });

            L.tileLayer(
                "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
                {
                    attribution: "&copy; OpenStreetMap contributors",
                    maxZoom: 19
                }
            ).addTo(routeMap);
        }

        routeMap.invalidateSize();

        // OSRM route request.

        const start = `${pickupLon},${pickupLat}`;
        const end = `${dropLon},${dropLat}`;

        const url =
            `https://router.project-osrm.org/route/v1/driving/${start};${end}?overview=full&geometries=geojson`;

        const response = await fetch(url, {
            signal: controller.signal
        });

        if (!response.ok) {
            throw new Error("Route request failed");
        }

        const data = await response.json();

        if (controller !== routeRequestController) return;

        if (!data.routes || !data.routes.length) {

            distanceText.textContent = "Route not found";
            currentDistance = 0;

            document.getElementById("farePreview")
                ?.classList.remove("show");

            return;
        }

        const route = data.routes[0];

        // Remove previous route and markers.

        if (routeLayer) {
            routeMap.removeLayer(routeLayer);
        }

        if (pickupMarker) {
            routeMap.removeLayer(pickupMarker);
        }

        if (dropMarker) {
            routeMap.removeLayer(dropMarker);
        }

        // Draw route.

        routeLayer = L.geoJSON(route.geometry, {
            style: {
                color: "#f5c400",
                weight: 6,
                opacity: 0.9
            }
        }).addTo(routeMap);

        // Pickup marker.

        pickupMarker = L.marker([pickupLat, pickupLon])
            .addTo(routeMap)
            .bindPopup("Pickup Location");

        // Drop marker.

        dropMarker = L.marker([dropLat, dropLon])
            .addTo(routeMap)
            .bindPopup("Drop Location");

        // Fit map to route.

        routeMap.fitBounds(routeLayer.getBounds(), {
            padding: [35, 35]
        });

        // Calculate distance.

        currentDistance = route.distance / 1000;

        distanceText.textContent =
            currentDistance.toFixed(1) + " km";

        // Update fare automatically.

        updateFareCalculator();

    } catch (error) {

        if (error.name === "AbortError") return;

        console.error("Route map error:", error);

        distanceText.textContent =
            "Unable to calculate distance. Try again.";
        currentDistance = 0;

        document.getElementById("farePreview")
            ?.classList.remove("show");
    }
}

// ========================================
// FARE CALCULATOR
// ========================================

const carCategory = document.getElementById("carCategory");
const tripType = document.getElementById("tripType");
const farePreview = document.getElementById("farePreview");
const estimatedFare = document.getElementById("estimatedFare");
const rentalPackageGroup = document.getElementById("rentalPackageGroup");
const rentalPackage = document.getElementById("rentalPackage");


// ========================================
// CALCULATE CURRENT FARE
// ========================================

function calculateCurrentFare() {

    const selectedTrip = tripType?.value || "";
    const distance = currentDistance;

    if (selectedTrip === "Tour Package") {
        return {
            fare: null,
            message: "Please Call",
            needsContact: true
        };
    }

    if (!Number.isFinite(distance) || distance <= 0) {
        return {
            fare: null,
            message: "Select Pickup & Drop",
            needsContact: false
        };
    }

    const chargedKm = Math.ceil(distance);

    // LOCAL TRIP

    if (selectedTrip === "Local Trip") {

        if (distance > 30) {
            return {
                fare: null,
                message: "Please Change to Outstation Trip",
                needsContact: false
            };
        }

        const fare = chargedKm <= 3
            ? 150
            : 150 + ((chargedKm - 3) * 25);

        return { fare, message: "", needsContact: false };
    }

    // OUTSTATION TRIP

    if (selectedTrip === "Outstation Trip") {
        return {
            fare: null,
            message: "Call Us",
            needsContact: true
        };
    }

    // RENTAL PACKAGE

    if (selectedTrip === "Rental Package") {

        const packageValue = rentalPackage?.value;

        if (!packageValue) {
            return {
                fare: null,
                message: "Select Rental Package",
                needsContact: false
            };
        }

        // 1 HOUR PACKAGE

        if (packageValue === "1 Hour") {

            if (chargedKm > 10) {
                return {
                    fare: null,
                    message: "Please Contact Us",
                    needsContact: true
                };
            }

            return {
                fare: 300,
                message: "",
                needsContact: false
            };
        }

        // 10 HOURS PACKAGE

        if (packageValue === "10 Hours") {

            if (chargedKm > 100) {
                return {
                    fare: null,
                    message: "Please Contact Us",
                    needsContact: true
                };
            }

            return {
                fare: 2500,
                message: "",
                needsContact: false
            };
        }

        // 24 HOURS PACKAGE

        if (packageValue === "24 Hours") {

            const fare =
                3350 + Math.max(0, chargedKm - 150) * 14;

            return {
                fare,
                message: "",
                needsContact: false
            };
        }
    }

    return {
        fare: null,
        message: "Unable to calculate fare",
        needsContact: true
    };
}

// ========================================
// UPDATE FARE CALCULATOR
// ========================================

function updateFareCalculator() {

    if (!tripType || !farePreview || !estimatedFare) return;

    const selectedTrip = tripType.value;

    if (rentalPackageGroup) {
        rentalPackageGroup.style.display =
            selectedTrip === "Rental Package" ? "block" : "none";
    }

    if (rentalPackage) {
        rentalPackage.required =
            selectedTrip === "Rental Package";

        if (selectedTrip !== "Rental Package") {
            rentalPackage.value = "";
        }
    }

    if (
        selectedTrip !== "Tour Package" &&
        (!carCategory || !carCategory.value)
    ) {
        farePreview.classList.remove("show");
        return;
    }

    const result = calculateCurrentFare();

    // Remove previous Call button.
    farePreview.querySelector(".fare-call-button")?.remove();

    if (result.fare === null) {

        if (
            !result.message ||
            result.message === "Select Pickup & Drop" ||
            result.message === "Select Rental Package"
        ) {
            farePreview.classList.remove("show");
            estimatedFare.textContent = "₹0";
            return;
        }

        estimatedFare.textContent = result.message;

        if (result.needsContact) {

            const callButton = document.createElement("a");

            callButton.href = "tel:+919003872272";
            callButton.className = "fare-call-button";
            callButton.textContent = "📞 Call Now";

            farePreview.appendChild(callButton);
        }

    } else {

        estimatedFare.textContent =
            "₹" + result.fare.toLocaleString("en-IN");
    }

    farePreview.classList.add("show");
}

// ========================================
// FARE CALCULATOR EVENT LISTENERS
// ========================================

tripType?.addEventListener("change", updateFareCalculator);

carCategory?.addEventListener("change", updateFareCalculator);

rentalPackage?.addEventListener("change", updateFareCalculator);


// Set initial rental visibility.

updateFareCalculator();

// ========================================
// BOOKING FORM SUBMIT - SUPABASE
// ========================================

if (bookingForm) {

    bookingForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        if (bookingForm.dataset.submitting === "true") {
            return;
        }

        // bookingForm.dataset.submitting = "true";

        const submitButton =
            bookingForm.querySelector('[type="submit"]');

        const pickupInput = document.getElementById("pickup");
        const dropInput = document.getElementById("drop");

        const customerNameInput =
            document.getElementById("customerName");

        const customerPhoneInput =
            document.getElementById("customerPhone");

        const travelTimeInput =
            document.getElementById("travelTime");


        // Check required form elements.

        if (
            !pickupInput ||
            !dropInput ||
            !travelDate ||
            !customerNameInput ||
            !customerPhoneInput ||
            !travelTimeInput ||
            !tripType
        ) {
            alert("Booking form fields are missing. Please refresh and try again.");
            return;
        }


        const selectedTrip = tripType.value;


        // TOUR PACKAGE

        if (selectedTrip === "Tour Package") {
            window.location.href = "tel:+919003872272";
            return;
        }


        const pickup = pickupInput.value.trim();
        const drop = dropInput.value.trim();

        const date = travelDate.value;
        const distance = currentDistance;


        // CURRENT GPS PICKUP VALIDATION
        if (!pickupInput.dataset.lat || !pickupInput.dataset.lon) {
            alert("Please select your Pickup Location from suggestions or map.");
            return;
        }

        // DROP LOCATION VALIDATION

        if (!dropInput.dataset.lat || !dropInput.dataset.lon) {
            alert("Please select your Drop location from suggestions or map.");
            return;
        }

        if (!pickup || !drop) {
            alert("Please enter your Pickup and Drop locations.");
            return;
        }

        if (pickup.toLowerCase() === drop.toLowerCase()) {
            alert("Pickup and Drop locations cannot be the same.");
            return;
        }

        // CAR CATEGORY

        if (!carCategory?.value) {
            alert("Please select your car category.");
            return;
        }

        // DISTANCE

        if (!Number.isFinite(distance) || distance <= 0) {
            alert("Please wait until route distance is calculated.");
            return;
        }

        // TRAVEL DATE

        if (!date) {
            alert("Please select your travel date.");
            return;
        }

        const selectedDate = new Date(date + "T00:00:00");

        const currentDate = new Date();
        currentDate.setHours(0, 0, 0, 0);

        if (
            Number.isNaN(selectedDate.getTime()) ||
            selectedDate < currentDate
        ) {
            alert("Please select a valid travel date.");
            return;
        }

        // RENTAL PACKAGE

        if (
            selectedTrip === "Rental Package" &&
            !rentalPackage?.value
        ) {
            alert("Please select your Rental Package.");
            return;
        }

        // FARE CALCULATION

        const fareResult = calculateCurrentFare();

        if (fareResult.fare === null) {

            alert(
                fareResult.needsContact
                    ? "Please call our team to confirm your journey."
                    : "Unable to calculate fare. Please try again."
            );

            return;
        }

        // CUSTOMER DETAILS

        const customerName = customerNameInput.value.trim();
        const customerPhone = customerPhoneInput.value.trim();
        if (!/^[\p{L}\p{M}\s.'-]{2,50}$/u.test(customerName)) {
            alert("Please enter a valid customer name.");
            return;
        }

        if (!customerName || !customerPhone) {
            alert("Please enter your name and phone number.");
            return;
        }

        if (!/^[6-9]\d{9}$/.test(customerPhone)) {
            alert("Please enter a valid 10-digit mobile number.");
            return;
        }

        // BOOKING DATA

        const bookingData = {

            customer_name: customerName,
            customer_phone: customerPhone,

            pickup_location: pickup,
            pickup_latitude: Number(pickupInput.dataset.lat),
            pickup_longitude: Number(pickupInput.dataset.lon),

            drop_location: drop,
            drop_latitude: Number(dropInput.dataset.lat),
            drop_longitude: Number(dropInput.dataset.lon),

            trip_type: selectedTrip,

            car_category:
                carCategory.options[carCategory.selectedIndex].text,

            travel_date: date,
            travel_time: travelTimeInput.value,

            distance_km: Number(distance.toFixed(1)),

            estimated_fare: fareResult.fare,

            booking_status: "pending"
        };

        try {

            bookingForm.dataset.submitting = "true";

            if (!window.supabase || !supabaseClient) {
                throw new Error("Supabase connection not found.");
            }

            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = "Submitting...";
            }
            // console.log("Booking saved successfully!");

            // SAVE BOOKING TO SUPABASE
            const { error } = await supabaseClient
                .from("bookings")
                .insert([bookingData]);

            if (error) {
                throw error;
            }

            // GA4 BOOKING SUCCESS EVENT
            window.dataLayer = window.dataLayer || [];

            window.dataLayer.push({
                event: "booking_success",
                trip_type: bookingData.trip_type,
                car_category: bookingData.car_category,
                estimated_fare: bookingData.estimated_fare,
                distance_km: bookingData.distance_km
            });

            console.log("Booking saved successfully!");

            // SEND WHATSAPP NOTIFICATION
            const { data: whatsappData, error: whatsappError } =
                await supabaseClient.functions.invoke("whatsapp-notify", {
                    body: {
                        to: "919003872272",
                        customer_name: bookingData.customer_name,
                        booking_id: "TCC-" + Date.now(),
                        travel_date: bookingData.travel_date,
                        pickup_location: bookingData.pickup_location,
                        drop_location: bookingData.drop_location
                    }
                });

            if (whatsappError) {
                console.error("WhatsApp notification error:", whatsappError);
            } else {
                console.log("WhatsApp notification response:", whatsappData);
            }

            // SUCCESS POPUP

            const successPopup =
                document.getElementById("successPopup");

            if (successPopup) {
                successPopup.classList.add("show");
            } else {
                alert("Your booking has been submitted successfully!");
            }

            // RESET FORM

            bookingForm.reset();

            document.getElementById("pickupSuggestions")
                ?.replaceChildren();

            document.getElementById("dropSuggestions")
                ?.replaceChildren();


            pickupInput.dataset.lat = "";
            pickupInput.dataset.lon = "";

            dropInput.dataset.lat = "";
            dropInput.dataset.lon = "";

            pickupLocationReady = false;


            if (rentalPackageGroup) {
                rentalPackageGroup.style.display = "none";
            }

            hideRoutePreview();

            updateFareCalculator();


            // Detect fresh pickup GPS for next booking.

            setCurrentPickupLocation(false);

        } catch (error) {

            console.error("Booking submission error:", error);

            alert(
                "Booking could not be submitted. Please try again or contact us."
            );

        } finally {

            if (submitButton) {
                bookingForm.dataset.submitting = "false";
                submitButton.disabled = false;
                submitButton.textContent = "Continue Booking →";
            }
        }

    });
}

// ========================================
// TOURIST SPOTS CAROUSEL
// ========================================

const touristTrack = document.getElementById("touristTrack");

if (touristTrack) {

    const touristPrev = document.querySelector(".tourist-prev");
    const touristNext = document.querySelector(".tourist-next");

    let touristAutoSlide;

    function moveTouristCarousel(direction) {

        const card = touristTrack.querySelector(".tourist-card");

        if (!card) return;

        const gap = 22;
        const cardWidth = card.getBoundingClientRect().width;

        touristTrack.scrollBy({
            left: direction * (cardWidth + gap),
            behavior: "smooth"
        });
    }

    touristPrev?.addEventListener("click", () => {
        moveTouristCarousel(-1);
    });

    touristNext?.addEventListener("click", () => {
        moveTouristCarousel(1);
    });

    function stopTouristAutoSlide() {
        clearInterval(touristAutoSlide);
    }

    function startTouristAutoSlide() {

        stopTouristAutoSlide();

        touristAutoSlide = setInterval(() => {

            const maxScroll =
                touristTrack.scrollWidth - touristTrack.clientWidth;

            if (touristTrack.scrollLeft >= maxScroll - 5) {

                touristTrack.scrollTo({
                    left: 0,
                    behavior: "smooth"
                });

            } else {

                moveTouristCarousel(1);
            }

        }, 4000);
    }

    touristTrack.addEventListener("mouseenter", stopTouristAutoSlide);
    touristTrack.addEventListener("mouseleave", startTouristAutoSlide);

    touristTrack.addEventListener("touchstart", stopTouristAutoSlide);
    touristTrack.addEventListener("touchend", startTouristAutoSlide);

    startTouristAutoSlide();
}


// ========================================
// TOURIST SPOT BOOKING BUTTON
// ========================================

document.querySelectorAll(".tourist-book-btn").forEach(button => {

    button.addEventListener("click", () => {

        const destination = button.dataset.destination;

        const pickupSection = document.getElementById("booking");

        if (pickupSection) {
            pickupSection.scrollIntoView({
                behavior: "smooth"
            });
        }

        const dropInput = document.getElementById("drop");

        if (dropInput && destination) {

            dropInput.value = destination;

            dropInput.dispatchEvent(
                new Event("input", {
                    bubbles: true
                })
            );
        }
    });
});


// ========================================
// FAQ - ONLY ONE QUESTION OPEN AT A TIME
// ========================================

document.querySelectorAll(".faq-item").forEach(item => {

    item.addEventListener("toggle", () => {

        if (item.open) {

            document.querySelectorAll(".faq-item").forEach(otherItem => {

                if (otherItem !== item) {
                    otherItem.open = false;
                }

            });
        }

    });

});


// ========================================
// BACK TO TOP BUTTON
// ========================================

const backToTop = document.getElementById("backToTop");

if (backToTop) {

    window.addEventListener("scroll", () => {

        if (window.scrollY > 300) {
            backToTop.classList.add("show");
        } else {
            backToTop.classList.remove("show");
        }

    });

    backToTop.addEventListener("click", () => {

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    });

}


// ========================================
// HERO CAR - 3D MOUSE TILT EFFECT
// ========================================

const heroCar = document.querySelector(".hero-visual .hero-image img");

if (heroCar) {

    const heroImage = heroCar.closest(".hero-image");

    if (heroImage) {

        heroImage.addEventListener("mousemove", e => {

            const rect = heroImage.getBoundingClientRect();

            const x = (e.clientX - rect.left) / rect.width;
            const y = (e.clientY - rect.top) / rect.height;

            const rotateY = (x - 0.5) * 12;
            const rotateX = (0.5 - y) * 8;

            heroCar.style.animation = "none";

            heroCar.style.transform =
                `translateY(-5px) perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;

        });

        heroImage.addEventListener("mouseleave", () => {

            heroCar.style.transform = "";
            heroCar.style.animation = "";

        });
    }
}

// ========================================
// CLOSE SUCCESS POPUP
// ========================================

function closeSuccessPopup() {

    const successPopup = document.getElementById("successPopup");

    if (successPopup) {
        successPopup.classList.remove("show");
    }

}

// ========================================
// PICKUP & DROP - SELECT FROM MAP
// ========================================

let locationPickerMap = null;
let locationPickerMarker = null;
let activeLocationInput = null;
let selectedPickerLatLng = null;

let locationPickerModal = null;
let locationPickerTitle = null;
let selectedMapAddress = null;


// ========================================
// OPEN LOCATION PICKER
// ========================================

const openLocationPicker = (inputId, title) => {

    locationPickerModal =
        document.getElementById("locationPickerModal");

    locationPickerTitle =
        document.getElementById("locationPickerTitle") ||
        document.getElementById("mapModalTitle");

    selectedMapAddress =
        document.getElementById("selectedMapAddress");

    activeLocationInput = document.getElementById(inputId);

    if (
        !activeLocationInput ||
        !locationPickerModal ||
        !locationPickerTitle ||
        !selectedMapAddress
    ) {
        console.error("Location picker HTML elements are missing.");
        return;
    }

    if (typeof L === "undefined") {
        alert("Map library is not loaded.");
        return;
    }

    locationPickerTitle.textContent = title;

    const lat = parseFloat(activeLocationInput.dataset.lat);
    const lon = parseFloat(activeLocationInput.dataset.lon);

    const initialLat = Number.isFinite(lat) ? lat : 11.1075;
    const initialLon = Number.isFinite(lon) ? lon : 77.3398;

    selectedPickerLatLng = L.latLng(initialLat, initialLon);

    locationPickerModal.classList.add("show");

    selectedMapAddress.textContent =
        activeLocationInput.value ||
        "Move the map or marker to select your location";

    setTimeout(() => {

        const mapElement =
            document.getElementById("locationPickerMap");

        if (!mapElement) {
            console.error("Location picker map container was not found.");
            return;
        }

        if (!locationPickerMap) {

            if (mapElement._leaflet_id) {
                console.error("Map container is already initialized.");
                return;
            }

            locationPickerMap = L.map(mapElement).setView(
                [initialLat, initialLon],
                14
            );

            L.tileLayer(
                "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
                {
                    attribution: "&copy; OpenStreetMap contributors",
                    maxZoom: 19
                }
            ).addTo(locationPickerMap);

            locationPickerMarker = L.marker(selectedPickerLatLng, {
                draggable: true
            }).addTo(locationPickerMap);

            locationPickerMap.on("click", event => {

                selectedPickerLatLng = event.latlng;

                locationPickerMarker.setLatLng(event.latlng);

                getPickerAddress(event.latlng);
            });

            locationPickerMarker.on("dragend", () => {

                selectedPickerLatLng =
                    locationPickerMarker.getLatLng();

                getPickerAddress(selectedPickerLatLng);
            });

        } else {

            locationPickerMap.setView(selectedPickerLatLng, 15);

            locationPickerMarker.setLatLng(selectedPickerLatLng);
        }

        locationPickerMap.invalidateSize(true);

    }, 250);

};


// ========================================
// REVERSE GEOCODING USING PHOTON
// ========================================

async function getPickerAddress(latlng) {

    if (!selectedMapAddress) return;

    selectedMapAddress.textContent = "Finding address...";

    try {

        const url = new URL("https://photon.komoot.io/reverse");

        url.search = new URLSearchParams({
            lat: latlng.lat,
            lon: latlng.lng
        });

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Address lookup failed");
        }

        const data = await response.json();

        const p = data.features?.[0]?.properties;

        if (p) {

            const address = [
                p.name,
                p.housenumber,
                p.street,
                p.suburb,
                p.city || p.county,
                p.state
            ].filter(Boolean);

            selectedMapAddress.textContent =
                [...new Set(address)].join(", ");

        } else {

            selectedMapAddress.textContent = "Selected location";
        }

    } catch (error) {

        selectedMapAddress.textContent =
            "Location selected. You can confirm it.";
    }

}


// ========================================
// OPEN PICKUP MAP
// ========================================

document.getElementById("selectPickupFromMap")
    ?.addEventListener("click", () => {

        openLocationPicker(
            "pickup",
            "Select Pickup Location"
        );

    });


// ========================================
// OPEN DROP MAP
// ========================================

document.getElementById("selectDropFromMap")
    ?.addEventListener("click", () => {

        openLocationPicker(
            "drop",
            "Select Drop Location"
        );

    });


// ========================================
// CLOSE & CONFIRM LOCATION
// ========================================

document.addEventListener("click", event => {

    // CLOSE BUTTON

    if (event.target.closest("#closeLocationPicker")) {

        document.getElementById("locationPickerModal")
            ?.classList.remove("show");

        return;
    }

    // CONFIRM BUTTON

    if (event.target.closest("#confirmMapLocation")) {

        if (!activeLocationInput || !selectedPickerLatLng) {
            return;
        }

        // Pickup must remain GPS-based.
        if (activeLocationInput.id === "pickup") {
            alert("Pickup location is automatically detected using GPS. Select the Drop location on the map.");
            return;
        }

        const address = selectedMapAddress?.textContent;

        activeLocationInput.value =
            address &&
                address !== "Finding address..." &&
                address !== "Move the map or marker to select your location"
                ? address
                : `Selected Location (${selectedPickerLatLng.lat.toFixed(5)}, ${selectedPickerLatLng.lng.toFixed(5)})`;

        activeLocationInput.dataset.lat =
            String(selectedPickerLatLng.lat);

        activeLocationInput.dataset.lon =
            String(selectedPickerLatLng.lng);

        document.getElementById("dropSuggestions")
            ?.replaceChildren();

        document.getElementById("locationPickerModal")
            ?.classList.remove("show");

        updateRouteMap();
    }

});


// ========================================
// CLOSE LOCATION PICKER - BACKDROP
// ========================================

const pickerModalElement =
    document.getElementById("locationPickerModal");

pickerModalElement?.addEventListener("click", event => {

    if (event.target === pickerModalElement) {
        pickerModalElement.classList.remove("show");
    }

});

// ========================================
// TOUR SLIDERS
// ========================================

document.querySelectorAll(".tour-slider").forEach(slider => {

    const tourSlider =
        slider.querySelector(".tour-slider-window");

    const nextButton =
        slider.querySelector(".tour-arrow.next");

    const prevButton =
        slider.querySelector(".tour-arrow.prev");

    if (!tourSlider) return;

    nextButton?.addEventListener("click", () => {

        tourSlider.scrollBy({
            left: tourSlider.clientWidth,
            behavior: "smooth"
        });

    });

    prevButton?.addEventListener("click", () => {

        tourSlider.scrollBy({
            left: -tourSlider.clientWidth,
            behavior: "smooth"
        });

    });

});
