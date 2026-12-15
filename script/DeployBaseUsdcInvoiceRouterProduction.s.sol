// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {BaseUsdcInvoiceRouter} from "../src/payments/BaseUsdcInvoiceRouter.sol";

interface VmBaseUsdcRouterDeploy {
    function envAddress(string calldata name) external returns (address value);
    function envString(string calldata name) external returns (string memory value);
    function startBroadcast(address signer) external;
    function stopBroadcast() external;
}

/// @notice Guarded production deployment path for the Base native-USDC invoice router.
/// @dev This deploys the invoice contract only. It does not deploy the Worker/checkout,
///      apply D1 migrations, configure secrets, or enable any sale of AJOP.
contract DeployBaseUsdcInvoiceRouterProduction {
    VmBaseUsdcRouterDeploy private constant vm =
        VmBaseUsdcRouterDeploy(address(uint160(uint256(keccak256("hevm cheat code")))));

    address private constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;
    uint256 private constant BASE_MAINNET = 8453;
    bytes32 private constant DEPLOY_ACK = keccak256("I_APPROVE_BASE_USDC_INVOICE_ROUTER_DEPLOYMENT");

    error UnsupportedNetwork(uint256 chainId);
    error OperatorAddressMismatch(address supplied);
    error InvalidDeploymentAcknowledgement();
    error InvalidControlAddress();

    function run() external returns (BaseUsdcInvoiceRouter router) {
        if (block.chainid != BASE_MAINNET) revert UnsupportedNetwork(block.chainid);

        address deployer = vm.envAddress("AJOP_BASE_USDC_DEPLOYER_ADDRESS");
        address treasury = vm.envAddress("AJOP_BASE_USDC_TREASURY_ADDRESS");
        address manager = vm.envAddress("AJOP_BASE_USDC_MANAGER_ADDRESS");
        if (deployer != OPERATOR) revert OperatorAddressMismatch(deployer);
        if (treasury == address(0) || manager == address(0)) revert InvalidControlAddress();

        string memory acknowledgement = vm.envString("AJOP_BASE_USDC_DEPLOY_ACK");
        if (keccak256(bytes(acknowledgement)) != DEPLOY_ACK) {
            revert InvalidDeploymentAcknowledgement();
        }

        // Deployment is broadcast by the operator-controlled signer. The router sends
        // receipts to the chosen treasury and limits invoice administration to manager.
        vm.startBroadcast(deployer);
        router = new BaseUsdcInvoiceRouter(treasury, manager);
        vm.stopBroadcast();
    }
}
