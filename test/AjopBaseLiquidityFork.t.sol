// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopLaunchFactory} from "../src/launch/AjopLaunchFactory.sol";
import {AjopLiquidityManager} from "../src/launch/AjopLiquidityManager.sol";
import {AjopBudgetVault} from "../src/launch/AjopBudgetVault.sol";
import {BaseUsdcAjopSplitSale} from "../src/sales/BaseUsdcAjopSplitSale.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface VmBaseFork {
    function envOr(string calldata, string calldata) external returns (string memory);
    function createSelectFork(string calldata, uint256) external returns (uint256);
    function skip(bool) external;
    function prank(address) external;
    function warp(uint256) external;
}

interface IV2Swap {
    function swapExactTokensForTokens(uint256, uint256, address[] calldata, address, uint256)
        external returns (uint256[] memory);
}

/// @notice Opt-in local fork test. No transactions are broadcast to Base.
contract AjopBaseLiquidityForkTest {
    VmBaseFork private constant vm = VmBaseFork(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant ROUTER = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address private constant BUYER = address(0xCAFE);
    address private constant TRADER = address(0xBEEF);

    function testRealRouterPriceMovementDoesNotBlockSale() public {
        string memory url = vm.envOr("BASE_MAINNET_RPC_URL", string(""));
        if (bytes(url).length == 0) { vm.skip(true); return; }
        // Pin the state used for the recorded rehearsal.
        vm.createSelectFork(url, 71_673_943);
        require(block.chainid == 8453 && ROUTER.code.length != 0, "Base router missing");
        // The router and factory are real forked code. USDC is a local test token.
        BaseSaleTokenMock mock = new BaseSaleTokenMock(6);
        // Use the fork cheat code only in this local execution.
        _etch(USDC, address(mock).code);
        AjopLaunchFactory factory = new AjopLaunchFactory(address(this));
        AjopLiquidityManager liquidity = new AjopLiquidityManager(address(factory), address(0x1111));
        AjopBudgetVault budget = new AjopBudgetVault(address(factory), 1, 10, 2, 100);
        AjopLaunchFactory.LaunchConfig memory c;
        c.supply = 42_000_000_000_000 ether;
        c.developer = address(0xA11CE);
        c.developerShareBps = 500;
        c.developerUnlockAt = 1798783200;
        c.liquidityManager = address(liquidity);
        c.budgetVault = address(budget);
        c.stakingBudget = c.supply / 10;
        c.stakingDuration = 365 days;
        c.stakingRefundRecipient = TRADER;
        c.saleOwner = address(this);
        c.unsoldRecipient = TRADER;
        c.saleStartsAt = uint64(block.timestamp + 10);
        c.saleEndsAt = uint64(block.timestamp + 10000);
        c.tierCaps = new uint256[](1);
        c.ajopPerUsdc = new uint256[](1);
        c.tierCaps[0] = c.supply * 4 / 10;
        c.ajopPerUsdc[0] = 100;
        c.milestoneThresholds = [uint256(100 ether), 200 ether, 300 ether];
        c.milestoneBeneficiaries = [TRADER, TRADER, TRADER];
        c.otherAllocations = new AjopLaunchFactory.Allocation[](1);
        c.otherAllocations[0] = AjopLaunchFactory.Allocation(TRADER, c.supply / 20);
        (address token, address saleAddress,) = factory.launch(c);
        BaseUsdcAjopSplitSale sale = BaseUsdcAjopSplitSale(saleAddress);
        vm.warp(c.saleStartsAt);
        sale.unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 200_000_000);
        BaseSaleTokenMock(USDC).mint(TRADER, 5_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 200_000_000);
        vm.prank(BUYER);
        sale.buyTokens(10_000 ether, 100_000_000);
        require(liquidity.pendingUsdc() == 0, "first liquidity failed");
        address[] memory path = new address[](2);
        path[0] = USDC;
        path[1] = token;
        vm.prank(TRADER);
        BaseSaleTokenMock(USDC).approve(ROUTER, 5_000_000);
        vm.prank(TRADER);
        uint256[] memory bought = IV2Swap(ROUTER).swapExactTokensForTokens(
            5_000_000, 0, path, TRADER, block.timestamp + 60
        );
        vm.prank(BUYER);
        sale.buyTokens(10_000 ether, 100_000_000);
        require(sale.totalSold() == 20_000 ether, "second purchase");
        require(liquidity.pendingUsdc() == 25_000_000, "queued liquidity");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 50_000_000, "budget");
        require(sale.proceedsVault().locked() == 100_000_000, "treasury");
        // Reverse the test trade, then retry the fixed queued allocation.
        path[0] = token;
        path[1] = USDC;
        vm.prank(TRADER);
        IERC20(token).approve(ROUTER, bought[1]);
        vm.prank(TRADER);
        IV2Swap(ROUTER).swapExactTokensForTokens(bought[1], 0, path, TRADER, block.timestamp + 60);
        liquidity.retry();
        require(liquidity.pendingUsdc() < 25_000_000, "retry did not execute");
    }

    function _etch(address target, bytes memory code) private {
        (bool ok,) = address(vm).call(abi.encodeWithSignature("etch(address,bytes)", target, code));
        require(ok, "etch failed");
    }
}
