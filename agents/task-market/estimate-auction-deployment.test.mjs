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
  assert.equal(keccak256(data),'0x7e215f624c0e1bebb576c7735393a3f7b7f4f2ef86dbb2f4cd10ae4f0dee25c2');
  assert.ok(artifact.evm.deployedBytecode.object.length/2 < 24576);
});
