// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unlaunched candidate: 100 AJOP per nominal USDC or USDT.
/// @dev Verify both canonical token addresses on the selected chain before deployment.
contract AjopUsdStablecoinDistributionProposal is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_SUPPLY = 42_000_000_000_000 ether;
    uint256 public constant OPERATOR_ALLOCATION = MAX_SUPPLY / 20;
    uint256 public constant SALE_ALLOCATION = MAX_SUPPLY - OPERATOR_ALLOCATION;
    uint256 public constant AJOP_PER_STABLECOIN = 100 ether;
    IERC20 public immutable usdc;
    IERC20 public immutable usdt;
    uint256 public immutable usdcUnit;
    uint256 public immutable usdtUnit;
    address public immutable treasury;
    uint256 public sold;

    error InvalidConfiguration();
    error UnsupportedAsset();
    error InvalidAmount();
    error InventoryExceeded();
    error IncorrectPayment();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed paymentAsset, uint256 ajopAmount, uint256 paid, uint256 totalSold);

    constructor(address operator_, address treasury_, address owner_, address usdc_, address usdt_)
        ERC20("Ajolopeso", "AJOP") Ownable(owner_)
    {
        if (operator_ == address(0) || operator_ == address(this) || treasury_ == address(0) ||
            treasury_ == address(this) || usdc_ == usdt_ || usdc_ == address(this) || usdt_ == address(this) ||
            usdc_.code.length == 0 || usdt_.code.length == 0) revert InvalidConfiguration();
        uint8 usdcDecimals = IERC20Metadata(usdc_).decimals();
        uint8 usdtDecimals = IERC20Metadata(usdt_).decimals();
        if (usdcDecimals > 18 || usdtDecimals > 18) revert InvalidConfiguration();
        treasury = treasury_;
        usdc = IERC20(usdc_);
        usdt = IERC20(usdt_);
        usdcUnit = 10 ** uint256(usdcDecimals);
        usdtUnit = 10 ** uint256(usdtDecimals);
        _mint(operator_, OPERATOR_ALLOCATION);
        _mint(address(this), SALE_ALLOCATION);
        _pause();
    }

    /// @notice Payment is rounded up to the next smallest unit of the selected token.
    function quote(address asset, uint256 amount) public view returns (uint256) {
        uint256 paymentUnit;
        if (asset == address(usdc)) paymentUnit = usdcUnit;
        else if (asset == address(usdt)) paymentUnit = usdtUnit;
        else revert UnsupportedAsset();
        return Math.mulDiv(amount, paymentUnit, AJOP_PER_STABLECOIN, Math.Rounding.Ceil);
    }

    function buy(address asset, uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        if (amount == 0) revert InvalidAmount();
        if (amount > SALE_ALLOCATION - sold) revert InventoryExceeded();
        uint256 payment = quote(asset, amount);
        if (payment > maxPayment) revert IncorrectPayment();
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(treasury);
        token.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = token.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        sold += amount;
        _transfer(address(this), msg.sender, amount);
        emit Purchased(msg.sender, asset, amount, payment, sold);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
