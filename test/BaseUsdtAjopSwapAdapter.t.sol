// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {BaseUsdtAjopSwapAdapter} from "../src/sales/BaseUsdtAjopSwapAdapter.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmUsdtAdapter {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function warp(uint256) external;
}

contract AdapterTestSale {
    IERC20 public immutable ajop;
    IERC20 public immutable usdc;
    address public constant treasury = address(0xB0B);
    bool public stopped;

    constructor(address token, address stable) { ajop = IERC20(token); usdc = IERC20(stable); }
    function stop() external { stopped = true; }
    function quoteTokens(uint256 amount) external pure returns (uint256) { return amount / 1e14; }
    function buyTokens(uint256 amount, uint256 maxCost) external returns (uint256 cost) {
        require(!stopped, "paused");
        cost = amount / 1e14;
        require(cost <= maxCost && usdc.transferFrom(msg.sender, treasury, cost), "payment");
        require(ajop.transfer(msg.sender, amount), "delivery");
    }
}

contract AdapterTestRouter {
    function swapTokensForExactTokens(uint256 out, uint256 maxIn, address[] calldata path, address to, uint256 deadline)
        external returns (uint256[] memory amounts)
    {
        require(block.timestamp <= deadline && path.length == 2 && maxIn >= out + 10, "quote");
        require(IERC20(path[0]).transferFrom(msg.sender, address(this), out + 10), "input");
        require(IERC20(path[1]).transfer(to, out), "output");
        amounts = new uint256[](2);
        amounts[0] = out + 10;
        amounts[1] = out;
    }
}

contract InexactAdapterRouter {
    function swapTokensForExactTokens(uint256 out, uint256, address[] calldata, address, uint256)
        external pure returns (uint256[] memory amounts)
    {
        amounts = new uint256[](2);
        amounts[0] = 1;
        amounts[1] = out;
    }
}

contract BaseUsdtAjopSwapAdapterTest {
    VmUsdtAdapter private constant vm = VmUsdtAdapter(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant BUYER = address(0xCAFE);
    BaseSaleTokenMock private usdt;
    BaseSaleTokenMock private ajop;
    AdapterTestSale private sale;
    AdapterTestRouter private router;
    BaseUsdtAjopSwapAdapter private adapter;

    function setUp() public {
        vm.chainId(8453);
        vm.warp(1000);
        BaseSaleTokenMock stable = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(stable).code);
        usdt = new BaseSaleTokenMock(6);
        ajop = new BaseSaleTokenMock(18);
        sale = new AdapterTestSale(address(ajop), USDC);
        router = new AdapterTestRouter();
        adapter = new BaseUsdtAjopSwapAdapter(address(usdt), address(sale), address(router));
        usdt.mint(BUYER, 2_000_000);
        BaseSaleTokenMock(USDC).mint(address(router), 2_000_000);
        ajop.mint(address(sale), 200 ether);
        vm.prank(BUYER);
        usdt.approve(address(adapter), 2_000_000);
    }

    function testAtomicPurchaseRefundsAndClearsAllowances() public {
        vm.prank(BUYER);
        uint256 spent = adapter.buyWithUsdt(100 ether, 2_000_000, 1100);
        require(spent == 1_000_010 && usdt.balanceOf(BUYER) == 999_990, "refund");
        require(ajop.balanceOf(BUYER) == 100 ether && IERC20(USDC).balanceOf(sale.treasury()) == 1_000_000, "delivery");
        require(usdt.allowance(address(adapter), address(router)) == 0 &&
            IERC20(USDC).allowance(address(adapter), address(sale)) == 0, "allowance");
    }

    function testPausedSaleRevertsSwapAndInput() public {
        sale.stop();
        vm.prank(BUYER);
        (bool ok,) = address(adapter).call(abi.encodeCall(adapter.buyWithUsdt, (100 ether, 2_000_000, 1100)));
        require(!ok && usdt.balanceOf(BUYER) == 2_000_000 && ajop.balanceOf(BUYER) == 0, "atomic revert");
        require(IERC20(USDC).balanceOf(sale.treasury()) == 0, "no payment");
    }

    function testRejectsExpiredAndInsufficientMaximum() public {
        vm.prank(BUYER);
        (bool expired,) = address(adapter).call(abi.encodeCall(adapter.buyWithUsdt, (100 ether, 2_000_000, 999)));
        vm.prank(BUYER);
        (bool tooLow,) = address(adapter).call(abi.encodeCall(adapter.buyWithUsdt, (100 ether, 1_000_000, 1100)));
        require(!expired && !tooLow && usdt.balanceOf(BUYER) == 2_000_000, "rejection");
    }

    function testRejectsRouterReportingOutputWithoutDelivering() public {
        InexactAdapterRouter bad = new InexactAdapterRouter();
        BaseUsdtAjopSwapAdapter other = new BaseUsdtAjopSwapAdapter(address(usdt), address(sale), address(bad));
        vm.prank(BUYER);
        usdt.approve(address(other), 2_000_000);
        vm.prank(BUYER);
        (bool ok,) = address(other).call(abi.encodeCall(other.buyWithUsdt, (100 ether, 2_000_000, 1100)));
        require(!ok && usdt.balanceOf(BUYER) == 2_000_000 && ajop.balanceOf(BUYER) == 0, "inexact output");
    }
}
