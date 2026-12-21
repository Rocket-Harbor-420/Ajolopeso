// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IAjopDaoLiquidityManager {
    function binder() external view returns (address);
    function bind(address token, address proceeds) external;
    function provide(uint256 usdcAmount) external;
}
interface IAjopDaoBudgetVault {
    function binder() external view returns (address);
    function bindToken(address token) external;
}

/// @notice Base USDC proceeds. The retained treasury has no withdrawal path.
contract AjopDaoPurchaseProceedsVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address public immutable binder;
    IAjopDaoLiquidityManager public immutable liquidityManager;
    address public immutable budgetVault;
    address public sale;
    uint256 public locked;
    error InvalidConfiguration();
    error Unauthorized();
    error InvalidReceipt();
    event SaleBound(address indexed sale);
    event DaoAllocated(uint256 received);
    event Allocated(uint256 received, uint256 permanentlyLocked, uint256 liquidity, uint256 budget);

    constructor(address liquidity_, address budget_) {
        if (block.chainid != 8453 || liquidity_.code.length == 0 || budget_.code.length == 0 ||
            liquidity_ == budget_) revert InvalidConfiguration();
        binder = msg.sender;
        liquidityManager = IAjopDaoLiquidityManager(liquidity_);
        budgetVault = budget_;
    }

    function bindSale(address sale_) external {
        if (msg.sender != binder || sale != address(0)) revert Unauthorized();
        if (sale_.code.length == 0) revert InvalidConfiguration();
        sale = sale_;
        emit SaleBound(sale_);
    }

    /// @notice The bound sale retains all USDC received for an approved DAO purchase.
    function allocateDao(uint256 amount) external nonReentrant {
        if (msg.sender != sale || sale == address(0)) revert Unauthorized();
        if (amount == 0 || USDC.balanceOf(address(this)) < locked + amount) revert InvalidReceipt();
        locked += amount;
        emit DaoAllocated(amount);
    }

    /// @notice The sale calls this after verifying the exact USDC receipt.
    /// @dev The manager queues liquidity when the router cannot execute within bounds.
    function allocate(uint256 amount) external nonReentrant {
        if (msg.sender != sale || sale == address(0)) revert Unauthorized();
        if (amount == 0 || amount % 4 != 0 || USDC.balanceOf(address(this)) < locked + amount) revert InvalidReceipt();
        uint256 quarter = amount / 4;
        locked += amount - 2 * quarter;
        USDC.safeTransfer(address(liquidityManager), quarter);
        USDC.safeTransfer(budgetVault, quarter);
        liquidityManager.provide(quarter);
        emit Allocated(amount, amount - 2 * quarter, quarter, quarter);
    }
}
