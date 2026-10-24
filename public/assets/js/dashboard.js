import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  ref,
  get,
  limitToLast,
  onValue,
  orderByChild,
  query,
  runTransaction,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-database.js";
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
const everyDay = form.querySelector("[data-every-day]");
const dayInputs = [...form.querySelectorAll('[name="dias"]')];
const weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const levels = {
  full: "Cheio",
  medium: "Médio",
  low: "Baixo",
  empty: "Vazio",
  inconsistent: "Leitura inconsistente",
};
const repetitions = {
  daily: "Todos os dias",
  // Permite ler horários salvos nos formatos anteriores.
  weekdays: "Dias úteis",
  weekends: "Fim de semana",
};
const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
const timeFormat = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
const weightFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});
const readingMaxAge = 60 * 1000; // Bloqueia novos pedidos se a leitura ficar antiga.
const commandMaxAge = 30 * 1000; // Permite tentar de novo se a placa não assumir o pedido.
let deviceId;
let controllerReady = false;
let lastReading;
let lastCommand;
let commandLoaded = false;
let connected = false;
let scheduleLoaded = false;
let sending = false;
let stopListeners = [];
let refreshTimer;
let pageError = "";
let scheduleRef;
let schedules = [];
let savingSchedule = false;
let scheduleActive = false;

function commandAvailable(command) {
  if (!command || command.status === "completed" || command.status === "failed") {
    return true;
  }

  // Um pedido em processamento precisa ser encerrado pela placa.
  return (
    command.status === "pending" && Date.now() - command.requestedAt >= commandMaxAge
  );
}

function getAvailabilityMessage() {
  if (pageError) {
    return pageError;
  }
  if (!deviceId) {
    return "Nenhum comedouro vinculado à sua conta.";
  }
  if (!controllerReady) {
    return "Seu comedouro ainda não está configurado.";
  }
  if (!navigator.onLine || !connected) {
    return "Reconectando… Confira sua conexão.";
  }
  if (sending) {
    return "Enviando…";
  }
  return "";
}

function getCommandMessage() {
  switch (lastCommand?.status) {
    case "processing":
      return "Servindo ração…";
    case "pending":
      if (commandAvailable(lastCommand)) {
        return "Sem resposta do comedouro. Confira o pote antes de tentar de novo.";
      }
      return "Aguardando o comedouro…";
    case "failed":
      return "Não foi possível concluir. Confira o pote antes de tentar de novo.";
    default:
      return "";
  }
}

function updateFeedingState() {
  const updatedAt = lastReading?.updatedAt;
  const age = Date.now() - updatedAt;
  const fresh =
    age >= 0 &&
    age < readingMaxAge &&
    Object.hasOwn(levels, lastReading?.reservoirLevel);
  let message = getAvailabilityMessage();
  serveButton.disabled =
    Boolean(message) || !fresh || !commandLoaded || !commandAvailable(lastCommand);

  readingTime.textContent = "";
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
    commandFeedback.textContent = "Aguardando conexão com o comedouro…";
    return;
  }
  if (!commandLoaded) {
    commandFeedback.textContent = "Carregando…";
    return;
  }
  commandFeedback.textContent =
    lastCommand?.status === "completed"
      ? "Alimentação concluída."
      : "Pronto para servir.";
}

// Histórico de liberações confirmadas
function showHistory(snapshot) {
  historyBody.replaceChildren();
  snapshot.forEach((item) => {
    const record = item.val();
    const servedAt = record.servedAt;
    if (!servedAt) {
      return;
    }
    const row = document.createElement("tr");
    const type = record.type === "scheduled" ? "Agendada" : "Manual";
    [dateFormat.format(servedAt), timeFormat.format(servedAt), type].forEach((value) => {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    });
    historyBody.prepend(row); // Coloca as liberações mais recentes no início da tabela.
  });
  const hasRows = historyBody.children.length > 0;
  historyTable.hidden = !hasRows;
  historyEmpty.hidden = hasRows;
  historyMessage.textContent = "Ainda não há registros";
}

// Dispositivo vinculado e acompanhamento dos dados do Firebase
onAuthStateChanged(auth, async (user) => {
  // Encerra as escutas anteriores e limpa os dados ao trocar a sessão.
  stopListeners.forEach((stop) => stop());
  stopListeners = [];
  window.clearInterval(refreshTimer);
  deviceId = undefined;
  controllerReady = false;
  lastReading = undefined;
  lastCommand = undefined;
  commandLoaded = false;
  connected = false;
  scheduleLoaded = false;
  pageError = "";
  weight.textContent = "—";
  reservoir.textContent = "—";
  historyBody.replaceChildren();
  historyTable.hidden = true;
  historyEmpty.hidden = false;
  historyMessage.textContent = "Ainda não há registros";
  scheduleRef = undefined;
  schedules = [];
  scheduleActive = false;
  renderSchedules();
  updateFeedingState();
  if (!user) {
    return;
  }

  stopListeners.push(onValue(ref(db, ".info/connected"), (snapshot) => {
    connected = snapshot.val() === true;
    renderSchedules();
    updateFeedingState();
  }));

  try {
    const profile = await get(ref(db, `users/${user.uid}`));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    const linkedDeviceId = profile.val()?.deviceId;
    if (!linkedDeviceId) {
      return;
    }
    const device = await get(ref(db, `devices/${linkedDeviceId}/info`));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    if (!device.exists() || device.val().ownerUid !== user.uid) {
      throw new Error("Dispositivo não autorizado");
    }
    deviceId = linkedDeviceId;
    controllerReady =
      Boolean(device.val().controllerUid) && device.val().controllerUid !== user.uid;

    scheduleRef = ref(db, `devices/${deviceId}/settings/schedule`);
    const stopSchedule = onValue(
      scheduleRef,
      (snapshot) => {
        const schedule = snapshot.val();
        schedules = schedule?.entries || [];
        scheduleActive = schedule?.active === true;
        scheduleLoaded = true;
        if (!connected) {
          scheduleFeedback.textContent = "Aguardando confirmação do Firebase…";
        } else if (snapshot.exists()) {
          scheduleFeedback.textContent =
            scheduleActive
              ? "Horários salvos. O comedouro recebe alterações em até 30 segundos."
              : "Programação antiga inativa. Adicione um horário para ativá-la.";
        } else {
          scheduleFeedback.textContent = "Nenhum horário salvo.";
        }
        renderSchedules();
      },
      () => {
        scheduleLoaded = false;
        scheduleFeedback.textContent =
          "Não foi possível carregar os horários. Recarregue para tentar novamente.";
        renderSchedules();
      },
    );
    stopListeners.push(stopSchedule);

    const readingRef = ref(db, `devices/${deviceId}/readings/current`);
    const commandRef = ref(db, `devices/${deviceId}/commands/serve`);
    const feedings = query(
      ref(db, `devices/${deviceId}/feedings`),
      orderByChild("servedAt"),
      limitToLast(4),
    );
    const onControlError = () => {
      pageError = "Não foi possível conectar ao comedouro. Atualize a página.";
      updateFeedingState();
    };

    const stopReading = onValue(
      readingRef,
      (snapshot) => {
        lastReading = snapshot.val();
        const weightGr = lastReading?.weightGr;
        weight.textContent =
          Number.isFinite(weightGr) && weightGr >= 0 ? `${weightFormat.format(weightGr)} g` : "—";
        reservoir.textContent = levels[lastReading?.reservoirLevel] || "—";
        updateFeedingState();
      },
      onControlError,
    );
    stopListeners.push(stopReading);

    const stopCommand = onValue(
      commandRef,
      (snapshot) => {
        lastCommand = snapshot.val();
        commandLoaded = true;
        updateFeedingState();
      },
      onControlError,
    );
    stopListeners.push(stopCommand);

    const stopHistory = onValue(feedings, showHistory, () => {
      historyTable.hidden = true;
      historyEmpty.hidden = false;
      historyMessage.textContent = "Não foi possível carregar o histórico.";
    });
    stopListeners.push(stopHistory);
    refreshTimer = window.setInterval(updateFeedingState, 1000);
    updateFeedingState();
  } catch {
    pageError = "Não foi possível carregar seu Poti. Atualize a página.";
    updateFeedingState();
  }
});

// O clique envia o pedido; a placa confirma a execução e grava o histórico.
serveButton.addEventListener("click", async () => {
  updateFeedingState();
  if (serveButton.disabled || !auth.currentUser) {
    return;
  }
  sending = true;
  updateFeedingState();
  const userId = auth.currentUser.uid;
  const commandRef = ref(db, `devices/${deviceId}/commands/serve`);
  const requestId = crypto.randomUUID();

  try {
    const result = await runTransaction(commandRef, (previous) => {
      if (!commandAvailable(previous)) {
        return;
      }
      return {
        requestId,
        requestedBy: userId,
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        status: "pending",
      };
    }, { applyLocally: false });
    if (!result.committed) {
      throw new Error("Pedido em andamento");
    }
    if (lastCommand?.requestId !== requestId) {
      commandLoaded = false;
    }
  } catch {
    pageError = "O pedido não foi confirmado. Atualize a página e confira o pote.";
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
  const canEdit = connected && scheduleLoaded && !savingSchedule;
  emptyMessage.hidden = total > 0;
  scheduleSubmit.disabled = !canEdit || total >= 6;
  summary.textContent = total
    ? `${total} ${total === 1 ? "horário salvo" : "horários salvos"} · ${scheduleActive ? "Ativos" : "Inativos"}`
    : "Defina os horários das refeições";
  [...schedules]
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach((entry) => {
      const item = document.createElement("li");
      const itemTime = document.createElement("strong");
      const itemRepeat = document.createElement("span");
      const removeButton = document.createElement("button");
      const repeatLabel = entry.repeat === "weekly"
        ? entry.days.map((day) => weekDays[day]).join(", ")
        : repetitions[entry.repeat];
      itemTime.textContent = entry.time;
      itemRepeat.textContent = repeatLabel;
      removeButton.type = "button";
      removeButton.textContent = "Remover";
      removeButton.disabled = !canEdit;
      removeButton.setAttribute(
        "aria-label",
        `Remover horário ${entry.time}, ${repeatLabel}`,
      );
      removeButton.addEventListener("click", () => saveSchedule(entry, true));
      item.append(itemTime, itemRepeat, removeButton);
      list.append(item);
    });
  if (!scheduleRef) {
    scheduleFeedback.textContent = "É necessário um dispositivo associado à conta.";
  }
}

form.addEventListener("change", () => {
  dayInputs.forEach((day) => { day.disabled = everyDay.checked; });
});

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
  if (!scheduleRef || !connected || !scheduleLoaded || savingSchedule || !auth.currentUser) {
    return;
  }
  savingSchedule = true;
  const uid = auth.currentUser.uid;
  const schedulePath = scheduleRef;
  scheduleFeedback.textContent = "Salvando…";
  renderSchedules();
  try {
    // Reconfere duplicatas e limite com a agenda atual do banco.
    const result = await runTransaction(schedulePath, (saved) => {
      let entries = saved?.entries || [];
      const sameEntry = (item) => item.time === entry.time && item.repeat === entry.repeat
        && JSON.stringify(item.days || []) === JSON.stringify(entry.days || []);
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
      return {
        entries,
        timezone: "America/Sao_Paulo",
        active: entries.length > 0 && (!removing || saved?.active === true),
        updatedAt: serverTimestamp(),
      };
    }, { applyLocally: false });
    if (!result.committed) {
      throw new Error("Agenda não confirmada");
    }
    if (auth.currentUser?.uid !== uid) {
      return;
    }
    scheduleFeedback.textContent =
      "Configuração salva. Aguarde até 30 segundos para o comedouro receber a alteração.";
    if (!removing) {
      form.reset();
      dayInputs.forEach((day) => { day.disabled = true; });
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
  const days = data.getAll("dias").map(Number);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !["daily", "weekly"].includes(repeat) || (repeat === "weekly" && days.length === 0)) {
    scheduleFeedback.textContent = "Informe o horário e marque pelo menos um dia.";
    return;
  }
  if (repeat === "weekly" && days.length === 7) {
    scheduleFeedback.textContent = "Para repetir a semana inteira, selecione Todos os dias.";
    return;
  }
  const entry = repeat === "daily"
    ? { time, repeat: "daily" }
    : { time, repeat: "weekly", days };
  saveSchedule(entry);
});
