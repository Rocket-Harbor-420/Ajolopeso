// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title BaseUsdcAjopSale
/// @notice Non-custodial, fixed-window primary sale that accepts native Base USDC
///         and transfers pre-minted AJOP inventory to the buyer.
/// @dev Provisional code. It does not set supply allocation, legal terms, refunds,
///      staking, milestone vesting, or an AJOP market price. Rates and tier caps are
///      immutable constructor inputs. The owner can pause, but cannot change terms,
///      redirect USDC, or mint AJOP. Unsold inventory is recoverable only after close
///      to an immutable reserve address. This candidate is not deployed; once published,
///      its source code and transactions can be inspected by anyone on the public network.
contract BaseUsdcAjopSale is Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BASE_CHAIN_ID = 8453;
    uint8 public constant BASE_USDC_DECIMALS = 6;
    uint8 public constant AJOP_DECIMALS = 18;
    uint256 public constant MAX_TIERS = 8;
    address public constant BASE_USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    struct Tier {
        uint256 cap;
        uint256 sold;
        uint256 ajopPerUsdc;
    }

    IERC20 public immutable ajop;
    address public immutable treasury;
    address public immutable unsoldRecipient;
    uint64 public immutable saleStartsAt;
    uint64 public immutable saleEndsAt;
    uint256 public immutable totalSaleInventory;
    Tier[] private _tiers;
    uint256 public totalSold;
    bool public unsoldRecovered;

    error WrongChain(uint256 actualChainId);
    error InvalidAddress();
    error InvalidUsdcDecimals(uint8 actualDecimals);
    error InvalidAjopDecimals(uint8 actualDecimals);
    error InvalidSaleWindow();
    error InvalidTierCount(uint256 count);
    error InvalidTier(uint256 index);
    error InvalidAmount();
    error SaleNotOpen(uint256 timestamp);
    error SaleInventoryNotFunded(uint256 balance, uint256 required);
    error InsufficientSaleInventory(uint256 requested, uint256 remaining);
    error MaxUsdcExceeded(uint256 maximum, uint256 required);
    error TreasuryCannotBuy();
    error IncorrectUsdcReceipt(uint256 expected, uint256 actual);
    error IncorrectAjopDelivery(uint256 expected, uint256 actual);
    error OwnershipRenunciationDisabled();
    error UnsoldAlreadyRecovered();

    event Purchased(
        address indexed buyer,
        address indexed treasury,
        uint256 ajopAmount,
        uint256 usdcAmount,
        uint256 totalSoldAfter
    );
    event SalePaused(address indexed account);
    event SaleUnpaused(address indexed account);
    event UnsoldRecovered(address indexed recipient, uint256 amount);

    /// @param treasury_ Fixed recipient of sale USDC. It must be an operator-controlled
    ///        project treasury; this contract never holds sale proceeds.
    /// @param owner_ Address allowed to pause/unpause. Prefer an operator-controlled
    ///        multisig with documented recovery.
    /// @param unsoldRecipient_ Fixed destination for unsold AJOP after the sale window.
    ///        Use an operator-controlled reserve/vesting contract selected before deployment.
    /// @param startAt_ Inclusive sale opening timestamp.
    /// @param endAt_ Exclusive sale closing timestamp.
    /// @param tierCaps_ Maximum AJOP amounts in base units for each price tier.
    /// @param ajopPerUsdc_ Whole AJOP per one whole USDC for the corresponding tier.
    constructor(
        address ajop_,
        address treasury_,
        address owner_,
        address unsoldRecipient_,
        uint64 startAt_,
        uint64 endAt_,
        uint256[] memory tierCaps_,
        uint256[] memory ajopPerUsdc_
    ) Ownable(owner_) {
        if (block.chainid != BASE_CHAIN_ID) revert WrongChain(block.chainid);
        if (ajop_ == address(0) || treasury_ == address(0) || owner_ == address(0)
            || unsoldRecipient_ == address(0)) {
            revert InvalidAddress();
        }
        if (ajop_ == BASE_USDC || treasury_ == address(this) || unsoldRecipient_ == address(this)) {
            revert InvalidAddress();
        }
        if (IERC20Metadata(BASE_USDC).decimals() != BASE_USDC_DECIMALS) {
            revert InvalidUsdcDecimals(IERC20Metadata(BASE_USDC).decimals());
        }
        if (IERC20Metadata(ajop_).decimals() != AJOP_DECIMALS) {
            revert InvalidAjopDecimals(IERC20Metadata(ajop_).decimals());
        }
        if (startAt_ <= block.timestamp || endAt_ <= startAt_) revert InvalidSaleWindow();
        if (tierCaps_.length == 0 || tierCaps_.length > MAX_TIERS || tierCaps_.length != ajopPerUsdc_.length) {
            revert InvalidTierCount(tierCaps_.length);
        }

        uint256 inventory;
        for (uint256 i; i < tierCaps_.length; ++i) {
            uint256 cap = tierCaps_[i];
            uint256 rate = ajopPerUsdc_[i];
            if (cap == 0 || rate == 0 || rate > type(uint256).max / (10 ** AJOP_DECIMALS)) {
                revert InvalidTier(i);
            }
            inventory += cap;
            _tiers.push(Tier({cap: cap, sold: 0, ajopPerUsdc: rate}));
        }

        ajop = IERC20(ajop_);
        treasury = treasury_;
        unsoldRecipient = unsoldRecipient_;
        saleStartsAt = startAt_;
        saleEndsAt = endAt_;
        totalSaleInventory = inventory;
    }

    function tierCount() external view returns (uint256) {
        return _tiers.length;
    }

    function tiers(uint256 index) external view returns (uint256 cap, uint256 sold, uint256 ajopPerUsdc) {
        Tier storage tier = _tiers[index];
        return (tier.cap, tier.sold, tier.ajopPerUsdc);
    }

    /// @notice Quotes the stablecoin cost for an exact AJOP quantity, consuming the
    ///         current tier first and then later tiers. Costs round up to USDC's 6-decimal unit.
    function quoteTokens(uint256 ajopAmount) public view virtual returns (uint256 usdcCost) {
        (usdcCost,) = _calculateQuote(ajopAmount);
    }

    /// @notice Buys an exact AJOP quantity. Buyer must approve no more than maxUsdcIn.
    ///         USDC moves directly from buyer to the immutable treasury; AJOP is delivered
    ///         from pre-funded inventory. A failed leg reverts the whole transaction.
    function buyTokens(uint256 ajopAmount, uint256 maxUsdcIn)
        external
        whenNotPaused
        nonReentrant
        returns (uint256 usdcCost)
    {
        if (block.timestamp < saleStartsAt || block.timestamp >= saleEndsAt) {
            revert SaleNotOpen(block.timestamp);
        }
        if (msg.sender == treasury) revert TreasuryCannotBuy();
        if (ajopAmount == 0) revert InvalidAmount();

        uint256 remainingInventory = totalSaleInventory - totalSold;
        uint256 availableAjop = ajop.balanceOf(address(this));
        if (availableAjop < remainingInventory) {
            revert SaleInventoryNotFunded(availableAjop, remainingInventory);
        }

        uint256[] memory portions;
        (usdcCost, portions) = _calculateQuote(ajopAmount);
        if (usdcCost > maxUsdcIn) revert MaxUsdcExceeded(maxUsdcIn, usdcCost);

        for (uint256 i; i < _tiers.length; ++i) {
            uint256 portion = portions[i];
            if (portion != 0) _tiers[i].sold += portion;
        }
        totalSold += ajopAmount;

        IERC20 usdc = IERC20(BASE_USDC);
        uint256 treasuryBefore = usdc.balanceOf(treasury);
        usdc.safeTransferFrom(msg.sender, treasury, usdcCost);
        uint256 treasuryAfter = usdc.balanceOf(treasury);
        uint256 received = treasuryAfter >= treasuryBefore ? treasuryAfter - treasuryBefore : 0;
        if (received != usdcCost) revert IncorrectUsdcReceipt(usdcCost, received);
        _afterPayment(usdcCost, ajopAmount);

        uint256 buyerBefore = ajop.balanceOf(msg.sender);
        ajop.safeTransfer(msg.sender, ajopAmount);
        uint256 buyerAfter = ajop.balanceOf(msg.sender);
        uint256 delivered = buyerAfter >= buyerBefore ? buyerAfter - buyerBefore : 0;
        if (delivered != ajopAmount) revert IncorrectAjopDelivery(ajopAmount, delivered);

        emit Purchased(msg.sender, treasury, ajopAmount, usdcCost, totalSold);
    }

    /// @dev Extension point for an atomic proceeds allocation after receipt.
    function _afterPayment(uint256, uint256) internal virtual {}

    function pause() external onlyOwner {
        _pause();
        emit SalePaused(msg.sender);
    }

    function unpause() external onlyOwner {
        _unpause();
        emit SaleUnpaused(msg.sender);
    }

    /// @dev Keep an owner available to pause the sale for its full immutable window.
    function renounceOwnership() public view override onlyOwner {
        revert OwnershipRenunciationDisabled();
    }

    /// @notice Anyone may return the unsold inventory after the immutable sale window
    ///         to the immutable reserve/vesting destination. This cannot move sale proceeds.
    function recoverUnsold() external nonReentrant {
        if (block.timestamp < saleEndsAt) revert SaleNotOpen(block.timestamp);
        if (unsoldRecovered) revert UnsoldAlreadyRecovered();
        uint256 amount = totalSaleInventory - totalSold;
        if (amount == 0) revert InvalidAmount();
        unsoldRecovered = true;
        uint256 recipientBefore = ajop.balanceOf(unsoldRecipient);
        ajop.safeTransfer(unsoldRecipient, amount);
        uint256 recipientAfter = ajop.balanceOf(unsoldRecipient);
        uint256 received = recipientAfter >= recipientBefore ? recipientAfter - recipientBefore : 0;
        if (received != amount) revert IncorrectAjopDelivery(amount, received);
        emit UnsoldRecovered(unsoldRecipient, amount);
    }

    function _calculateQuote(uint256 ajopAmount)
        private
        view
        returns (uint256 usdcCost, uint256[] memory portions)
    {
        if (ajopAmount == 0) revert InvalidAmount();
        uint256 remaining = ajopAmount;
        uint256 totalRemaining;
        portions = new uint256[](_tiers.length);

        for (uint256 i; i < _tiers.length && remaining != 0; ++i) {
            Tier storage tier = _tiers[i];
            uint256 tierRemaining = tier.cap - tier.sold;
            totalRemaining += tierRemaining;
            if (tierRemaining == 0) continue;

            uint256 portion = remaining < tierRemaining ? remaining : tierRemaining;
            portions[i] = portion;
            uint256 denominator = tier.ajopPerUsdc * (10 ** AJOP_DECIMALS);
            usdcCost += Math.mulDiv(
                portion,
                10 ** BASE_USDC_DECIMALS,
                denominator,
                Math.Rounding.Ceil
            );
            remaining -= portion;
        }

        if (remaining != 0) {
            revert InsufficientSaleInventory(ajopAmount, totalRemaining);
        }
    }
}
