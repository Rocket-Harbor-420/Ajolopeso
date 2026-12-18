// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopBudgetVault} from "../src/launch/AjopBudgetVault.sol";
import {AjolopesoFixedSupply} from "../src/tokens/AjolopesoFixedSupply.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmBudget {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function roll(uint256) external;
    function prank(address) external;
}

contract AjopBudgetVaultTest {
    VmBudget private constant vm = VmBudget(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant RECIPIENT = address(0x2222);
    address private constant OTHER = address(0x3333);
    AjopBudgetVault private vault;
    AjolopesoFixedSupply private token;

    function setUp() public {
        vm.chainId(8453);
        BaseSaleTokenMock implementation = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(implementation).code);
        AjolopesoFixedSupply.Allocation[] memory allocations = new AjolopesoFixedSupply.Allocation[](1);
        allocations[0] = AjolopesoFixedSupply.Allocation(address(this), 950 ether);
        token = new AjolopesoFixedSupply(1000 ether, OTHER, 500, 1798783200, allocations);
        vault = new AjopBudgetVault(address(this), 1, 5, 2, 100);
        vault.bindToken(address(token));
        token.delegate(address(this));
        BaseSaleTokenMock(USDC).mint(address(vault), 1_000_000);
    }

    function testSnapshotVoteAndDelayedExecution() public {
        uint256 first = block.number;
        vm.roll(first + 1);
        uint256 id = vault.propose(RECIPIENT, 400_000, keccak256("budget"));
        (,,,uint256 snapshot,uint256 deadline,,,) = vault.proposals(id);
        vm.roll(snapshot + 1);
        vault.castVote(id, true);
        (bool twice,) = address(vault).call(abi.encodeCall(vault.castVote, (id, true)));
        require(!twice, "double vote");
        token.transfer(OTHER, 100 ether);
        vm.prank(OTHER);
        token.delegate(OTHER);
        (bool latePower,) = address(vault).call(abi.encodeCall(vault.castVote, (id, true)));
        require(!latePower, "repeat vote");
        (bool early,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!early, "early execution");
        vm.roll(deadline + 3);
        vault.execute(id);
        require(BaseSaleTokenMock(USDC).balanceOf(RECIPIENT) == 400_000, "payment");
        (bool repeat,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!repeat, "double execution");
    }

    function testUnapprovedBudgetCannotSpend() public {
        vm.roll(block.number + 1);
        uint256 id = vault.propose(RECIPIENT, 400_000, keccak256("budget"));
        (,,,uint256 snapshot,uint256 deadline,,,) = vault.proposals(id);
        vm.roll(snapshot + 1);
        vault.castVote(id, false);
        vm.roll(deadline + 3);
        (bool approved,) = address(vault).call(abi.encodeCall(vault.execute, (id)));
        require(!approved && BaseSaleTokenMock(USDC).balanceOf(RECIPIENT) == 0, "unapproved");
    }

    function testQuorumUsesTotalSupplyIncludingUndelegatedTokens() public {
        AjopBudgetVault strict = new AjopBudgetVault(address(this), 1, 5, 2, 10_000);
        strict.bindToken(address(token));
        BaseSaleTokenMock(USDC).mint(address(strict), 1_000_000);
        vm.roll(block.number + 1);
        uint256 id = strict.propose(RECIPIENT, 400_000, keccak256("strict budget"));
        (,,,uint256 snapshot,uint256 deadline,,,) = strict.proposals(id);
        vm.roll(snapshot + 1);
        strict.castVote(id, true);
        vm.roll(deadline + 3);
        (bool executed,) = address(strict).call(abi.encodeCall(strict.execute, (id)));
        require(!executed && BaseSaleTokenMock(USDC).balanceOf(RECIPIENT) == 0, "quorum ignored");
    }

    function testPostSnapshotTransferCannotCreateAdditionalVotes() public {
        vm.roll(block.number + 1);
        uint256 id = vault.propose(RECIPIENT, 400_000, keccak256("snapshot budget"));
        (,,,uint256 snapshot,,,,) = vault.proposals(id);
        vm.roll(snapshot + 1);
        token.transfer(OTHER, 100 ether);
        vm.prank(OTHER);
        token.delegate(OTHER);
        vm.prank(OTHER);
        (bool voted,) = address(vault).call(abi.encodeCall(vault.castVote, (id, true)));
        require(!voted, "post-snapshot power accepted");
        vault.castVote(id, true);
        (,,,,,uint256 forVotes,,) = vault.proposals(id);
        require(forVotes == 950 ether, "snapshot weight changed");
    }
}
