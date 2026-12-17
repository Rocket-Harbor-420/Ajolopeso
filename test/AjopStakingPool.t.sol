// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AjopStakingPool} from "../src/staking/AjopStakingPool.sol";

interface VmStaking {
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
}

contract StakingTokenMock is ERC20 {
    constructor() ERC20("Test AJOP", "TAJOP") { _mint(msg.sender, 10_000 ether); }
}

contract AjopStakingPoolTest {
    VmStaking private constant vm = VmStaking(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant ALICE = address(0xA11CE);
    address private constant BOB = address(0xB0B);
    address private constant REFUND = address(0xF00D);
    StakingTokenMock private token;
    AjopStakingPool private pool;

    function setUp() public {
        vm.warp(100);
        token = new StakingTokenMock();
        pool = new AjopStakingPool(IERC20(address(token)), address(this), REFUND, 100);
        token.approve(address(pool), 1_000 ether);
        pool.fund(1_000 ether, 100);
        token.transfer(ALICE, 100 ether);
        token.transfer(BOB, 100 ether);
        vm.prank(ALICE);
        token.approve(address(pool), 100 ether);
        vm.prank(BOB);
        token.approve(address(pool), 100 ether);
    }

    function testTimeWeightedRewardsAndPrincipal() public {
        vm.warp(110);
        vm.prank(ALICE);
        pool.stake(100 ether);
        vm.warp(150);
        vm.prank(BOB);
        pool.stake(100 ether);
        vm.warp(200);
        vm.prank(ALICE);
        pool.withdraw(100 ether);
        vm.prank(ALICE);
        pool.claim();
        vm.prank(BOB);
        pool.claim();
        vm.prank(BOB);
        pool.withdraw(100 ether);
        vm.prank(BOB);
        pool.returnUnallocated();
        require(token.balanceOf(ALICE) == 750 ether, "alice");
        require(token.balanceOf(BOB) == 350 ether, "bob");
        require(token.balanceOf(REFUND) == 100 ether, "unallocated");
        require(token.balanceOf(address(pool)) == 0 && pool.totalStaked() == 0, "conservation");
    }

    function testNoAdminPrincipalWithdrawalOrEarlyRefund() public {
        vm.prank(ALICE);
        pool.stake(100 ether);
        (bool early,) = address(pool).call(abi.encodeCall(pool.returnUnallocated, ()));
        (bool principal,) = address(pool).call(abi.encodeCall(pool.withdraw, (100 ether)));
        (bool refill,) = address(pool).call(abi.encodeCall(pool.fund, (1 ether, 100)));
        require(!early && !principal && !refill, "restricted");
        vm.warp(201);
        vm.prank(ALICE);
        pool.withdraw(100 ether);
        vm.prank(ALICE);
        pool.claim();
        require(token.balanceOf(ALICE) == 1_100 ether, "principal and reward");
        vm.prank(BOB);
        (bool late,) = address(pool).call(abi.encodeCall(pool.stake, (1 ether)));
        require(!late, "closed");
    }

    function testBudgetCannotExceedTenPercent() public {
        AjopStakingPool fresh = new AjopStakingPool(IERC20(address(token)), address(this), REFUND, 100);
        token.approve(address(fresh), type(uint256).max);
        (bool over,) = address(fresh).call(abi.encodeCall(fresh.fund, (1_001 ether, 100)));
        require(!over, "budget cap");
    }

    function testFutureStartDoesNotEmitBeforeSale() public {
        AjopStakingPool future = new AjopStakingPool(IERC20(address(token)), address(this), REFUND, 100);
        token.approve(address(future), 1_000 ether);
        future.fund(1_000 ether, 150);
        token.approve(address(future), 100 ether);
        future.stake(100 ether);
        vm.warp(149);
        (bool early,) = address(future).call(abi.encodeCall(future.claim, ()));
        require(!early && future.emitted() == 0, "early emission");
        vm.warp(160);
        future.claim();
        require(future.emitted() == 100 ether, "scheduled emission");
    }
}
