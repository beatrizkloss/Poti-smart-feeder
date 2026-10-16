import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { auth, db } from "./firebase.js";

const serveButton = document.querySelector("[data-serve-button]");
const commandFeedback = document.querySelector("[data-command-feedback]");

const readingTime = document.querySelector("[data-reading-time]");
const weight = document.querySelector("[data-feed-weight]");
const reservoir = document.querySelector("[data-reservoir-level]");

const historyBody = document.querySelector("[data-history-body]");
const historyTable = document.querySelector("[data-history-table]");
const historyEmpty = document.querySelector("[data-history-empty]");
const historyMessage = document.querySelector("[data-history-message]");

const dialog = document.querySelector("[data-schedule-dialog]");
const form = document.querySelector("[data-schedule-form]");
const list = document.querySelector("[data-schedule-list]");
const emptyMessage = document.querySelector("[data-schedule-empty]");
const summary = document.querySelector("[data-schedule-summary]");
const scheduleFeedback = document.querySelector("[data-schedule-feedback]");
const scheduleSubmit = form.querySelector('[type="submit"]');

const levels = { full: "Cheio", medium: "Médio", empty: "Vazio" };
const repetitions = {
  daily: "Todos os dias",
  weekdays: "Dias úteis",
  weekends: "Fim de semana",
};
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
const timeFormat = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
const weightFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
});
const readingMaxAge = 60 * 1000;
const commandMaxAge = 30 * 1000;
let deviceId;
let controllerReady = false;
let lastReading;
let readingFromServer = false;
let lastCommand;
let commandFromServer = false;
let sending = false;
let stopListeners = [];
let refreshTimer;
let pageError = "";
let scheduleRef;
let schedules = [];
let scheduleReady = false;
let savingSchedule = false;

function commandAvailable(command) {
  if (!command || command.status === "completed" || command.status === "failed") {
    return true;
  }

  return (
    command.status === "pending" && Date.now() - command.requestedAt?.toMillis() >= commandMaxAge
  );
}

function getAvailabilityMessage() {
  if (pageError) {
    return pageError;
  }
  if (!deviceId) {
    return "Nenhum dispositivo associado à sua conta.";
  }
  if (!controllerReady) {
    return "O acionamento será liberado após configurar a placa.";
  }
  if (!navigator.onLine) {
    return "Sem internet. Nenhum novo pedido pode ser enviado.";
  }
  if (sending) {
    return "Enviando pedido…";
  }
  return "";
}

function getCommandMessage() {
  switch (lastCommand?.status) {
    case "processing":
      return "O dispositivo está executando o pedido.";
    case "pending":
      if (commandAvailable(lastCommand)) {
        return "Pedido expirado sem confirmação. Confira o pote antes de repetir.";
      }
      return "Pedido enviado. Aguardando o dispositivo.";
    case "failed":
      return "O dispositivo informou uma falha. Confira o pote antes de repetir.";
    default:
      return "";
  }
}

function updateFeedingState() {
  const updatedAt = lastReading?.updatedAt?.toMillis();
  const age = Date.now() - updatedAt;
  const fresh =
    readingFromServer &&
    age >= 0 &&
    age < readingMaxAge &&
    Number.isFinite(lastReading?.weightGr) &&
    lastReading.weightGr >= 0 &&
    Object.hasOwn(levels, lastReading?.reservoirLevel);
  let message = getAvailabilityMessage();
  serveButton.disabled =
    Boolean(message) || !fresh || !commandFromServer || !commandAvailable(lastCommand);

  readingTime.textContent = "Sem leitura do dispositivo.";
  if (updatedAt) {
    readingTime.textContent =
      `Leitura: ${dateFormat.format(updatedAt)} às ${timeFormat.format(updatedAt)}` +
      (fresh ? "." : " (desatualizada).");
  }

  message = message || getCommandMessage();
  commandFeedback.textContent = message;
  if (message) {
    return;
  }
  if (!fresh) {
    commandFeedback.textContent = "Aguardando uma leitura recente para permitir o acionamento.";
    return;
  }
  if (!commandFromServer) {
    commandFeedback.textContent = "Confirmando os dados com o Firebase…";
    return;
  }
  commandFeedback.textContent =
    lastCommand?.status === "completed"
      ? "O dispositivo confirmou a liberação."
      : "Pronto para enviar um pedido de alimentação.";
}

// Histórico de liberações confirmadas
function showHistory(snapshot) {
  historyBody.replaceChildren();
  snapshot.forEach((record) => {
    const servedAt = record.data().servedAt?.toMillis();
    if (!servedAt) {
      return;
    }
    const row = document.createElement("tr");
    [dateFormat.format(servedAt), timeFormat.format(servedAt), "Manual"].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    historyBody.append(row);
  });
  const hasRows = historyBody.children.length > 0;
  historyTable.hidden = !hasRows;
  historyEmpty.hidden = hasRows;
  historyMessage.textContent = "Ainda não há registros";
}

// Dispositivo vinculado e acompanhamento dos dados do Firebase
onAuthStateChanged(auth, async (user) => {
  stopListeners.forEach((stop) => stop());
  stopListeners = [];
  window.clearInterval(refreshTimer);
  deviceId = undefined;
  controllerReady = false;
  lastReading = undefined;
  lastCommand = undefined;
  readingFromServer = false;
  commandFromServer = false;
  pageError = "";
  weight.textContent = "—";
  reservoir.textContent = "—";
  historyBody.replaceChildren();
  historyTable.hidden = true;
  historyEmpty.hidden = false;
  historyMessage.textContent = "Ainda não há registros";
  scheduleRef = undefined;
  schedules = [];
  scheduleReady = false;
  renderSchedules();
  updateFeedingState();
  if (!user) {
    return;
  }

  try {
    const profile = await getDoc(doc(db, "users", user.uid));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    const linkedDeviceId = profile.data()?.deviceId;
    if (!linkedDeviceId) {
      return;
    }
    const device = await getDoc(doc(db, "devices", linkedDeviceId));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    if (!device.exists() || device.data().ownerUid !== user.uid) {
      throw new Error("Dispositivo não autorizado");
    }
    deviceId = linkedDeviceId;
    controllerReady =
      Boolean(device.data().controllerUid) && device.data().controllerUid !== user.uid;

    scheduleRef = doc(db, "devices", deviceId, "settings", "schedule");
    const stopSchedule = onSnapshot(
      scheduleRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        schedules = snapshot.data()?.entries || [];
        scheduleReady = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
        if (!scheduleReady) {
          scheduleFeedback.textContent = "Aguardando confirmação do Firebase…";
        } else if (snapshot.exists()) {
          scheduleFeedback.textContent =
            "Configuração salva no Firebase; execução automática ainda indisponível.";
        } else {
          scheduleFeedback.textContent = "Nenhum horário salvo.";
        }
        renderSchedules();
      },
      () => {
        scheduleReady = false;
        scheduleFeedback.textContent =
          "Não foi possível carregar os horários. Recarregue para tentar novamente.";
        renderSchedules();
      },
    );
    stopListeners.push(stopSchedule);

    const readingRef = doc(db, "devices", deviceId, "readings", "current");
    const commandRef = doc(db, "devices", deviceId, "commands", "serve");
    const feedings = query(
      collection(db, "devices", deviceId, "feedings"),
      orderBy("servedAt", "desc"),
      limit(20),
    );
    const onControlError = () => {
      pageError = "Não foi possível consultar o dispositivo. Recarregue para tentar novamente.";
      updateFeedingState();
    };

    const stopReading = onSnapshot(
      readingRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        lastReading = snapshot.data();
        readingFromServer = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
        const weightGr = lastReading?.weightGr;
        weight.textContent =
          Number.isFinite(weightGr) && weightGr >= 0 ? `${weightFormat.format(weightGr)} g` : "—";
        reservoir.textContent = levels[lastReading?.reservoirLevel] || "—";
        updateFeedingState();
      },
      onControlError,
    );
    stopListeners.push(stopReading);

    const stopCommand = onSnapshot(
      commandRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        lastCommand = snapshot.data();
        commandFromServer = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
        updateFeedingState();
      },
      onControlError,
    );
    stopListeners.push(stopCommand);

    const stopHistory = onSnapshot(feedings, showHistory, () => {
      historyTable.hidden = true;
      historyEmpty.hidden = false;
      historyMessage.textContent = "Não foi possível carregar o histórico.";
    });
    stopListeners.push(stopHistory);
    refreshTimer = window.setInterval(updateFeedingState, 1000);
    updateFeedingState();
  } catch {
    pageError = "Não foi possível carregar seu Poti. Recarregue para tentar novamente.";
    updateFeedingState();
  }
});

// Envio do pedido manual, sem confirmar a execução pela placa
serveButton.addEventListener("click", async () => {
  updateFeedingState();
  if (serveButton.disabled || !auth.currentUser) {
    return;
  }
  sending = true;
  updateFeedingState();
  const userId = auth.currentUser.uid;
  const commandRef = doc(db, "devices", deviceId, "commands", "serve");
  const requestId = crypto.randomUUID();

  try {
    await runTransaction(db, async (transaction) => {
      const previous = await transaction.get(commandRef);
      if (!commandAvailable(previous.data())) {
        throw new Error("Pedido em andamento");
      }
      transaction.set(commandRef, {
        requestId,
        requestedBy: userId,
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        status: "pending",
      });
    });
    if (lastCommand?.requestId !== requestId) {
      commandFromServer = false;
    }
  } catch {
    pageError = "O envio não foi confirmado. Recarregue para conferir o estado do pedido.";
  } finally {
    sending = false;
    updateFeedingState();
  }
});

window.addEventListener("online", updateFeedingState);
window.addEventListener("offline", updateFeedingState);

// Horários salvos no Firebase.
function renderSchedules() {
  list.replaceChildren();
  const total = schedules.length;
  emptyMessage.hidden = total > 0;
  scheduleSubmit.disabled = !scheduleReady || savingSchedule || total >= 6;
  summary.textContent = total
    ? `${total} ${total === 1 ? "horário salvo" : "horários salvos"} · Ainda não ativos`
    : "Defina os horários das refeições";
  [...schedules]
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((entry) => {
      const item = document.createElement("li");
      const itemTime = document.createElement("strong");
      const itemRepeat = document.createElement("span");
      const removeButton = document.createElement("button");
      itemTime.textContent = entry.time;
      itemRepeat.textContent = repetitions[entry.repeat];
      removeButton.type = "button";
      removeButton.textContent = "Remover";
      removeButton.disabled = !scheduleReady || savingSchedule;
      removeButton.setAttribute(
        "aria-label",
        `Remover horário ${entry.time}, ${repetitions[entry.repeat]}`,
      );
      removeButton.addEventListener("click", () => saveSchedule(entry, true));
      item.append(itemTime, itemRepeat, removeButton);
      list.append(item);
    });
  if (!scheduleRef) {
    scheduleFeedback.textContent = "É necessário um dispositivo associado à conta.";
  }
}

document.querySelector("[data-open-schedule]").addEventListener("click", () => {
  dialog.showModal();
  form.elements.horario.focus();
});

document.querySelector("[data-close-schedule]").addEventListener("click", () => {
  dialog.close();
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) {
    dialog.close();
  }
});

async function saveSchedule(entry, removing = false) {
  if (!scheduleRef || !scheduleReady || savingSchedule || !auth.currentUser) {
    return;
  }
  savingSchedule = true;
  const uid = auth.currentUser.uid;
  const ref = scheduleRef;
  scheduleFeedback.textContent = "Salvando…";
  renderSchedules();
  try {
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      let entries = snapshot.data()?.entries || [];
      const sameEntry = (item) => item.time === entry.time && item.repeat === entry.repeat;
      if (!removing && entries.some(sameEntry)) {
        throw new Error("Horário repetido");
      }
      if (removing) {
        entries = entries.filter((item) => !sameEntry(item));
      } else {
        entries = [...entries, entry];
      }
      if (entries.length > 6) {
        throw new Error("Limite de horários");
      }
      transaction.set(ref, {
        entries,
        timezone: "America/Sao_Paulo",
        active: false,
        updatedAt: serverTimestamp(),
      });
    });
    if (auth.currentUser?.uid !== uid) {
      return;
    }
    scheduleFeedback.textContent =
      "Horários salvos. A execução automática ainda não está disponível.";
    if (!removing) {
      form.reset();
    }
  } catch {
    scheduleFeedback.textContent =
      "Não foi possível salvar. Confira a conexão, horários repetidos e o limite de 6.";
  } finally {
    savingSchedule = false;
    renderSchedules();
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const time = String(data.get("horario") || "");
  const repeat = String(data.get("repeticao") || "");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !Object.hasOwn(repetitions, repeat)) {
    scheduleFeedback.textContent = "Informe um horário e uma repetição válidos.";
    return;
  }
  saveSchedule({ time, repeat });
});
