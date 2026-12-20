// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {BaseUsdcAjopSale} from "./BaseUsdcAjopSale.sol";
import {AjopUsdcProceedsVault} from "../launch/AjopUsdcProceedsVault.sol";

/// @notice Sale that allocates each received payment atomically to the proceeds vault.
contract BaseUsdcAjopSplitSale is BaseUsdcAjopSale {
    /// @notice Smallest purchasable AJOP amount in 18-decimal units.
    uint256 public constant MIN_PURCHASE_LOT = 4e14;
    AjopUsdcProceedsVault public immutable proceedsVault;

    constructor(
        address ajop_, address vault_, address owner_, address unsoldRecipient_,
        uint64 startAt_, uint64 endAt_, uint256[] memory caps_, uint256[] memory rates_
    ) BaseUsdcAjopSale(ajop_, vault_, owner_, unsoldRecipient_, startAt_, endAt_, caps_, rates_) {
        for (uint256 i; i < caps_.length; ++i) {
            if (rates_[i] != 100 || caps_[i] % MIN_PURCHASE_LOT != 0) revert InvalidAmount();
        }
        AjopUsdcProceedsVault vault = AjopUsdcProceedsVault(vault_);
        proceedsVault = vault;
        _pause();
        emit SalePaused(msg.sender);
    }

    /// @notice Quote only amounts that can settle into four exact USDC shares.
    function quoteTokens(uint256 ajopAmount) public view override returns (uint256 usdcCost) {
        if (ajopAmount % MIN_PURCHASE_LOT != 0) revert InvalidAmount();
        return super.quoteTokens(ajopAmount);
    }

    function _afterPayment(uint256 amount, uint256 ajopAmount) internal override {
        if (amount % 4 != 0 || ajopAmount != amount * 1e14) revert InvalidAmount();
        proceedsVault.allocate(amount);
    }
}
