// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ArbitrumSepoliaBootstrap} from "./ArbitrumSepoliaBootstrap.sol";

interface VmArbitrumSepoliaBootstrap {
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
}

/// @notice Creates the demo contracts in one Ledger-signed CREATE transaction.
/// @dev Testnet only. The operator signs directly; this script never imports a key or delegates authority.
contract DeployArbitrumSepoliaBootstrap {
    VmArbitrumSepoliaBootstrap private constant vm =
        VmArbitrumSepoliaBootstrap(address(uint160(uint256(keccak256("hevm cheat code")))));

    uint256 private constant ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
    address private constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;
    address private constant GUARDIAN = 0x1c4a9c99A076F8220529DeF180b3C128D1538584;

    error WrongChain(uint256 actualChainId);

    function run() external {
        if (block.chainid != ARBITRUM_SEPOLIA_CHAIN_ID) revert WrongChain(block.chainid);

        vm.startBroadcast(OPERATOR);
        new ArbitrumSepoliaBootstrap(GUARDIAN);
        vm.stopBroadcast();
    }
}
