import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { auth, db } from "./firebase.js";

// Menu da página inicial
const menuButton = document.querySelector("[data-menu-button]");
const mobileMenu = document.querySelector("[data-mobile-menu]");

if (menuButton && mobileMenu) {
  function closeMenu() {
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Abrir menu");
    mobileMenu.classList.remove("is-open");
    document.body.classList.remove("menu-open");
  }

  menuButton.addEventListener("click", () => {
    const willOpen = menuButton.getAttribute("aria-expanded") !== "true";
    menuButton.setAttribute("aria-expanded", String(willOpen));
    menuButton.setAttribute(
      "aria-label",
      willOpen ? "Fechar menu" : "Abrir menu",
    );
    mobileMenu.classList.toggle("is-open", willOpen);
    document.body.classList.toggle("menu-open", willOpen);
  });

  mobileMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 940) closeMenu();
  });
}

// Exibir e ocultar senha
document.querySelectorAll("[data-password-toggle]").forEach((button) => {
  const input = document.getElementById(button.getAttribute("aria-controls"));
  if (!input) return;

  button.addEventListener("click", () => {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    button.textContent = showing ? "Mostrar" : "Ocultar";
    button.setAttribute("aria-pressed", String(!showing));
  });
});

// Encerrar a sessão após 2 minutos sem atividade
const inactivityTime = 2 * 60 * 1000;
const activityEvents = ["click", "keydown", "touchstart"];

function startInactivityTimer(onTimeout) {
  let timer;

  function restartTimer() {
    window.clearTimeout(timer);
    timer = window.setTimeout(onTimeout, inactivityTime);
  }

  activityEvents.forEach((eventName) => {
    document.addEventListener(eventName, restartTimer);
  });
  restartTimer();

  return function stopTimer() {
    window.clearTimeout(timer);
    activityEvents.forEach((eventName) => {
      document.removeEventListener(eventName, restartTimer);
    });
  };
}

// Sessão do usuário na página inicial
const accountLinks = document.querySelectorAll("[data-home-account]");
const secondaryLinks = document.querySelectorAll("[data-home-secondary]");
const dashboardLinks = document.querySelectorAll("[data-home-dashboard-link]");
let stopHomeTimer;

function updateHomeHeader(user) {
  if (user) {
    accountLinks.forEach((link) => {
      link.textContent = "Minha conta";
      link.href = "pages/dashboard.html";
    });
    secondaryLinks.forEach((link) => {
      link.textContent = "Sair";
      link.href = "#";
      link.dataset.homeLogout = "";
    });
    dashboardLinks.forEach((link) => {
      link.href = "pages/dashboard.html";
      link.firstChild.textContent = link.classList.contains("text-link")
        ? "Acessar minha conta "
        : "Acessar meu Poti ";
    });
    return;
  }

  accountLinks.forEach((link) => {
    link.textContent = "Criar conta";
    link.href = "pages/cadastro.html";
  });
  secondaryLinks.forEach((link) => {
    link.textContent = "Entrar";
    link.href = "pages/login.html";
    delete link.dataset.homeLogout;
  });
  dashboardLinks.forEach((link) => {
    const isTextLink = link.classList.contains("text-link");
    link.href = isTextLink ? "pages/login.html" : "pages/cadastro.html";
    link.firstChild.textContent = isTextLink
      ? "Entrar para acessar o painel "
      : "Conectar meu Poti ";
  });
}

if (accountLinks.length) {
  onAuthStateChanged(auth, (user) => {
    stopHomeTimer?.();
    stopHomeTimer = undefined;
    updateHomeHeader(user);

    if (user) {
      stopHomeTimer = startInactivityTimer(() => signOut(auth));
    }
  });

  secondaryLinks.forEach((link) => {
    link.addEventListener("click", async (event) => {
      if (!("homeLogout" in link.dataset)) return;
      event.preventDefault();
      await signOut(auth);
    });
  });
}

// Login, cadastro e recuperação de senha
const authForm = document.querySelector("[data-auth-form]");
const feedback = document.querySelector("[data-auth-feedback]");
const submitButton = authForm?.querySelector('button[type="submit"]');
const resetButton = document.querySelector("[data-reset-password]");
const allowedDestinations = new Set([
  "dashboard.html",
  "camera.html",
  "perfil.html",
]);
const urlParameters = new URLSearchParams(window.location.search);
const requestedDestination = urlParameters.get("returnTo");
const destination = allowedDestinations.has(requestedDestination)
  ? requestedDestination
  : "dashboard.html";

const authMessages = {
  "auth/email-already-in-use": "Este e-mail já está cadastrado.",
  "auth/invalid-email": "Digite um endereço de e-mail válido.",
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/missing-password": "Digite sua senha.",
  "auth/too-many-requests":
    "Muitas tentativas. Aguarde um pouco e tente novamente.",
  "auth/weak-password": "Use uma senha com pelo menos 6 caracteres.",
  "auth/network-request-failed":
    "Não foi possível conectar. Verifique sua internet.",
};

function showFeedback(message, type = "error") {
  if (!feedback) return;
  feedback.textContent = message;
  feedback.className = `auth-feedback is-${type}`;
  feedback.hidden = false;
  feedback.setAttribute("role", type === "error" ? "alert" : "status");
}

function setLoading(isLoading) {
  if (!submitButton) return;
  submitButton.disabled = isLoading;
  submitButton.classList.toggle("is-loading", isLoading);
  const label = submitButton.querySelector("[data-button-label]");
  if (label) {
    label.textContent = isLoading ? "Aguarde…" : label.dataset.defaultLabel;
  }
}

function readableError(error) {
  return (
    authMessages[error?.code] || "Não foi possível concluir. Tente novamente."
  );
}

if (authForm) {
  if (urlParameters.get("motivo") === "inatividade") {
    showFeedback(
      "Sua sessão foi encerrada após 2 minutos sem atividade.",
      "warning",
    );
  }

  onAuthStateChanged(auth, (user) => {
    if (user) window.location.replace(destination);
  });
}

authForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const data = new FormData(authForm);
  const action = authForm.dataset.authForm;
  const email = String(data.get("email") || "").trim();
  const password = String(data.get("senha") || "");
  setLoading(true);

  try {
    if (action === "login") {
      await signInWithEmailAndPassword(auth, email, password);
      window.location.replace(destination);
      return;
    }

    const name = String(data.get("nome") || "").trim();
    const confirmPassword = String(data.get("confirmar-senha") || "");
    const deviceCode = String(data.get("codigo-produto") || "")
      .trim()
      .toUpperCase();

    if (password !== confirmPassword) {
      showFeedback("As senhas não coincidem.");
      return;
    }

    const credential = await createUserWithEmailAndPassword(
      auth,
      email,
      password,
    );

    try {
      await updateProfile(credential.user, { displayName: name });
      await setDoc(doc(db, "users", credential.user.uid), {
        name,
        email,
        deviceCode,
        deviceLinkStatus: "pending",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (profileError) {
      await deleteUser(credential.user);
      throw profileError;
    }

    window.location.replace("dashboard.html");
  } catch (error) {
    showFeedback(readableError(error));
  } finally {
    setLoading(false);
  }
});

resetButton?.addEventListener("click", async () => {
  const email = authForm?.querySelector('[name="email"]')?.value.trim();

  if (!email) {
    showFeedback("Digite seu e-mail para recuperar a senha.");
    authForm?.querySelector('[name="email"]')?.focus();
    return;
  }

  try {
    resetButton.disabled = true;
    await sendPasswordResetEmail(auth, email);
    showFeedback(
      "Enviamos as instruções de recuperação para seu e-mail.",
      "success",
    );
  } catch (error) {
    showFeedback(readableError(error));
  } finally {
    resetButton.disabled = false;
  }
});

// Modal de horários da alimentação
const scheduleDialog = document.querySelector("[data-schedule-dialog]");
const openScheduleButton = document.querySelector("[data-open-schedule]");
const closeScheduleButton = document.querySelector("[data-close-schedule]");
const scheduleForm = document.querySelector("[data-schedule-form]");
const scheduleList = document.querySelector("[data-schedule-list]");
const scheduleEmpty = document.querySelector("[data-schedule-empty]");
const scheduleSummary = document.querySelector("[data-schedule-summary]");

function updateScheduleSummary() {
  if (!scheduleList || !scheduleSummary || !scheduleEmpty) return;
  const total = scheduleList.children.length;
  scheduleEmpty.hidden = total > 0;
  scheduleSummary.textContent = total
    ? `${total} ${total === 1 ? "horário configurado" : "horários configurados"}`
    : "Defina os horários das refeições";
}

openScheduleButton?.addEventListener("click", () => {
  scheduleDialog?.showModal();
  scheduleForm?.querySelector('input[name="horario"]')?.focus();
});

closeScheduleButton?.addEventListener("click", () => {
  scheduleDialog?.close();
});

scheduleDialog?.addEventListener("click", (event) => {
  if (event.target === scheduleDialog) scheduleDialog.close();
});

scheduleForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!scheduleList) return;

  const data = new FormData(scheduleForm);
  const time = String(data.get("horario") || "");
  const repeat = String(data.get("repeticao") || "");
  if (!time) return;

  const item = document.createElement("li");
  const itemTime = document.createElement("strong");
  const itemRepeat = document.createElement("span");
  const removeButton = document.createElement("button");

  itemTime.textContent = time;
  itemRepeat.textContent = repeat;
  removeButton.type = "button";
  removeButton.textContent = "Remover";
  removeButton.addEventListener("click", () => {
    item.remove();
    updateScheduleSummary();
  });

  item.append(itemTime, itemRepeat, removeButton);
  scheduleList.append(item);
  scheduleForm.reset();
  updateScheduleSummary();
  scheduleForm.querySelector('input[name="horario"]')?.focus();
});

// Proteção e dados das páginas internas
const logoutButtons = document.querySelectorAll("[data-logout]");
const currentPage =
  window.location.pathname.split("/").pop() || "dashboard.html";
const loginUrl = `login.html?returnTo=${encodeURIComponent(currentPage)}`;
let inactivityLogout = false;
let stopProtectedTimer;

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((element) => {
    element.textContent = value;
  });
}

async function loadUserProfile(user) {
  setText("[data-user-name]", user.displayName || "");
  setText("[data-user-email]", user.email || "");

  try {
    const snapshot = await getDoc(doc(db, "users", user.uid));
    if (!snapshot.exists()) return;
    const profile = snapshot.data();
    setText("[data-user-name]", profile.name || user.displayName || "");
    setText("[data-user-email]", profile.email || user.email || "");
    setText(
      "[data-device-code]",
      profile.deviceCode || "Nenhum dispositivo vinculado",
    );
  } catch (error) {
    console.error("Não foi possível carregar o perfil.", error);
  }
}

if (logoutButtons.length) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      if (!inactivityLogout) window.location.replace(loginUrl);
      return;
    }

    stopProtectedTimer?.();
    stopProtectedTimer = startInactivityTimer(async () => {
      inactivityLogout = true;
      await signOut(auth);
      window.location.replace(
        `login.html?returnTo=${encodeURIComponent(currentPage)}&motivo=inatividade`,
      );
    });

    await loadUserProfile(user);
  });
}

logoutButtons.forEach((button) => {
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    if (!auth) return;
    stopProtectedTimer?.();
    button.setAttribute("aria-busy", "true");

    try {
      await signOut(auth);
      window.location.replace("../index.html");
    } catch (error) {
      button.removeAttribute("aria-busy");
      console.error("Não foi possível sair.", error);
    }
  });
});
