// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title Ajolopeso
/// @notice MXN-targeted ERC-20 whose supply is controlled by the reserve contract.
/// @dev This token is not independently stable. Reserve quality, oracle data, liquidity,
///      issuer risk, and applicable law determine whether redemption can be honored.
contract Ajolopeso is ERC20, AccessControl {
    address public reserveManager;

    error ZeroGovernance();
    error ReserveAlreadyConfigured();
    error ZeroReserveManager();
    error ReserveMustBeContract();
    error UnauthorizedReserve();

    event ReserveManagerConfigured(address indexed reserveManager);

    constructor(address governance_) ERC20("Ajolopeso", "AJOP") {
        if (governance_ == address(0)) revert ZeroGovernance();
        _grantRole(DEFAULT_ADMIN_ROLE, governance_);
    }

    /// @notice Configure the sole issuer/burner once before any issuance is enabled.
    function setReserveManager(address reserveManager_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (reserveManager != address(0)) revert ReserveAlreadyConfigured();
        if (reserveManager_ == address(0)) revert ZeroReserveManager();
        if (reserveManager_.code.length == 0) revert ReserveMustBeContract();
        reserveManager = reserveManager_;
        emit ReserveManagerConfigured(reserveManager_);
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != reserveManager || reserveManager == address(0)) revert UnauthorizedReserve();
        _mint(to, amount);
    }

    function burnFrom(address account, uint256 amount) external {
        if (msg.sender != reserveManager || reserveManager == address(0)) revert UnauthorizedReserve();
        _burn(account, amount);
    }
}
