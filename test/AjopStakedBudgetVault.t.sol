// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {AjopStakedBudgetVault} from "../src/launch/AjopStakedBudgetVault.sol";
import {ProgressiveUsdcMock, ProgressiveLiquidityMock} from "./AjolopesoProgressive.t.sol";
import {AjopUsdcProceedsVault} from "../src/launch/AjopUsdcProceedsVault.sol";
import {BaseUsdcAjopProgressiveSale, IAjopProceedsAllocator} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";

interface VmBudget {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function roll(uint256) external;
    function warp(uint256) external;
    function prank(address) external;
}

contract AjopStakedBudgetVaultTest {
    VmBudget private constant vm = VmBudget(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant HOLDER = address(0xA11CE);
    address private constant RECIPIENT = address(0xB0B);
    AjolopesoProgressive private token;
    AjopStakedBudgetVault private vault;
    BaseUsdcAjopProgressiveSale private sale;
    AjopUsdcProceedsVault private proceeds;
    ProgressiveLiquidityMock private liquidity;

    function setUp() public {
        vm.chainId(8453);
        vm.roll(100);
        vm.warp(1_800_000_000);
        ProgressiveUsdcMock implementation = new ProgressiveUsdcMock();
        vm.etch(USDC, address(implementation).code);
        token = new AjolopesoProgressive(address(this), address(0xBEEF), address(this));
        token.transfer(HOLDER, 100_000 ether);
        token.delegate(address(this));
        vm.prank(HOLDER);
        token.delegate(HOLDER);
        vm.roll(101);
        vault = new AjopStakedBudgetVault(token, 100, 7 days, 2 days, 0);
        liquidity = new ProgressiveLiquidityMock();
        proceeds = new AjopUsdcProceedsVault(address(liquidity), address(vault));
        sale = new BaseUsdcAjopProgressiveSale(token, IAjopProceedsAllocator(address(proceeds)), address(this), 100);
        token.bindSale(address(sale));
        proceeds.bindSale(address(sale));
        vault.bindSale(address(sale));
        sale.unpause();
        ProgressiveUsdcMock(USDC).mint(address(vault), 1_000_000_000);
        token.approve(address(vault), type(uint256).max);
        vm.prank(HOLDER);
        token.approve(address(vault), type(uint256).max);
    }

    function testMultipleHoldersLockAndApprovedBudgetPays() public {
        uint256 id = vault.propose(RECIPIENT, 100_000_000, keccak256("development"));
        require(vault.requiredLock(100_000_000) == 40_000 ether, "four times");
        vault.lock(id, 15_000 ether);
        vm.prank(HOLDER);
        vault.lock(id, 25_000 ether);
        vault.castVote(id, true);
        vm.prank(HOLDER);
        vault.castVote(id, true);
        (bool early,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!early, "early execution");
        vm.warp(block.timestamp + 9 days);
        vault.execute(id);
        require(token.balanceOf(RECIPIENT) == 10_000 ether, "AJOP purchase");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(proceeds)) == 100_000_000, "full treasury");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(vault)) == 900_000_000, "budget spent");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(liquidity)) == 0, "no DAO liquidity split");
        (bool earlyUnlock,) = address(vault).call(abi.encodeCall(vault.unlock, (id)));
        require(!earlyUnlock, "early unlock");
        vm.warp(block.timestamp + 365 days);
        vault.unlock(id);
        vm.prank(HOLDER);
        vault.unlock(id);
        require(token.balanceOf(address(vault)) == 0, "principal returned");
    }

    function testRequiresEnoughCollateralAndCapacity() public {
        (bool tooLarge,) = address(vault).call(abi.encodeCall(vault.propose, (RECIPIENT, 1_000_000_001, bytes32(uint256(1)))));
        require(!tooLarge, "capacity");
        uint256 id = vault.propose(RECIPIENT, 100_000_000, bytes32(uint256(1)));
        vault.lock(id, 39_999 ether);
        vault.castVote(id, true);
        vm.warp(block.timestamp + 9 days);
        (bool insufficient,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!insufficient, "collateral");
        vm.warp(block.timestamp + 365 days);
        vault.unlock(id);
    }

    function testRejectedAndExpiredProposalsCannotPay() public {
        uint256 id = vault.propose(RECIPIENT, 100_000_000, bytes32(uint256(1)));
        vault.lock(id, 40_000 ether);
        vault.castVote(id, false);
        vm.warp(block.timestamp + 9 days);
        (bool rejected,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!rejected, "rejected");
        vm.warp(block.timestamp + 31 days);
        (bool expired,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!expired, "expired");
    }

    function testConcurrentProposalsCannotSpendSameBalance() public {
        uint256 a = vault.propose(RECIPIENT, 800_000_000, bytes32(uint256(1)));
        uint256 b = vault.propose(RECIPIENT, 800_000_000, bytes32(uint256(2)));
        vault.lock(a, 320_000 ether);
        vault.lock(b, 320_000 ether);
        vault.castVote(a, true);
        vault.castVote(b, true);
        vm.warp(block.timestamp + 9 days);
        vault.execute(a);
        (bool overspend,) = address(vault).call(abi.encodeCall(vault.execute, (b)));
        require(!overspend, "overspend");
        (bool twice,) = address(vault).call(abi.encodeCall(vault.execute, (a)));
        require(!twice, "double execution");
    }

    function testVotesRequireSeparateLockedPrincipal() public {
        uint256 a = vault.propose(RECIPIENT, 100_000_000, bytes32(uint256(1)));
        uint256 b = vault.propose(RECIPIENT, 100_000_000, bytes32(uint256(2)));
        (bool unlockedVote,) = address(vault).call(abi.encodeCall(vault.castVote, (a, true)));
        require(!unlockedVote, "unlocked vote");
        vault.lock(a, 40_000 ether);
        vault.castVote(a, true);
        (bool reused,) = address(vault).call(abi.encodeCall(vault.castVote, (b, true)));
        require(!reused, "reused capacity");
        (bool addedAfterVote,) = address(vault).call(abi.encodeCall(vault.lock, (a, 1 ether)));
        require(!addedAfterVote, "vote weight changed");
        (bool earlyUnlock,) = address(vault).call(abi.encodeCall(vault.unlock, (a)));
        require(!earlyUnlock, "early unlock");
    }

    function testUnvotedDepositCannotBlockOtherVoters() public {
        uint256 id = vault.propose(RECIPIENT, 100_000_000, keccak256("unvoted deposit"));
        // A holder may lock the entire threshold and then abstain. Other holders
        // must still be able to commit their own principal and vote.
        vm.prank(HOLDER);
        vault.lock(id, 40_000 ether);
        vault.lock(id, 40_000 ether);
        vault.castVote(id, true);
        vm.warp(block.timestamp + 9 days);
        vault.execute(id);
        require(token.balanceOf(RECIPIENT) == 10_000 ether, "approved purchase");
        vm.warp(block.timestamp + 365 days);
        vm.prank(HOLDER);
        vault.unlock(id);
        vault.unlock(id);
        require(token.balanceOf(address(vault)) == 0, "principal returned");
    }

    function testOnlyBoundBudgetCanBuyForProposals() public {
        (bool direct,) = address(sale).call(abi.encodeCall(sale.buyForBudget, (RECIPIENT, 1_000_000)));
        require(!direct, "unauthorized DAO purchase");
        (bool rebound,) = address(vault).call(abi.encodeCall(vault.bindSale, (address(sale))));
        require(!rebound, "rebound sale");
    }

    function testSaleFundsDevelopmentBudget() public {
        ProgressiveUsdcMock(USDC).mint(address(this), 4_000_000);
        ProgressiveUsdcMock(USDC).approve(address(sale), 4_000_000);
        uint256 previous = ProgressiveUsdcMock(USDC).balanceOf(address(vault));
        sale.buy(4_000_000, 400 ether, block.timestamp);
        require(ProgressiveUsdcMock(USDC).balanceOf(address(vault)) == previous + 1_000_000, "development share");
        require(proceeds.locked() == 2_000_000, "treasury share");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(liquidity)) == 1_000_000, "liquidity share");
    }
}
