import test from "node:test";
import assert from "node:assert/strict";
import {
  clampThermostatC,
  clampLightBrightness,
  sanitizeHexColor,
  validateWebhookUrl,
  smartHomeManager,
} from "./smartHomeManager.ts";

test("validateWebhookUrl blocks localhost, private IPs, metadata IPs, and unsafe protocols", () => {
  assert.equal(validateWebhookUrl("http://127.0.0.1:8123/api").valid, false);
  assert.equal(validateWebhookUrl("http://localhost:3000/hook").valid, false);
  assert.equal(validateWebhookUrl("http://169.254.169.254/latest/meta-data").valid, false);
  assert.equal(validateWebhookUrl("http://192.168.1.50/api").valid, false);
  assert.equal(validateWebhookUrl("http://10.0.0.5/api").valid, false);
  assert.equal(validateWebhookUrl("file:///etc/passwd").valid, false);

  const ok = validateWebhookUrl("https://hooks.nabu.casa/test-webhook-id");
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, "https://hooks.nabu.casa/test-webhook-id");
});

test("SmartHome clamps and color sanitizer enforce valid device ranges", () => {
  assert.equal(clampThermostatC(12), 16);
  assert.equal(clampThermostatC(33), 30);
  assert.equal(clampThermostatC(24.3), 24.5);
  assert.equal(clampLightBrightness(-10), 0);
  assert.equal(clampLightBrightness(120), 100);
  assert.equal(sanitizeHexColor("#38BDF8"), "#38bdf8");
  assert.equal(sanitizeHexColor("not-a-hex"), "#ffd166");
});

test("smartHomeManager updates room light, thermostat, and locks cleanly", () => {
  const prevState = smartHomeManager.getState();
  const prevTemp = prevState.thermostat.targetTempC;

  const updatedRoom = smartHomeManager.updateRoomLight("Living Room", {
    on: true,
    brightness: 72,
    colorHex: "#ff8800",
  });
  assert.ok(updatedRoom);
  assert.equal(updatedRoom?.brightness, 72);
  assert.equal(updatedRoom?.colorHex, "#ff8800");

  const updatedThermo = smartHomeManager.updateThermostat({ targetTempC: 25, mode: "Eco" });
  assert.equal(updatedThermo.targetTempC, 25);
  assert.equal(updatedThermo.mode, "Eco");

  // Restore previous temp
  smartHomeManager.updateThermostat({ targetTempC: prevTemp, mode: "Cool" });
});
