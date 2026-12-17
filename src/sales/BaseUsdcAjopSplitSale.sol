// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {BaseUsdcAjopSale} from "./BaseUsdcAjopSale.sol";
import {AjopUsdcProceedsVault} from "../launch/AjopUsdcProceedsVault.sol";

/// @notice Sale that allocates each received payment atomically to the proceeds vault.
contract BaseUsdcAjopSplitSale is BaseUsdcAjopSale {
    AjopUsdcProceedsVault public immutable proceedsVault;

    constructor(
        address ajop_, address vault_, address owner_, address unsoldRecipient_,
        uint64 startAt_, uint64 endAt_, uint256[] memory caps_, uint256[] memory rates_
    ) BaseUsdcAjopSale(ajop_, vault_, owner_, unsoldRecipient_, startAt_, endAt_, caps_, rates_) {
        AjopUsdcProceedsVault vault = AjopUsdcProceedsVault(vault_);
        proceedsVault = vault;
        _pause();
        emit SalePaused(msg.sender);
    }

    function _afterPayment(uint256 amount, uint256 ajopAmount) internal override {
        if (amount % 4 != 0 || ajopAmount != amount * 1e14) revert InvalidAmount();
        proceedsVault.allocate(amount);
    }
}