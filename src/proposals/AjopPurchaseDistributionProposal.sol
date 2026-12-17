// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Local candidate for a single issuance and purchase-only distribution.
/// @dev The fixed issuance model and fixed prices are design assumptions requiring approval.
///      No production deployment or token sale is authorized by this source.
contract AjopPurchaseDistributionProposal is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant UNIT = 1 ether;
    uint256 public constant OPERATOR_BPS = 500;
    uint256 public constant BPS = 10_000;

    IERC20 public immutable stablecoin;
    address payable public immutable treasury;
    uint256 public immutable distribution;
    uint256 public immutable saleAllocation;
    // Payment amounts in the stablecoin's smallest units and in wei per 1 AJOP.
    uint256 public immutable stablecoinPrice;
    uint256 public immutable ethPrice;
    uint256 public sold;

    error InvalidConfiguration();
    error InvalidAmount();
    error InventoryExceeded();
    error PaymentExceeded();
    error IncorrectPayment();
    error TreasuryTransferFailed();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed paymentAsset, uint256 ajopAmount, uint256 paid, uint256 totalSold);

    constructor(
        uint256 distribution_, address operator_, address payable treasury_, address owner_,
        address stablecoin_, uint256 stablecoinPrice_, uint256 ethPrice_
    ) ERC20("Ajolopeso", "AJOP") Ownable(owner_) {
        if (distribution_ == 0 || distribution_ % 20 != 0 || operator_ == address(0) ||
            operator_ == address(this) || treasury_ == address(0) || treasury_ == address(this) ||
            stablecoin_.code.length == 0 || stablecoin_ == address(this) || stablecoinPrice_ == 0 || ethPrice_ == 0) {
            revert InvalidConfiguration();
        }
        distribution = distribution_;
        uint256 operatorAmount = Math.mulDiv(distribution_, OPERATOR_BPS, BPS);
        saleAllocation = distribution_ - operatorAmount;
        stablecoin = IERC20(stablecoin_);
        treasury = treasury_;
        stablecoinPrice = stablecoinPrice_;
        ethPrice = ethPrice_;
        _mint(operator_, operatorAmount);
        _mint(address(this), saleAllocation);
    }

    function quoteStablecoin(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, stablecoinPrice, UNIT, Math.Rounding.Ceil);
    }

    function quoteEth(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, ethPrice, UNIT, Math.Rounding.Ceil);
    }

    function buyWithStablecoin(uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        _checkInventory(amount);
        uint256 payment = quoteStablecoin(amount);
        if (payment > maxPayment) revert PaymentExceeded();
        uint256 beforeBalance = stablecoin.balanceOf(treasury);
        stablecoin.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = stablecoin.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        _deliver(amount);
        emit Purchased(msg.sender, address(stablecoin), amount, payment, sold);
    }

    function buyWithEth(uint256 amount) external payable whenNotPaused nonReentrant {
        _checkInventory(amount);
        uint256 payment = quoteEth(amount);
        if (msg.value != payment) revert IncorrectPayment();
        (bool success,) = treasury.call{value: payment}("");
        if (!success) revert TreasuryTransferFailed();
        _deliver(amount);
        emit Purchased(msg.sender, address(0), amount, payment, sold);
    }

    function _checkInventory(uint256 amount) private view {
        if (amount == 0) revert InvalidAmount();
        if (amount > saleAllocation - sold) revert InventoryExceeded();
    }

    function _deliver(uint256 amount) private {
        sold += amount;
        _transfer(address(this), msg.sender, amount);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
