import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {
  doc,
  getDoc,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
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
let revision = 0;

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
    const data = snapshot.data();
    const bytes = data.jpeg?.toUint8Array();
    const receivedAt = data.receivedAt?.toMillis();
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
      `Recebida em ${dateFormat.format(receivedAt)}` +
      (snapshot.metadata.fromCache ? " · Último registro em cache." : ".");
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
    const profile = await getDoc(doc(db, "users", user.uid));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    const deviceId = profile.data()?.deviceId;
    if (!deviceId) {
      clearPhoto("Nenhum dispositivo associado à sua conta.");
      return;
    }
    const device = await getDoc(doc(db, "devices", deviceId));
    if (auth.currentUser?.uid !== user.uid) {
      return;
    }
    if (!device.exists() || device.data().ownerUid !== user.uid) {
      throw new Error("Dispositivo não autorizado");
    }

    stopPhoto = onSnapshot(
      doc(db, "devices", deviceId, "photos", "latest"),
      { includeMetadataChanges: true },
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
