import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeDeployData, keccak256 } from 'viem';
import { compileAuction } from './estimate-auction-deployment.mjs';

test('reproduces the recorded auction creation data without broadcasting', () => {
  const artifact = compileAuction();
  const data = encodeDeployData({abi:artifact.abi,bytecode:`0x${artifact.evm.bytecode.object}`,args:[
    '0x0B4240bf0fbB03E5860a0Ca5F9305F72a8a4395B',
    '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    '0xf9F28aAD882114B4f33Dc45B250d74c20086d6F6',
  ]});
  assert.equal(keccak256(data),'0x68b74363df9f3937eb5b8dd397eff1fa03885c337375cf2f4352d8404317bbd9');
  assert.ok(artifact.evm.deployedBytecode.object.length/2 < 24576);
});
