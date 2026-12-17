// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Review candidate for a fixed-supply, fixed-rate primary distribution.
/// @dev Deployment parameters and token addresses require operator approval.
contract AjopStablecoinDistribution is ERC20, Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_SUPPLY = 42_000_000_000_000 ether;
    uint256 public constant OPERATOR_ALLOCATION = MAX_SUPPLY / 20;
    uint256 public constant SALE_ALLOCATION = MAX_SUPPLY - OPERATOR_ALLOCATION;
    uint256 public constant AJOP_PER_STABLECOIN = 100 ether;

    struct Config {
        uint256 chainId;
        address operator;
        address treasury;
        address owner;
        address unsoldRecipient;
        address usdc;
        address usdt;
        uint8 usdcDecimals;
        uint8 usdtDecimals;
        uint64 startsAt;
        uint64 endsAt;
    }

    IERC20 public immutable usdc;
    IERC20 public immutable usdt;
    uint256 public immutable usdcUnit;
    uint256 public immutable usdtUnit;
    address public immutable treasury;
    address public immutable unsoldRecipient;
    uint64 public immutable startsAt;
    uint64 public immutable endsAt;
    uint256 public sold;
    bool public closed;

    error InvalidConfiguration();
    error InvalidAmount();
    error UnsupportedAsset();
    error SaleNotOpen();
    error InventoryExceeded();
    error IncorrectPayment();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed asset, uint256 ajopAmount, uint256 paid, uint256 totalSold);
    event SaleClosed();
    event UnsoldRecovered(address indexed recipient, uint256 amount);

    constructor(Config memory c) ERC20("Ajolopeso", "AJOP") Ownable(c.owner) {
        if (c.chainId == 0 || block.chainid != c.chainId || c.operator == address(0) || c.operator == address(this)
            || c.treasury == address(0) || c.treasury == address(this) || c.owner == address(this)
            || c.unsoldRecipient == address(0) || c.unsoldRecipient == address(this)
            || c.usdc == c.usdt || c.usdc == address(this) || c.usdt == address(this)
            || c.operator == c.usdc || c.operator == c.usdt || c.treasury == c.usdc || c.treasury == c.usdt
            || c.owner == c.usdc || c.owner == c.usdt || c.unsoldRecipient == c.usdc || c.unsoldRecipient == c.usdt
            || c.usdc.code.length == 0 || c.usdt.code.length == 0 || c.usdcDecimals > 18 || c.usdtDecimals > 18
            || c.startsAt <= block.timestamp || c.endsAt <= c.startsAt) revert InvalidConfiguration();
        if (IERC20Metadata(c.usdc).decimals() != c.usdcDecimals || IERC20Metadata(c.usdt).decimals() != c.usdtDecimals) {
            revert InvalidConfiguration();
        }
        usdc = IERC20(c.usdc);
        usdt = IERC20(c.usdt);
        usdcUnit = 10 ** uint256(c.usdcDecimals);
        usdtUnit = 10 ** uint256(c.usdtDecimals);
        treasury = c.treasury;
        unsoldRecipient = c.unsoldRecipient;
        startsAt = c.startsAt;
        endsAt = c.endsAt;
        _mint(c.operator, OPERATOR_ALLOCATION);
        _mint(address(this), SALE_ALLOCATION);
        _pause();
    }

    function quote(address asset, uint256 amount) public view returns (uint256) {
        uint256 unit;
        if (asset == address(usdc)) unit = usdcUnit;
        else if (asset == address(usdt)) unit = usdtUnit;
        else revert UnsupportedAsset();
        return Math.mulDiv(amount, unit, AJOP_PER_STABLECOIN, Math.Rounding.Ceil);
    }

    function buy(address asset, uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        if (closed || block.timestamp < startsAt || block.timestamp >= endsAt) revert SaleNotOpen();
        if (amount == 0 || msg.sender == treasury) revert InvalidAmount();
        if (amount > SALE_ALLOCATION - sold || balanceOf(address(this)) < SALE_ALLOCATION - sold) revert InventoryExceeded();
        uint256 payment = quote(asset, amount);
        if (payment > maxPayment) revert IncorrectPayment();
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(treasury);
        sold += amount;
        token.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = token.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        _transfer(address(this), msg.sender, amount);
        emit Purchased(msg.sender, asset, amount, payment, sold);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner {
        if (closed || block.timestamp < startsAt || block.timestamp >= endsAt) revert SaleNotOpen();
        _unpause();
    }

    function transferOwnership(address newOwner) public override onlyOwner {
        if (newOwner == address(this)) revert InvalidConfiguration();
        super.transferOwnership(newOwner);
    }

    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }

    /// @notice After expiry anyone can return remaining AJOP to the fixed recipient.
    /// @dev Repeated calls also recover tokens subsequently sent to this contract.
    function recoverUnsold() external nonReentrant {
        if (block.timestamp < endsAt) revert SaleNotOpen();
        if (!closed) {
            closed = true;
            if (!paused()) _pause();
            emit SaleClosed();
        }
        uint256 amount = balanceOf(address(this));
        if (amount != 0) {
            _transfer(address(this), unsoldRecipient, amount);
            emit UnsoldRecovered(unsoldRecipient, amount);
        }
    }
}
