// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopProgressiveLaunchCoordinator} from "../src/launch/AjopProgressiveLaunchCoordinator.sol";
import {AjopLiquidityManager} from "../src/launch/AjopLiquidityManager.sol";
import {BaseUsdcAjopProgressiveSale} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";
import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface VmMatchedFork {
    function envOr(string calldata, string calldata) external returns (string memory);
    function envOr(string calldata, uint256) external returns (uint256);
    function createSelectFork(string calldata, uint256) external returns (uint256);
    function skip(bool) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
}
interface IV2MatchedRouter {
    function factory() external view returns (address);
    function swapExactTokensForTokens(uint256, uint256, address[] calldata, address, uint256)
        external returns (uint256[] memory);
}
interface IV2MatchedFactory { function getPair(address, address) external view returns (address); }

/// @notice Local fork only. Uses the Base router and factory with a local USDC mock.
contract AjopMatchedLiquidityForkTest {
    VmMatchedFork private constant vm = VmMatchedFork(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant ROUTER = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    address private constant LP = address(0x1111);
    address private constant BUYER = address(0xCAFE);
    address private constant TRADER = address(0xBEEF);

    function testMatchedPurchaseAgainstBaseRouter() public {
        string memory url = vm.envOr("BASE_MAINNET_RPC_URL", string(""));
        if (bytes(url).length == 0) { vm.skip(true); return; }
        vm.createSelectFork(url, vm.envOr("BASE_FORK_BLOCK", uint256(71_673_943)));
        require(block.chainid == 8453 && ROUTER.code.length != 0, "Base router missing");
        BaseSaleTokenMock implementation = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(implementation).code);

        AjopProgressiveLaunchCoordinator coordinator = new AjopProgressiveLaunchCoordinator(address(this));
        coordinator.launch(AjopProgressiveLaunchCoordinator.Config({
            operatorRecipient: address(0xA11CE), teamBeneficiary: address(0xA11CF), lpRecipient: LP,
            saleOwner: address(this), votingSeconds: 7 days, executionDelaySeconds: 2 days, quorumBps: 100
        }));
        AjolopesoProgressive token = AjolopesoProgressive(coordinator.token());
        BaseUsdcAjopProgressiveSale sale = BaseUsdcAjopProgressiveSale(coordinator.sale());
        AjopLiquidityManager liquidity = AjopLiquidityManager(coordinator.liquidity());
        sale.unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 200_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 200_000_000);
        vm.prank(BUYER);
        sale.buy(100_000_000, 10_000 ether, block.timestamp + 60);

        address pair = IV2MatchedFactory(IV2MatchedRouter(ROUTER).factory()).getPair(address(token), USDC);
        require(pair != address(0) && IERC20(pair).balanceOf(LP) > 0, "LP not created");
        require(liquidity.pendingUsdc() == 0, "initial liquidity deferred");
        require(token.balanceOf(BUYER) == 10_000 ether, "buyer allocation");
        require(token.totalSupply() == token.INITIAL_SUPPLY() + 12_500 ether, "matched issuance");
        require(BaseSaleTokenMock(USDC).balanceOf(coordinator.proceeds()) == 50_000_000, "treasury");
        require(BaseSaleTokenMock(USDC).balanceOf(coordinator.budget()) == 25_000_000, "budget");

        // Moving the real forked pool price can defer the next liquidity addition.
        BaseSaleTokenMock(USDC).mint(TRADER, 10_000_000);
        address[] memory path = new address[](2);
        path[0] = USDC;
        path[1] = address(token);
        vm.prank(TRADER);
        BaseSaleTokenMock(USDC).approve(ROUTER, 10_000_000);
        vm.prank(TRADER);
        IV2MatchedRouter(ROUTER).swapExactTokensForTokens(10_000_000, 0, path, TRADER, block.timestamp + 60);
        vm.prank(BUYER);
        sale.buy(100_000_000, 10_000 ether, block.timestamp + 60);
        require(token.balanceOf(BUYER) == 20_000 ether, "second purchase");
        require(liquidity.pendingUsdc() == 25_000_000, "price movement should defer liquidity");
        require(token.balanceOf(address(liquidity)) >= 2_500 ether, "queue inventory");
    }
}
