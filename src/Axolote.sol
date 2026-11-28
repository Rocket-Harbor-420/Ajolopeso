// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title Axolote
/// @notice Capped ecosystem token sold in the support package; not AJOP collateral.
contract Axolote is ERC20, AccessControl {
    uint256 public immutable maxSupply;
    address public packageSale;

    error ZeroGovernance();
    error ZeroSupplyCap();
    error SaleAlreadyConfigured();
    error ZeroPackageSale();
    error PackageSaleMustBeContract();
    error UnauthorizedPackageSale();
    error CapExceeded(uint256 attemptedSupply, uint256 cap);

    event PackageSaleConfigured(address indexed packageSale);

    constructor(address governance_, uint256 maxSupply_) ERC20("Axolote", "AXO") {
        if (governance_ == address(0)) revert ZeroGovernance();
        if (maxSupply_ == 0) revert ZeroSupplyCap();
        maxSupply = maxSupply_;
        _grantRole(DEFAULT_ADMIN_ROLE, governance_);
    }

    /// @notice Configure the only package issuer once before opening sales.
    function setPackageSale(address packageSale_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (packageSale != address(0)) revert SaleAlreadyConfigured();
        if (packageSale_ == address(0)) revert ZeroPackageSale();
        if (packageSale_.code.length == 0) revert PackageSaleMustBeContract();
        packageSale = packageSale_;
        emit PackageSaleConfigured(packageSale_);
    }

    function mint(address to, uint256 amount) external {
        if (msg.sender != packageSale || packageSale == address(0)) revert UnauthorizedPackageSale();
        uint256 attemptedSupply = totalSupply() + amount;
        if (attemptedSupply > maxSupply) revert CapExceeded(attemptedSupply, maxSupply);
        _mint(to, amount);
    }
}
