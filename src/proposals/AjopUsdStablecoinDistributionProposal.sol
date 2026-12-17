// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unlaunched candidate for purchases using one approved USD stablecoin.
/// @dev The operator must verify the token address, network and price before deployment.
contract AjopUsdStablecoinDistributionProposal is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_SUPPLY = 42_000_000_000_000 ether;
    uint256 public constant OPERATOR_ALLOCATION = MAX_SUPPLY / 20;
    uint256 public constant SALE_ALLOCATION = MAX_SUPPLY - OPERATOR_ALLOCATION;
    IERC20 public immutable paymentToken;
    address public immutable treasury;
    uint256 public immutable priceUnitsPerLot;
    uint256 public immutable ajopUnitsPerLot;
    uint256 public sold;

    error InvalidConfiguration();
    error InvalidAmount();
    error InventoryExceeded();
    error IncorrectPayment();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed paymentAsset, uint256 ajopAmount, uint256 paid, uint256 totalSold);

    /// @param priceUnits_ Payment token smallest units per lot.
    /// @param lotUnits_ AJOP base units per lot (18 decimals).
    constructor(address operator_, address treasury_, address owner_, address paymentToken_, uint256 priceUnits_, uint256 lotUnits_)
        ERC20("Ajolopeso", "AJOP") Ownable(owner_)
    {
        if (operator_ == address(0) || operator_ == address(this) || treasury_ == address(0) ||
            treasury_ == address(this) || paymentToken_ == address(this) || paymentToken_.code.length == 0 ||
            priceUnits_ == 0 || lotUnits_ == 0) revert InvalidConfiguration();
        treasury = treasury_;
        paymentToken = IERC20(paymentToken_);
        priceUnitsPerLot = priceUnits_;
        ajopUnitsPerLot = lotUnits_;
        _mint(operator_, OPERATOR_ALLOCATION);
        _mint(address(this), SALE_ALLOCATION);
        _pause();
    }

    function quote(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, priceUnitsPerLot, ajopUnitsPerLot, Math.Rounding.Ceil);
    }

    function buy(uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        if (amount == 0) revert InvalidAmount();
        if (amount > SALE_ALLOCATION - sold) revert InventoryExceeded();
        uint256 payment = quote(amount);
        if (payment > maxPayment) revert IncorrectPayment();
        uint256 beforeBalance = paymentToken.balanceOf(treasury);
        paymentToken.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = paymentToken.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        sold += amount;
        _transfer(address(this), msg.sender, amount);
        emit Purchased(msg.sender, address(paymentToken), amount, payment, sold);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
