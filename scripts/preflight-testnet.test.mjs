import test from "node:test";
import assert from "node:assert/strict";
import { validateDeployConfig } from "./preflight-testnet.mjs";

const validConfig = {
  AJOP_DEPLOYER_ADDRESS: "0x1111111111111111111111111111111111111111",
  AJOP_TIMELOCK_PROPOSER: "0x2222222222222222222222222222222222222222",
  AJOP_EMERGENCY_GUARDIAN: "0x3333333333333333333333333333333333333333",
  AJOP_OPERATOR_ADDRESS: "0x556cA364EA9512fca9E501349630EfF15f16B9a9",
  AJOP_LIQUIDITY_TREASURY: "0x4444444444444444444444444444444444444444",
  AJOP_DEVELOPMENT_TREASURY: "0x5555555555555555555555555555555555555555",
  AJOP_MAX_SUPPLY: "1000000000000000000000",
  AXO_MAX_SUPPLY: "10000000000000000000000",
  AJOP_MAX_PRICE_AGE: "86400",
};

test("deployment preflight accepts separate testnet roles and positive caps", () => {
  assert.deepEqual(validateDeployConfig(validConfig), []);
});

test("deployment preflight rejects missing addresses and zero supply limits", () => {
  const errors = validateDeployConfig({ ...validConfig, AJOP_TIMELOCK_PROPOSER: "", AJOP_MAX_SUPPLY: "0" });
  assert.ok(errors.some((error) => error.includes("Falta AJOP_TIMELOCK_PROPOSER")));
  assert.ok(errors.some((error) => error.includes("AJOP_MAX_SUPPLY debe ser un entero positivo")));
});

test("deployment preflight rejects shared guardian, proposer, and treasury roles", () => {
  const errors = validateDeployConfig({
    ...validConfig,
    AJOP_EMERGENCY_GUARDIAN: validConfig.AJOP_DEPLOYER_ADDRESS,
    AJOP_TIMELOCK_PROPOSER: validConfig.AJOP_LIQUIDITY_TREASURY,
  });
  assert.ok(errors.some((error) => error.includes("guardián debe ser independiente de AJOP_DEPLOYER_ADDRESS")));
  assert.ok(errors.some((error) => error.includes("proponente del timelock debe ser distinto")));
});

test("deployment preflight keeps the emergency guardian separate from the operator", () => {
  const errors = validateDeployConfig({
    ...validConfig,
    AJOP_EMERGENCY_GUARDIAN: validConfig.AJOP_OPERATOR_ADDRESS,
  });
  assert.ok(errors.some((error) => error.includes("guardián debe ser independiente de AJOP_OPERATOR_ADDRESS")));
});
