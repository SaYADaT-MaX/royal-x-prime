/* =====================================================
   ROYAL X PRIME (RXP)
   Main JavaScript Application
   File: app.js
   Updated: Admin Settings Save Fix
===================================================== */

import {
  auth,
  db,
  googleProvider,
  authPersistence,
  ADMIN_EMAIL
} from "./firebase-config.js";

import {
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

/* =====================================================
   COMMON FUNCTIONS
===================================================== */

const $ = (id) => document.getElementById(id);

const page = location.pathname.split("/").pop() || "index.html";

let currentUser = null;
let isAdmin = false;

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showMessage(id, message, type = "info") {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.className = `message ${type}`;
  element.style.display = "block";
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value ?? "";
}

/* =====================================================
   SHOW / HIDE FUNCTIONS
===================================================== */

function showElement(id) {
  const element = $(id);
  if (!element) return;

  element.hidden = false;
  element.removeAttribute("hidden");
  element.style.removeProperty("display");

  if (window.getComputedStyle(element).display === "none") {
    if (id === "adminLayout") {
      element.style.setProperty("display", "grid", "important");
    } else {
      element.style.setProperty("display", "block", "important");
    }
  }
}

function hideElement(id) {
  const element = $(id);
  if (!element) return;

  element.style.setProperty("display", "none", "important");
}

function formatDate(value) {
  if (!value) return "তারিখ নির্ধারিত হয়নি";

  const date = value.toDate
    ? value.toDate()
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "তারিখ নির্ধারিত হয়নি";
  }

  return date.toLocaleDateString("bn-BD", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function showError(error, messageId = null) {
  console.error("RXP Error:", error);

  let message = "একটি সমস্যা হয়েছে। আবার চেষ্টা করো।";

  if (error?.code === "permission-denied") {
    message = "Firebase Rules অনুমতি দেয়নি। Firestore Rules পরীক্ষা করতে হবে।";
  } else if (error?.code === "auth/popup-closed-by-user") {
    message = "Login বাতিল করা হয়েছে।";
  } else if (error?.code === "auth/unauthorized-domain") {
    message = "Firebase Authentication-এ এই ওয়েবসাইটের Domain যোগ করতে হবে।";
  } else if (error?.code === "auth/popup-blocked") {
    message = "Login Popup Block হয়েছে। আবার চেষ্টা করো।";
  }

  if (messageId) showMessage(messageId, message, "error");
  else alert(message);
}

function setButtonLoading(button, loading, originalText = "Submit") {
  if (!button) return;

  button.disabled = loading;
  button.textContent = loading ? "অপেক্ষা করো..." : originalText;
}

function isAdminPage() {
  return page === "admin.html" || page.startsWith("admin-");
}

/* =====================================================
   FIREBASE AUTHENTICATION
===================================================== */

async function loginWithGoogle(messageId = "loginMessage") {
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    showError(error, messageId);
  }
}

async function logout() {
  try {
    await signOut(auth);
    location.href = "index.html";
  } catch (error) {
    showError(error);
  }
}

document.addEventListener("click", (event) => {
  const loginButton = event.target.closest("#googleLoginBtn");

  if (loginButton) {
    loginWithGoogle();
  }

  const logoutButton = event.target.closest("#logoutBtn");

  if (logoutButton) {
    logout();
  }
});

/* =====================================================
   AUTH STATE
===================================================== */

async function handleAuthState(user) {
  currentUser = user;

  isAdmin = Boolean(
    user &&
    user.email &&
    user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  // Admin page protection
  if (isAdminPage()) {

    if (!user || !isAdmin) {
      hideElement("adminLayout");
      showElement("adminAccessDenied");

      setText(
        "adminAccessMessage",
        user
          ? "এই অ্যাকাউন্টের Admin অনুমতি নেই।"
          : "Admin Panel ব্যবহার করতে Admin Google Account দিয়ে Login করো।"
      );

      return;
    }

    hideElement("adminAccessDenied");
    showElement("adminLayout");

    setText("adminEmail", user.email);

    await loadAdminPage();
    return;
  }

  // Login page
  if (page === "login.html") {
    if (user) {
      location.href = "dashboard.html";
      return;
    }
  }

  // Dashboard
  if (page === "dashboard.html") {
    if (!user) {
      location.href = "login.html";
      return;
    }

    await loadDashboard();
  }

  // Apply page
  if (page === "apply.html" && !user) {
    const form = $("applicationForm");

    if (form) {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        showMessage(
          "applicationMessage",
          "Application জমা দিতে আগে Google Login করো।",
          "error"
        );
      }, { once: true });
    }
  }
}

/* =====================================================
   PLAYER APPLICATION
===================================================== */

async function submitApplication(event) {
  event.preventDefault();

  if (!currentUser) {
    showMessage("applicationMessage", "আগে Google Login করো।", "error");
    return;
  }

  const form = $("applicationForm");
  const button = $("submitApplication");

  if (!form) return;

  const nickname = $("nickname")?.value.trim();
  const uid = $("uid")?.value.trim();
  const level = Number($("level")?.value);
  const rank = $("rank")?.value;
  const mainRole = $("mainRole")?.value;
  const secondRole = $("secondRole")?.value || "";
  const preferredSquad = $("preferredSquad")?.value;
  const about = $("about")?.value.trim() || "";

  if (!nickname || !uid || !level || !rank || !mainRole || !preferredSquad) {
    showMessage("applicationMessage", "সব প্রয়োজনীয় তথ্য পূরণ করো।", "error");
    return;
  }

  if (!Number.isFinite(level) || level < 1 || level > 100) {
    showMessage("applicationMessage", "সঠিক Player Level দাও।", "error");
    return;
  }

  const data = {
    nickname,
    uid,
    level,
    rank,
    mainRole,
    secondRole,
    preferredSquad,
    about,
    status: "pending",
    photoConsent: Boolean($("photoConsent")?.checked),
    applicantUid: currentUser.uid,
    applicantEmail: currentUser.email || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    setButtonLoading(button, true, "Submit Application");

    await setDoc(doc(db, "applications", currentUser.uid), data);

    showMessage(
      "applicationMessage",
      "তোমার Application সফলভাবে জমা হয়েছে। Admin Review করার পর জানানো হবে।",
      "success"
    );

    form.reset();

  } catch (error) {
    showError(error, "applicationMessage");
  } finally {
    setButtonLoading(button, false, "Submit Application");
  }
}

if ($("applicationForm")) {
  $("applicationForm").addEventListener("submit", submitApplication);
}

/* =====================================================
   LOAD PLAYER APPLICATION STATUS
===================================================== */

async function getMyApplication() {
  if (!currentUser) return null;

  const snap = await getDoc(doc(db, "applications", currentUser.uid));

  return snap.exists() ? snap.data() : null;
}

/* =====================================================
   PUBLIC PLAYERS
===================================================== */

async function getApprovedPlayers() {
  const q = query(
    collection(db, "players"),
    where("approved", "==", true)
  );

  const snapshot = await getDocs(q);

  return snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));
}

function playerCard(player) {
  const nickname = escapeHTML(player.nickname || "Unknown Player");
  const role = escapeHTML(player.mainRole || "Player");
  const squad = escapeHTML(player.preferredSquad || player.squad || "Unassigned");

  const photo = player.photoURL
    ? `<img class="player-photo" src="${escapeHTML(player.photoURL)}" alt="Player Photo">`
    : `<div class="player-avatar">${nickname.charAt(0).toUpperCase()}</div>`;

  return `
    <article class="card player-card">
      ${photo}
      <h3 class="player-name">${nickname}</h3>
      <p class="player-meta">${role}</p>
      <p class="player-meta">${squad}</p>
      <a class="btn btn-outline"
         href="player-profile.html?id=${encodeURIComponent(player.id)}">
         View Profile
      </a>
    </article>
  `;
}

async function loadPlayers() {
  const container = $("playerGrid");
  if (!container) return;

  try {
    let players = await getApprovedPlayers();

    const search = $("playerSearch");
    const squadFilter = $("squadFilter");
    const roleFilter = $("roleFilter");

    function render() {
      const term = search?.value.trim().toLowerCase() || "";
      const squad = squadFilter?.value || "";
      const role = roleFilter?.value || "";

      const filtered = players.filter((player) => {
        const name = (player.nickname || "").toLowerCase();
        const playerSquad = player.preferredSquad || player.squad || "";

        return (
          name.includes(term) &&
          (!squad || playerSquad === squad) &&
          (!role || player.mainRole === role)
        );
      });

      container.innerHTML = filtered.length
        ? filtered.map(playerCard).join("")
        : `<div class="empty-state">কোনো Player পাওয়া যায়নি।</div>`;
    }

    [search, squadFilter, roleFilter].forEach((element) => {
      element?.addEventListener("input", render);
      element?.addEventListener("change", render);
    });

    render();

  } catch (error) {
    showError(error);
    container.innerHTML = `<div class="empty-state">Player লোড করা যায়নি।</div>`;
  }
}

/* =====================================================
   PLAYER PROFILE
===================================================== */

async function loadPlayerProfile() {
  if (!$("profileDetails")) return;

  const params = new URLSearchParams(location.search);
  const playerId = params.get("id");

  if (!playerId) {
    showMessage("profileLoading", "Player ID পাওয়া যায়নি।", "error");
    return;
  }

  try {
    const snap = await getDoc(doc(db, "players", playerId));

    if (!snap.exists() || snap.data().approved !== true) {
      showMessage("profileLoading", "Player পাওয়া যায়নি।", "error");
      return;
    }

    const player = snap.data();

    setText("profileNickname", player.nickname);
    setText("profileUid", player.uid);
    setText("profileLevel", player.level);
    setText("profileRank", player.rank);
    setText("profileRole", player.mainRole);
    setText("profileSecondRole", player.secondRole);
    setText("profileSquad", player.preferredSquad || player.squad);
    setText("profileAbout", player.about);

    if (player.photoURL && $("profilePhoto")) {
      $("profilePhoto").src = player.photoURL;
      showElement("profilePhoto");
      hideElement("profileAvatar");
    } else {
      setText("profileAvatar", (player.nickname || "P").charAt(0).toUpperCase());
    }

    hideElement("profileLoading");
    showElement("profileDetails");

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   SQUADS
===================================================== */

async function loadSquads() {
  const containers = [
    "squad01Members",
    "squad02Members",
    "squad03Members",
    "squad04Members"
  ];

  if (!containers.some((id) => $(id))) return;

  try {
    const players = await getApprovedPlayers();

    const squads = {
      "Squad 01": [],
      "Squad 02": [],
      "Squad 03": [],
      "Squad 04": []
    };

    players.forEach((player) => {
      const squad = player.preferredSquad || player.squad;

      if (squads[squad]) {
        squads[squad].push(player);
      }
    });

    Object.entries(squads).forEach(([name, members], index) => {
      const container = $(containers[index]);
      if (!container) return;

      container.innerHTML = members.length
        ? members.map(playerCard).join("")
        : `<div class="empty-state">এই Squad-এ এখনো কোনো Player নেই।</div>`;
    });

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   TOURNAMENTS
===================================================== */

async function getTournaments() {
  const snapshot = await getDocs(collection(db, "tournaments"));

  return snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));
}

function tournamentCard(item) {
  return `
    <article class="card tournament-card">
      ${item.posterURL ? `
        <img class="tournament-poster"
             src="${escapeHTML(item.posterURL)}"
             alt="Tournament Poster">
      ` : ""}

      <span class="badge">${escapeHTML(item.status || "upcoming")}</span>

      <h3>${escapeHTML(item.name || "Tournament")}</h3>

      <p>${escapeHTML(item.description || "")}</p>

      <div class="tournament-info">
        <span class="badge">${escapeHTML(item.mode || "Squad")}</span>
        <span class="badge">${escapeHTML(item.slots || "TBA")} Slots</span>
      </div>

      <p class="player-meta">${formatDate(item.date)}</p>

      <a class="btn btn-outline"
         href="tournament-details.html?id=${encodeURIComponent(item.id)}">
         Tournament Details
      </a>
    </article>
  `;
}

async function loadTournaments() {
  const container = $("tournamentList");
  const resultsContainer = $("tournamentResults");

  if (!container && !resultsContainer) return;

  try {
    let tournaments = await getTournaments();

    function render() {
      const mode = $("tournamentModeFilter")?.value || "";
      const status = $("tournamentStatusFilter")?.value || "";

      const filtered = tournaments.filter((item) => (
        (!mode || item.mode === mode) &&
        (!status || item.status === status)
      ));

      if (container) {
        container.innerHTML = filtered.length
          ? filtered.map(tournamentCard).join("")
          : `<div class="empty-state">কোনো Tournament পাওয়া যায়নি।</div>`;
      }

      if (resultsContainer) {
        const completed = tournaments.filter(
          (item) => item.status === "completed"
        );

        resultsContainer.innerHTML = completed.length
          ? completed.map(tournamentCard).join("")
          : `<div class="empty-state">এখনো কোনো Tournament Result প্রকাশিত হয়নি।</div>`;
      }
    }

    $("tournamentModeFilter")?.addEventListener("change", render);
    $("tournamentStatusFilter")?.addEventListener("change", render);

    render();

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   TOURNAMENT DETAILS
===================================================== */

async function loadTournamentDetails() {
  if (!$("tournamentContent")) return;

  const id = new URLSearchParams(location.search).get("id");

  if (!id) {
    showMessage("tournamentLoading", "Tournament ID পাওয়া যায়নি।", "error");
    return;
  }

  try {
    const snap = await getDoc(doc(db, "tournaments", id));

    if (!snap.exists()) {
      showMessage("tournamentLoading", "Tournament পাওয়া যায়নি।", "error");
      return;
    }

    const item = snap.data();

    setText("tournamentName", item.name);
    setText("tournamentDescription", item.description);
    setText("tournamentMode", item.mode);
    setText("tournamentSlots", item.slots);
    setText("tournamentRegistered", item.registeredCount ?? 0);
    setText("tournamentDate", formatDate(item.date));
    setText("tournamentTime", item.time);
    setText("tournamentRules", item.rules);
    setText("tournamentSchedule", item.schedule);
    setText("tournamentResults", item.results);
    setText("tournamentStatus", item.status);

    if (item.posterURL && $("tournamentPoster")) {
      $("tournamentPoster").src = item.posterURL;
    }

    const registerButton = $("registerTournamentBtn");

    if (
      registerButton &&
      (item.status !== "open" || item.registrationOpen === false)
    ) {
      registerButton.disabled = true;
      registerButton.textContent = "Registration Closed";
    }

    if (registerButton && item.status === "open") {
      registerButton.onclick = () => {
        location.href = `register-tournament.html?id=${encodeURIComponent(id)}`;
      };
    }

    hideElement("tournamentLoading");
    showElement("tournamentContent");

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   TOURNAMENT REGISTRATION
===================================================== */

async function submitTournamentRegistration(event) {
  event.preventDefault();

  if (!currentUser) {
    showMessage("registrationMessage", "Registration করতে আগে Google Login করো।", "error");
    return;
  }

  const form = $("tournamentRegistrationForm");
  const button = $("submitRegistration");

  const tournamentId =
    $("tournamentId")?.value ||
    new URLSearchParams(location.search).get("id");

  if (!tournamentId) {
    showMessage("registrationMessage", "Tournament ID পাওয়া যায়নি।", "error");
    return;
  }

  try {
    const tournamentSnap = await getDoc(doc(db, "tournaments", tournamentId));

    if (!tournamentSnap.exists()) {
      throw new Error("Tournament পাওয়া যায়নি।");
    }

    const tournament = tournamentSnap.data();

    if (
      tournament.status !== "open" ||
      tournament.registrationOpen === false
    ) {
      throw new Error("এই Tournament-এর Registration বন্ধ।");
    }

    const mode = $("gameMode")?.value;
    const teamName = $("teamName")?.value.trim() || "";

    const registration = {
      tournamentId,
      userId: currentUser.uid,
      userEmail: currentUser.email || "",
      mode,
      teamName,
      captainNickname: $("captainNickname")?.value.trim(),
      captainUid: $("captainUid")?.value.trim(),
      member2Nickname: $("member2Nickname")?.value.trim() || "",
      member2Uid: $("member2Uid")?.value.trim() || "",
      member3Nickname: $("member3Nickname")?.value.trim() || "",
      member3Uid: $("member3Uid")?.value.trim() || "",
      member4Nickname: $("member4Nickname")?.value.trim() || "",
      member4Uid: $("member4Uid")?.value.trim() || "",
      contactInfo: $("contactInfo")?.value.trim() || "",
      status: "pending",
      createdAt: serverTimestamp()
    };

    if (!registration.captainNickname || !registration.captainUid) {
      throw new Error("Captain-এর তথ্য পূরণ করো।");
    }

    if (!$("agreeRules")?.checked) {
      throw new Error("Tournament Rules-এ সম্মতি দিতে হবে।");
    }

    setButtonLoading(button, true, "Submit Registration");

    await addDoc(collection(db, "registrations"), registration);

    showMessage(
      "registrationMessage",
      "Registration জমা হয়েছে। Admin Review করার পর Status জানানো হবে।",
      "success"
    );

    form?.reset();

  } catch (error) {
    showError(error, "registrationMessage");
  } finally {
    setButtonLoading(button, false, "Submit Registration");
  }
}

if ($("tournamentRegistrationForm")) {
  $("tournamentRegistrationForm").addEventListener(
    "submit",
    submitTournamentRegistration
  );

  const tournamentId = new URLSearchParams(location.search).get("id");

  if (tournamentId && $("tournamentId")) {
    $("tournamentId").value = tournamentId;
  }
}

/* =====================================================
   NOTICES
===================================================== */

async function loadNotices() {
  const container = $("noticeList");
  const pinnedContainer = $("noticePinned");

  if (!container && !pinnedContainer) return;

  try {
    const snapshot = await getDocs(collection(db, "notices"));

    const notices = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    function render() {
      const term = $("noticeSearch")?.value.trim().toLowerCase() || "";
      const category = $("noticeCategoryFilter")?.value || "";

      const filtered = notices.filter((notice) => (
        (notice.title || "").toLowerCase().includes(term) &&
        (!category || category === "all" || notice.category === category)
      ));

      const makeCard = (notice) => `
        <article class="card notice-card">
          <div class="notice-date">${formatDate(notice.createdAt)}</div>
          <span class="badge">${escapeHTML(notice.category || "general")}</span>
          <h3>${escapeHTML(notice.title || "Notice")}</h3>
          <p>${escapeHTML(notice.message || "")}</p>
        </article>
      `;

      if (container) {
        container.innerHTML = filtered.length
          ? filtered.map(makeCard).join("")
          : `<div class="empty-state">কোনো Notice পাওয়া যায়নি।</div>`;
      }

      if (pinnedContainer) {
        const pinned = notices.filter((notice) => notice.pinned === true);
        pinnedContainer.innerHTML = pinned.length
          ? pinned.map(makeCard).join("")
          : "";
      }
    }

    $("noticeSearch")?.addEventListener("input", render);
    $("noticeCategoryFilter")?.addEventListener("change", render);

    render();

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   PLAYER DASHBOARD
===================================================== */

async function loadDashboard() {
  if (!currentUser) return;

  try {
    setText("dashboardProfileName", currentUser.displayName || "Player");
    setText("dashboardNickname", currentUser.displayName || "Player");

    if (currentUser.photoURL && $("dashboardAvatar")) {
      $("dashboardAvatar").src = currentUser.photoURL;
    }

    const application = await getMyApplication();

    if (!application) {
      setText("applicationStatus", "No Application");
      setText("applicationStatusText", "এখনো কোনো Application জমা দেওয়া হয়নি।");

      hideElement("dashboardLoading");
      showElement("dashboardContent");
      return;
    }

    setText("applicationStatus", application.status);
    setText(
      "applicationStatusText",
      application.status === "approved"
        ? "তোমার Application Approved হয়েছে।"
        : application.status === "rejected"
          ? "তোমার Application Reject হয়েছে।"
          : "তোমার Application এখনো Review হচ্ছে।"
    );

    setText("dashboardNickname", application.nickname);
    setText("dashboardUid", application.uid);
    setText("dashboardLevel", application.level);
    setText("dashboardRank", application.rank);
    setText("dashboardRole", application.mainRole);
    setText("dashboardSquad", application.preferredSquad);
    setText("dashboardSecondRole", application.secondRole);
    setText("dashboardAbout", application.about);

    hideElement("dashboardLoading");
    showElement("dashboardContent");

    const registrations = await getDocs(
      query(
        collection(db, "registrations"),
        where("userId", "==", currentUser.uid)
      )
    );

    const registrationContainer = $("myTournamentRegistrations");

    if (registrationContainer) {
      registrationContainer.innerHTML = registrations.empty
        ? `<div class="empty-state">এখনো কোনো Tournament Registration নেই।</div>`
        : registrations.docs.map((item) => {
            const data = item.data();

            return `
              <div class="card">
                <h3>${escapeHTML(data.teamName || data.captainNickname || "Registration")}</h3>
                <p>Status: ${escapeHTML(data.status || "pending")}</p>
              </div>
            `;
          }).join("");
    }

  } catch (error) {
    showError(error, "dashboardMessage");
  }
}

/* =====================================================
   ADMIN COMMON ACCESS
===================================================== */

function adminCheck() {
  if (!currentUser || !isAdmin) {
    throw new Error("Admin Access Denied");
  }
}

/* =====================================================
   ADMIN DASHBOARD
===================================================== */

async function loadAdminDashboard() {
  adminCheck();

  const [
    players,
    applications,
    tournaments,
    registrations
  ] = await Promise.all([
    getDocs(collection(db, "players")),
    getDocs(collection(db, "applications")),
    getDocs(collection(db, "tournaments")),
    getDocs(collection(db, "registrations"))
  ]);

  const pending = applications.docs.filter(
    (item) => item.data().status === "pending"
  ).length;

  const active = tournaments.docs.filter(
    (item) => item.data().status !== "completed"
  ).length;

  setText("totalPlayers", players.size);
  setText("pendingApplications", pending);
  setText("activeTournaments", active);
  setText("totalRegistrations", registrations.size);

  const activity = $("recentActivity");

  if (activity) {
    activity.innerHTML = `
      <div class="card">
        <p>মোট Player: ${players.size}</p>
        <p>Pending Application: ${pending}</p>
        <p>Active Tournament: ${active}</p>
        <p>Total Registration: ${registrations.size}</p>
      </div>
    `;
  }
}

/* =====================================================
   ADMIN APPLICATION MANAGEMENT
===================================================== */

async function loadAdminApplications() {
  adminCheck();

  const container = $("adminApplicationList");
  if (!container) return;

  const snapshot = await getDocs(collection(db, "applications"));

  const applications = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  setText("totalApplications", applications.length);
  setText(
    "pendingApplications",
    applications.filter((a) => a.status === "pending").length
  );
  setText(
    "approvedApplications",
    applications.filter((a) => a.status === "approved").length
  );

  function render() {
    const term = $("applicationSearch")?.value.toLowerCase() || "";
    const status = $("applicationStatusFilter")?.value || "";

    const filtered = applications.filter((item) => (
      (item.nickname || "").toLowerCase().includes(term) &&
      (!status || item.status === status)
    ));

    setText("applicationCountLabel", filtered.length);

    container.innerHTML = filtered.length
      ? filtered.map((item) => `
        <div class="card">
          <h3>${escapeHTML(item.nickname)}</h3>
          <p>UID: ${escapeHTML(item.uid)}</p>
          <p>Level: ${escapeHTML(item.level)}</p>
          <p>Rank: ${escapeHTML(item.rank)}</p>
          <p>Role: ${escapeHTML(item.mainRole)}</p>
          <p>Squad: ${escapeHTML(item.preferredSquad)}</p>
          <p>Status: ${escapeHTML(item.status)}</p>

          ${item.status === "pending" ? `
            <button class="btn" data-approve="${escapeHTML(item.id)}">
              Approve
            </button>

            <button class="btn btn-outline" data-reject="${escapeHTML(item.id)}">
              Reject
            </button>
          ` : ""}
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Application নেই।</div>`;
  }

  $("applicationSearch")?.addEventListener("input", render);
  $("applicationStatusFilter")?.addEventListener("change", render);

  render();
}

async function approveApplication(userId) {
  adminCheck();

  const ref = doc(db, "applications", userId);
  const snap = await getDoc(ref);

  if (!snap.exists()) return;

  const data = snap.data();

  await setDoc(doc(db, "players", userId), {
    nickname: data.nickname,
    uid: data.uid,
    level: data.level,
    rank: data.rank,
    mainRole: data.mainRole,
    secondRole: data.secondRole || "",
    preferredSquad: data.preferredSquad,
    about: data.about || "",
    approved: true,
    photoURL: data.photoURL || "",
    applicantUid: userId,
    createdAt: serverTimestamp()
  });

  await updateDoc(ref, {
    status: "approved",
    updatedAt: serverTimestamp()
  });

  alert("Application Approved হয়েছে।");
  await loadAdminApplications();
}

async function rejectApplication(userId) {
  adminCheck();

  await updateDoc(doc(db, "applications", userId), {
    status: "rejected",
    updatedAt: serverTimestamp()
  });

  alert("Application Reject করা হয়েছে।");
  await loadAdminApplications();
}

/* =====================================================
   ADMIN PLAYER MANAGEMENT
===================================================== */

async function loadAdminPlayers() {
  adminCheck();

  const container = $("adminPlayerList");
  if (!container) return;

  const snapshot = await getDocs(collection(db, "players"));

  const players = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  setText("totalPlayers", players.length);

  function render() {
    const term = $("playerSearch")?.value.toLowerCase() || "";
    const squad = $("squadFilter")?.value || "";
    const role = $("roleFilter")?.value || "";

    const filtered = players.filter((player) => (
      (player.nickname || "").toLowerCase().includes(term) &&
      (!squad || player.preferredSquad === squad) &&
      (!role || player.mainRole === role)
    ));

    setText("playerCountLabel", filtered.length);

    container.innerHTML = filtered.length
      ? filtered.map((player) => `
        <div class="card">
          <h3>${escapeHTML(player.nickname)}</h3>
          <p>UID: ${escapeHTML(player.uid)}</p>
          <p>Role: ${escapeHTML(player.mainRole)}</p>
          <p>Squad: ${escapeHTML(player.preferredSquad)}</p>
          <p>Status: ${player.approved ? "Approved" : "Not Approved"}</p>

          <button class="btn btn-outline"
                  data-delete-player="${escapeHTML(player.id)}">
            Delete Player
          </button>
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Player নেই।</div>`;
  }

  $("playerSearch")?.addEventListener("input", render);
  $("squadFilter")?.addEventListener("change", render);
  $("roleFilter")?.addEventListener("change", render);

  render();
}

async function deletePlayer(id) {
  adminCheck();

  if (!confirm("এই Player-কে Delete করতে চাও?")) return;

  await deleteDoc(doc(db, "players", id));

  alert("Player Delete হয়েছে।");
  await loadAdminPlayers();
}

/* =====================================================
   ADMIN SQUADS
===================================================== */

async function loadAdminSquads() {
  adminCheck();

  const players = await getApprovedPlayers();

  const squadNames = [
    "Squad 01",
    "Squad 02",
    "Squad 03",
    "Squad 04"
  ];

  let total = 0;

  squadNames.forEach((name, index) => {
    const members = players.filter(
      (player) => (player.preferredSquad || player.squad) === name
    );

    total += members.length;

    const container = $(`squad0${index + 1}Members`);

    if (container) {
      container.innerHTML = members.length
        ? members.map(playerCard).join("")
        : `<div class="empty-state">No Members</div>`;
    }

    setText(`squad0${index + 1}Count`, members.length);
  });

  setText("totalSquads", squadNames.length);
  setText("totalSquadMembers", total);
  setText("availableSquads", squadNames.length);
}

/* =====================================================
   ADMIN TOURNAMENT MANAGEMENT
===================================================== */

async function loadAdminTournaments() {
  adminCheck();

  const container = $("adminTournamentList");
  if (!container) return;

  const tournaments = await getTournaments();

  setText("totalTournaments", tournaments.length);
  setText(
    "upcomingTournaments",
    tournaments.filter((t) => t.status === "upcoming").length
  );
  setText(
    "openTournaments",
    tournaments.filter((t) => t.status === "open").length
  );
  setText(
    "completedTournaments",
    tournaments.filter((t) => t.status === "completed").length
  );

  function render() {
    const term = $("tournamentSearch")?.value.toLowerCase() || "";
    const mode = $("tournamentModeFilter")?.value || "";
    const status = $("tournamentStatusFilter")?.value || "";

    const filtered = tournaments.filter((item) => (
      (item.name || "").toLowerCase().includes(term) &&
      (!mode || item.mode === mode) &&
      (!status || item.status === status)
    ));

    container.innerHTML = filtered.length
      ? filtered.map((item) => `
        <div class="card">
          <h3>${escapeHTML(item.name)}</h3>
          <p>Mode: ${escapeHTML(item.mode)}</p>
          <p>Status: ${escapeHTML(item.status)}</p>
          <p>Date: ${formatDate(item.date)}</p>
          <button class="btn btn-outline"
                  data-delete-tournament="${escapeHTML(item.id)}">
            Delete
          </button>
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Tournament নেই।</div>`;
  }

  $("tournamentSearch")?.addEventListener("input", render);
  $("tournamentModeFilter")?.addEventListener("change", render);
  $("tournamentStatusFilter")?.addEventListener("change", render);

  render();
}

async function createTournament() {
  adminCheck();

  const name = prompt("Tournament Name:");
  if (!name) return;

  const mode = prompt("Mode: Solo / Duo / Squad", "Squad");
  if (!mode) return;

  const date = prompt("Date (YYYY-MM-DD):", "");
  const time = prompt("Time:", "");
  const slots = Number(prompt("Total Slots:", "12"));

  if (!Number.isFinite(slots) || slots < 1) {
    alert("সঠিক Slot সংখ্যা দাও।");
    return;
  }

  const description = prompt("Description:", "") || "";
  const rules = prompt("Tournament Rules:", "") || "";

  await addDoc(collection(db, "tournaments"), {
    name,
    mode,
    date: date || "",
    time: time || "",
    slots,
    description,
    rules,
    status: "upcoming",
    registrationOpen: false,
    registeredCount: 0,
    createdAt: serverTimestamp(),
    createdBy: currentUser.uid
  });

  alert("Tournament তৈরি হয়েছে।");
  await loadAdminTournaments();
}

async function deleteTournament(id) {
  adminCheck();

  if (!confirm("এই Tournament Delete করতে চাও?")) return;

  await deleteDoc(doc(db, "tournaments", id));

  alert("Tournament Delete হয়েছে।");
  await loadAdminTournaments();
}

/* =====================================================
   ADMIN REGISTRATION MANAGEMENT
===================================================== */

async function loadAdminRegistrations() {
  adminCheck();

  const container = $("adminRegistrationList");
  if (!container) return;

  const snapshot = await getDocs(collection(db, "registrations"));

  const registrations = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  setText("totalRegistrations", registrations.length);

  setText(
    "pendingRegistrations",
    registrations.filter((r) => r.status === "pending").length
  );

  setText(
    "approvedRegistrations",
    registrations.filter((r) => r.status === "approved").length
  );

  setText(
    "rejectedRegistrations",
    registrations.filter((r) => r.status === "rejected").length
  );

  function render() {
    const term = $("registrationSearch")?.value.toLowerCase() || "";
    const status = $("registrationStatusFilter")?.value || "";
    const mode = $("registrationModeFilter")?.value || "";

    const filtered = registrations.filter((item) => (
      (item.captainNickname || "").toLowerCase().includes(term) &&
      (!status || item.status === status) &&
      (!mode || item.mode === mode)
    ));

    container.innerHTML = filtered.length
      ? filtered.map((item) => `
        <div class="card">
          <h3>${escapeHTML(item.teamName || item.captainNickname)}</h3>
          <p>Captain: ${escapeHTML(item.captainNickname)}</p>
          <p>Captain UID: ${escapeHTML(item.captainUid)}</p>
          <p>Mode: ${escapeHTML(item.mode)}</p>
          <p>Status: ${escapeHTML(item.status)}</p>

          ${item.status === "pending" ? `
            <button class="btn"
                    data-registration-approve="${escapeHTML(item.id)}">
              Approve
            </button>

            <button class="btn btn-outline"
                    data-registration-reject="${escapeHTML(item.id)}">
              Reject
            </button>
          ` : ""}
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Registration নেই।</div>`;
  }

  $("registrationSearch")?.addEventListener("input", render);
  $("registrationStatusFilter")?.addEventListener("change", render);
  $("registrationModeFilter")?.addEventListener("change", render);

  render();
}

async function updateRegistrationStatus(id, status) {
  adminCheck();

  await updateDoc(doc(db, "registrations", id), {
    status,
    reviewedAt: serverTimestamp(),
    reviewedBy: currentUser.uid
  });

  alert("Registration Status Update হয়েছে।");
  await loadAdminRegistrations();
}

/* =====================================================
   ADMIN NOTICE MANAGEMENT
===================================================== */

async function loadAdminNotices() {
  adminCheck();

  const container = $("adminNoticeList");
  if (!container) return;

  const snapshot = await getDocs(collection(db, "notices"));

  const notices = snapshot.docs.map((item) => ({
    id: item.id,
    ...item.data()
  }));

  setText("totalNotices", notices.length);
  setText("pinnedNotices", notices.filter((n) => n.pinned).length);
  setText("tournamentNotices", notices.filter((n) => n.category === "tournament").length);
  setText("importantNotices", notices.filter((n) => n.category === "important").length);

  function render() {
    const term = $("noticeSearch")?.value.toLowerCase() || "";
    const category = $("noticeCategoryFilter")?.value || "";

    const filtered = notices.filter((item) => (
      (item.title || "").toLowerCase().includes(term) &&
      (!category || item.category === category)
    ));

    container.innerHTML = filtered.length
      ? filtered.map((item) => `
        <div class="card">
          <h3>${escapeHTML(item.title)}</h3>
          <p>${escapeHTML(item.category)}</p>
          <p>${escapeHTML(item.message)}</p>
          <p>${item.pinned ? "Pinned" : "Not Pinned"}</p>

          <button class="btn btn-outline"
                  data-delete-notice="${escapeHTML(item.id)}">
            Delete Notice
          </button>
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Notice নেই।</div>`;
  }

  $("noticeSearch")?.addEventListener("input", render);
  $("noticeCategoryFilter")?.addEventListener("change", render);

  render();
}

async function createNotice() {
  adminCheck();

  const title = prompt("Notice Title:");
  if (!title) return;

  const message = prompt("Notice Message:");
  if (!message) return;

  const category = prompt(
    "Category: tournament / team / important / results / general",
    "general"
  ) || "general";

  const pinned = confirm("এই Notice কি Pin করতে চাও?");

  await addDoc(collection(db, "notices"), {
    title,
    message,
    category,
    pinned,
    createdAt: serverTimestamp(),
    createdBy: currentUser.uid
  });

  alert("Notice প্রকাশ করা হয়েছে।");
  await loadAdminNotices();
}

async function deleteNotice(id) {
  adminCheck();

  if (!confirm("এই Notice Delete করতে চাও?")) return;

  await deleteDoc(doc(db, "notices", id));

  alert("Notice Delete হয়েছে।");
  await loadAdminNotices();
}

/* =====================================================
   ADMIN SETTINGS
===================================================== */

const SETTINGS_REF = () => doc(db, "settings", "general");

async function loadAdminSettings() {
  adminCheck();

  const emailInput = $("settingsAdminEmail");
  if (emailInput) {
    emailInput.value = currentUser.email || "";
  }

  try {
    const settingsSnap = await getDoc(SETTINGS_REF());

    const settings = settingsSnap.exists()
      ? settingsSnap.data()
      : {};

    if ($("adminDisplayName")) {
      $("adminDisplayName").value =
        settings.adminDisplayName || currentUser.displayName || "Admin";
    }

    if ($("websiteName")) {
      $("websiteName").value =
        settings.websiteName || "Royal X Prime";
    }

    if ($("teamShortName")) {
      $("teamShortName").value =
        settings.teamShortName || "RXP";
    }

    if ($("websiteDescription")) {
      $("websiteDescription").value =
        settings.websiteDescription ||
        "Official website of Royal X Prime esports team.";
    }

    if ($("defaultTournamentMode")) {
      $("defaultTournamentMode").value =
        settings.defaultTournamentMode || "squad";
    }

    if ($("defaultRegistrationStatus")) {
      $("defaultRegistrationStatus").value =
        settings.defaultRegistrationStatus || "closed";
    }

    if ($("showPublicNotices")) {
      $("showPublicNotices").checked =
        settings.showPublicNotices ?? true;
    }

    if ($("showTournamentSection")) {
      $("showTournamentSection").checked =
        settings.showTournamentSection ?? true;
    }

    if ($("showPlayerProfiles")) {
      $("showPlayerProfiles").checked =
        settings.showPlayerProfiles ?? true;
    }

  } catch (error) {
    showError(error);
  }
}

/* SAVE ADMIN PROFILE */

async function saveAdminProfile() {
  adminCheck();

  const adminDisplayName = $("adminDisplayName")?.value.trim();

  if (!adminDisplayName) {
    alert("Admin Display Name লিখতে হবে।");
    return;
  }

  await setDoc(SETTINGS_REF(), {
    adminDisplayName,
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid
  }, { merge: true });

  alert("Admin Profile সংরক্ষণ হয়েছে।");
}

/* SAVE WEBSITE SETTINGS */

async function saveWebsiteSettings() {
  adminCheck();

  const websiteName = $("websiteName")?.value.trim();
  const teamShortName = $("teamShortName")?.value.trim();
  const websiteDescription = $("websiteDescription")?.value.trim();

  if (!websiteName || !teamShortName) {
    alert("Website Name এবং Team Short Name পূরণ করো।");
    return;
  }

  await setDoc(SETTINGS_REF(), {
    websiteName,
    teamShortName,
    websiteDescription,
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid
  }, { merge: true });

  alert("Website Settings সংরক্ষণ হয়েছে।");
}

/* SAVE TOURNAMENT DEFAULTS */

async function saveTournamentDefaults() {
  adminCheck();

  const defaultTournamentMode =
    $("defaultTournamentMode")?.value || "squad";

  const defaultRegistrationStatus =
    $("defaultRegistrationStatus")?.value || "closed";

  await setDoc(SETTINGS_REF(), {
    defaultTournamentMode,
    defaultRegistrationStatus,
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid
  }, { merge: true });

  alert("Tournament Defaults সংরক্ষণ হয়েছে।");
}

/* SAVE WEBSITE PREFERENCES */

async function savePreferences() {
  adminCheck();

  await setDoc(SETTINGS_REF(), {
    showPublicNotices: $("showPublicNotices")?.checked ?? true,
    showTournamentSection: $("showTournamentSection")?.checked ?? true,
    showPlayerProfiles: $("showPlayerProfiles")?.checked ?? true,
    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid
  }, { merge: true });

  alert("Website Preferences সংরক্ষণ হয়েছে।");
}

/* =====================================================
   ADMIN BUTTON EVENTS
===================================================== */

document.addEventListener("click", async (event) => {
  const target = event.target.closest("button");
  if (!target) return;

  try {
    if (target.dataset.approve) {
      await approveApplication(target.dataset.approve);
    }

    if (target.dataset.reject) {
      await rejectApplication(target.dataset.reject);
    }

    if (target.dataset.deletePlayer) {
      await deletePlayer(target.dataset.deletePlayer);
    }

    if (target.dataset.deleteTournament) {
      await deleteTournament(target.dataset.deleteTournament);
    }

    if (target.dataset.registrationApprove) {
      await updateRegistrationStatus(target.dataset.registrationApprove, "approved");
    }

    if (target.dataset.registrationReject) {
      await updateRegistrationStatus(target.dataset.registrationReject, "rejected");
    }

    if (target.dataset.deleteNotice) {
      await deleteNotice(target.dataset.deleteNotice);
    }

    // ADMIN SETTINGS SAVE BUTTONS

    if (target.id === "saveAdminProfile") {
      await saveAdminProfile();
    }

    if (target.id === "saveWebsiteSettings") {
      await saveWebsiteSettings();
    }

    if (target.id === "saveTournamentDefaults") {
      await saveTournamentDefaults();
    }

    if (target.id === "savePreferences") {
      await savePreferences();
    }

    if (target.id === "createTournamentBtn") {
      await createTournament();
    }

    if (target.id === "createNoticeBtn") {
      await createNotice();
    }

  } catch (error) {
    showError(error);
  }
});

/* =====================================================
   ADMIN PAGE ROUTER
===================================================== */

async function loadAdminPage() {
  try {
    if (page === "admin.html") {
      await loadAdminDashboard();
    }

    if (page === "admin-players.html") {
      await loadAdminPlayers();
    }

    if (page === "admin-applications.html") {
      await loadAdminApplications();
    }

    if (page === "admin-squads.html") {
      await loadAdminSquads();
    }

    if (page === "admin-tournaments.html") {
      await loadAdminTournaments();
    }

    if (page === "admin-registrations.html") {
      await loadAdminRegistrations();
    }

    if (page === "admin-notices.html") {
      await loadAdminNotices();
    }

    if (page === "admin-settings.html") {
      await loadAdminSettings();
    }

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   PAGE INITIALIZATION
===================================================== */

async function initializeWebsite() {

  // Admin links are no longer removed from public pages.

  // Public pages
  if (page === "index.html" || page === "") {
    await Promise.all([
      loadPlayers(),
      loadTournaments(),
      loadNotices()
    ]);
  }

  if (page === "players.html") {
    await loadPlayers();
  }

  if (page === "player-profile.html") {
    await loadPlayerProfile();
  }

  if (page === "squads.html") {
    await loadSquads();
  }

  if (page === "tournaments.html") {
    await loadTournaments();
  }

  if (page === "tournament-details.html") {
    await loadTournamentDetails();
  }

  if (page === "notices.html") {
    await loadNotices();
  }

  // Wait for Firebase Auth persistence
  await authPersistence;

  onAuthStateChanged(auth, async (user) => {
    try {
      await handleAuthState(user);
    } catch (error) {
      showError(error);
    }
  });
}

initializeWebsite().catch(showError);