// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Base USDC proceeds: 50% permanently retained, 25% projects, 25% team.
/// @dev There is no withdrawal, upgrade, or treasury recovery function.
contract AjopDirectProceedsVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address public immutable binder;
    address public immutable teamRecipient;
    address public immutable budgetVault;
    address public sale;
    uint256 public locked;

    error InvalidConfiguration();
    error Unauthorized();
    error InvalidReceipt();
    event SaleBound(address indexed sale);
    event Allocated(uint256 received, uint256 permanentlyLocked, uint256 team, uint256 budget);

    constructor(address teamRecipient_, address budgetVault_) {
        if (block.chainid != 8453 || teamRecipient_ == address(0) || teamRecipient_ == address(this) ||
            budgetVault_.code.length == 0 || teamRecipient_ == budgetVault_) revert InvalidConfiguration();
        binder = msg.sender;
        teamRecipient = teamRecipient_;
        budgetVault = budgetVault_;
    }

    /// @notice Bind the sale once during coordinated creation.
    function bindSale(address sale_) external {
        if (msg.sender != binder || sale != address(0)) revert Unauthorized();
        if (sale_.code.length == 0 || sale_ == address(this)) revert InvalidConfiguration();
        sale = sale_;
        emit SaleBound(sale_);
    }

    /// @notice Allocate the exact USDC received from the bound sale.
    function allocate(uint256 amount) external nonReentrant {
        if (msg.sender != sale || sale == address(0)) revert Unauthorized();
        // The sale quotes only multiples of four USDC atomic units.
        if (amount == 0 || amount % 4 != 0 || USDC.balanceOf(address(this)) < locked + amount) {
            revert InvalidReceipt();
        }
        uint256 quarter = amount / 4;
        locked += amount - 2 * quarter;
        USDC.safeTransfer(teamRecipient, quarter);
        USDC.safeTransfer(budgetVault, quarter);
        emit Allocated(amount, amount - 2 * quarter, quarter, quarter);
    }
}
