import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  ref,
  get,
  onValue,
  runTransaction,
  serverTimestamp,
  update,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-database.js";
import { auth, db } from "./firebase.js";

const nameLabel = document.querySelector("[data-user-name]");
const emailLabel = document.querySelector("[data-user-email]");
const status = document.querySelector("[data-profile-status]");

const deviceName = document.querySelector("[data-device-name]");
const deviceStatus = document.querySelector("[data-device-status]");

const editButton = document.querySelector("[data-edit-profile]");
const profileDialog = document.querySelector("[data-profile-dialog]");
const profileForm = document.querySelector("[data-profile-form]");
const profileFeedback = document.querySelector("[data-profile-form-status]");

const addButton = document.querySelector("[data-add-pet]");
const petList = document.querySelector("[data-pet-list]");
const petsEmpty = document.querySelector("[data-pets-empty]");
const petDialog = document.querySelector("[data-pet-dialog]");
const petForm = document.querySelector("[data-pet-form]");
const petFeedback = document.querySelector("[data-pet-form-status]");

let profileRef;
let stopProfile;
let linkedDeviceId;
let saving = false;
let pets = [];

function renderPets() {
  petList.replaceChildren();
  petsEmpty.hidden = pets.length > 0;
  addButton.disabled = !profileRef || saving || pets.length >= 2;
  pets.forEach((name) => {
    const item = document.createElement("li");
    const label = document.createElement("strong");
    const remove = document.createElement("button");
    label.textContent = name;
    remove.type = "button";
    remove.textContent = "Remover";
    remove.setAttribute("aria-label", `Remover ${name}`);
    remove.disabled = !profileRef || saving;
    remove.addEventListener("click", () => {
      if (window.confirm(`Remover ${name} dos seus pets?`)) {
        savePets(name, true);
      }
    });
    item.append(label, remove);
    petList.append(item);
  });
}

onAuthStateChanged(auth, (user) => {
  stopProfile?.();
  profileRef = undefined;
  pets = [];
  linkedDeviceId = undefined;
  editButton.disabled = true;
  profileDialog.close();
  petDialog.close();
  nameLabel.textContent = user?.displayName || "Minha conta";
  emailLabel.textContent = user?.email || "";
  deviceName.textContent = "Nenhum dispositivo vinculado";
  deviceStatus.textContent = "Não vinculado";
  renderPets();
  if (!user) {
    return;
  }

  const profilePath = ref(db, `users/${user.uid}`);
  stopProfile = onValue(
    profilePath,
    async (snapshot) => {
      if (auth.currentUser?.uid !== user.uid) {
        return;
      }
      if (!snapshot.exists()) {
        profileRef = undefined;
        linkedDeviceId = undefined;
        editButton.disabled = true;
        pets = [];
        deviceName.textContent = "Nenhum dispositivo vinculado";
        deviceStatus.textContent = "Não vinculado";
        renderPets();
        status.textContent = "Não foi possível encontrar seu perfil.";
        return;
      }
      const profile = snapshot.val();
      profileRef = profilePath;
      nameLabel.textContent = profile.name;
      pets = profile.pets || [];
      editButton.disabled = saving;
      renderPets();
      // O vínculo continua sendo configurado pelo administrador do protótipo.
      if (!profile.deviceId) {
        linkedDeviceId = undefined;
        deviceName.textContent = "Nenhum dispositivo vinculado";
        deviceStatus.textContent = "Não vinculado";
        return;
      }
      if (profile.deviceId === linkedDeviceId) {
        return;
      }
      linkedDeviceId = profile.deviceId;

      try {
        const device = await get(ref(db, `devices/${profile.deviceId}/info`));
        if (auth.currentUser?.uid !== user.uid || linkedDeviceId !== profile.deviceId) {
          return;
        }
        if (!device.exists() || device.val().ownerUid !== user.uid) {
          deviceStatus.textContent = "Configuração pendente";
          return;
        }
        deviceName.textContent = device.val().name || profile.deviceId;
        deviceStatus.textContent = "Associado à sua conta";
      } catch {
        if (auth.currentUser?.uid === user.uid && linkedDeviceId === profile.deviceId) {
          deviceStatus.textContent = "Não foi possível consultar o vínculo";
        }
      }
    },
    () => {
      profileRef = undefined;
      editButton.disabled = true;
      renderPets();
      status.textContent = "Não foi possível carregar o perfil. Recarregue para tentar novamente.";
    },
  );
});

editButton.addEventListener("click", () => {
  if (saving) {
    return;
  }
  profileForm.elements.nome.value = nameLabel.textContent;
  profileFeedback.textContent = "";
  profileDialog.showModal();
  profileForm.elements.nome.focus();
});

addButton.addEventListener("click", () => {
  petForm.reset();
  petFeedback.textContent = "";
  petDialog.showModal();
  petForm.elements.nome.focus();
});

document
  .querySelector("[data-close-profile]")
  .addEventListener("click", () => profileDialog.close());
document.querySelector("[data-close-pet]").addEventListener("click", () => petDialog.close());

profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!profileRef || saving) {
    return;
  }
  const name = profileForm.elements.nome.value.trim();
  if (name.length < 2 || name.length > 80) {
    profileFeedback.textContent = "Informe um nome entre 2 e 80 caracteres.";
    return;
  }
  const uid = auth.currentUser.uid;
  saving = true;
  profileForm.querySelector('[type="submit"]').disabled = true;
  try {
    await update(profileRef, { name, updatedAt: serverTimestamp() });
    if (auth.currentUser?.uid !== uid) {
      return;
    }
    profileDialog.close();
    status.textContent = "Nome atualizado.";
  } catch {
    profileFeedback.textContent =
      "Não foi possível salvar. Verifique sua conexão e tente novamente.";
  } finally {
    saving = false;
    editButton.disabled = !profileRef;
    profileForm.querySelector('[type="submit"]').disabled = false;
  }
});

async function savePets(name, removing = false) {
  if (!profileRef || saving) {
    return;
  }
  saving = true;
  const uid = auth.currentUser.uid;
  const profilePath = profileRef;
  renderPets();
  petForm.querySelector('[type="submit"]').disabled = true;
  try {
    // Reconfere os nomes e o limite de dois pets com o perfil atual do banco.
    const result = await runTransaction(profilePath, (profile) => {
      if (!profile) return;
      let savedPets = profile.pets || [];
      if (removing) {
        savedPets = savedPets.filter((pet) => pet !== name);
      } else {
        if (savedPets.length >= 2 || savedPets.includes(name)) {
          throw new Error("Limite ou nome repetido");
        }
        savedPets = [...savedPets, name];
      }
      return { ...profile, pets: savedPets, updatedAt: serverTimestamp() };
    }, { applyLocally: false });
    if (!result.committed) throw new Error("Perfil indisponível");
    if (auth.currentUser?.uid !== uid) {
      return;
    }
    petDialog.close();
    status.textContent = removing ? "Pet removido." : "Pet adicionado.";
  } catch {
    const message =
      "Não foi possível salvar. Confira sua conexão, nomes repetidos e o limite de 2 pets.";
    if (removing) {
      status.textContent = message;
    } else {
      petFeedback.textContent = message;
    }
  } finally {
    saving = false;
    editButton.disabled = !profileRef;
    petForm.querySelector('[type="submit"]').disabled = false;
    renderPets();
  }
}

petForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = petForm.elements.nome.value.trim();
  if (!name || name.length > 40) {
    petFeedback.textContent = "Informe um nome de até 40 caracteres.";
    return;
  }
  savePets(name);
});
