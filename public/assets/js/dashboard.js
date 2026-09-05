const dialog = document.querySelector("[data-schedule-dialog]");
const form = document.querySelector("[data-schedule-form]");
const list = document.querySelector("[data-schedule-list]");
const emptyMessage = document.querySelector("[data-schedule-empty]");
const summary = document.querySelector("[data-schedule-summary]");

function updateSummary() {
  const total = list.children.length;
  emptyMessage.hidden = total > 0;
  summary.textContent = total
    ? `${total} ${total === 1 ? "horário configurado" : "horários configurados"}`
    : "Defina os horários das refeições";
}

document.querySelector("[data-open-schedule]").addEventListener("click", () => {
  dialog.showModal();
  form.elements.horario.focus();
});

document.querySelector("[data-close-schedule]").addEventListener("click", () => {
  dialog.close();
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();

  const data = new FormData(form);
  const time = data.get("horario");
  const repeat = data.get("repeticao");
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
    updateSummary();
  });

  item.append(itemTime, itemRepeat, removeButton);
  list.append(item);
  form.reset();
  updateSummary();
  form.elements.horario.focus();
});
