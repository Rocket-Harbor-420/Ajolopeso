// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {AjolopesoMarketTokenProposal} from "../src/proposals/AjolopesoMarketTokenProposal.sol";

interface VmProductionDeploy {
    function envAddress(string calldata name) external returns (address value);
    function envUint(string calldata name) external returns (uint256 value);
    function envString(string calldata name) external returns (string memory value);
    function toString(uint256 value) external pure returns (string memory);
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
}

/// @notice Guarded deployment path for the fixed-supply AJOP token candidate.
/// @dev Does not open a sale, seed a DEX pool, promise redemption, or enable mining/rewards.
///      Production use remains gated by approved tokenomics and applicable legal/tax decisions.
///      Code and transactions are open for community review after deployment; no external audit is required.
contract DeployAjolopesoMarketTokenProduction {
    VmProductionDeploy private constant vm = VmProductionDeploy(address(uint160(uint256(keccak256("hevm cheat code")))));

    address private constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;
    uint256 private constant BASE_MAINNET = 8453;
    uint256 private constant POLYGON_MAINNET = 137;
    uint256 private constant MAX_ALLOCATIONS = 16;
    bytes32 private constant DEPLOY_ACK = keccak256("I_APPROVE_AJOP_PRODUCTION_DEPLOYMENT");

    error UnsupportedProductionChain(uint256 chainId);
    error OperatorAddressMismatch(address supplied);
    error InvalidDeploymentAcknowledgement();
    error InvalidAllocationCount(uint256 count);
    error InvalidSupplyOrDeveloperShare(uint256 supply, uint256 developerShareBps);

    function run() external returns (AjolopesoMarketTokenProposal token) {
        uint256 chainId = block.chainid;
        if (chainId != BASE_MAINNET && chainId != POLYGON_MAINNET) revert UnsupportedProductionChain(chainId);

        address operator = vm.envAddress("AJOP_OPERATOR_ADDRESS");
        address deployer = vm.envAddress("AJOP_DEPLOYER_ADDRESS");
        if (operator != OPERATOR) revert OperatorAddressMismatch(operator);
        if (deployer != OPERATOR) revert OperatorAddressMismatch(deployer);

        string memory acknowledgement = vm.envString("AJOP_PRODUCTION_ACK");
        if (keccak256(bytes(acknowledgement)) != DEPLOY_ACK) revert InvalidDeploymentAcknowledgement();

        uint256 supply = vm.envUint("AJOP_FIXED_SUPPLY");
        uint256 developerShare = vm.envUint("AJOP_DEVELOPER_SHARE_BPS");
        uint256 allocationCount = vm.envUint("AJOP_ALLOCATION_COUNT");
        if (supply == 0 || developerShare == 0 || developerShare >= 10_000) {
            revert InvalidSupplyOrDeveloperShare(supply, developerShare);
        }
        if (allocationCount == 0 || allocationCount > MAX_ALLOCATIONS) {
            revert InvalidAllocationCount(allocationCount);
        }

        AjolopesoMarketTokenProposal.Allocation[] memory allocations =
            new AjolopesoMarketTokenProposal.Allocation[](allocationCount);
        for (uint256 i; i < allocationCount; ++i) {
            string memory index = vm.toString(i + 1);
            allocations[i] = AjolopesoMarketTokenProposal.Allocation({
                recipient: vm.envAddress(string.concat("AJOP_ALLOCATION_", index, "_ADDRESS")),
                amount: vm.envUint(string.concat("AJOP_ALLOCATION_", index, "_AMOUNT"))
            });
        }

        // The sole broadcast signer is the operator-controlled address; no private key is embedded here.
        vm.startBroadcast(deployer);
        token = new AjolopesoMarketTokenProposal(supply, operator, uint16(developerShare), allocations);
        vm.stopBroadcast();
    }
}
