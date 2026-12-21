// In-memory Cancun network for the DAO candidate integration test only.
module.exports = {
  solidity: '0.8.37',
  networks: { hardhat: { chainId: 8453, hardfork: 'cancun', blockGasLimit: 60_000_000 } }
};
