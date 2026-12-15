// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev The approved sale must count only successfully settled token purchases.
interface IAjopPaidSale {
    function ajop() external view returns (address);
    function totalSold() external view returns (uint256);
    function totalSaleInventory() external view returns (uint256);
}

/// @title AjopSaleMilestoneVault
/// @notice Holds three 10% tranches of a fixed token supply until paid sales
///         reach the explicitly configured thresholds in AJOP base units.
/// @dev Candidate for the Base launch. The operator must approve the sale,
///      thresholds, beneficiaries and deployment sequence before deployment.
///      External refunds do not reduce the sale's on-chain totalSold counter.
contract AjopSaleMilestoneVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BASE_CHAIN_ID = 8453;
    IERC20 public immutable token;
    IAjopPaidSale public immutable sale;
    uint256 public immutable supplyAtDeployment;
    uint256 public immutable trancheAmount;
    uint256[3] public thresholds;
    address[3] public beneficiaries;
    bool[3] public released;
    uint256 public releasedCount;

    error WrongChain();
    error InvalidConfiguration();
    error InvalidTranche();
    error AlreadyReleased();
    error MilestoneNotReached();
    error VaultNotFunded();
    error SupplyChanged();
    error InexactTransfer();

    event TrancheReleased(uint256 indexed tranche, address indexed beneficiary, uint256 amount, uint256 paidSold);

    constructor(address token_, address sale_, uint256[3] memory thresholds_, address[3] memory beneficiaries_) {
        if (block.chainid != BASE_CHAIN_ID) revert WrongChain();
        if (token_.code.length == 0 || sale_.code.length == 0) revert InvalidConfiguration();
        IERC20 asset = IERC20(token_);
        IAjopPaidSale source = IAjopPaidSale(sale_);
        if (source.ajop() != token_) revert InvalidConfiguration();
        uint256 supply = asset.totalSupply();
        if (supply == 0 || supply % 100 != 0) revert InvalidConfiguration();
        uint256 inventory = source.totalSaleInventory();
        uint256 tranche = supply / 10;
        if (inventory == 0 || inventory > supply - 3 * tranche) revert InvalidConfiguration();
        for (uint256 i; i < 3; ++i) {
            if (thresholds_[i] == 0 || thresholds_[i] > inventory ||
                (i > 0 && thresholds_[i] <= thresholds_[i - 1]) ||
                beneficiaries_[i] == address(0) || beneficiaries_[i] == address(this)) {
                revert InvalidConfiguration();
            }
        }
        token = asset;
        sale = source;
        supplyAtDeployment = supply;
        trancheAmount = tranche;
        thresholds = thresholds_;
        beneficiaries = beneficiaries_;
    }

    /// @notice Anyone may release a reached tranche to its fixed beneficiary.
    function release(uint256 tranche) external nonReentrant {
        if (tranche >= 3) revert InvalidTranche();
        if (released[tranche]) revert AlreadyReleased();
        if (token.totalSupply() != supplyAtDeployment) revert SupplyChanged();
        uint256 sold = sale.totalSold();
        if (sold < thresholds[tranche]) revert MilestoneNotReached();
        if (token.balanceOf(address(this)) < trancheAmount * (3 - releasedCount)) revert VaultNotFunded();
        address beneficiary = beneficiaries[tranche];
        released[tranche] = true;
        ++releasedCount;
        uint256 beforeBalance = token.balanceOf(beneficiary);
        token.safeTransfer(beneficiary, trancheAmount);
        if (token.balanceOf(beneficiary) != beforeBalance + trancheAmount) revert InexactTransfer();
        emit TrancheReleased(tranche, beneficiary, trancheAmount, sold);
    }
}
