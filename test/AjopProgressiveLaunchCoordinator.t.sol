// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopProgressiveLaunchCoordinator} from "../src/launch/AjopProgressiveLaunchCoordinator.sol";
import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";
import {AjopLiquidityManager} from "../src/launch/AjopLiquidityManager.sol";

interface VmCoordinator { function chainId(uint256) external; function prank(address) external; }

contract AjopProgressiveLaunchCoordinatorTest {
    VmCoordinator private constant vm = VmCoordinator(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant UNLOCKED_RECIPIENT = 0xE731C2f3dcd2BDd4A4aD3f48BC56bF52eB3D1c4A;
    address private constant LP_RECIPIENT = 0x1C4A9C99a076F8220529DEf1B0b3C128d1538584;
    address private constant SALE_OWNER = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;

    function testCoordinatorRequiresOperatorAndKeepsSalePaused() public {
        vm.chainId(8453);
        AjopProgressiveLaunchCoordinator coordinator = new AjopProgressiveLaunchCoordinator(address(this));
        require(coordinator.token() == address(0), "no mint on deployment");
        AjopProgressiveLaunchCoordinator.Config memory config = AjopProgressiveLaunchCoordinator.Config({
            operatorRecipient: UNLOCKED_RECIPIENT, teamBeneficiary: UNLOCKED_RECIPIENT, lpRecipient: LP_RECIPIENT, saleOwner: SALE_OWNER,
            votingSeconds: 7 days, executionDelaySeconds: 2 days, quorumBps: 100
        });
        vm.prank(address(0xBEEF));
        (bool unauthorized,) = address(coordinator).call(abi.encodeCall(coordinator.launch, (config)));
        require(!unauthorized, "unauthorized");
        coordinator.launch(config);
        AjolopesoProgressive token = AjolopesoProgressive(coordinator.token());
        BaseUsdcAjopProgressiveSale sale = BaseUsdcAjopProgressiveSale(coordinator.sale());
        require(token.totalSupply() == token.INITIAL_SUPPLY(), "initial allocation");
        require(token.balanceOf(UNLOCKED_RECIPIENT) == token.OPERATOR_SUPPLY(), "confirmed unlocked recipient");
        require(token.balanceOf(address(token.teamVault())) == token.TEAM_SUPPLY(), "team allocation locked");
        require(token.teamVault().beneficiary() == UNLOCKED_RECIPIENT, "team beneficiary");
        require(sale.owner() == SALE_OWNER, "sale owner");
        require(AjopLiquidityManager(coordinator.liquidity()).lpRecipient() == LP_RECIPIENT, "LP recipient");
        require(token.sale() == address(sale) && sale.paused(), "bound and paused");
        (bool repeated,) = address(coordinator).call(abi.encodeCall(coordinator.launch, (config)));
        require(!repeated, "single launch");
    }
}
