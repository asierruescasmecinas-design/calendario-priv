"use strict";

const ACCOUNTS_KEY = "calendario_privado.accounts.v1";
const SESSION_KEY = "calendario_privado.session.v1";
const GUEST_SESSION = "guest:v1";
const GUEST_STORAGE_USERNAME = "__guest__";

const elements = {
  authView: document.querySelector("#auth-view"),
  appView: document.querySelector("#app-view"),
  authTitle: document.querySelector("#auth-title"),
  authCopy: document.querySelector("#auth-copy"),
  loginTab: document.querySelector("#login-tab"),
  registerTab: document.querySelector("#register-tab"),
  authForm: document.querySelector("#auth-form"),
  nameField: document.querySelector("#name-field"),
  nameInput: document.querySelector("#name-input"),
  usernameInput: document.querySelector("#username-input"),
  passwordInput: document.querySelector("#password-input"),
  authError: document.querySelector("#auth-error"),
  authSubmit: document.querySelector("#auth-submit"),
  guestButton: document.querySelector("#guest-button"),
  privacyNote: document.querySelector(".privacy-note"),
  logoutButton: document.querySelector("#logout-button"),
  userName: document.querySelector("#user-name"),
  userUsername: document.querySelector("#user-username"),
  userAvatar: document.querySelector("#user-avatar"),
  monthTitle: document.querySelector("#month-title"),
  todayLabel: document.querySelector("#today-label"),
  storageWarning: document.querySelector("#storage-warning"),
  calendarGrid: document.querySelector("#calendar-grid"),
  calendarWrap: document.querySelector(".calendar-wrap"),
  dayView: document.querySelector("#day-view"),
  dayEventList: document.querySelector("#day-event-list"),
  previousButton: document.querySelector("#previous-button"),
  nextButton: document.querySelector("#next-button"),
  todayButton: document.querySelector("#today-button"),
  newEventButton: document.querySelector("#new-event-button"),
  mobileNewEventButton: document.querySelector("#mobile-new-event"),
  mobileLogoutButton: document.querySelector("#mobile-logout-button"),
  eventDialog: document.querySelector("#event-dialog"),
  eventForm: document.querySelector("#event-form"),
  dialogTitle: document.querySelector("#dialog-title"),
  eventId: document.querySelector("#event-id"),
  eventTitle: document.querySelector("#event-title"),
  eventDate: document.querySelector("#event-date"),
  eventTime: document.querySelector("#event-time"),
  eventCategory: document.querySelector("#event-category"),
  eventDescription: document.querySelector("#event-description"),
  eventError: document.querySelector("#event-error"),
  closeDialog: document.querySelector("#close-dialog"),
  deleteEvent: document.querySelector("#delete-event")
};

let authMode = "login";
let currentUser = null;
let visibleDate = new Date();
let calendarView = "month";
const fallbackStorage = new Map();
let storageUnavailable = false;

function storageKey(storageName, key) {
  return `${storageName}:${key}`;
}

function updateStorageWarning() {
  if (!storageUnavailable) return;
  const message = "El navegador bloqueó parte del almacenamiento. La sesión o los cambios podrían no conservarse al cerrar esta pestaña.";
  elements.privacyNote.textContent = message;
  elements.storageWarning.textContent = message;
  elements.storageWarning.classList.remove("hidden");
}

function readStorage(storageName, key) {
  try {
    const value = window[storageName].getItem(key);
    return value ?? fallbackStorage.get(storageKey(storageName, key)) ?? null;
  } catch {
    storageUnavailable = true;
    updateStorageWarning();
    return fallbackStorage.get(storageKey(storageName, key)) ?? null;
  }
}

function writeStorage(storageName, key, value) {
  try {
    window[storageName].setItem(key, value);
  } catch {
    storageUnavailable = true;
    fallbackStorage.set(storageKey(storageName, key), value);
    updateStorageWarning();
  }
}

function readSession() {
  const savedSession = readStorage("localStorage", SESSION_KEY);
  if (savedSession) return savedSession;

  const oldSession = readStorage("sessionStorage", SESSION_KEY);
  if (oldSession) {
    writeStorage("localStorage", SESSION_KEY, oldSession);
    removeStorage("sessionStorage", SESSION_KEY);
  }
  return oldSession;
}

function removeStorage(storageName, key) {
  try {
    window[storageName].removeItem(key);
  } catch {
    storageUnavailable = true;
    updateStorageWarning();
  }
  fallbackStorage.delete(storageKey(storageName, key));
}

function readAccounts() {
  try {
    const accounts = JSON.parse(readStorage("localStorage", ACCOUNTS_KEY) || "{}");
    return accounts && typeof accounts === "object" && !Array.isArray(accounts) ? accounts : {};
  } catch {
    return {};
  }
}

function writeAccounts(accounts) {
  writeStorage("localStorage", ACCOUNTS_KEY, JSON.stringify(accounts));
}

function readEvents(username) {
  try {
    const events = JSON.parse(readStorage("localStorage", eventsKey(username)) || "[]");
    return Array.isArray(events) ? events.filter(event => event && typeof event === "object") : [];
  } catch {
    return [];
  }
}

function writeEvents(events) {
  if (currentUser) {
    writeStorage("localStorage", eventsKey(currentUser.storageUsername || currentUser.username), JSON.stringify(events));
  }
}

function eventsKey(username) {
  return `calendario_privado.events.${username}.v1`;
}

async function hashPassword(password) {
  if (!window.crypto?.subtle) {
    return `plain:${password}`;
  }
  const bytes = new TextEncoder().encode(password);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function passwordMatchesAccount(account, password, passwordHash) {
  if (!account || typeof account.passwordHash !== "string") return false;
  return account.passwordHash === passwordHash || account.passwordHash === `plain:${password}`;
}

function normalizeUsername(value) {
  return value.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9_-]/g, "");
}

function setAuthMode(mode) {
  authMode = mode;
  const isRegister = mode === "register";
  elements.loginTab.classList.toggle("active", !isRegister);
  elements.registerTab.classList.toggle("active", isRegister);
  elements.loginTab.setAttribute("aria-selected", String(!isRegister));
  elements.registerTab.setAttribute("aria-selected", String(isRegister));
  elements.nameField.classList.toggle("hidden", !isRegister);
  elements.authTitle.textContent = isRegister ? "Crea tu espacio." : "Tus días, en orden.";
  elements.authCopy.textContent = isRegister
    ? "El usuario y sus eventos quedarán guardados en este navegador."
    : "Inicia sesión en una cuenta creada en este navegador.";
  elements.authSubmit.textContent = isRegister ? "Crear cuenta" : "Entrar";
  elements.passwordInput.autocomplete = isRegister ? "new-password" : "current-password";
  elements.authError.textContent = "";
}

elements.loginTab.addEventListener("click", () => setAuthMode("login"));
elements.registerTab.addEventListener("click", () => setAuthMode("register"));

function continueAsGuest() {
  currentUser = {
    name: "Invitado",
    username: "invitado",
    storageUsername: GUEST_STORAGE_USERNAME
  };
  writeStorage("localStorage", SESSION_KEY, GUEST_SESSION);
  elements.privacyNote.textContent = "Modo invitado: los eventos se guardan solo en este navegador.";
  showApp();
}

elements.guestButton.addEventListener("click", continueAsGuest);

elements.authForm.addEventListener("submit", async event => {
  event.preventDefault();
  elements.authError.textContent = "";

  const username = normalizeUsername(elements.usernameInput.value);
  const password = elements.passwordInput.value;
  const name = elements.nameInput.value.trim();

  if (username.length < 3) {
    elements.authError.textContent = "El usuario debe tener al menos 3 caracteres.";
    return;
  }
  if (password.length < 4) {
    elements.authError.textContent = "La contraseña debe tener al menos 4 caracteres.";
    return;
  }
  if (authMode === "register" && name.length < 2) {
    elements.authError.textContent = "Escribe tu nombre.";
    return;
  }

  const accounts = readAccounts();
  let passwordHash;
  try {
    passwordHash = await hashPassword(password);
  } catch (error) {
    console.error("No se pudo comprobar la contraseña.", error);
    elements.authError.textContent = "No se pudo comprobar la contraseña. Recarga la página e inténtalo de nuevo.";
    return;
  }

  if (authMode === "register") {
    if (accounts[username]) {
      elements.authError.textContent = "Ese usuario ya existe en este navegador.";
      return;
    }
    accounts[username] = { name, username, passwordHash, createdAt: new Date().toISOString() };
    writeAccounts(accounts);
    currentUser = accounts[username];
  } else {
    const account = accounts[username];
    if (!passwordMatchesAccount(account, password, passwordHash)) {
      elements.authError.textContent = "Usuario o contraseña incorrectos. Si aún no tienes cuenta, pulsa «Crear cuenta».";
      return;
    }
    if (account.passwordHash.startsWith("plain:") && passwordHash !== account.passwordHash) {
      account.passwordHash = passwordHash;
      writeAccounts(accounts);
    }
    currentUser = account;
  }

  writeStorage("localStorage", SESSION_KEY, username);
  elements.authForm.reset();
  showApp();
});

function logout() {
  currentUser = null;
  removeStorage("localStorage", SESSION_KEY);
  removeStorage("sessionStorage", SESSION_KEY);
  elements.authView.classList.remove("hidden");
  elements.appView.classList.add("hidden");
  setAuthMode(Object.keys(readAccounts()).length === 0 ? "register" : "login");
}

elements.logoutButton.addEventListener("click", logout);
elements.mobileLogoutButton.addEventListener("click", logout);

function showApp() {
  elements.authView.classList.add("hidden");
  elements.appView.classList.remove("hidden");
  elements.userName.textContent = currentUser.name;
  elements.userUsername.textContent = `@${currentUser.username}`;
  elements.userAvatar.textContent = currentUser.name.charAt(0).toUpperCase();
  visibleDate = new Date();
  calendarView = "month";
  renderCalendar();
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isSameDay(a, b) {
  return dateKey(a) === dateKey(b);
}

function renderCalendar() {
  elements.calendarWrap.classList.toggle("hidden", calendarView === "today");
  elements.dayView.classList.toggle("hidden", calendarView !== "today");

  const today = new Date();
  if (calendarView === "today") {
    visibleDate = new Date(visibleDate.getFullYear(), visibleDate.getMonth(), visibleDate.getDate());
    elements.monthTitle.textContent = visibleDate.toLocaleDateString("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long"
    });
    elements.monthTitle.textContent = elements.monthTitle.textContent.replace(/^\w/, char => char.toUpperCase());
    elements.todayLabel.textContent = isSameDay(visibleDate, today) ? "Hoy" : "Agenda diaria";
    renderDayView();
    return;
  }

  const year = visibleDate.getFullYear();
  const month = visibleDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - mondayOffset);

  elements.monthTitle.textContent = visibleDate.toLocaleDateString("es-ES", { month: "long", year: "numeric" });
  elements.monthTitle.textContent = elements.monthTitle.textContent.replace(/^\w/, char => char.toUpperCase());
  elements.todayLabel.textContent = today.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  elements.calendarGrid.innerHTML = "";

  const events = readEvents(currentUser.storageUsername || currentUser.username);
  for (let index = 0; index < 42; index++) {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    const key = dateKey(date);
    const dayEvents = events
      .filter(event => event.date === key)
      .sort((a, b) => (a.time || "").localeCompare(b.time || ""));

    const day = document.createElement("button");
    day.type = "button";
    day.className = "calendar-day";
    if (date.getMonth() !== month) day.classList.add("outside");
    if (isSameDay(date, today)) day.classList.add("today");
    day.setAttribute("aria-label", `${date.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}. ${dayEvents.length} eventos`);

    const number = document.createElement("span");
    number.className = "day-number";
    number.textContent = String(date.getDate());
    day.appendChild(number);

    dayEvents.slice(0, 3).forEach(event => {
      const pill = document.createElement("span");
      pill.className = `event-pill ${event.category || "personal"}`;
      const time = event.time ? `<span class="event-time">${escapeHtml(event.time)}</span>` : "";
      pill.innerHTML = `${time}${escapeHtml(event.title)}`;
      pill.addEventListener("click", clickEvent => {
        clickEvent.stopPropagation();
        openEventDialog(event);
      });
      day.appendChild(pill);
    });

    day.addEventListener("click", () => openEventDialog(null, key));
    elements.calendarGrid.appendChild(day);
  }
}

function renderDayView() {
  const key = dateKey(visibleDate);
  const events = readEvents(currentUser.storageUsername || currentUser.username)
    .filter(event => event.date === key)
    .sort((a, b) => (a.time || "").localeCompare(b.time || "") || (a.title || "").localeCompare(b.title || ""));

  elements.dayEventList.innerHTML = "";
  if (events.length === 0) {
    const empty = document.createElement("div");
    empty.className = "day-empty";
    empty.innerHTML = "<strong>No hay eventos</strong><span>Este día está libre. Pulsa «Nuevo evento» para añadir uno.</span>";
    elements.dayEventList.appendChild(empty);
    return;
  }

  events.forEach(event => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `day-event ${event.category || "personal"}`;
    item.innerHTML = `
      <span class="day-event-time">${escapeHtml(event.time || "Todo el día")}</span>
      <span class="day-event-copy">
        <strong>${escapeHtml(event.title)}</strong>
        ${event.description ? `<span>${escapeHtml(event.description)}</span>` : ""}
      </span>
    `;
    item.addEventListener("click", () => openEventDialog(event));
    elements.dayEventList.appendChild(item);
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function openEventDialog(event = null, date = null) {
  elements.eventError.textContent = "";
  elements.eventForm.reset();

  if (event) {
    elements.dialogTitle.textContent = "Editar evento";
    elements.eventId.value = event.id;
    elements.eventTitle.value = event.title;
    elements.eventDate.value = event.date;
    elements.eventTime.value = event.time || "";
    elements.eventCategory.value = event.category || "personal";
    elements.eventDescription.value = event.description || "";
    elements.deleteEvent.classList.remove("hidden");
  } else {
    elements.dialogTitle.textContent = "Nuevo evento";
    elements.eventId.value = "";
    elements.eventDate.value = date || dateKey(new Date());
    elements.eventCategory.value = "personal";
    elements.deleteEvent.classList.add("hidden");
  }
  if (typeof elements.eventDialog.showModal === "function") {
    elements.eventDialog.showModal();
  } else {
    elements.eventDialog.setAttribute("open", "");
  }
  elements.eventTitle.focus();
}

function openNewEvent() {
  openEventDialog(null, calendarView === "today" ? dateKey(visibleDate) : null);
}

elements.newEventButton.addEventListener("click", openNewEvent);
elements.mobileNewEventButton.addEventListener("click", openNewEvent);
elements.closeDialog.addEventListener("click", () => closeEventDialog());

function closeEventDialog() {
  if (typeof elements.eventDialog.close === "function") {
    elements.eventDialog.close();
  } else {
    elements.eventDialog.removeAttribute("open");
  }
}

function setCalendarView(view, date = new Date()) {
  calendarView = view;
  visibleDate = date;
  document.querySelectorAll(".nav-item").forEach(item => {
    item.classList.toggle("active", item.dataset.view === view);
  });
  renderCalendar();
}

elements.eventDialog.addEventListener("click", event => {
  if (event.target === elements.eventDialog) closeEventDialog();
});

elements.eventForm.addEventListener("submit", event => {
  event.preventDefault();
  const title = elements.eventTitle.value.trim();
  if (!title) {
    elements.eventError.textContent = "Escribe un título para el evento.";
    return;
  }
  if (!elements.eventDate.value) {
    elements.eventError.textContent = "Selecciona una fecha.";
    return;
  }

  const events = readEvents(currentUser.storageUsername || currentUser.username);
  const id = elements.eventId.value;
  const eventData = {
    id: id || (window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random()}`),
    title,
    date: elements.eventDate.value,
    time: elements.eventTime.value,
    category: elements.eventCategory.value,
    description: elements.eventDescription.value.trim()
  };

  if (id) {
    const index = events.findIndex(item => item.id === id);
    if (index !== -1) events[index] = eventData;
  } else {
    events.push(eventData);
  }

  writeEvents(events);
  closeEventDialog();
  visibleDate = new Date(`${eventData.date}T12:00:00`);
  renderCalendar();
});

elements.deleteEvent.addEventListener("click", () => {
  const id = elements.eventId.value;
  if (!id) return;
  const events = readEvents(currentUser.storageUsername || currentUser.username).filter(event => event.id !== id);
  writeEvents(events);
  closeEventDialog();
  renderCalendar();
});

elements.previousButton.addEventListener("click", () => {
  if (calendarView === "today") {
    visibleDate = new Date(visibleDate.getFullYear(), visibleDate.getMonth(), visibleDate.getDate() - 1);
  } else {
    visibleDate = new Date(visibleDate.getFullYear(), visibleDate.getMonth() - 1, 1);
  }
  renderCalendar();
});

elements.nextButton.addEventListener("click", () => {
  if (calendarView === "today") {
    visibleDate = new Date(visibleDate.getFullYear(), visibleDate.getMonth(), visibleDate.getDate() + 1);
  } else {
    visibleDate = new Date(visibleDate.getFullYear(), visibleDate.getMonth() + 1, 1);
  }
  renderCalendar();
});

elements.todayButton.addEventListener("click", () => {
  setCalendarView("today");
});

document.querySelectorAll(".nav-item").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.view === "today") {
      setCalendarView("today");
    } else {
      setCalendarView("month");
    }
  });
});

async function restoreSession() {
  const username = readSession();
  const accounts = readAccounts();
  if (username === GUEST_SESSION) {
    currentUser = {
      name: "Invitado",
      username: "invitado",
      storageUsername: GUEST_STORAGE_USERNAME
    };
    showApp();
    return;
  }
  if (!username) {
    if (Object.keys(accounts).length === 0) {
      continueAsGuest();
    } else {
      setAuthMode("login");
    }
    return;
  }
  const account = accounts[username];
  if (!account || typeof account.name !== "string" || typeof account.username !== "string") {
    removeStorage("localStorage", SESSION_KEY);
    removeStorage("sessionStorage", SESSION_KEY);
    setAuthMode(Object.keys(accounts).length === 0 ? "register" : "login");
    return;
  }
  currentUser = account;
  showApp();
}

restoreSession();

if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // La aplicación sigue disponible aunque el modo offline no esté soportado.
    });
  });
}
