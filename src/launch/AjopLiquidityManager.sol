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

/// @notice Candidate Base Uniswap V2 adapter. It supplies exactly the sale-price ratio or reverts.
/// @dev The launch must separately fund this contract with AJOP. LP ownership is explicitly configured.
contract AjopLiquidityManager is ReentrancyGuard {
    using SafeERC20 for IERC20;
    address public constant ROUTER = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address public immutable binder;
    address public immutable lpRecipient;
    IERC20 public token;
    address public proceeds;
    error InvalidConfiguration();
    error Unauthorized();
    error InexactLiquidity();
    event Bound(address indexed token, address indexed proceeds);
    event LiquidityAdded(uint256 ajop, uint256 usdc, uint256 lpTokens, address indexed recipient);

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
        // 100 AJOP per USDC, with 18 AJOP and 6 USDC decimals.
        uint256 ajopAmount = usdcAmount * 1e14;
        token.forceApprove(ROUTER, ajopAmount);
        USDC.forceApprove(ROUTER, usdcAmount);
        (uint256 usedAjop, uint256 usedUsdc, uint256 lp) = IUniswapV2Router(ROUTER).addLiquidity(
            address(token), address(USDC), ajopAmount, usdcAmount, ajopAmount, usdcAmount,
            lpRecipient, block.timestamp + 60
        );
        token.forceApprove(ROUTER, 0);
        USDC.forceApprove(ROUTER, 0);
        if (usedAjop != ajopAmount || usedUsdc != usdcAmount || lp == 0) revert InexactLiquidity();
        emit LiquidityAdded(usedAjop, usedUsdc, lp, lpRecipient);
    }
}