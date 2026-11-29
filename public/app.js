
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyB8duYlpPuu1WjpYguZuuaIfYMO2NqieVQ",
  authDomain: "barber-la-roma.firebaseapp.com",
  projectId: "barber-la-roma",
  storageBucket: "barber-la-roma.firebasestorage.app",
  messagingSenderId: "365938875992",
  appId: "1:365938875992:web:59d4963ffec4a53449f42d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Application state
let currentUser = null;
let confirmationResult = null;
let recaptchaVerifier = null;
let bookingsListener = null;
let myBookingsListener = null;
let installPrompt = null;
let shopSettings = {
  hours: "09:00-20:00",
  duration: 30,
  isOpen: true
};

// Helpers
const $ = id => document.getElementById(id);

function showMessage(id, message) {
  const element = $(id);
  if (element) element.textContent = message;
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.add("hidden");
  });

  const target = $(screenId);
  if (target) target.classList.remove("hidden");

  window.scrollTo(0, 0);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function stopListeners() {
  if (bookingsListener) {
    bookingsListener();
    bookingsListener = null;
  }

  if (myBookingsListener) {
    myBookingsListener();
    myBookingsListener = null;
  }
}

// Navigation
$("toAuth")?.addEventListener("click", () => {
  showScreen("auth");
});

$("adminEntry")?.addEventListener("click", () => {
  showScreen("adminLogin");
});

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    showScreen(button.dataset.go);
  });
});

// Phone authentication
$("sendCode")?.addEventListener("click", async () => {
  const phone = $("regPhone").value.trim();

  if (!phone.startsWith("+") || phone.length < 10) {
    showMessage("authMsg", "أدخل رقم الهاتف مع رمز الدولة، مثال +213XXXXXXXXX");
    return;
  }

  try {
    $("sendCode").disabled = true;
    showMessage("authMsg", "جارٍ إرسال رمز التحقق...");

    if (!recaptchaVerifier) {
      recaptchaVerifier = new RecaptchaVerifier(
        auth,
        "recaptcha-container",
        { size: "normal" }
      );
    }

    confirmationResult = await signInWithPhoneNumber(
      auth,
      phone,
      recaptchaVerifier
    );

    $("codeArea").classList.remove("hidden");
    showMessage("authMsg", "تم إرسال الرمز. تحقق من رسائل هاتفك.");
  } catch (error) {
    console.error(error);
    showMessage("authMsg", "تعذر إرسال الرمز: " + error.message);

    if (recaptchaVerifier) {
      try {
        await recaptchaVerifier.clear();
      } catch (_) {}
      recaptchaVerifier = null;
    }
  } finally {
    $("sendCode").disabled = false;
  }
});

$("verifyCode")?.addEventListener("click", async () => {
  const code = $("smsCode").value.trim();

  if (!confirmationResult || code.length < 4) {
    showMessage("authMsg", "أدخل رمز التحقق الذي وصلك.");
    return;
  }

  try {
    $("verifyCode").disabled = true;
    showMessage("authMsg", "جارٍ التحقق...");

    const result = await confirmationResult.confirm(code);
    const user = result.user;

    await setDoc(doc(db, "users", user.uid), {
      phone: user.phoneNumber || "",
      role: "customer",
      active: true,
      lastLogin: serverTimestamp()
    }, { merge: true });

    currentUser = user;
    showScreen("customer");
    loadMyBookings(user.uid);
    showMessage("authMsg", "");
  } catch (error) {
    console.error(error);
    showMessage("authMsg", "رمز غير صحيح أو انتهت صلاحيته: " + error.message);
  } finally {
    $("verifyCode").disabled = false;
  }
});

// Admin authentication
$("adminForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  try {
    showMessage("adminMsg", "جارٍ تسجيل الدخول...");

    const result = await signInWithEmailAndPassword(auth, email, password);
    const user = result.user;

    const adminDoc = await getDoc(doc(db, "users", user.uid));

    if (
      !adminDoc.exists() ||
      adminDoc.data().role !== "admin" ||
      adminDoc.data().active !== true
    ) {
      await signOut(auth);
      showMessage("adminMsg", "هذا الحساب ليس حساب المدير المصرح به.");
      return;
    }

    currentUser = user;
    showScreen("admin");
    await loadSettings();
    loadAllBookings();
  } catch (error) {
    console.error(error);
    showMessage("adminMsg", "تعذر الدخول: " + error.message);
  }
});

// Authentication state
onAuthStateChanged(auth, async user => {
  currentUser = user;

  if (!user) {
    stopListeners();
    return;
  }

  try {
    const userDoc = await getDoc(doc(db, "users", user.uid));

    if (
      userDoc.exists() &&
      userDoc.data().role === "admin" &&
      userDoc.data().active === true
    ) {
      showScreen("admin");
      await loadSettings();
      loadAllBookings();
    } else if (user.phoneNumber) {
      showScreen("customer");
      loadMyBookings(user.uid);
    } else {
      await signOut(auth);
      showScreen("landing");
    }
  } catch (error) {
    console.error("Authentication check:", error);
    showScreen("landing");
  }
});

// Customer bookings
$("bookingForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser || !currentUser.phoneNumber) {
    showMessage("bookingMsg", "سجل الدخول أولاً.");
    return;
  }

  const service = $("service").value;
  const date = $("date").value;
  const time = $("time").value;
  const note = $("note").value.trim();

  if (!date || !time) {
    showMessage("bookingMsg", "اختر التاريخ والساعة.");
    return;
  }

  if (!shopSettings.isOpen) {
    showMessage("bookingMsg", "المحل غير متاح حاليًا.");
    return;
  }

  if (date < localDateString()) {
    showMessage("bookingMsg", "لا يمكنك اختيار تاريخ مضى.");
    return;
  }

  try {
    showMessage("bookingMsg", "جارٍ إرسال طلبك...");

    await addDoc(collection(db, "bookings"), {
      userId: currentUser.uid,
      phone: currentUser.phoneNumber,
      service,
      date,
      time,
      note,
      status: "pending",
      createdAt: serverTimestamp()
    });

    $("bookingForm").reset();
    $("time").innerHTML = '<option value="">اختر التاريخ أولاً</option>';
    showMessage("bookingMsg", "تم إرسال طلبك بنجاح. انتظر موافقة الحلاق.");
  } catch (error) {
    console.error(error);
    showMessage("bookingMsg", "تعذر إرسال الحجز: " + error.message);
  }
});

// Load customer's bookings
function loadMyBookings(uid) {
  if (myBookingsListener) myBookingsListener();

  const q = query(
    collection(db, "bookings"),
    where("userId", "==", uid)
  );

  myBookingsListener = onSnapshot(q, snapshot => {
    const container = $("myBookings");

    if (!container) return;

    if (snapshot.empty) {
      container.textContent = "لا توجد مواعيد بعد.";
      return;
    }

    const items = [];

    snapshot.forEach(item => {
      const booking = item.data();

      items.push(`
        <div class="panel">
          <b>${escapeHtml(booking.service)}</b>
          <p>التاريخ: ${escapeHtml(booking.date)}</p>
          <p>الساعة: ${escapeHtml(booking.time)}</p>
          <p>الحالة: ${escapeHtml(statusText(booking.status))}</p>
        </div>
      `);
    });

    container.innerHTML = items.join("");
  }, error => {
    console.error(error);
    showMessage("bookingMsg", "تعذر تحميل مواعيدك.");
  });
}

function statusText(status) {
  const labels = {
    pending: "قيد الانتظار",
    accepted: "مقبول",
    rejected: "مرفوض"
  };

  return labels[status] || status || "غير معروف";
}

// Admin bookings
function loadAllBookings() {
  if (bookingsListener) bookingsListener();

  bookingsListener = onSnapshot(collection(db, "bookings"), snapshot => {
    const container = $("allBookings");

    if (!container) return;

    let pendingCount = 0;
    let todayCount = 0;
    const todayDate = localDateString();
    const items = [];

    snapshot.forEach(item => {
      const booking = item.data();

      if (booking.status === "pending") pendingCount++;

      if (
        booking.status === "accepted" &&
        booking.date === todayDate
      ) {
        todayCount++;
      }

      items.push(`
        <div class="panel">
          <b>${escapeHtml(booking.service)}</b>
          <p>الهاتف: ${escapeHtml(booking.phone)}</p>
          <p>التاريخ: ${escapeHtml(booking.date)}</p>
          <p>الساعة: ${escapeHtml(booking.time)}</p>
          <p>ملاحظة: ${escapeHtml(booking.note || "لا توجد")}</p>
          <p>الحالة: ${escapeHtml(statusText(booking.status))}</p>

          ${
            booking.status === "pending"
              ? `
                <button class="gold" data-action="accept" data-id="${escapeHtml(item.id)}">قبول</button>
                <button class="outline" data-action="reject" data-id="${escapeHtml(item.id)}">رفض</button>
              `
              : ""
          }
        </div>
      `);
    });

    $("pending").textContent = pendingCount;
    $("today").textContent = todayCount;
    container.innerHTML = items.length ? items.join("") : "لا توجد حجوزات.";
  }, error => {
    console.error(error);
    showMessage("settingsMsg", "تعذر تحميل الحجوزات: " + error.message);
  });
}

// Accept / reject booking
$("allBookings")?.addEventListener("click", async event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  if (!currentUser) return;

  const id = button.dataset.id;
  const action = button.dataset.action;
  const newStatus = action === "accept" ? "accepted" : "rejected";

  try {
    await updateDoc(doc(db, "bookings", id), {
      status: newStatus,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error(error);
    alert("تعذر تحديث الحجز: " + error.message);
  }
});

// Shop settings
async function loadSettings() {
  try {
    const settingsDoc = await getDoc(doc(db, "settings", "shop"));

    if (settingsDoc.exists()) {
      shopSettings = {
        ...shopSettings,
        ...settingsDoc.data()
      };
    }

    $("hours").value = shopSettings.hours || "09:00-20:00";
    $("duration").value = shopSettings.duration || 30;

    addShopStatusControl();
    updateShopStatusText();
  } catch (error) {
    console.error(error);
    showMessage("settingsMsg", "تعذر تحميل إعدادات المحل.");
  }
}

function addShopStatusControl() {
  const settingsPanel = $("settings")?.parentElement;
  if (!settingsPanel || $("shopStatusButton")) return;

  const wrapper = document.createElement("div");
  wrapper.className = "panel";
  wrapper.innerHTML = `
    <h3>حالة المحل</h3>
    <p id="shopStatusText"></p>
    <button id="shopStatusButton" class="gold" type="button">
      تغيير حالة المحل
    </button>
  `;

  settingsPanel.appendChild(wrapper);

  $("shopStatusButton").addEventListener("click", async () => {
    shopSettings.isOpen = !shopSettings.isOpen;

    try {
      await setDoc(doc(db, "settings", "shop"), {
        isOpen: shopSettings.isOpen
      }, { merge: true });

      updateShopStatusText();
    } catch (error) {
      console.error(error);
      shopSettings.isOpen = !shopSettings.isOpen;
      alert("تعذر تغيير حالة المحل: " + error.message);
    }
  });
}

function updateShopStatusText() {
  if ($("shopStatusText")) {
    $("shopStatusText").textContent =
      shopSettings.isOpen ? "المحل متاح لاستقبال الحجوزات" : "المحل مغلق أو غير متاح";
  }

  if ($("shopStatusButton")) {
    $("shopStatusButton").textContent =
      shopSettings.isOpen ? "إغلاق المحل مؤقتًا" : "فتح المحل";
  }
}

$("settings")?.addEventListener("submit", async event => {
  event.preventDefault();

  const hours = $("hours").value.trim();
  const duration = Number($("duration").value);

  if (!hours || !Number.isInteger(duration) || duration < 15 || duration > 180) {
    showMessage("settingsMsg", "تحقق من ساعات العمل ومدة الموعد.");
    return;
  }

  try {
    await setDoc(doc(db, "settings", "shop"), {
      hours,
      duration
    }, { merge: true });

    shopSettings.hours = hours;
    shopSettings.duration = duration;

    showMessage("settingsMsg", "تم حفظ إعدادات المحل.");
  } catch (error) {
    console.error(error);
    showMessage("settingsMsg", "تعذر حفظ الإعدادات: " + error.message);
  }
});

// Generate appointment times
function generateTimes() {
  const select = $("time");
  if (!select) return;

  select.innerHTML = '<option value="">اختر الساعة</option>';

  const [startText, endText] = (shopSettings.hours || "09:00-20:00").split("-");
  const [startHour, startMinute] = (startText || "09:00").split(":").map(Number);
  const [endHour, endMinute] = (endText || "20:00").split(":").map(Number);

  let current = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const duration = Number(shopSettings.duration) || 30;

  while (current + duration <= end) {
    const hour = String(Math.floor(current / 60)).padStart(2, "0");
    const minute = String(current % 60).padStart(2, "0");
    const value = `${hour}:${minute}`;

    const option = document.createElement("option");
    option.value = value;
    option.textContent = value;
    select.appendChild(option);

    current += duration;
  }
}

$("date")?.addEventListener("change", generateTimes);

if ($("date")) {
  $("date").min = localDateString();
}

// Logout
$("customerLogout")?.addEventListener("click", async () => {
  stopListeners();
  await signOut(auth);
  showScreen("landing");
});

$("adminLogout")?.addEventListener("click", async () => {
  stopListeners();
  await signOut(auth);
  showScreen("landing");
});

// Browser notification permission
$("notify")?.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("هذا المتصفح لا يدعم الإشعارات.");
    return;
  }

  const permission = await Notification.requestPermission();

  if (permission === "granted") {
    alert("تم السماح بإشعارات المتصفح. لم يتم إعداد إشعارات الحجوزات الفورية بعد.");
  } else {
    alert("لم يتم السماح بالإشعارات.");
  }
});

// Install application
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  $("install")?.classList.remove("hidden");
});

$("install")?.addEventListener("click", async () => {
  if (!installPrompt) return;

  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $("install")?.classList.add("hidden");
});

// Initial screen
showScreen("landing");

console.log("Barber La Roma initialized");
