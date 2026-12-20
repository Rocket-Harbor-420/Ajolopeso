// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IV2Router {
    function factory() external view returns (address);
    function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired,
        uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline)
        external returns (uint256 amountA, uint256 amountB, uint256 liquidity);
}
interface IV2Factory {
    function getPair(address a, address b) external view returns (address);
}
interface IV2Pair {
    function token0() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
}
interface IAjopLiquidityHook {
    function onPurchase(address asset) external;
}
interface IAjopSaleIdentity {
    function liquidityReceiver() external view returns (address);
    function usdc() external view returns (address);
    function usdt() external view returns (address);
}

/// @notice Adds already-issued AJOP and allocated stablecoins to a fixed Uniswap V2-compatible router.
/// @dev No minting, swaps, arbitrary calls or withdrawals. LP tokens go to the fixed recipient.
contract AjopLiquidityManager is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IV2Router public immutable router;
    address public immutable lpRecipient;
    address public immutable usdc;
    address public immutable usdt;
    uint256 public immutable usdcUnit;
    uint256 public immutable usdtUnit;
    uint256 public immutable maxStablePerCallUsd;
    IERC20 public ajop;
    uint256 public constant RATE = 100 ether;
    uint256 public constant PRICE_TOLERANCE_BPS = 500;
    uint256 public constant SLIPPAGE_BPS = 100;
    uint256 private constant BPS = 10_000;

    error InvalidConfiguration();
    error InvalidAsset();
    error NotBound();
    error PoolNotReady();
    error PriceOutsideBounds();
    error InsufficientAssets();
    error OnlySale();
    event Bound(address indexed sale);
    event LiquidityAdded(address indexed stable, uint256 stableAmount, uint256 ajopAmount, uint256 lpTokens);
    event Deferred(address indexed stable);

    constructor(address owner_, address router_, address lpRecipient_, address usdc_, address usdt_, uint256 maxUsd_)
        Ownable(owner_)
    {
        if (router_.code.length == 0 || lpRecipient_ == address(0) || usdc_ == usdt_ ||
            usdc_.code.length == 0 || usdt_.code.length == 0 || maxUsd_ == 0 || maxUsd_ > 1_000_000_000_000) revert InvalidConfiguration();
        uint8 d1 = IERC20Metadata(usdc_).decimals();
        uint8 d2 = IERC20Metadata(usdt_).decimals();
        if (d1 < 2 || d1 > 18 || d2 < 2 || d2 > 18) revert InvalidConfiguration();
        router = IV2Router(router_);
        lpRecipient = lpRecipient_;
        usdc = usdc_;
        usdt = usdt_;
        usdcUnit = 10 ** uint256(d1);
        usdtUnit = 10 ** uint256(d2);
        maxStablePerCallUsd = maxUsd_;
    }

    /// @notice Bind once, after deploying the sale with this manager as liquidityReceiver.
    function bindSale(address sale) external onlyOwner {
        if (address(ajop) != address(0) || sale.code.length == 0) revert InvalidConfiguration();
        IAjopSaleIdentity candidate = IAjopSaleIdentity(sale);
        if (candidate.liquidityReceiver() != address(this) || candidate.usdc() != usdc ||
            candidate.usdt() != usdt) revert InvalidConfiguration();
        ajop = IERC20(sale);
        emit Bound(sale);
    }

    function unit(address asset) public view returns (uint256) {
        if (asset == usdc) return usdcUnit;
        if (asset == usdt) return usdtUnit;
        revert InvalidAsset();
    }

    /// @notice The sale transfers its liquidity allocation before calling this hook.
    function onPurchase(address asset) external {
        if (msg.sender != address(ajop) || address(ajop) == address(0)) revert OnlySale();
        unit(asset);
        try this.process(asset) {} catch { emit Deferred(asset); }
    }

    /// @notice Bootstrap an empty pool at the nominal ratio with assets already held here.
    /// @dev The owner must review the pool and seed amounts before calling.
    function seed(address asset, uint256 stableAmount) external onlyOwner nonReentrant {
        if (address(ajop) == address(0)) revert NotBound();
        uint256 u = unit(asset);
        if (stableAmount == 0 || stableAmount > maxStablePerCallUsd * u) revert InsufficientAssets();
        address pair = IV2Factory(router.factory()).getPair(asset, address(ajop));
        if (pair != address(0)) {
            (uint112 r0, uint112 r1,) = IV2Pair(pair).getReserves();
            if (r0 != 0 || r1 != 0) revert PoolNotReady();
        }
        uint256 ajopAmount = Math.mulDiv(stableAmount, RATE, u);
        _add(asset, stableAmount, ajopAmount);
    }

    /// @notice Retry deferred allocations. Existing pool price must stay near the nominal reference.
    function process(address asset) external nonReentrant {
        if (address(ajop) == address(0)) revert NotBound();
        uint256 u = unit(asset);
        address pair = IV2Factory(router.factory()).getPair(asset, address(ajop));
        if (pair == address(0)) revert PoolNotReady();
        (uint112 r0, uint112 r1,) = IV2Pair(pair).getReserves();
        if (r0 == 0 || r1 == 0) revert PoolNotReady();
        address first = IV2Pair(pair).token0();
        if (first != asset && first != address(ajop)) revert PoolNotReady();
        uint256 stableReserve = first == asset ? r0 : r1;
        uint256 ajopReserve = first == asset ? r1 : r0;
        uint256 rate = Math.mulDiv(ajopReserve, u, stableReserve);
        if (rate < RATE * (BPS - PRICE_TOLERANCE_BPS) / BPS ||
            rate > RATE * (BPS + PRICE_TOLERANCE_BPS) / BPS) revert PriceOutsideBounds();

        uint256 stableAmount = Math.min(IERC20(asset).balanceOf(address(this)), maxStablePerCallUsd * u);
        uint256 availableAjop = ajop.balanceOf(address(this));
        stableAmount = Math.min(stableAmount, Math.mulDiv(availableAjop, stableReserve, ajopReserve));
        uint256 ajopAmount = Math.mulDiv(stableAmount, ajopReserve, stableReserve);
        if (stableAmount == 0 || ajopAmount == 0) revert InsufficientAssets();
        _add(asset, stableAmount, ajopAmount);
    }

    function _add(address asset, uint256 stableAmount, uint256 ajopAmount) private {
        IERC20 stable = IERC20(asset);
        if (stableAmount == 0 || ajopAmount == 0 ||
            stable.balanceOf(address(this)) < stableAmount || ajop.balanceOf(address(this)) < ajopAmount)
            revert InsufficientAssets();
        stable.forceApprove(address(router), stableAmount);
        ajop.forceApprove(address(router), ajopAmount);
        (uint256 usedStable, uint256 usedAjop, uint256 lp) = router.addLiquidity(
            asset, address(ajop), stableAmount, ajopAmount,
            Math.mulDiv(stableAmount, BPS - SLIPPAGE_BPS, BPS),
            Math.mulDiv(ajopAmount, BPS - SLIPPAGE_BPS, BPS),
            lpRecipient, block.timestamp + 120);
        stable.forceApprove(address(router), 0);
        ajop.forceApprove(address(router), 0);
        emit LiquidityAdded(asset, usedStable, usedAjop, lp);
    }
}
