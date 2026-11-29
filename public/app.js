
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyB8duYlpPuu1WjpYguZuuaIfYMO2NqieQ",
  authDomain: "barber-la-roma.firebaseapp.com",
  projectId: "barber-la-roma",
  storageBucket: "barber-la-roma.firebasestorage.app",
  messagingSenderId: "365938875992",
  appId: "1:365938875992:web:59d4963ffec4a53449f42d"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);

let currentUser = null;
let customerProfile = null;
let isRegisteringCustomer = false;

let stopBookings = null;
let stopMyBookings = null;

let shopSettings = {
  hours: "09:00-20:00",
  duration: 30,
  isOpen: true
};

// التنقل بين الصفحات
function showScreen(id) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.add("hidden");
  });

  const target = $(id);

  if (target) {
    target.classList.remove("hidden");
  }

  window.scrollTo(0, 0);
}

// عرض الرسائل
function message(id, value) {
  if ($(id)) {
    $(id).textContent = value;
  }
}

// حماية النصوص
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// تاريخ اليوم
function today() {
  const d = new Date();

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// التحقق من رقم الهاتف الجزائري
function normalizePhone(raw) {
  let phone = String(raw || "").replace(/[\s\-().]/g, "");

  if (/^0[567]\d{8}$/.test(phone)) {
    phone = "+213" + phone.slice(1);
  } else if (/^213[567]\d{8}$/.test(phone)) {
    phone = "+" + phone;
  }

  if (!/^\+213[567]\d{8}$/.test(phone)) {
    throw new Error("أدخل رقم هاتف جزائري صحيحًا، مثل 0550123456");
  }

  return phone;
}

// إيقاف مستمعي الحجوزات
function stopListeners() {
  if (stopBookings) {
    stopBookings();
    stopBookings = null;
  }

  if (stopMyBookings) {
    stopMyBookings();
    stopMyBookings = null;
  }
}

// التنقل
$("toAuth").onclick = () => {
  message("authMsg", "");
  showScreen("auth");
};

$("adminEntry").onclick = () => {
  message("adminMsg", "");
  showScreen("adminLogin");
};

document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => {
    showScreen(button.dataset.go);
  });
});

// ======================================
// تسجيل الزبون دون SMS
// ======================================

$("customerRegisterForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (isRegisteringCustomer) return;

  const name = $("customerName").value.trim().replace(/\s+/g, " ");

  let phone;

  if (name.length < 2 || name.length > 60) {
    message("authMsg", "يرجى إدخال اسم صحيح.");
    return;
  }

  try {
    phone = normalizePhone($("customerPhone").value);
  } catch (error) {
    message("authMsg", error.message);
    return;
  }

  const button = $("registerCustomer");

  button.disabled = true;
  isRegisteringCustomer = true;

  message("authMsg", "جارٍ تسجيلك...");

  try {
    let user = auth.currentUser;

    // استخدام حساب مجهول للزبون
    if (!user || !user.isAnonymous) {
      const result = await signInAnonymously(auth);
      user = result.user;
    }

    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const oldProfile = userSnap.data();

      if (
        oldProfile.role !== "customer" ||
        oldProfile.active !== true
      ) {
        throw new Error("الحساب غير مسموح له بالحجز.");
      }

      await updateDoc(userRef, {
        name: name,
        phone: phone
      });

    } else {
      await setDoc(userRef, {
        name: name,
        phone: phone,
        role: "customer",
        active: true,
        createdAt: serverTimestamp()
      });
    }

    // حفظ بيانات الزبون
    currentUser = user;

    customerProfile = {
      name: name,
      phone: phone,
      role: "customer",
      active: true
    };

    // عرض بيانات الزبون
    $("customerWelcome").textContent = name;
    $("customerPhoneDisplay").textContent = phone;

    // تحميل إعدادات المحل
    await loadShopSettings();

    // الانتقال إلى صفحة الحجز
    showScreen("customer");

    // تحميل حجوزات الزبون
    loadMyBookings(user.uid);

    message("authMsg", "");

  } catch (error) {
    console.error("Customer registration error:", error);

    message(
      "authMsg",
      "تعذر التسجيل: " + error.message
    );

  } finally {
    isRegisteringCustomer = false;
    button.disabled = false;
  }
});

// ======================================
// دخول المدير
// ======================================

$("adminForm").addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  const button = $("adminForm").querySelector('button[type="submit"]');

  button.disabled = true;

  message("adminMsg", "جارٍ تسجيل الدخول...");

  try {
    const result = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = result.user;

    const adminSnap = await getDoc(
      doc(db, "users", user.uid)
    );

    if (
      !adminSnap.exists() ||
      adminSnap.data().role !== "admin" ||
      adminSnap.data().active !== true
    ) {
      await signOut(auth);

      message("adminMsg", "هذا الحساب ليس حساب المدير.");

      return;
    }

    currentUser = user;
    customerProfile = null;

    await loadShopSettings();

    showScreen("admin");

    loadAllBookings();

    message("adminMsg", "");

  } catch (error) {
    console.error("Admin login error:", error);

    message(
      "adminMsg",
      "تعذر الدخول. تحقق من البريد وكلمة المرور."
    );

  } finally {
    button.disabled = false;
  }
});

// ======================================
// مراقبة حالة تسجيل الدخول
// ======================================

onAuthStateChanged(auth, async user => {

  // منع التعارض أثناء تسجيل الزبون
  if (isRegisteringCustomer) {
    return;
  }

  currentUser = user;

  if (!user) {
    customerProfile = null;
    stopListeners();

    showScreen("landing");

    return;
  }

  try {
    const profileSnap = await getDoc(
      doc(db, "users", user.uid)
    );

    if (!profileSnap.exists()) {

      if (user.isAnonymous) {
        showScreen("auth");
      } else {
        showScreen("landing");
      }

      return;
    }

    const profile = profileSnap.data();

    // المدير
    if (
      profile.role === "admin" &&
      profile.active === true &&
      !user.isAnonymous
    ) {
      customerProfile = null;

      await loadShopSettings();

      showScreen("admin");

      loadAllBookings();

      return;
    }

    // الزبون
    if (
      profile.role === "customer" &&
      profile.active === true &&
      user.isAnonymous
    ) {
      customerProfile = profile;

      $("customerWelcome").textContent =
        profile.name || "";

      $("customerPhoneDisplay").textContent =
        profile.phone || "";

      await loadShopSettings();

      showScreen("customer");

      loadMyBookings(user.uid);

      return;
    }

    await signOut(auth);

    showScreen("landing");

  } catch (error) {
    console.error("Authentication state error:", error);

    showScreen("landing");
  }
});

// ======================================
// إعدادات المحل
// ======================================

async function loadShopSettings() {
  try {
    const snap = await getDoc(
      doc(db, "settings", "shop")
    );

    if (snap.exists()) {
      shopSettings = {
        ...shopSettings,
        ...snap.data()
      };
    }

    if ($("hours")) {
      $("hours").value =
        shopSettings.hours || "09:00-20:00";
    }

    if ($("duration")) {
      $("duration").value =
        shopSettings.duration || 30;
    }

    updateShopStatus();

    generateTimes();

  } catch (error) {
    console.error("Settings error:", error);
  }
}

// ======================================
// إنشاء ساعات المواعيد
// ======================================

function generateTimes() {
  const select = $("time");

  if (!select) return;

  select.innerHTML =
    '<option value="">اختر الساعة</option>';

  const parts = (
    shopSettings.hours || "09:00-20:00"
  ).split("-");

  if (parts.length !== 2) return;

  const start = parts[0].split(":").map(Number);
  const end = parts[1].split(":").map(Number);

  let current = start[0] * 60 + start[1];

  const finish = end[0] * 60 + end[1];

  const duration = Number(shopSettings.duration) || 30;

  while (current + duration <= finish) {

    const hour = String(
      Math.floor(current / 60)
    ).padStart(2, "0");

    const minute = String(
      current % 60
    ).padStart(2, "0");

    const value = `${hour}:${minute}`;

    const option = document.createElement("option");

    option.value = value;
    option.textContent = value;

    select.appendChild(option);

    current += duration;
  }
}

$("date").min = today();

$("date").addEventListener("change", generateTimes);

// ======================================
// إرسال طلب الحجز
// ======================================

$("bookingForm").addEventListener("submit", async event => {
  event.preventDefault();

  if (
    !currentUser ||
    !currentUser.isAnonymous ||
    !customerProfile
  ) {
    message(
      "bookingMsg",
      "يرجى تسجيل بياناتك أولاً."
    );

    return;
  }

  if (!shopSettings.isOpen) {
    message(
      "bookingMsg",
      "المحل مغلق مؤقتًا."
    );

    return;
  }

  const service = $("service").value;
  const date = $("date").value;
  const time = $("time").value;
  const note = $("note").value.trim();

  if (!date || !time) {
    message(
      "bookingMsg",
      "اختر التاريخ والساعة."
    );

    return;
  }

  if (date < today()) {
    message(
      "bookingMsg",
      "لا يمكن اختيار تاريخ مضى."
    );

    return;
  }

  try {
    message(
      "bookingMsg",
      "جارٍ إرسال طلبك..."
    );

    await addDoc(
      collection(db, "bookings"),
      {
        userId: currentUser.uid,
        name: customerProfile.name,
        phone: customerProfile.phone,
        service: service,
        date: date,
        time: time,
        note: note,
        status: "pending",
        createdAt: serverTimestamp()
      }
    );

    $("bookingForm").reset();

    $("date").min = today();

    generateTimes();

    message(
      "bookingMsg",
      "تم إرسال الحجز. انتظر موافقة الحلاق."
    );

  } catch (error) {
    console.error("Booking error:", error);

    message(
      "bookingMsg",
      "تعذر إرسال الحجز: " + error.message
    );
  }
});

// ======================================
// حجوزات الزبون
// ======================================

function loadMyBookings(uid) {

  if (stopMyBookings) {
    stopMyBookings();
  }

  const q = query(
    collection(db, "bookings"),
    where("userId", "==", uid)
  );

  stopMyBookings = onSnapshot(
    q,
    snapshot => {

      const container = $("myBookings");

      if (snapshot.empty) {
        container.textContent = "لا توجد حجوزات.";
        return;
      }

      const rows = [];

      snapshot.forEach(item => {

        const b = item.data();

        const status = {
          pending: "قيد الانتظار",
          accepted: "مقبول",
          rejected: "مرفوض"
        }[b.status] || b.status;

        rows.push(`
          <div class="booking">
            <b>${escapeHTML(b.service)}</b>
            <p>التاريخ: ${escapeHTML(b.date)}</p>
            <p>الساعة: ${escapeHTML(b.time)}</p>
            <p>الحالة: ${escapeHTML(status)}</p>
          </div>
        `);
      });

      container.innerHTML = rows.join("");

    },
    error => {
      console.error("My bookings error:", error);

      message(
        "bookingMsg",
        "تعذر تحميل الحجوزات: " + error.message
      );
    }
  );
}

// ======================================
// حجوزات المدير
// ======================================

function loadAllBookings() {

  if (stopBookings) {
    stopBookings();
  }

  stopBookings = onSnapshot(
    collection(db, "bookings"),
    snapshot => {

      const container = $("allBookings");

      const pendingItems = [];

      let pendingCount = 0;
      let todayCount = 0;

      snapshot.forEach(item => {

        const b = item.data();

        if (b.status === "pending") {
          pendingCount++;
        }

        if (
          b.status === "accepted" &&
          b.date === today()
        ) {
          todayCount++;
        }

        const buttons = b.status === "pending"
          ? `
            <button
              data-action="accept"
              data-id="${escapeHTML(item.id)}">
              قبول
            </button>

            <button
              data-action="reject"
              data-id="${escapeHTML(item.id)}">
              رفض
            </button>
          `
          : "";

        pendingItems.push(`
          <div class="booking">

            <h3>${escapeHTML(b.name)}</h3>

            <p>الهاتف: ${escapeHTML(b.phone)}</p>

            <p>الخدمة: ${escapeHTML(b.service)}</p>

            <p>التاريخ: ${escapeHTML(b.date)}</p>

            <p>الساعة: ${escapeHTML(b.time)}</p>

            <p>الملاحظة: ${escapeHTML(b.note || "لا توجد")}</p>

            <p>الحالة: ${escapeHTML(b.status)}</p>

            ${buttons}

          </div>
        `);
      });

      $("pending").textContent = pendingCount;

      $("today").textContent = todayCount;

      container.innerHTML = pendingItems.length
        ? pendingItems.join("")
        : "لا توجد حجوزات.";

    },
    error => {
      console.error("All bookings error:", error);

      message(
        "settingsMsg",
        "تعذر تحميل الحجوزات: " + error.message
      );
    }
  );
}

// ======================================
// قبول أو رفض الحجز
// ======================================

$("allBookings").addEventListener(
  "click",
  async event => {

    const button = event.target.closest("[data-action]");

    if (!button) return;

    const status = button.dataset.action === "accept"
      ? "accepted"
      : "rejected";

    try {

      await updateDoc(
        doc(db, "bookings", button.dataset.id),
        {
          status: status,
          updatedAt: serverTimestamp()
        }
      );

    } catch (error) {
      console.error("Update booking error:", error);

      alert(
        "تعذر تحديث الحجز: " + error.message
      );
    }
  }
);

// ======================================
// حفظ إعدادات المحل
// ======================================

$("settings").addEventListener(
  "submit",
  async event => {

    event.preventDefault();

    const hours = $("hours").value.trim();

    const duration = Number(
      $("duration").value
    );

    if (
      !/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(hours) ||
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 180
    ) {
      message(
        "settingsMsg",
        "تحقق من ساعات العمل ومدة الموعد."
      );

      return;
    }

    try {

      await setDoc(
        doc(db, "settings", "shop"),
        {
          hours: hours,
          duration: duration
        },
        { merge: true }
      );

      shopSettings.hours = hours;
      shopSettings.duration = duration;

      generateTimes();

      message(
        "settingsMsg",
        "تم حفظ الإعدادات بنجاح."
      );

    } catch (error) {
      console.error("Save settings error:", error);

      message(
        "settingsMsg",
        "تعذر الحفظ: " + error.message
      );
    }
  }
);

// ======================================
// حالة المحل
// ======================================

function updateShopStatus() {

  if ($("shopStatusText")) {

    $("shopStatusText").textContent =
      shopSettings.isOpen
        ? "المحل مفتوح ويستقبل الحجوزات"
        : "المحل مغلق مؤقتًا";
  }

  if ($("shopStatusButton")) {

    $("shopStatusButton").textContent =
      shopSettings.isOpen
        ? "إغلاق المحل مؤقتًا"
        : "فتح المحل";
  }
}

$("shopStatusButton").addEventListener(
  "click",
  async () => {

    try {

      const next = !shopSettings.isOpen;

      await setDoc(
        doc(db, "settings", "shop"),
        {
          isOpen: next
        },
        { merge: true }
      );

      shopSettings.isOpen = next;

      updateShopStatus();

    } catch (error) {
      console.error("Shop status error:", error);

      alert(
        "تعذر تغيير حالة المحل: " + error.message
      );
    }
  }
);

// ======================================
// خروج الزبون
// ======================================

$("customerLogout").addEventListener(
  "click",
  async () => {

    stopListeners();

    customerProfile = null;
    currentUser = null;

    try {
      await signOut(auth);
      showScreen("landing");
    } catch (error) {
      console.error(error);
      alert("تعذر تسجيل الخروج.");
    }
  }
);

// ======================================
// خروج المدير
// ======================================

$("adminLogout").addEventListener(
  "click",
  async () => {

    stopListeners();

    customerProfile = null;
    currentUser = null;

    try {
      await signOut(auth);
      showScreen("landing");
    } catch (error) {
      console.error(error);
      alert("تعذر تسجيل الخروج.");
    }
  }
);

// بدء التطبيق
showScreen("landing");

console.log(
  "Barber La Roma ready - Customer registration without SMS"
);
