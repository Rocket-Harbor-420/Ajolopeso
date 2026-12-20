// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IProgressiveSupply is IERC20 { function sale() external view returns (address); }

/// @notice Holds the team's initial allocation until all sale tokens have been minted.
/// @dev There is no early release, administrative withdrawal, or cancellation path.
contract AjopTeamDistributionVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IProgressiveSupply public immutable token;
    address public immutable beneficiary;
    uint256 public immutable allocation;
    uint256 public immutable finalSupply;
    bool public released;

    error InvalidConfiguration();
    error DistributionIncomplete();
    error AlreadyReleased();
    event Released(address indexed beneficiary, uint256 amount);

    constructor(IProgressiveSupply token_, address beneficiary_, uint256 allocation_, uint256 finalSupply_) {
        if (address(token_) == address(0) || beneficiary_ == address(0) || beneficiary_ == address(this) ||
            allocation_ == 0 || finalSupply_ == 0) revert InvalidConfiguration();
        token = token_;
        beneficiary = beneficiary_;
        allocation = allocation_;
        finalSupply = finalSupply_;
    }

    /// @notice Anyone can trigger delivery to the fixed beneficiary after full distribution.
    function release() external nonReentrant {
        if (released) revert AlreadyReleased();
        if (token.sale() == address(0) || token.totalSupply() != finalSupply) revert DistributionIncomplete();
        released = true;
        IERC20(address(token)).safeTransfer(beneficiary, allocation);
        emit Released(beneficiary, allocation);
    }
}
