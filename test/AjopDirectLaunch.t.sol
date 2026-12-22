// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopDirectLaunchCoordinator} from "../src/launch/AjopDirectLaunchCoordinator.sol";
import {AjopDirectProceedsVault} from "../src/launch/AjopDirectProceedsVault.sol";
import {AjopStakedBudgetVault} from "../src/launch/AjopStakedBudgetVault.sol";
import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmDirectLaunch {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function roll(uint256) external;
    function warp(uint256) external;
}

contract AjopDirectLaunchTest {
    VmDirectLaunch private constant vm = VmDirectLaunch(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant TEAM = address(0xBEEF);
    address private constant BUDGET_OWNER = address(0xCAFE);
    address private constant BUYER = address(0xABCD);
    AjopDirectLaunchCoordinator private coordinator;
    AjopDirectProceedsVault private proceeds;
    AjolopesoProgressive private token;
    BaseUsdcAjopProgressiveSale private sale;

    function setUp() public {
        vm.chainId(8453);
        BaseSaleTokenMock implementation = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(implementation).code);
        coordinator = new AjopDirectLaunchCoordinator(address(this));
        AjopDirectLaunchCoordinator.Config memory config = AjopDirectLaunchCoordinator.Config({
            operatorRecipient: address(this), teamBeneficiary: address(this),
            teamProceedsRecipient: TEAM, saleOwner: address(this),
            votingSeconds: 7 days, executionDelaySeconds: 2 days, quorumBps: 100
        });
        coordinator.launch(config);
        proceeds = AjopDirectProceedsVault(coordinator.proceeds());
        token = AjolopesoProgressive(coordinator.token());
        sale = BaseUsdcAjopProgressiveSale(coordinator.sale());
    }

    function testPurchaseSplitsDirectlyAndMintsOnlyToBuyer() public {
        require(sale.paused(), "starts paused");
        require(proceeds.teamRecipient() == TEAM && proceeds.budgetVault() == coordinator.budget(), "destinations");
        require(proceeds.sale() == address(sale) && token.sale() == address(sale), "bindings");
        require(token.totalSupply() == token.INITIAL_SUPPLY(), "initial supply");
        BaseSaleTokenMock(USDC).mint(BUYER, 100_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 100_000_000);
        sale.unpause();
        vm.prank(BUYER);
        sale.buy(100_000_000, 10_000 ether, block.timestamp);
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 50_000_000, "permanent vault");
        require(proceeds.locked() == 50_000_000, "locked accounting");
        require(BaseSaleTokenMock(USDC).balanceOf(TEAM) == 25_000_000, "direct team payment");
        require(BaseSaleTokenMock(USDC).balanceOf(coordinator.budget()) == 25_000_000, "project budget");
        require(token.balanceOf(BUYER) == 10_000 ether, "buyer tokens");
        require(token.totalSupply() == token.INITIAL_SUPPLY() + 10_000 ether, "no LP mint");
    }

    function testOnlyBoundSaleMayAllocateAndNoTreasuryWithdrawal() public {
        BaseSaleTokenMock(USDC).mint(address(proceeds), 400);
        (bool unauthorized,) = address(proceeds).call(abi.encodeCall(proceeds.allocate, (400)));
        (bool rebind,) = address(proceeds).call(abi.encodeCall(proceeds.bindSale, (address(this))));
        (bool withdraw,) = address(proceeds).call(abi.encodeWithSignature("withdraw(address,uint256)", address(this), 400));
        require(!unauthorized && !rebind && !withdraw, "protected vault");
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 400, "funds remain");
    }

    function testRepeatedPurchasesPreserveLockedBalance() public {
        BaseSaleTokenMock(USDC).mint(BUYER, 8_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 8_000_000);
        sale.unpause();
        vm.prank(BUYER);
        sale.buy(4_000_000, 400 ether, block.timestamp);
        vm.prank(BUYER);
        sale.buy(4_000_000, 400 ether, block.timestamp);
        require(proceeds.locked() == 4_000_000, "cumulative lock");
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 4_000_000, "vault");
        require(BaseSaleTokenMock(USDC).balanceOf(TEAM) == 2_000_000, "team");
        require(BaseSaleTokenMock(USDC).balanceOf(coordinator.budget()) == 2_000_000, "budget");
    }

    function testLaunchCannotRepeat() public {
        AjopDirectLaunchCoordinator.Config memory config = AjopDirectLaunchCoordinator.Config({
            operatorRecipient: address(this), teamBeneficiary: address(this),
            teamProceedsRecipient: TEAM, saleOwner: address(this),
            votingSeconds: 7 days, executionDelaySeconds: 2 days, quorumBps: 100
        });
        (bool repeated,) = address(coordinator).call(abi.encodeCall(coordinator.launch, (config)));
        require(!repeated, "one launch only");
        AjopDirectLaunchCoordinator another = new AjopDirectLaunchCoordinator(address(0x1234));
        (bool unauthorized,) = address(another).call(abi.encodeCall(another.launch, (config)));
        require(!unauthorized, "operator only");
    }

    function testPurchaseFundsGovernedProject() public {
        vm.roll(100);
        token.delegate(address(this));
        vm.roll(101);
        BaseSaleTokenMock(USDC).mint(BUYER, 100_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 100_000_000);
        sale.unpause();
        vm.prank(BUYER);
        sale.buy(100_000_000, 10_000 ether, block.timestamp);
        AjopStakedBudgetVault budget = AjopStakedBudgetVault(coordinator.budget());
        uint256 id = budget.propose(BUDGET_OWNER, 10_000_000, keccak256("project"));
        require(budget.requiredLock(10_000_000) == 4_000 ether, "4x equivalent");
        token.approve(address(budget), 4_000 ether);
        budget.lock(id, 4_000 ether);
        budget.castVote(id, true);
        (bool early,) = address(budget).call(abi.encodeCall(budget.execute, (id)));
        require(!early, "delay");
        vm.warp(block.timestamp + 9 days);
        budget.execute(id);
        require(BaseSaleTokenMock(USDC).balanceOf(BUDGET_OWNER) == 10_000_000, "project paid");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 15_000_000, "remaining budget");
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 50_000_000, "permanent unchanged");
        require(BaseSaleTokenMock(USDC).balanceOf(TEAM) == 25_000_000, "team unchanged");
        (bool earlyUnlock,) = address(budget).call(abi.encodeCall(budget.unlock, (id)));
        require(!earlyUnlock, "lock duration");
        vm.warp(block.timestamp + 365 days);
        budget.unlock(id);
    }
}
