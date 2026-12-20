// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopProgressiveLaunchCoordinator} from "../src/launch/AjopProgressiveLaunchCoordinator.sol";
import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";

interface VmCoordinator { function chainId(uint256) external; function prank(address) external; }

contract AjopProgressiveLaunchCoordinatorTest {
    VmCoordinator private constant vm = VmCoordinator(address(uint160(uint256(keccak256("hevm cheat code")))));

    function testCoordinatorRequiresOperatorAndKeepsSalePaused() public {
        vm.chainId(8453);
        AjopProgressiveLaunchCoordinator coordinator = new AjopProgressiveLaunchCoordinator(address(this));
        require(coordinator.token() == address(0), "no mint on deployment");
        AjopProgressiveLaunchCoordinator.Config memory config = AjopProgressiveLaunchCoordinator.Config({
            operatorRecipient: address(this), teamBeneficiary: address(0xBEEF), lpRecipient: address(0x1234), saleOwner: address(this),
            votingSeconds: 7 days, executionDelaySeconds: 2 days, quorumBps: 100
        });
        vm.prank(address(0xBEEF));
        (bool unauthorized,) = address(coordinator).call(abi.encodeCall(coordinator.launch, (config)));
        require(!unauthorized, "unauthorized");
        coordinator.launch(config);
        AjolopesoProgressive token = AjolopesoProgressive(coordinator.token());
        BaseUsdcAjopProgressiveSale sale = BaseUsdcAjopProgressiveSale(coordinator.sale());
        require(token.totalSupply() == token.INITIAL_SUPPLY(), "initial allocation");
        require(token.sale() == address(sale) && sale.paused(), "bound and paused");
        (bool repeated,) = address(coordinator).call(abi.encodeCall(coordinator.launch, (config)));
        require(!repeated, "single launch");
    }
}
