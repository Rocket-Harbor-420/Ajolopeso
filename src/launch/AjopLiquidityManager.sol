// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IUniswapV2Router {
    function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired,
        uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline)
        external returns (uint256 amountA, uint256 amountB, uint256 liquidity);
}

/// @notice Base Uniswap V2 adapter with bounded execution and deferred retries.
/// @dev The launch must separately fund this contract with AJOP. LP ownership is explicitly configured.
contract AjopLiquidityManager is ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public constant ROUTER = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    // Maximum deviation from the desired amounts. This candidate parameter
    // requires operator review before deployment.
    uint256 public constant MIN_FILL_BPS = 9900;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address public immutable binder;
    address public immutable lpRecipient;
    IERC20 public token;
    address public proceeds;
    uint256 public pendingUsdc;
    error InvalidConfiguration();
    error Unauthorized();
    error InexactLiquidity();
    event Bound(address indexed token, address indexed proceeds);
    event LiquidityAdded(uint256 ajop, uint256 usdc, uint256 lpTokens, address indexed recipient);
    event LiquidityQueued(uint256 amount, uint256 pending);
    event LiquidityDeferred(uint256 pending);

    constructor(address binder_, address lpRecipient_) {
        if (block.chainid != 8453 || binder_ == address(0) || lpRecipient_ == address(0) ||
            lpRecipient_ == address(this)) revert InvalidConfiguration();
        binder = binder_;
        lpRecipient = lpRecipient_;
    }

    function bind(address token_, address proceeds_) external {
        if (msg.sender != binder || address(token) != address(0)) revert Unauthorized();
        if (token_.code.length == 0 || proceeds_.code.length == 0) revert InvalidConfiguration();
        token = IERC20(token_);
        proceeds = proceeds_;
        emit Bound(token_, proceeds_);
    }

    function provide(uint256 usdcAmount) external nonReentrant {
        if (msg.sender != proceeds || address(token) == address(0) || usdcAmount == 0) revert Unauthorized();
        if (USDC.balanceOf(address(this)) < pendingUsdc + usdcAmount) revert InexactLiquidity();
        pendingUsdc += usdcAmount;
        emit LiquidityQueued(usdcAmount, pendingUsdc);
        _attempt();
    }

    /// @notice Retry queued liquidity. The caller cannot select amounts or recipients.
    function retry() external nonReentrant {
        if (pendingUsdc == 0) revert InexactLiquidity();
        _attempt();
    }

    function _attempt() private {
        // Isolate router failures so a changing pool price cannot halt purchases.
        try this.executePending() {
            if (pendingUsdc != 0) emit LiquidityDeferred(pendingUsdc);
        } catch { emit LiquidityDeferred(pendingUsdc); }
    }

    /// @dev Only the guarded entry points can invoke this atomic subcall.
    function executePending() external {
        if (msg.sender != address(this) || pendingUsdc == 0) revert Unauthorized();
        // Process only the portion covered by the available AJOP inventory.
        // Remaining USDC stays queued for a later permissionless retry.
        // 100 AJOP per USDC, with 18 AJOP and 6 USDC decimals.
        uint256 availableUsdc = token.balanceOf(address(this)) / 1e14;
        uint256 usdcAmount = pendingUsdc < availableUsdc ? pendingUsdc : availableUsdc;
        if (usdcAmount == 0) revert InexactLiquidity();
        uint256 ajopAmount = usdcAmount * 1e14;
        uint256 minAjop = (ajopAmount * MIN_FILL_BPS + 9999) / 10000;
        uint256 minUsdc = (usdcAmount * MIN_FILL_BPS + 9999) / 10000;
        uint256 beforeAjop = token.balanceOf(address(this));
        uint256 beforeUsdc = USDC.balanceOf(address(this));
        if (beforeAjop < ajopAmount || beforeUsdc < usdcAmount) revert InexactLiquidity();
        token.forceApprove(ROUTER, ajopAmount);
        USDC.forceApprove(ROUTER, usdcAmount);
        (uint256 usedAjop, uint256 usedUsdc, uint256 lp) = IUniswapV2Router(ROUTER).addLiquidity(
            address(token), address(USDC), ajopAmount, usdcAmount, minAjop, minUsdc,
            lpRecipient, block.timestamp + 60
        );
        token.forceApprove(ROUTER, 0);
        USDC.forceApprove(ROUTER, 0);
        if (usedAjop < minAjop || usedAjop > ajopAmount || usedUsdc < minUsdc ||
            usedUsdc > usdcAmount || lp == 0) revert InexactLiquidity();
        if (token.balanceOf(address(this)) != beforeAjop - usedAjop ||
            USDC.balanceOf(address(this)) != beforeUsdc - usedUsdc) revert InexactLiquidity();
        pendingUsdc -= usedUsdc;
        emit LiquidityAdded(usedAjop, usedUsdc, lp, lpRecipient);
    }
}
