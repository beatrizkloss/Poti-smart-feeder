int sensorSuperior = 25;
int sensorIntermediario = 26;
int sensorInferior = 27;

String nivelReservatorio = "";

void iniciarReservatorio() {
  pinMode(sensorSuperior, INPUT_PULLUP);
  pinMode(sensorIntermediario, INPUT_PULLUP);
  pinMode(sensorInferior, INPUT_PULLUP);
}

void lerReservatorio() {
  int superior = digitalRead(sensorSuperior);
  int intermediario = digitalRead(sensorIntermediario);
  int inferior = digitalRead(sensorInferior);

  if (superior == 0 && intermediario == 0 && inferior == 0) {
    nivelReservatorio = "full";
  }
  else if (superior == 1 && intermediario == 0 && inferior == 0) {
    nivelReservatorio = "medium";
  }
  else if (superior == 1 && intermediario == 1 && inferior == 0) {
    nivelReservatorio = "low";
  }
  else if (superior == 1 && intermediario == 1 && inferior == 1) {
    nivelReservatorio = "empty";
  }
  else {
    nivelReservatorio = "inconsistent";
  }

  Serial.print("Superior: ");
  Serial.print(superior);

  Serial.print(" | Intermediario: ");
  Serial.print(intermediario);

  Serial.print(" | Inferior: ");
  Serial.print(inferior);

  Serial.print(" | Nivel: ");
  Serial.println(nivelReservatorio);
}