import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  ref,
  get,
  onValue,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-database.js";
import { auth, db } from "./firebase.js";

const photo = document.querySelector("[data-photo]");
const placeholder = document.querySelector("[data-photo-placeholder]");
const status = document.querySelector("[data-photo-status]");
const photoTime = document.querySelector("[data-photo-time]");
const dateFormat = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});
let stopPhoto;
let photoUrl;
let revision = 0; // Identifica quando a foto exibida foi substituída ou apagada.

function clearPhoto(message) {
  revision++;
  if (photoUrl) {
    URL.revokeObjectURL(photoUrl);
  }
  photoUrl = undefined;
  photo.removeAttribute("src");
  photo.hidden = true;
  placeholder.hidden = false;
  status.textContent = message;
  photoTime.textContent = "Somente a foto mais recente é mantida.";
}

async function showPhoto(snapshot, userId) {
  if (auth.currentUser?.uid !== userId) {
    return;
  }
  if (!snapshot.exists()) {
    clearPhoto("Nenhuma foto registrada");
    return;
  }

  const current = ++revision;
  let candidateUrl;
  try {
    const data = snapshot.val();
    const bytes = typeof data.jpeg === "string"
      ? Uint8Array.from(atob(data.jpeg), (character) => character.charCodeAt(0))
      : undefined;
    const receivedAt = data.receivedAt;
    if (
      !bytes ||
      bytes.length < 4 ||
      bytes.length > 153600 ||
      bytes[0] !== 0xff ||
      bytes[1] !== 0xd8 ||
      !receivedAt
    ) {
      throw new Error("Foto inválida");
    }

    candidateUrl = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    const candidate = document.createElement("img");
    candidate.src = candidateUrl;
    await candidate.decode();

    // Descarta a imagem se a foto ou a conta mudou durante a decodificação.
    if (current !== revision || auth.currentUser?.uid !== userId) {
      URL.revokeObjectURL(candidateUrl);
      return;
    }
    if (photoUrl) {
      URL.revokeObjectURL(photoUrl);
    }
    photoUrl = candidateUrl;
    photo.src = photoUrl;
    photo.hidden = false;
    placeholder.hidden = true;
    photoTime.textContent =
      `Recebida em ${dateFormat.format(receivedAt)}.`;
  } catch {
    if (candidateUrl) {
      URL.revokeObjectURL(candidateUrl);
    }
    if (current === revision) {
      clearPhoto("Não foi possível exibir a foto enviada pelo dispositivo.");
    }
  }
}

onAuthStateChanged(auth, async (user) => {
  stopPhoto?.();
  clearPhoto(user ? "Carregando registro…" : "Entre na sua conta para ver as fotos.");
  if (!user) {
    return;
  }
  try {
    const profile = await get(ref(db, `users/${user.uid}`));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    const deviceId = profile.val()?.deviceId;
    if (!deviceId) {
      clearPhoto("Nenhum dispositivo associado à sua conta.");
      return;
    }
    const device = await get(ref(db, `devices/${deviceId}/info`));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    if (!device.exists() || device.val().ownerUid !== user.uid) {
      throw new Error("Dispositivo não autorizado");
    }

    stopPhoto = onValue(
      ref(db, `devices/${deviceId}/photos/latest`),
      (snapshot) => showPhoto(snapshot, user.uid),
      () => clearPhoto("Não foi possível carregar a foto. Recarregue para tentar novamente."),
    );
  } catch {
    clearPhoto("Não foi possível consultar seu Poti. Recarregue para tentar novamente.");
  }
});

window.addEventListener("pagehide", (event) => {
  if (event.persisted) {
    return;
  }
  stopPhoto?.();
  clearPhoto("Registro encerrado.");
});
