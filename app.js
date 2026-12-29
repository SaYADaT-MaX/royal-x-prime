/* =====================================================
   ROYAL X PRIME (RXP)
   Main JavaScript Application
   File: app.js
   Updated: Dynamic Squads + Application & Squad Delete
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
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

/* =====================================================
   COMMON FUNCTIONS
===================================================== */

const $ = (id) => document.getElementById(id);
const page = location.pathname.split("/").pop() || "index.html";

let currentUser = null;
let isAdmin = false;
let adminPlayersCache = [];
let adminSquadApplicationsCache = [];
let adminSquadsCache = [];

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

function showElement(id) {
  const element = $(id);
  if (!element) return;

  element.hidden = false;
  element.removeAttribute("hidden");
  element.style.removeProperty("display");

  if (window.getComputedStyle(element).display === "none") {
    element.style.setProperty(
      "display",
      id === "adminLayout" ? "grid" : "block",
      "important"
    );
  }
}

function hideElement(id) {
  const element = $(id);
  if (element) {
    element.style.setProperty("display", "none", "important");
  }
}

function formatDate(value) {
  if (!value) return "তারিখ নির্ধারিত হয়নি";

  const date = value.toDate ? value.toDate() : new Date(value);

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
    message = "Firebase Permission Denied. Firestore Rules পরীক্ষা করতে হবে।";
  } else if (error?.code === "auth/popup-closed-by-user") {
    message = "Login বাতিল করা হয়েছে।";
  } else if (error?.code === "auth/unauthorized-domain") {
    message = "Firebase Authentication-এ এই Domain যোগ করতে হবে।";
  } else if (error?.code === "auth/popup-blocked") {
    message = "Login Popup Block হয়েছে। আবার চেষ্টা করো।";
  } else if (error?.message) {
    message += ` (${error.message})`;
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

function isAllFilter(value) {
  return !value || value === "all";
}

/* =====================================================
   TOURNAMENT DATE & TIME CONTROL
===================================================== */

function getTournamentStartDateTime(item) {
  if (!item?.date || !item?.time) return null;

  let year;
  let month;
  let day;

  const dateText = String(item.date).trim();

  const dateMatch = dateText.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})$/
  );

  if (dateMatch) {
    year = Number(dateMatch[1]);
    month = Number(dateMatch[2]) - 1;
    day = Number(dateMatch[3]);
  } else {
    const parsedDate = item.date?.toDate
      ? item.date.toDate()
      : new Date(item.date);

    if (Number.isNaN(parsedDate.getTime())) return null;

    year = parsedDate.getFullYear();
    month = parsedDate.getMonth();
    day = parsedDate.getDate();
  }

  const timeText = String(item.time).trim().toUpperCase();

  const timeMatch = timeText.match(
    /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/
  );

  if (!timeMatch) return null;

  let hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const period = timeMatch[3];

  if (minutes > 59) return null;

  if (period) {
    if (hours < 1 || hours > 12) return null;

    if (period === "AM" && hours === 12) hours = 0;
    if (period === "PM" && hours !== 12) hours += 12;
  } else if (hours > 23) {
    return null;
  }

  const startDate = new Date(
    year,
    month,
    day,
    hours,
    minutes,
    0
  );

  if (
    startDate.getFullYear() !== year ||
    startDate.getMonth() !== month ||
    startDate.getDate() !== day
  ) {
    return null;
  }

  return startDate;
}

/* =====================================================
   TOURNAMENT STATUS
===================================================== */

const TOURNAMENT_STATUSES = [
  "upcoming",
  "registration-open",
  "registration-closed",
  "ongoing",
  "completed",
  "cancelled"
];

function normalizeTournamentStatus(value) {
  const status = String(value || "upcoming")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/\s+/g, "-");

  const aliases = {
    open: "registration-open",
    "registration-opened": "registration-open",
    closed: "registration-closed",
    "registration-close": "registration-closed",
    "in-progress": "ongoing",
    canceled: "cancelled"
  };

  const normalized = aliases[status] || status;

  return TOURNAMENT_STATUSES.includes(normalized)
    ? normalized
    : "upcoming";
}

function normalizeTournamentStatusFilter(value) {
  if (isAllFilter(value)) return "all";
  return normalizeTournamentStatus(value);
}

function getTournamentStatusLabel(status) {
  const labels = {
    upcoming: "Upcoming",
    "registration-open": "Registration Open",
    "registration-closed": "Registration Closed",
    ongoing: "Ongoing",
    completed: "Completed",
    cancelled: "Cancelled"
  };

  return labels[normalizeTournamentStatus(status)] || "Upcoming";
}

function isTournamentRegistrationOpen(item) {
  if (
    normalizeTournamentStatus(item?.status) !== "registration-open"
  ) {
    return false;
  }

  const startDate = getTournamentStartDateTime(item);

  if (!startDate) return false;

  return Date.now() < startDate.getTime();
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
  const target = event.target.closest("button, a");
  if (!target) return;

  if (target.id === "googleLoginBtn") loginWithGoogle();
  if (target.id === "logoutBtn") logout();
});

/* =====================================================
   SAVE LOGIN ACCOUNT
===================================================== */

async function saveLoginAccount(user) {
  if (!user) return;

  try {
    const userRef = doc(db, "users", user.uid);
    const userSnap = await getDoc(userRef);

    const userData = {
      uid: user.uid,
      email: user.email || "",
      displayName: user.displayName || "",
      photoURL: user.photoURL || "",
      lastLoginAt: serverTimestamp()
    };

    if (!userSnap.exists()) {
      userData.firstLoginAt = serverTimestamp();
    }

    await setDoc(userRef, userData, { merge: true });

  } catch (error) {
    console.error("User account save error:", error);
  }
}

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

  if (user) {
    await saveLoginAccount(user);
  }

  const captainEmailInput = $("squadPlayer1Email");

  if (captainEmailInput) {
    captainEmailInput.value = user?.email || "";
  }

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

  if (page === "login.html" && user) {
    location.href = "dashboard.html";
    return;
  }

  if (page === "dashboard.html") {
    if (!user) {
      location.href = "login.html";
      return;
    }

    await loadDashboard();
  }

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

    const squadForm = $("squadApplicationForm");

    if (squadForm) {
      squadForm.addEventListener("submit", (event) => {
        event.preventDefault();

        showMessage(
          "squadApplicationMessage",
          "Squad Application জমা দিতে আগে Google Login করো।",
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
  const mainRole = $("mainRole")?.value;
  const secondRole = $("secondRole")?.value || "";
  const about = $("about")?.value.trim() || "";

  if (!nickname || !uid || !mainRole) {
    showMessage(
      "applicationMessage",
      "Nickname, UID এবং Main Role পূরণ করো।",
      "error"
    );
    return;
  }

  const data = {
    nickname,
    uid,
    mainRole,
    secondRole,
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

async function getMyApplication() {
  if (!currentUser) return null;

  const snap = await getDoc(doc(db, "applications", currentUser.uid));
  return snap.exists() ? snap.data() : null;
}

/* =====================================================
   SQUAD APPLICATION SUBMISSION
===================================================== */

function getSquadMemberFromForm(number) {
  const nickname = $(`squadPlayer${number}Nickname`)?.value.trim() || "";
  const uid = $(`squadPlayer${number}Uid`)?.value.trim() || "";
  const mainRole = $(`squadPlayer${number}MainRole`)?.value || "";
  const secondRole = $(`squadPlayer${number}SecondRole`)?.value || "";
  const email = number === 1
    ? currentUser?.email || ""
    : $(`squadPlayer${number}Email`)?.value.trim() || "";

  const positions = {
    1: "Captain",
    2: "Main Member",
    3: "Main Member",
    4: "Main Member",
    5: "Substitute"
  };

  return {
    nickname,
    uid,
    email,
    mainRole,
    secondRole,
    position: positions[number]
  };
}

async function submitSquadApplication(event) {
  event.preventDefault();

  if (!currentUser) {
    showMessage(
      "squadApplicationMessage",
      "Squad Application জমা দিতে আগে Google Login করো।",
      "error"
    );
    return;
  }

  const form = $("squadApplicationForm");
  const button = $("submitSquadApplication");

  if (!form) return;

  const squadName = $("squadName")?.value.trim() || "";
  const description = $("squadDescription")?.value.trim() || "";
  const primaryContact = $("primaryContact")?.value.trim() || "";
  const secondaryContact = $("secondaryContact")?.value.trim() || "";

  if (!squadName || !description || !primaryContact) {
    showMessage(
      "squadApplicationMessage",
      "Squad Name, Description এবং Primary Contact পূরণ করো।",
      "error"
    );
    return;
  }

  if (!$("agreeSquadApplication")?.checked) {
    showMessage(
      "squadApplicationMessage",
      "Squad Application-এর শর্তে সম্মতি দিতে হবে।",
      "error"
    );
    return;
  }

  const members = [1, 2, 3, 4, 5].map(getSquadMemberFromForm);

  const invalidMember = members.find((member) => (
    !member.nickname ||
    !member.uid ||
    !member.email ||
    !member.mainRole
  ));

  if (invalidMember) {
    showMessage(
      "squadApplicationMessage",
      "পাঁচজন সদস্যের Nickname, UID, Email এবং Main Role পূরণ করতে হবে।",
      "error"
    );
    return;
  }

  const uidList = members.map((member) => member.uid);

  if (new Set(uidList).size !== uidList.length) {
    showMessage(
      "squadApplicationMessage",
      "একই Free Fire UID একাধিক সদস্যের জন্য ব্যবহার করা যাবে না।",
      "error"
    );
    return;
  }

  const emailList = members.map(
    (member) => member.email.toLowerCase()
  );

  if (new Set(emailList).size !== emailList.length) {
    showMessage(
      "squadApplicationMessage",
      "একই Email একাধিক সদস্যের জন্য ব্যবহার করা যাবে না।",
      "error"
    );
    return;
  }

  const applicationData = {
    squadName,
    description,
    primaryContact,
    secondaryContact,

    captainUid: currentUser.uid,
    captainEmail: currentUser.email || "",

    members,

    status: "pending",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    setButtonLoading(button, true, "Submit Squad Application");

    await addDoc(
      collection(db, "squadApplications"),
      applicationData
    );

    showMessage(
      "squadApplicationMessage",
      "Squad Application সফলভাবে জমা হয়েছে। Admin Review করার পর জানানো হবে।",
      "success"
    );

    form.reset();

    if ($("squadPlayer1Email")) {
      $("squadPlayer1Email").value = currentUser.email || "";
    }

  } catch (error) {
    showError(error, "squadApplicationMessage");
  } finally {
    setButtonLoading(button, false, "Submit Squad Application");
  }
}

if ($("squadApplicationForm")) {
  $("squadApplicationForm").addEventListener(
    "submit",
    submitSquadApplication
  );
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
  const squad = escapeHTML(
    player.preferredSquad || player.squad || "Unassigned"
  );

  const photo = player.photoURL
    ? `<img class="player-photo"
            src="${escapeHTML(player.photoURL)}"
            alt="Player Photo">`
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
    const players = await getApprovedPlayers();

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
          (isAllFilter(squad) || playerSquad === squad) &&
          (isAllFilter(role) || player.mainRole === role)
        );
      });

      container.innerHTML = filtered.length
        ? filtered.map(playerCard).join("")
        : `<div class="empty-state">কোনো Player পাওয়া যায়নি।</div>`;
    }

    if (search) search.oninput = render;
    if (squadFilter) squadFilter.onchange = render;
    if (roleFilter) roleFilter.onchange = render;

    render();
  } catch (error) {
    showError(error);
    container.innerHTML =
      `<div class="empty-state">Player লোড করা যায়নি।</div>`;
  }
}

/* =====================================================
   PLAYER PROFILE
===================================================== */

async function loadPlayerProfile() {
  if (!$("profileDetails")) return;

  const playerId = new URLSearchParams(location.search).get("id");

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
      setText(
        "profileAvatar",
        (player.nickname || "P").charAt(0).toUpperCase()
      );
    }

    hideElement("profileLoading");
    showElement("profileDetails");

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   PUBLIC SQUADS - DYNAMIC FIRESTORE DATA
===================================================== */

async function loadSquads() {
  const container = $("squadGrid");

  const oldContainers = [
    "squad01Members",
    "squad02Members",
    "squad03Members",
    "squad04Members"
  ];

  if (!container && !oldContainers.some((id) => $(id))) return;

  try {
    const snapshot = await getDocs(collection(db, "squads"));

    const squads = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    const activeSquads = squads.filter(
      (squad) => squad.status !== "inactive"
    );

    if (container) {
      container.innerHTML = activeSquads.length
        ? activeSquads.map((squad) => {
            const members = Array.isArray(squad.members)
              ? squad.members
              : [];

            return `
              <article class="card squad-card">

                <h3>${escapeHTML(squad.name || "RXP Squad")}</h3>

                <p>${escapeHTML(squad.description || "")}</p>

                <p class="player-meta">
                  ${members.length} Members
                </p>

                <div class="squad-members">
                  ${members.length
                    ? members.map((member) => `
                      <div class="squad-member">
                        <strong>${escapeHTML(member.nickname || "Player")}</strong>
                        <span>${escapeHTML(member.position || "Member")}</span>
                        <span>${escapeHTML(member.mainRole || "Player")}</span>
                      </div>
                    `).join("")
                    : `<div class="empty-state">No Members</div>`
                  }
                </div>

              </article>
            `;
          }).join("")
        : `<div class="empty-state">এখনো কোনো Squad অনুমোদিত হয়নি।</div>`;

      return;
    }

    const players = await getApprovedPlayers();

    oldContainers.forEach((id, index) => {
      const element = $(id);
      if (!element) return;

      const squadName = `Squad 0${index + 1}`;

      const members = players.filter(
        (player) =>
          (player.preferredSquad || player.squad) === squadName
      );

      element.innerHTML = members.length
        ? members.map(playerCard).join("")
        : `<div class="empty-state">এই Squad-এ এখনো কোনো Player নেই।</div>`;
    });

  } catch (error) {
    showError(error);

    if (container) {
      container.innerHTML =
        `<div class="empty-state">Squad লোড করা যায়নি।</div>`;
    }
  }
}

/* =====================================================
   TOURNAMENTS
===================================================== */

function normalizeTournamentMode(value) {
  const mode = String(value || "").trim().toLowerCase();

  const modes = {
    solo: "solo",
    duo: "duo",
    squad: "squad"
  };

  return modes[mode] || mode;
}

function displayTournamentMode(value) {
  const mode = normalizeTournamentMode(value);

  const modes = {
    solo: "Solo",
    duo: "Duo",
    squad: "Squad"
  };

  return modes[mode] || (value || "Squad");
}

async function getTournaments() {
  const snapshot = await getDocs(collection(db, "tournaments"));

  return snapshot.docs.map((item) => {
    const data = item.data();

    return {
      id: item.id,
      ...data,
      name: data.name || data.tournamentName || data.title || "Tournament",
      mode: displayTournamentMode(data.mode || data.gameMode || "Squad"),
      status: normalizeTournamentStatus(data.status || "upcoming")
    };
  });
}

function tournamentCard(item) {
  const slots = item.slots ?? "TBA";
  const status = normalizeTournamentStatus(item.status);

  return `
    <article class="card tournament-card">

      ${item.posterURL ? `
        <img class="tournament-poster"
             src="${escapeHTML(item.posterURL)}"
             alt="Tournament Poster">
      ` : ""}

      <span class="badge status-${escapeHTML(status)}">
        ${escapeHTML(getTournamentStatusLabel(status))}
      </span>

      <h3>${escapeHTML(item.name || "Tournament")}</h3>

      <p>${escapeHTML(item.description || "")}</p>

      <div class="tournament-info">
        <span class="badge">
          ${escapeHTML(displayTournamentMode(item.mode))}
        </span>

        <span class="badge">
          ${escapeHTML(slots)} Slots
        </span>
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
    const tournaments = await getTournaments();

    function render() {
      const mode = normalizeTournamentMode(
        $("tournamentModeFilter")?.value || ""
      );

      const status = normalizeTournamentStatusFilter(
        $("tournamentStatusFilter")?.value || ""
      );

      const filtered = tournaments.filter((item) => (
        (isAllFilter(mode) ||
          normalizeTournamentMode(item.mode) === mode) &&
        (isAllFilter(status) ||
          normalizeTournamentStatus(item.status) === status)
      ));

      if (container) {
        container.innerHTML = filtered.length
          ? filtered.map(tournamentCard).join("")
          : `
            <div class="empty-state">
              <h3>কোনো Tournament পাওয়া যায়নি।</h3>
              <p>নতুন Tournament প্রকাশিত হলে এখানে দেখা যাবে।</p>
            </div>
          `;
      }

      if (resultsContainer) {
        resultsContainer.innerHTML = `
          <div class="empty-state">
            <p>Tournament-এর প্রকাশিত Result দেখতে নিচের পেজে যাও।</p>
            <a class="btn btn-outline" href="tournament-results.html">
              View Tournament Results
            </a>
          </div>
        `;
      }
    }

    const modeFilter = $("tournamentModeFilter");
    const statusFilter = $("tournamentStatusFilter");

    if (modeFilter) modeFilter.onchange = render;
    if (statusFilter) statusFilter.onchange = render;

    render();

  } catch (error) {
    showError(error);

    if (container) {
      container.innerHTML = `
        <div class="empty-state">
          Tournament লোড করা যায়নি।
        </div>
      `;
    }

    if (resultsContainer) {
      resultsContainer.innerHTML = `
        <div class="empty-state">
          Tournament Result লোড করা যায়নি।
        </div>
      `;
    }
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

    const item = {
      id,
      ...snap.data(),
      status: normalizeTournamentStatus(snap.data().status)
    };

    setText("tournamentName", item.name || item.tournamentName || item.title);
    setText("tournamentDescription", item.description);
    setText("tournamentMode", displayTournamentMode(item.mode));
    setText("tournamentSlots", item.slots);
    setText("tournamentRegistered", item.registeredCount ?? 0);
    setText("tournamentDate", formatDate(item.date));
    setText("tournamentTime", item.time);
    setText("tournamentRules", item.rules);
    setText("tournamentStatus", getTournamentStatusLabel(item.status));

    if (item.posterURL && $("tournamentPoster")) {
      $("tournamentPoster").src = item.posterURL;
      $("tournamentPoster").hidden = false;
    }

    const registerButton = $("registerTournamentBtn");

    function updateRegistrationButton() {
      if (!registerButton) return;

      const isOpen = isTournamentRegistrationOpen(item);

      if (isOpen) {
        registerButton.textContent = "APPLY FOR THIS TOURNAMENT";
        registerButton.classList.remove("registration-closed");
        registerButton.setAttribute("aria-disabled", "false");

        if (registerButton.tagName === "A") {
          registerButton.href =
            `register-tournament.html?id=${encodeURIComponent(id)}`;
          registerButton.removeAttribute("tabindex");
        } else {
          registerButton.disabled = false;
          registerButton.onclick = () => {
            location.href =
              `register-tournament.html?id=${encodeURIComponent(id)}`;
          };
        }

        registerButton.style.pointerEvents = "auto";
        registerButton.style.opacity = "1";

      } else {
        const labels = {
          upcoming: "REGISTRATION NOT OPEN",
          "registration-closed": "REGISTRATION CLOSED",
          ongoing: "TOURNAMENT ONGOING",
          completed: "TOURNAMENT COMPLETED",
          cancelled: "TOURNAMENT CANCELLED"
        };

        registerButton.textContent =
          labels[item.status] || "REGISTRATION CLOSED";

        registerButton.classList.add("registration-closed");
        registerButton.setAttribute("aria-disabled", "true");

        if (registerButton.tagName === "A") {
          registerButton.removeAttribute("href");
          registerButton.setAttribute("tabindex", "-1");
        } else {
          registerButton.disabled = true;
          registerButton.onclick = null;
        }

        registerButton.style.pointerEvents = "none";
        registerButton.style.opacity = "0.55";
      }
    }

    updateRegistrationButton();

    if (window.tournamentDetailsTimer) {
      clearInterval(window.tournamentDetailsTimer);
    }

    window.tournamentDetailsTimer = setInterval(
      updateRegistrationButton,
      1000
    );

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
    showMessage(
      "registrationMessage",
      "Registration করতে আগে Google Login করো।",
      "error"
    );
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
    const tournamentSnap = await getDoc(
      doc(db, "tournaments", tournamentId)
    );

    if (!tournamentSnap.exists()) {
      throw new Error("Tournament পাওয়া যায়নি।");
    }

    const tournament = tournamentSnap.data();

    if (!isTournamentRegistrationOpen(tournament)) {
      throw new Error(
        "এই Tournament-এর Registration বর্তমানে খোলা নেই।"
      );
    }

    const registration = {
      tournamentId,
      userId: currentUser.uid,
      userEmail: currentUser.email || "",
      mode: $("gameMode")?.value,
      teamName: $("teamName")?.value.trim() || "",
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
   TOURNAMENT RESULTS - PUBLIC
===================================================== */

function tournamentResultCard(result) {
  return `
    <article class="card tournament-result-card">

      <span class="badge">OFFICIAL RESULT</span>

      <h3>${escapeHTML(result.tournamentName || "Tournament")}</h3>

      <div class="result-position">
        <h4>🏆 Champion</h4>
        <p>${escapeHTML(result.championSquad || "Not Available")}</p>
      </div>

      <div class="result-position">
        <h4>🥈 Runner-up</h4>
        <p>${escapeHTML(result.runnerUpSquad || "Not Available")}</p>
      </div>

      ${result.thirdPlaceSquad ? `
        <div class="result-position">
          <h4>🥉 Third Place</h4>
          <p>${escapeHTML(result.thirdPlaceSquad)}</p>
        </div>
      ` : ""}

      ${result.mvp ? `
        <div class="result-position">
          <h4>MVP</h4>
          <p>${escapeHTML(result.mvp)}</p>
        </div>
      ` : ""}

      ${result.finalScore ? `
        <div class="result-position">
          <h4>Final Score / Points</h4>
          <p>${escapeHTML(result.finalScore)}</p>
        </div>
      ` : ""}

      ${result.description ? `
        <p>${escapeHTML(result.description)}</p>
      ` : ""}

      ${result.photoURL ? `
        <img class="result-photo"
             src="${escapeHTML(result.photoURL)}"
             alt="Tournament Result Photo">
      ` : ""}

    </article>
  `;
}

async function loadPublicTournamentResults() {
  const container = $("publicTournamentResults");
  if (!container) return;

  try {
    const resultQuery = query(
      collection(db, "tournamentResults"),
      where("published", "==", true)
    );

    const resultSnapshot = await getDocs(resultQuery);

    const results = [];

    for (const resultDoc of resultSnapshot.docs) {
      const result = {
        id: resultDoc.id,
        ...resultDoc.data()
      };

      if (!result.tournamentId) continue;

      const tournamentSnap = await getDoc(
        doc(db, "tournaments", result.tournamentId)
      );

      if (!tournamentSnap.exists()) continue;

      const tournament = tournamentSnap.data();

      if (
        normalizeTournamentStatus(tournament.status) !== "completed"
      ) {
        continue;
      }

      results.push(result);
    }

    container.innerHTML = results.length
      ? results.map(tournamentResultCard).join("")
      : `
        <div class="empty-state">
          এখনো কোনো Tournament Result প্রকাশিত হয়নি।
        </div>
      `;

  } catch (error) {
    showError(error);

    container.innerHTML = `
      <div class="empty-state">
        Tournament Result লোড করা যায়নি।
      </div>
    `;
  }
}

/* =====================================================
   ADMIN TOURNAMENT RESULTS
===================================================== */

let adminResultsCache = [];

async function loadAdminResults() {
  adminCheck();

  const container = $("adminTournamentResults");
  if (!container) return;

  try {
    const snapshot = await getDocs(
      collection(db, "tournamentResults")
    );

    adminResultsCache = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    setText("totalTournamentResults", adminResultsCache.length);

    setText(
      "publishedTournamentResults",
      adminResultsCache.filter((item) => item.published === true).length
    );

    setText(
      "unpublishedTournamentResults",
      adminResultsCache.filter((item) => item.published !== true).length
    );

    renderAdminResults();

  } catch (error) {
    showError(error);

    container.innerHTML = `
      <div class="empty-state">
        Tournament Results লোড করা যায়নি।
      </div>
    `;
  }
}

function renderAdminResults() {
  const container = $("adminTournamentResults");
  if (!container) return;

  container.innerHTML = adminResultsCache.length
    ? adminResultsCache.map((result) => `
      <article class="card">

        <h3>${escapeHTML(result.tournamentName || "Tournament")}</h3>

        <p>
          <strong>Champion:</strong>
          ${escapeHTML(result.championSquad || "")}
        </p>

        <p>
          <strong>Runner-up:</strong>
          ${escapeHTML(result.runnerUpSquad || "")}
        </p>

        ${result.thirdPlaceSquad ? `
          <p>
            <strong>Third Place:</strong>
            ${escapeHTML(result.thirdPlaceSquad)}
          </p>
        ` : ""}

        <p>
          <strong>Publication:</strong>
          ${result.published ? "Published" : "Unpublished"}
        </p>

        <div class="actions">

          <button type="button"
                  class="action-btn"
                  data-edit-result="${escapeHTML(result.id)}">
            Edit
          </button>

          ${result.published ? `
            <button type="button"
                    class="action-btn"
                    data-unpublish-result="${escapeHTML(result.id)}">
              Unpublish
            </button>
          ` : `
            <button type="button"
                    class="action-btn"
                    data-publish-result="${escapeHTML(result.id)}">
              Publish
            </button>
          `}

          <button type="button"
                  class="action-btn"
                  data-delete-result="${escapeHTML(result.id)}">
            Delete
          </button>

        </div>
      </article>
    `).join("")
    : `
      <div class="empty-state">
        এখনো কোনো Tournament Result তৈরি করা হয়নি।
      </div>
    `;
}

async function createTournamentResult() {
  adminCheck();

  const tournaments = await getTournaments();

  const completed = tournaments.filter(
    (item) => normalizeTournamentStatus(item.status) === "completed"
  );

  if (!completed.length) {
    alert("প্রথমে কোনো Tournament-এর Status Completed করতে হবে।");
    return;
  }

  const tournamentOptions = completed
    .map((item, index) => `${index + 1}. ${item.name}`)
    .join("\n");

  const selection = prompt(
    `Result কোন Tournament-এর জন্য তৈরি করবে?\n\n${tournamentOptions}\n\nনম্বর লিখো:`
  );

  if (selection === null) return;

  const index = Number(selection) - 1;

  if (!Number.isInteger(index) || !completed[index]) {
    alert("সঠিক Tournament নির্বাচন করো।");
    return;
  }

  const tournament = completed[index];

  const championSquad = prompt(
    "Champion Squad / Team Name:",
    "Squad 01"
  );

  if (!championSquad?.trim()) return;

  const runnerUpSquad = prompt(
    "Runner-up Squad / Team Name:",
    "Squad 02"
  );

  if (!runnerUpSquad?.trim()) return;

  if (
    championSquad.trim().toLowerCase() ===
    runnerUpSquad.trim().toLowerCase()
  ) {
    alert("Champion এবং Runner-up একই Team হতে পারবে না।");
    return;
  }

  const thirdPlaceSquad = prompt(
    "Third Place Squad (Optional):",
    ""
  );

  if (thirdPlaceSquad === null) return;

  const mvp = prompt("MVP (Optional):", "");
  if (mvp === null) return;

  const finalScore = prompt("Final Score / Points (Optional):", "");
  if (finalScore === null) return;

  const description = prompt("Result Description (Optional):", "");
  if (description === null) return;

  const photoURL = prompt("Result Photo URL (Optional):");
  if (photoURL === null) return;

  try {
    await addDoc(collection(db, "tournamentResults"), {
      tournamentId: tournament.id,
      tournamentName: tournament.name,

      championSquad: championSquad.trim(),
      runnerUpSquad: runnerUpSquad.trim(),
      thirdPlaceSquad: thirdPlaceSquad.trim(),

      mvp: mvp.trim(),
      finalScore: finalScore.trim(),
      description: description.trim(),
      photoURL: photoURL.trim(),

      published: false,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: currentUser.uid,
      updatedBy: currentUser.uid
    });

    alert("Tournament Result তৈরি হয়েছে। এখনো Public হয়নি।");

    await loadAdminResults();

  } catch (error) {
    showError(error);
  }
}

async function editTournamentResult(id) {
  adminCheck();

  const result = adminResultsCache.find(
    (item) => item.id === id
  );

  if (!result) {
    alert("Result পাওয়া যায়নি।");
    return;
  }

  const championSquad = prompt(
    "Champion Squad:",
    result.championSquad || ""
  );

  if (championSquad === null || !championSquad.trim()) return;

  const runnerUpSquad = prompt(
    "Runner-up Squad:",
    result.runnerUpSquad || ""
  );

  if (runnerUpSquad === null || !runnerUpSquad.trim()) return;

  if (
    championSquad.trim().toLowerCase() ===
    runnerUpSquad.trim().toLowerCase()
  ) {
    alert("Champion এবং Runner-up একই Team হতে পারবে না।");
    return;
  }

  const thirdPlaceSquad = prompt(
    "Third Place Squad:",
    result.thirdPlaceSquad || ""
  );

  if (thirdPlaceSquad === null) return;

  const mvp = prompt("MVP:", result.mvp || "");
  if (mvp === null) return;

  const finalScore = prompt(
    "Final Score / Points:",
    result.finalScore || ""
  );
  if (finalScore === null) return;

  const description = prompt(
    "Description:",
    result.description || ""
  );
  if (description === null) return;

  const photoURL = prompt(
    "Photo URL:",
    result.photoURL || ""
  );
  if (photoURL === null) return;

  try {
    await updateDoc(doc(db, "tournamentResults", id), {
      championSquad: championSquad.trim(),
      runnerUpSquad: runnerUpSquad.trim(),
      thirdPlaceSquad: thirdPlaceSquad.trim(),
      mvp: mvp.trim(),
      finalScore: finalScore.trim(),
      description: description.trim(),
      photoURL: photoURL.trim(),
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    });

    alert("Tournament Result Update হয়েছে।");

    await loadAdminResults();

  } catch (error) {
    showError(error);
  }
}

async function publishTournamentResult(id) {
  adminCheck();

  try {
    const resultRef = doc(db, "tournamentResults", id);
    const resultSnap = await getDoc(resultRef);

    if (!resultSnap.exists()) {
      throw new Error("Result পাওয়া যায়নি।");
    }

    const result = resultSnap.data();

    if (!result.tournamentId) {
      throw new Error("Result-এর Tournament ID পাওয়া যায়নি।");
    }

    const tournamentSnap = await getDoc(
      doc(db, "tournaments", result.tournamentId)
    );

    if (!tournamentSnap.exists()) {
      throw new Error("সংশ্লিষ্ট Tournament পাওয়া যায়নি।");
    }

    if (
      normalizeTournamentStatus(tournamentSnap.data().status) !==
      "completed"
    ) {
      alert("Tournament Completed না হওয়া পর্যন্ত Result Publish করা যাবে না।");
      return;
    }

    if (!result.championSquad || !result.runnerUpSquad) {
      alert("Champion এবং Runner-up-এর তথ্য দিতে হবে।");
      return;
    }

    await updateDoc(resultRef, {
      published: true,
      publishedAt: serverTimestamp(),
      publishedBy: currentUser.uid,
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    });

    alert("Tournament Result Public করা হয়েছে।");

    await loadAdminResults();

  } catch (error) {
    showError(error);
  }
}

async function unpublishTournamentResult(id) {
  adminCheck();

  if (!confirm("এই Result Unpublish করতে চাও?")) return;

  try {
    await updateDoc(doc(db, "tournamentResults", id), {
      published: false,
      unpublishedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: currentUser.uid
    });

    alert("Result Unpublish করা হয়েছে।");

    await loadAdminResults();

  } catch (error) {
    showError(error);
  }
}

async function deleteTournamentResult(id) {
  adminCheck();

  if (!confirm("এই Tournament Result স্থায়ীভাবে Delete করতে চাও?")) {
    return;
  }

  try {
    await deleteDoc(doc(db, "tournamentResults", id));

    alert("Tournament Result Delete হয়েছে.");

    await loadAdminResults();

  } catch (error) {
    showError(error);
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
        (isAllFilter(category) || notice.category === category)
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
        pinnedContainer.innerHTML = pinned.map(makeCard).join("");
      }
    }

    const search = $("noticeSearch");
    const categoryFilter = $("noticeCategoryFilter");

    if (search) search.oninput = render;
    if (categoryFilter) categoryFilter.onchange = render;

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
      setText(
        "applicationStatusText",
        "এখনো কোনো Application জমা দেওয়া হয়নি।"
      );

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

  const [players, applications, tournaments, registrations] =
    await Promise.all([
      getDocs(collection(db, "players")),
      getDocs(collection(db, "applications")),
      getDocs(collection(db, "tournaments")),
      getDocs(collection(db, "registrations"))
    ]);

  const pending = applications.docs.filter(
    (item) => item.data().status === "pending"
  ).length;

  const active = tournaments.docs.filter((item) => {
    const status = normalizeTournamentStatus(item.data().status);
    return !["completed", "cancelled"].includes(status);
  }).length;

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
      (isAllFilter(status) || item.status === status)
    ));

    setText("applicationCountLabel", filtered.length);

    container.innerHTML = filtered.length
      ? filtered.map((item) => `
        <div class="card">
          <h3>${escapeHTML(item.nickname)}</h3>
          <p>UID: ${escapeHTML(item.uid)}</p>
          ${item.level !== undefined ? `<p>Level: ${escapeHTML(item.level)}</p>` : ""}
          ${item.rank ? `<p>Rank: ${escapeHTML(item.rank)}</p>` : ""}
          <p>Role: ${escapeHTML(item.mainRole)}</p>
          ${item.preferredSquad ? `<p>Squad: ${escapeHTML(item.preferredSquad)}</p>` : ""}
          <p>Status: ${escapeHTML(item.status)}</p>

          <div class="actions">
            ${item.status === "pending" ? `
              <button type="button"
                      class="btn"
                      data-approve="${escapeHTML(item.id)}">
                Approve
              </button>

              <button type="button"
                      class="btn btn-outline"
                      data-reject="${escapeHTML(item.id)}">
                Reject
              </button>
            ` : ""}

            <button type="button"
                    class="btn btn-outline"
                    data-delete-application="${escapeHTML(item.id)}">
              Delete
            </button>
          </div>
        </div>
      `).join("")
      : `<div class="empty-state">কোনো Application নেই।</div>`;
  }

  const search = $("applicationSearch");
  const statusFilter = $("applicationStatusFilter");

  if (search) search.oninput = render;
  if (statusFilter) statusFilter.onchange = render;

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
    ...(data.level !== undefined ? { level: data.level } : {}),
    ...(data.rank ? { rank: data.rank } : {}),
    mainRole: data.mainRole,
    secondRole: data.secondRole || "",
    ...(data.preferredSquad ? { preferredSquad: data.preferredSquad } : {}),
    about: data.about || "",
    approved: true,
    photoURL: data.photoURL || "",
    applicantUid: userId,
    createdAt: serverTimestamp()
  }, { merge: true });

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

/* DELETE PLAYER APPLICATION */

async function deleteApplication(userId) {
  adminCheck();

  const applicationRef = doc(db, "applications", userId);
  const applicationSnap = await getDoc(applicationRef);

  if (!applicationSnap.exists()) {
    alert("Application পাওয়া যায়নি।");
    return;
  }

  const data = applicationSnap.data();

  if (!confirm(
    `"${data.nickname || "এই Player"}"-এর Application স্থায়ীভাবে Delete করতে চাও?`
  )) return;

  try {
    await deleteDoc(applicationRef);

    alert("Player Application Delete হয়েছে।");

    await loadAdminApplications();

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   ADMIN PLAYER MANAGEMENT
===================================================== */

async function loadAdminPlayers() {
  adminCheck();

  const container = $("adminPlayerList");
  if (!container) return;

  try {
    const snapshot = await getDocs(collection(db, "players"));

    adminPlayersCache = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    renderAdminPlayers();

  } catch (error) {
    showError(error);

    container.innerHTML = `
      <tr>
        <td colspan="7">Player List লোড করা যায়নি।</td>
      </tr>
    `;
  }
}

function renderAdminPlayers() {
  const container = $("adminPlayerList");
  if (!container) return;

  const term = $("playerSearch")?.value.trim().toLowerCase() || "";
  const squad = $("squadFilter")?.value || "";
  const role = $("roleFilter")?.value || "";

  const filtered = adminPlayersCache.filter((player) => {
    const nickname = (player.nickname || "").toLowerCase();
    const playerSquad = player.preferredSquad || player.squad || "";

    return (
      nickname.includes(term) &&
      (isAllFilter(squad) || playerSquad === squad) &&
      (isAllFilter(role) || player.mainRole === role)
    );
  });

  setText("totalPlayers", adminPlayersCache.length);
  setText("playerCountLabel", filtered.length);

  const squad01Count = adminPlayersCache.filter(
    (p) => (p.preferredSquad || p.squad) === "Squad 01"
  ).length;

  const otherSquadCount = adminPlayersCache.filter(
    (p) => (p.preferredSquad || p.squad) !== "Squad 01"
  ).length;

  setText("squad01Count", squad01Count);
  setText("otherSquadCount", otherSquadCount);

  container.innerHTML = filtered.length
    ? filtered.map((player) => `
        <tr>
          <td>
            <strong>${escapeHTML(player.nickname || "Unknown Player")}</strong>
            <br>
            <small>UID: ${escapeHTML(player.uid || "N/A")}</small>
          </td>

          <td>${escapeHTML(player.level ?? "N/A")}</td>
          <td>${escapeHTML(player.rank || "N/A")}</td>
          <td>${escapeHTML(player.mainRole || "N/A")}</td>

          <td>
            ${escapeHTML(player.preferredSquad || player.squad || "Unassigned")}
          </td>

          <td>
            ${player.approved === true ? "Approved" : "Not Approved"}
          </td>

          <td>
            <button type="button"
                    class="btn"
                    data-edit-player="${escapeHTML(player.id)}">
              Edit
            </button>

            <button type="button"
                    class="btn btn-outline"
                    data-delete-player="${escapeHTML(player.id)}">
              Delete
            </button>
          </td>
        </tr>
      `).join("")
    : `
        <tr>
          <td colspan="7">
            <div class="empty-state">কোনো Player পাওয়া যায়নি।</div>
          </td>
        </tr>
      `;
}

async function addPlayer() {
  adminCheck();

  const nickname = prompt("Player Nickname:");
  if (nickname === null) return;

  const uid = prompt("Free Fire UID:");
  if (uid === null) return;

  const levelInput = prompt("Player Level:", "1");
  if (levelInput === null) return;

  const level = Number(levelInput);

  if (
    !nickname.trim() ||
    !uid.trim() ||
    !Number.isFinite(level) ||
    level < 1 ||
    level > 100
  ) {
    alert("সঠিক Nickname, UID এবং Level দিতে হবে।");
    return;
  }

  const rank = prompt("Player Rank:", "");
  if (rank === null) return;

  const mainRole = prompt("Main Role:", "");
  if (mainRole === null) return;

  const secondRole = prompt("Second Role:", "");
  if (secondRole === null) return;

  const preferredSquad = prompt(
    "Squad Name:",
    "Squad 01"
  );

  if (preferredSquad === null) return;

  const about = prompt("About Player:", "");
  if (about === null) return;

  try {
    await addDoc(collection(db, "players"), {
      nickname: nickname.trim(),
      uid: uid.trim(),
      level,
      rank: rank.trim(),
      mainRole: mainRole.trim(),
      secondRole: secondRole.trim(),
      preferredSquad: preferredSquad.trim(),
      about: about.trim(),
      approved: true,
      photoURL: "",
      createdAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    alert("নতুন Player সফলভাবে যুক্ত হয়েছে।");
    await loadAdminPlayers();

  } catch (error) {
    showError(error);
  }
}

async function editPlayer(id) {
  adminCheck();

  const player = adminPlayersCache.find((item) => item.id === id);

  if (!player) {
    alert("Player পাওয়া যায়নি।");
    return;
  }

  const nickname = prompt("Player Nickname:", player.nickname || "");
  if (nickname === null) return;

  const uid = prompt("Free Fire UID:", player.uid || "");
  if (uid === null) return;

  const levelInput = prompt("Player Level:", player.level ?? "");
  if (levelInput === null) return;

  const level = Number(levelInput);

  if (
    !nickname.trim() ||
    !uid.trim() ||
    !Number.isFinite(level) ||
    level < 1 ||
    level > 100
  ) {
    alert("Nickname, UID এবং সঠিক Level দিতে হবে।");
    return;
  }

  const rank = prompt("Player Rank:", player.rank || "");
  if (rank === null) return;

  const mainRole = prompt("Main Role:", player.mainRole || "");
  if (mainRole === null) return;

  const secondRole = prompt(
    "Second Role:",
    player.secondRole || ""
  );
  if (secondRole === null) return;

  const preferredSquad = prompt(
    "Squad Name:",
    player.preferredSquad || player.squad || "Squad 01"
  );
  if (preferredSquad === null) return;

  const about = prompt("About Player:", player.about || "");
  if (about === null) return;

  try {
    await updateDoc(doc(db, "players", id), {
      nickname: nickname.trim(),
      uid: uid.trim(),
      level,
      rank: rank.trim(),
      mainRole: mainRole.trim(),
      secondRole: secondRole.trim(),
      preferredSquad: preferredSquad.trim(),
      about: about.trim(),
      updatedAt: serverTimestamp()
    });

    alert("Player Information Update হয়েছে।");
    await loadAdminPlayers();

  } catch (error) {
    showError(error);
  }
}

async function deletePlayer(id) {
  adminCheck();

  const player = adminPlayersCache.find((item) => item.id === id);

  if (!confirm(
    `তুমি কি "${player?.nickname || "এই Player"}"-কে Delete করতে চাও?`
  )) return;

  try {
    await deleteDoc(doc(db, "players", id));

    alert("Player Delete হয়েছে।");
    await loadAdminPlayers();

  } catch (error) {
    showError(error);
  }
}

if ($("playerSearch")) {
  $("playerSearch").oninput = renderAdminPlayers;
}

if ($("squadFilter")) {
  $("squadFilter").onchange = renderAdminPlayers;
}

if ($("roleFilter")) {
  $("roleFilter").onchange = renderAdminPlayers;
}

/* =====================================================
   ADMIN SQUADS - DYNAMIC SYSTEM
===================================================== */

async function loadAdminSquads() {
  adminCheck();

  const applicationContainer = $("adminSquadApplications");
  const squadContainer = $("adminSquadList");

  try {
    const [applicationSnapshot, squadSnapshot] = await Promise.all([
      getDocs(collection(db, "squadApplications")),
      getDocs(collection(db, "squads"))
    ]);

    adminSquadApplicationsCache = applicationSnapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    adminSquadsCache = squadSnapshot.docs.map((item) => ({
      id: item.id,
      ...item.data()
    }));

    const pendingApplications = adminSquadApplicationsCache.filter(
      (item) => item.status === "pending"
    );

    const approvedSquads = adminSquadsCache.filter(
      (item) => item.status !== "inactive"
    );

    const totalMembers = approvedSquads.reduce(
      (total, squad) => total +
        (Array.isArray(squad.members) ? squad.members.length : 0),
      0
    );

    setText("totalSquads", approvedSquads.length);
    setText("totalSquadMembers", totalMembers);
    setText("pendingSquadApplications", pendingApplications.length);
    setText("squadApplicationCount", pendingApplications.length);
    setText("approvedSquadCount", approvedSquads.length);
    setText("availableSquads", approvedSquads.length);

    if (applicationContainer) {
      applicationContainer.innerHTML = pendingApplications.length
        ? pendingApplications.map((application) => `
          <article class="card">

            <h3>${escapeHTML(application.squadName || "Unnamed Squad")}</h3>

            <p>${escapeHTML(application.description || "")}</p>

            <p>
              <strong>Captain UID:</strong>
              ${escapeHTML(application.captainUid || "N/A")}
            </p>

            <p>
              <strong>Captain Email:</strong>
              ${escapeHTML(application.captainEmail || "N/A")}
            </p>

            <p>
              <strong>Primary Contact:</strong>
              ${escapeHTML(application.primaryContact || "N/A")}
            </p>

            <p>
              <strong>Secondary Contact:</strong>
              ${escapeHTML(application.secondaryContact || "N/A")}
            </p>

            <h4>Squad Members</h4>

            ${(Array.isArray(application.members)
              ? application.members
              : []
            ).map((member, index) => `
              <div class="squad-member-admin">
                <strong>
                  ${index + 1}. ${escapeHTML(member.nickname || "Player")}
                </strong>
                <p>UID: ${escapeHTML(member.uid || "N/A")}</p>
                <p>Email: ${escapeHTML(member.email || "N/A")}</p>
                <p>Role: ${escapeHTML(member.mainRole || "N/A")}</p>
                <p>Position: ${escapeHTML(member.position || "Member")}</p>
              </div>
            `).join("")}

            <div class="actions">
              <button type="button"
                      class="btn"
                      data-approve-squad="${escapeHTML(application.id)}">
                Approve Squad
              </button>

              <button type="button"
                      class="btn btn-outline"
                      data-reject-squad="${escapeHTML(application.id)}">
                Reject
              </button>

              <button type="button"
                      class="btn btn-outline"
                      data-delete-squad-application="${escapeHTML(application.id)}">
                Delete
              </button>
            </div>

          </article>
        `).join("")
        : `<div class="empty-state">কোনো Pending Squad Application নেই।</div>`;
    }

    if (squadContainer) {
      squadContainer.innerHTML = approvedSquads.length
        ? approvedSquads.map((squad) => `
          <article class="card">

            <h3>${escapeHTML(squad.name || "RXP Squad")}</h3>

            <p>${escapeHTML(squad.description || "")}</p>

            <p>
              <strong>Members:</strong>
              ${Array.isArray(squad.members) ? squad.members.length : 0}
            </p>

            <p>
              <strong>Status:</strong>
              ${escapeHTML(squad.status || "active")}
            </p>

            <div class="squad-members-admin">
              ${(Array.isArray(squad.members) ? squad.members : [])
                .map((member) => `
                  <div class="squad-member-admin">
                    <strong>${escapeHTML(member.nickname || "Player")}</strong>
                    <p>UID: ${escapeHTML(member.uid || "N/A")}</p>
                    <p>Role: ${escapeHTML(member.mainRole || "N/A")}</p>
                    <p>Position: ${escapeHTML(member.position || "Member")}</p>
                  </div>
                `).join("")}
            </div>

            <div class="actions">
              <button type="button"
                      class="btn btn-outline"
                      data-delete-approved-squad="${escapeHTML(squad.id)}">
                Delete Squad
              </button>
            </div>

          </article>
        `).join("")
        : `<div class="empty-state">এখনো কোনো Active Squad নেই।</div>`;
    }

  } catch (error) {
    showError(error);

    if (applicationContainer) {
      applicationContainer.innerHTML =
        `<div class="empty-state">Squad Applications লোড করা যায়নি।</div>`;
    }

    if (squadContainer) {
      squadContainer.innerHTML =
        `<div class="empty-state">Squads লোড করা যায়নি।</div>`;
    }
  }
}

/* APPROVE SQUAD APPLICATION */

async function approveSquadApplication(applicationId) {
  adminCheck();

  const application = adminSquadApplicationsCache.find(
    (item) => item.id === applicationId
  );

  if (!application) {
    alert("Squad Application পাওয়া যায়নি।");
    return;
  }

  if (application.status !== "pending") {
    alert("এই Application আগে Review করা হয়েছে।");
    return;
  }

  const members = Array.isArray(application.members)
    ? application.members
    : [];

  if (members.length !== 5) {
    alert("Squad Approve করতে ঠিক পাঁচজন সদস্য থাকতে হবে।");
    return;
  }

  const validMembers = members.every((member) => (
    member.nickname &&
    member.uid &&
    member.mainRole &&
    member.email
  ));

  if (!validMembers) {
    alert("সব সদস্যের প্রয়োজনীয় তথ্য সম্পূর্ণ নেই।");
    return;
  }

  const uidList = members.map((member) => String(member.uid).trim());

  if (new Set(uidList).size !== 5) {
    alert("একই Free Fire UID একাধিক সদস্যের জন্য রয়েছে।");
    return;
  }

  if (!confirm(
    `"${application.squadName}" Approve করে পাঁচজন Player যুক্ত করতে চাও?`
  )) return;

  try {
    for (const member of members) {
      const existingQuery = query(
        collection(db, "players"),
        where("uid", "==", String(member.uid).trim())
      );

      const existingSnapshot = await getDocs(existingQuery);

      if (!existingSnapshot.empty) {
        throw new Error(
          `UID ${member.uid} আগে থেকেই Player List-এ রয়েছে। Duplicate UID ঠিক করে তারপর Approve করো।`
        );
      }
    }

    const batch = writeBatch(db);

    const squadRef = doc(collection(db, "squads"));

    const publicMembers = members.map((member) => ({
      nickname: String(member.nickname).trim(),
      uid: String(member.uid).trim(),
      mainRole: String(member.mainRole).trim(),
      secondRole: String(member.secondRole || "").trim(),
      position: String(member.position || "Member").trim()
    }));

    batch.set(squadRef, {
      name: String(application.squadName).trim(),
      description: String(application.description || "").trim(),
      members: publicMembers,
      status: "active",
      applicationId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: currentUser.uid
    });

    for (const member of members) {
      const playerRef = doc(collection(db, "players"));

      batch.set(playerRef, {
        nickname: String(member.nickname).trim(),
        uid: String(member.uid).trim(),
        mainRole: String(member.mainRole).trim(),
        secondRole: String(member.secondRole || "").trim(),
        squad: String(application.squadName).trim(),
        preferredSquad: String(application.squadName).trim(),
        squadId: squadRef.id,
        position: String(member.position || "Member").trim(),
        about: "",
        approved: true,
        photoURL: "",
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      });
    }

    batch.update(
      doc(db, "squadApplications", applicationId),
      {
        status: "approved",
        squadId: squadRef.id,
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser.uid,
        updatedAt: serverTimestamp()
      }
    );

    await batch.commit();

    alert("Squad Approved হয়েছে এবং পাঁচজন Player যুক্ত হয়েছে।");

    await loadAdminSquads();

  } catch (error) {
    showError(error);
  }
}

/* REJECT SQUAD APPLICATION */

async function rejectSquadApplication(applicationId) {
  adminCheck();

  const application = adminSquadApplicationsCache.find(
    (item) => item.id === applicationId
  );

  if (!application) {
    alert("Squad Application পাওয়া যায়নি।");
    return;
  }

  if (!confirm(
    `"${application.squadName || "এই Squad"}" Application Reject করতে চাও?`
  )) return;

  try {
    await updateDoc(
      doc(db, "squadApplications", applicationId),
      {
        status: "rejected",
        reviewedAt: serverTimestamp(),
        reviewedBy: currentUser.uid,
        updatedAt: serverTimestamp()
      }
    );

    alert("Squad Application Reject করা হয়েছে।");

    await loadAdminSquads();

  } catch (error) {
    showError(error);
  }
}

/* DELETE SQUAD APPLICATION */

async function deleteSquadApplication(applicationId) {
  adminCheck();

  const application = adminSquadApplicationsCache.find(
    (item) => item.id === applicationId
  );

  if (!application) {
    alert("Squad Application পাওয়া যায়নি।");
    return;
  }

  if (!confirm(
    `"${application.squadName || "এই Squad"}"-এর Application স্থায়ীভাবে Delete করতে চাও?`
  )) return;

  try {
    await deleteDoc(doc(db, "squadApplications", applicationId));

    alert("Squad Application Delete হয়েছে।");

    await loadAdminSquads();

  } catch (error) {
    showError(error);
  }
}

/* DELETE APPROVED SQUAD AND LINKED PLAYERS */

async function deleteApprovedSquad(squadId) {
  adminCheck();

  const squad = adminSquadsCache.find(
    (item) => item.id === squadId
  );

  if (!squad) {
    alert("Squad পাওয়া যায়নি।");
    return;
  }

  const squadName = squad.name || "এই Squad";

  if (!confirm(
    `"${squadName}" স্থায়ীভাবে Delete করতে চাও?\n\n` +
    "এই Squad-এর সঙ্গে যুক্ত Player List-এর সদস্যরাও Delete হবে।\n\n" +
    "এই কাজটি Undo করা যাবে না।"
  )) return;

  try {
    const playersQuery = query(
      collection(db, "players"),
      where("squadId", "==", squadId)
    );

    const playersSnapshot = await getDocs(playersQuery);

    const batch = writeBatch(db);

    playersSnapshot.docs.forEach((playerDoc) => {
      batch.delete(playerDoc.ref);
    });

    batch.delete(doc(db, "squads", squadId));

    await batch.commit();

    alert(
      `"${squadName}" Squad এবং এর ${playersSnapshot.size} জন যুক্ত Player Delete হয়েছে।`
    );

    await loadAdminSquads();

    if ($("adminPlayerList")) {
      await loadAdminPlayers();
    }

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   ADMIN TOURNAMENT MANAGEMENT
===================================================== */

async function loadAdminTournaments() {
  adminCheck();

  const container = $("adminTournamentList");
  if (!container) return;

  try {
    const tournaments = await getTournaments();

    setText("totalTournaments", tournaments.length);

    setText(
      "upcomingTournaments",
      tournaments.filter(
        (t) => t.status === "upcoming"
      ).length
    );

    setText(
      "openTournaments",
      tournaments.filter(
        (t) => t.status === "registration-open"
      ).length
    );

    setText(
      "completedTournaments",
      tournaments.filter(
        (t) => t.status === "completed"
      ).length
    );

    function render() {
      const term = $("tournamentSearch")?.value.trim().toLowerCase() || "";

      const mode = normalizeTournamentMode(
        $("tournamentModeFilter")?.value || ""
      );

      const status = normalizeTournamentStatusFilter(
        $("tournamentStatusFilter")?.value || ""
      );

      const filtered = tournaments.filter((item) => (
        (item.name || "").toLowerCase().includes(term) &&
        (isAllFilter(mode) ||
          normalizeTournamentMode(item.mode) === mode) &&
        (isAllFilter(status) ||
          normalizeTournamentStatus(item.status) === status)
      ));

      container.innerHTML = filtered.length
        ? filtered.map((item) => `
          <tr>
            <td>
              <strong>${escapeHTML(item.name || "Tournament")}</strong>
              <br>
              <small>${escapeHTML(item.description || "")}</small>
            </td>

            <td>${escapeHTML(displayTournamentMode(item.mode))}</td>

            <td>${escapeHTML(item.slots ?? "TBA")}</td>

            <td>
              ${isTournamentRegistrationOpen(item)
                ? "Open"
                : "Closed"}
            </td>

            <td>
              <select
                class="tournament-status-select"
                data-tournament-status="${escapeHTML(item.id)}"
                aria-label="Tournament Status">

                ${TOURNAMENT_STATUSES.map((statusValue) => `
                  <option value="${statusValue}"
                    ${item.status === statusValue ? "selected" : ""}>
                    ${escapeHTML(getTournamentStatusLabel(statusValue))}
                  </option>
                `).join("")}

              </select>

              ${item.status === "cancelled" && item.cancellationReason ? `
                <small>
                  Reason: ${escapeHTML(item.cancellationReason)}
                </small>
              ` : ""}
            </td>

            <td>
              <div class="actions">

                <a class="action-btn"
                   href="tournament-details.html?id=${encodeURIComponent(item.id)}">
                  View
                </a>

                <button type="button"
                        class="action-btn"
                        data-delete-tournament="${escapeHTML(item.id)}">
                  Delete
                </button>

              </div>
            </td>
          </tr>
        `).join("")
        : `
          <tr>
            <td colspan="6" class="empty-row">
              কোনো Tournament পাওয়া যায়নি।
            </td>
          </tr>
        `;
    }

    const search = $("tournamentSearch");
    const modeFilter = $("tournamentModeFilter");
    const statusFilter = $("tournamentStatusFilter");

    if (search) search.oninput = render;
    if (modeFilter) modeFilter.onchange = render;
    if (statusFilter) statusFilter.onchange = render;

    render();

  } catch (error) {
    showError(error);

    container.innerHTML = `
      <tr>
        <td colspan="6" class="empty-row">
          Tournament লোড করা যায়নি।
        </td>
      </tr>
    `;
  }
}

/* MANUAL TOURNAMENT STATUS UPDATE */

async function updateTournamentStatus(id, newStatus) {
  adminCheck();

  newStatus = normalizeTournamentStatus(newStatus);

  if (!TOURNAMENT_STATUSES.includes(newStatus)) {
    alert("Invalid Tournament Status.");
    return;
  }

  try {
    const tournamentRef = doc(db, "tournaments", id);
    const tournamentSnap = await getDoc(tournamentRef);

    if (!tournamentSnap.exists()) {
      throw new Error("Tournament পাওয়া যায়নি।");
    }

    const oldData = tournamentSnap.data();

    if (newStatus === "cancelled") {
      const reason = prompt(
        "Tournament Cancel করার কারণ লিখো:"
      );

      if (reason === null) {
        await loadAdminTournaments();
        return;
      }

      if (!reason.trim()) {
        alert("Cancellation Reason লিখতে হবে।");
        await loadAdminTournaments();
        return;
      }

      await updateDoc(tournamentRef, {
        status: "cancelled",
        cancellationReason: reason.trim(),
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid
      });

    } else {
      await updateDoc(tournamentRef, {
        status: newStatus,
        cancellationReason: "",
        cancelledAt: null,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid
      });
    }

    if (
      newStatus !== "completed" &&
      normalizeTournamentStatus(oldData.status) === "completed"
    ) {
      alert(
        "Tournament আর Completed নেই। এর Result Public Page থেকে স্বয়ংক্রিয়ভাবে লুকানো থাকবে।"
      );
    } else {
      alert(
        `Tournament Status পরিবর্তন হয়েছে: ${getTournamentStatusLabel(newStatus)}`
      );
    }

    await loadAdminTournaments();

  } catch (error) {
    showError(error);
    await loadAdminTournaments();
  }
}

async function createTournament() {
  adminCheck();

  const name = prompt("Tournament Name:");
  if (!name || !name.trim()) return;

  const modeInput = prompt("Mode: Solo / Duo / Squad", "Squad");
  if (!modeInput) return;

  const mode = displayTournamentMode(modeInput);

  if (!["Solo", "Duo", "Squad"].includes(mode)) {
    alert("Mode অবশ্যই Solo, Duo অথবা Squad হতে হবে।");
    return;
  }

  const date = prompt("Date (YYYY-MM-DD):", "");
  if (date === null) return;

  const time = prompt("Time (HH:MM or HH:MM AM/PM):", "");
  if (time === null) return;

  const slotsInput = prompt("Total Slots:", "12");
  if (slotsInput === null) return;

  const slots = Number(slotsInput);

  if (!Number.isFinite(slots) || slots < 1) {
    alert("সঠিক Slot সংখ্যা দাও।");
    return;
  }

  const description = prompt("Description:", "") || "";
  const rules = prompt("Tournament Rules:", "") || "";

  try {
    const newTournament = {
      name: name.trim(),
      mode,
      date: date.trim(),
      time: time.trim(),
      slots,
      description,
      rules,

      status: "upcoming",
      registrationOpen: false,
      registeredCount: 0,

      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: currentUser.uid
    };

    if (!getTournamentStartDateTime(newTournament)) {
      alert(
        "সঠিক Date ও Time দিতে হবে। Date: YYYY-MM-DD এবং Time: 20:00 অথবা 08:00 PM"
      );
      return;
    }

    await addDoc(collection(db, "tournaments"), newTournament);

    alert("Tournament তৈরি হয়েছে।");

    await loadAdminTournaments();

  } catch (error) {
    showError(error);
  }
}

async function deleteTournament(id) {
  adminCheck();

  if (!confirm("এই Tournament Delete করতে চাও?")) return;

  try {
    await deleteDoc(doc(db, "tournaments", id));

    alert("Tournament Delete হয়েছে।");

    await loadAdminTournaments();

  } catch (error) {
    showError(error);
  }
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
      (isAllFilter(status) || item.status === status) &&
      (isAllFilter(mode) || item.mode === mode)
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

  const search = $("registrationSearch");
  const statusFilter = $("registrationStatusFilter");
  const modeFilter = $("registrationModeFilter");

  if (search) search.oninput = render;
  if (statusFilter) statusFilter.onchange = render;
  if (modeFilter) modeFilter.onchange = render;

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

  setText(
    "tournamentNotices",
    notices.filter((n) => n.category === "tournament").length
  );

  setText(
    "importantNotices",
    notices.filter((n) => n.category === "important").length
  );

  function render() {
    const term = $("noticeSearch")?.value.toLowerCase() || "";
    const category = $("noticeCategoryFilter")?.value || "";

    const filtered = notices.filter((item) => (
      (item.title || "").toLowerCase().includes(term) &&
      (isAllFilter(category) || item.category === category)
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

  const search = $("noticeSearch");
  const categoryFilter = $("noticeCategoryFilter");

  if (search) search.oninput = render;
  if (categoryFilter) categoryFilter.onchange = render;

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

  if ($("settingsAdminEmail")) {
    $("settingsAdminEmail").value = currentUser.email || "";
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

async function saveTournamentDefaults() {
  adminCheck();

  await setDoc(SETTINGS_REF(), {
    defaultTournamentMode:
      $("defaultTournamentMode")?.value || "squad",

    defaultRegistrationStatus:
      $("defaultRegistrationStatus")?.value || "closed",

    updatedAt: serverTimestamp(),
    updatedBy: currentUser.uid
  }, { merge: true });

  alert("Tournament Defaults সংরক্ষণ হয়েছে।");
}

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

    if (target.dataset.deleteApplication) {
      await deleteApplication(target.dataset.deleteApplication);
    }

    if (target.dataset.approveSquad) {
      await approveSquadApplication(target.dataset.approveSquad);
    }

    if (target.dataset.rejectSquad) {
      await rejectSquadApplication(target.dataset.rejectSquad);
    }

    if (target.dataset.deleteSquadApplication) {
      await deleteSquadApplication(target.dataset.deleteSquadApplication);
    }

    if (target.dataset.deleteApprovedSquad) {
      await deleteApprovedSquad(target.dataset.deleteApprovedSquad);
    }

    if (target.dataset.editPlayer) {
      await editPlayer(target.dataset.editPlayer);
    }

    if (target.dataset.deletePlayer) {
      await deletePlayer(target.dataset.deletePlayer);
    }

    if (target.id === "addPlayerBtn") {
      await addPlayer();
    }

    if (target.dataset.deleteTournament) {
      await deleteTournament(target.dataset.deleteTournament);
    }

    if (target.dataset.registrationApprove) {
      await updateRegistrationStatus(
        target.dataset.registrationApprove,
        "approved"
      );
    }

    if (target.dataset.registrationReject) {
      await updateRegistrationStatus(
        target.dataset.registrationReject,
        "rejected"
      );
    }

    if (target.dataset.deleteNotice) {
      await deleteNotice(target.dataset.deleteNotice);
    }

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

    if (target.id === "createTournamentResultBtn") {
      await createTournamentResult();
    }

    if (target.dataset.editResult) {
      await editTournamentResult(target.dataset.editResult);
    }

    if (target.dataset.publishResult) {
      await publishTournamentResult(target.dataset.publishResult);
    }

    if (target.dataset.unpublishResult) {
      await unpublishTournamentResult(target.dataset.unpublishResult);
    }

    if (target.dataset.deleteResult) {
      await deleteTournamentResult(target.dataset.deleteResult);
    }

  } catch (error) {
    showError(error);
  }
});

/* =====================================================
   ADMIN TOURNAMENT STATUS CHANGE EVENT
===================================================== */

document.addEventListener("change", async (event) => {
  const select = event.target.closest("[data-tournament-status]");
  if (!select) return;

  const tournamentId = select.dataset.tournamentStatus;
  const newStatus = select.value;

  select.disabled = true;

  try {
    await updateTournamentStatus(tournamentId, newStatus);
  } catch (error) {
    showError(error);
  } finally {
    select.disabled = false;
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

    if (page === "admin-results.html") {
      await loadAdminResults();
    }

  } catch (error) {
    showError(error);
  }
}

/* =====================================================
   PAGE INITIALIZATION
===================================================== */

async function initializeWebsite() {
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

  if (page === "tournament-results.html") {
    await loadPublicTournamentResults();
  }

  if (page === "notices.html") {
    await loadNotices();
  }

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