#include <WiFi.h>

const char* nomeRede = "SEU_WIFI";
const char* senhaRede = "SUA_SENHA";

void iniciarWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(nomeRede, senhaRede);
}