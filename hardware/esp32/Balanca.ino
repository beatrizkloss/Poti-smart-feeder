#include <HX711.h>

#define pinDT 18
#define pinSCK 19

HX711 scale;

float medida = 0;
float somaMedidas = 0;
int quantidadeLeituras = 0;
bool pesoDisponivel = false;
unsigned long ultimaLeituraPeso = 0;

void iniciarBalanca() {
  scale.begin(pinDT, pinSCK);
  scale.set_scale(-391893);

  delay(2000);
  scale.tare();

  Serial.println("Balanca zerada");
}

void lerBalanca() {
  if (!scale.is_ready()) {
    return;
  }

  somaMedidas += scale.get_units(1);
  quantidadeLeituras++;

  if (quantidadeLeituras == 5) {
    medida = somaMedidas / 5;
    pesoDisponivel = true;
    ultimaLeituraPeso = millis();

    Serial.println(medida, 3);

    somaMedidas = 0;
    quantidadeLeituras = 0;
  }
}
