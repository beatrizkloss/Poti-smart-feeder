#include <time.h>

void iniciarRelogio() {
  configTime(-3 * 3600, 0, "pool.ntp.org", "time.nist.gov");
}

void mostrarHorario() {
  struct tm horario;

  if (!getLocalTime(&horario, 10)) {
    Serial.println("Aguardando horario...");
    return;
  }

  Serial.print("Horario: ");
  Serial.println(&horario, "%d/%m/%Y %H:%M:%S");
}