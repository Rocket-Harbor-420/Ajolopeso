// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ajolopeso} from "./Ajolopeso.sol";
import {Axolote} from "./Axolote.sol";
import {AxoloteVesting} from "./AxoloteVesting.sol";

interface IReserveAssetMxnPriceFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @title AjolopesoReserve
/// @notice USDT0-backed bootstrap reserve with permission-gated issuance and open redemption.
/// @dev Reserve assets cannot be withdrawn. This does not remove issuer, LayerZero, oracle,
///      custody, liquidity, contract, or regulatory risk and does not guarantee a market price.
contract AjolopesoReserve is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant SALE_ADMIN_ROLE = keccak256("SALE_ADMIN_ROLE");
    bytes32 public constant EMERGENCY_PAUSER_ROLE = keccak256("EMERGENCY_PAUSER_ROLE");
    uint256 public constant WAD = 1 ether;
    uint256 public constant RESERVE_RATIO = 1.2 ether;
    uint256 public constant OPERATOR_PER_PACKAGE_MXN = 0.25 ether;
    uint256 public constant LIQUIDITY_SHARE_OF_PROJECT_FUNDS_BPS = 5_000;
    uint256 public constant AXO_PER_PACKAGE = 1 ether;
    uint256 public constant MIN_COVERAGE_BPS = 12_000;
    uint256 public constant MAX_ORACLE_DEVIATION_BPS = 1_000;
    uint256 public constant RESERVE_ASSET_SCALE = 1_000_000;
    uint256 public constant PRICE_SCALE_TO_WAD = 1e10; // MXN/USDT0 feed must use 8 decimals.

    Ajolopeso public immutable ajop;
    Axolote public immutable axo;
    AxoloteVesting public immutable vesting;
    IERC20 public immutable reserveAsset;
    IReserveAssetMxnPriceFeed public immutable reserveAssetMxnFeed;
    address public immutable operator;
    address public immutable liquidityTreasury;
    address public immutable developmentTreasury;
    address public emergencyGuardian;
    bool public emergencyGuardianConfigured;
    uint256 public immutable maxAjopSupply;
    uint256 public immutable maxPriceAge;
    uint256 public lastAcceptedMxnPerReserveAsset;
    uint256 public totalLiquidityFunding;

    bool public issuanceEnabled;

    error ZeroAddress();
    error InvalidAddresses();
    error WrongReserveAssetDecimals(uint8 actual);
    error WrongFeedDecimals(uint8 actual);
    error InvalidMaxPriceAge();
    error EmergencyGuardianAlreadyConfigured();
    error EmergencyGuardianNotConfigured();
    error OraclePriceDeviation(uint256 currentPrice, uint256 acceptedPrice, uint256 deviationBps);
    error IssuanceDisabled();
    error InvalidAmount();
    error ZeroMintOutput();
    error StalePrice();
    error InvalidPrice();
    error MaxAjopSupplyExceeded(uint256 requestedSupply, uint256 maximumSupply);
    error UnsupportedLockDuration(uint8 monthsLocked);
    error PackageTooSmall();
    error MaxReserveAssetExceeded(uint256 required, uint256 maximum);
    error ReserveUnderfunded(uint256 available, uint256 required);
    error CoverageBelowRequirement(uint256 actualBps, uint256 requiredBps);

    event IssuanceStatusChanged(bool enabled);
    event EmergencyIssuancePause(address indexed guardian);
    event EmergencyGuardianConfigured(address indexed guardian);
    event OraclePriceAccepted(uint256 previousPrice, uint256 acceptedPrice);
    event AjopMinted(address indexed payer, address indexed recipient, uint256 reserveAssetIn, uint256 ajopOut);
    event AjopRedeemed(address indexed holder, address indexed recipient, uint256 ajopBurned, uint256 reserveAssetOut);
    event ReserveRecapitalized(address indexed contributor, uint256 reserveAssetAmount);
    event SupportPackagePurchased(
        address indexed payer,
        address indexed recipient,
        uint256 ajopAmount,
        uint256 axoAmount,
        uint8 lockMonths,
        uint256 reserveAssetForAjop,
        uint256 operatorReserveAsset,
        uint256 liquidityReserveAsset,
        uint256 developmentReserveAsset
    );

    constructor(
        Ajolopeso ajop_,
        Axolote axo_,
        AxoloteVesting vesting_,
        IERC20 reserveAsset_,
        IReserveAssetMxnPriceFeed reserveAssetMxnFeed_,
        address governance_,
        address operator_,
        address liquidityTreasury_,
        address developmentTreasury_,
        uint256 maxAjopSupply_,
        uint256 maxPriceAge_
    ) {
        if (
            address(ajop_) == address(0) || address(axo_) == address(0) || address(vesting_) == address(0)
                || address(reserveAsset_) == address(0) || address(reserveAssetMxnFeed_) == address(0)
                || governance_ == address(0) || operator_ == address(0) || liquidityTreasury_ == address(0)
                || developmentTreasury_ == address(0)
        ) revert ZeroAddress();
        if (
            operator_ == liquidityTreasury_ || operator_ == developmentTreasury_ || liquidityTreasury_ == developmentTreasury_
                || operator_ == address(this) || liquidityTreasury_ == address(this) || developmentTreasury_ == address(this)
        ) {
            revert InvalidAddresses();
        }

        uint8 reserveAssetDecimals = IERC20Metadata(address(reserveAsset_)).decimals();
        if (reserveAssetDecimals != 6) revert WrongReserveAssetDecimals(reserveAssetDecimals);
        uint8 feedDecimals = reserveAssetMxnFeed_.decimals();
        if (feedDecimals != 8) revert WrongFeedDecimals(feedDecimals);
        if (maxAjopSupply_ == 0) revert InvalidAmount();
        if (maxPriceAge_ == 0) revert InvalidMaxPriceAge();

        ajop = ajop_;
        axo = axo_;
        vesting = vesting_;
        reserveAsset = reserveAsset_;
        reserveAssetMxnFeed = reserveAssetMxnFeed_;
        operator = operator_;
        liquidityTreasury = liquidityTreasury_;
        developmentTreasury = developmentTreasury_;
        emergencyGuardian = governance_;
        maxAjopSupply = maxAjopSupply_;
        maxPriceAge = maxPriceAge_;
        lastAcceptedMxnPerReserveAsset = _readOraclePrice();

        _grantRole(DEFAULT_ADMIN_ROLE, governance_);
        _grantRole(SALE_ADMIN_ROLE, governance_);
        _grantRole(EMERGENCY_PAUSER_ROLE, governance_);
    }

    /// @notice Configure a separate immediate pause key once before public operation.
    function setEmergencyGuardian(address guardian) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (emergencyGuardianConfigured) revert EmergencyGuardianAlreadyConfigured();
        if (guardian == address(0)) revert ZeroAddress();
        if (
            hasRole(DEFAULT_ADMIN_ROLE, guardian) || hasRole(SALE_ADMIN_ROLE, guardian) || guardian == operator
                || guardian == liquidityTreasury || guardian == developmentTreasury
        ) revert InvalidAddresses();
        _revokeRole(EMERGENCY_PAUSER_ROLE, emergencyGuardian);
        emergencyGuardian = guardian;
        emergencyGuardianConfigured = true;
        _grantRole(EMERGENCY_PAUSER_ROLE, guardian);
        emit EmergencyGuardianConfigured(guardian);
    }

    /// @notice Enable only after legal, reserve, security, and operational launch gates are met.
    function setIssuanceEnabled(bool enabled) external onlyRole(SALE_ADMIN_ROLE) {
        if (enabled && !emergencyGuardianConfigured) revert EmergencyGuardianNotConfigured();
        issuanceEnabled = enabled;
        emit IssuanceStatusChanged(enabled);
    }

    /// @notice Emergency guardian can stop new issuance immediately; only sale governance can resume it.
    function pauseIssuance() external onlyRole(EMERGENCY_PAUSER_ROLE) {
        issuanceEnabled = false;
        emit IssuanceStatusChanged(false);
        emit EmergencyIssuancePause(msg.sender);
    }

    /// @notice Accept a large but independently verified FX change after incident review.
    /// @dev Production SALE_ADMIN_ROLE should be held by a timelock, not an EOA.
    function acceptCurrentOraclePrice() external nonReentrant onlyRole(SALE_ADMIN_ROLE) {
        uint256 previousPrice = lastAcceptedMxnPerReserveAsset;
        uint256 acceptedPrice = _readOraclePrice();
        lastAcceptedMxnPerReserveAsset = acceptedPrice;
        emit OraclePriceAccepted(previousPrice, acceptedPrice);
    }

    /// @notice Quote how many USDT0 base units represent an MXN wad amount at the current feed price.
    function quoteReserveAssetForMxn(uint256 mxnWad) public view returns (uint256) {
        uint256 price = _currentPrice();
        return _quoteReserveAssetForMxn(mxnWad, price);
    }

    function reserveValueMxn() public view returns (uint256) {
        return _reserveValueMxn(_currentPrice());
    }

    function _reserveValueMxn(uint256 price) private view returns (uint256) {
        return Math.mulDiv(reserveAsset.balanceOf(address(this)), price * PRICE_SCALE_TO_WAD, RESERVE_ASSET_SCALE);
    }

    function coverageBps() external view returns (uint256) {
        uint256 supply = ajop.totalSupply();
        if (supply == 0) return type(uint256).max;
        return Math.mulDiv(reserveValueMxn(), 10_000, supply);
    }

    /// @notice Mint an exact AJOP amount after depositing its full 120% MXN-equivalent reserve.
    function mintWithReserveAsset(uint256 ajopOut, uint256 maxReserveAssetIn, address recipient)
        external
        nonReentrant
        returns (uint256 reserveAssetIn)
    {
        if (!issuanceEnabled) revert IssuanceDisabled();
        if (ajopOut == 0 || recipient == address(0)) revert InvalidAmount();
        uint256 price = _currentPrice();
        reserveAssetIn = _quoteReserveAssetForMxn(Math.mulDiv(ajopOut, 120, 100), price);
        if (reserveAssetIn > maxReserveAssetIn) revert MaxReserveAssetExceeded(reserveAssetIn, maxReserveAssetIn);
        if (ajop.totalSupply() + ajopOut > maxAjopSupply) {
            revert MaxAjopSupplyExceeded(ajop.totalSupply() + ajopOut, maxAjopSupply);
        }
        _recordAcceptedPrice(price);
        emit AjopMinted(msg.sender, recipient, reserveAssetIn, ajopOut);
        _pullExactReserveAsset(msg.sender, reserveAssetIn);
        ajop.mint(recipient, ajopOut);
        // Reuse this transaction's validated feed quote for coverage instead of reading the oracle again.
        _requireMinimumCoverage(ajop.totalSupply(), price);
    }

    /// @notice Add reserve assets without minting tokens, including to restore coverage after a depeg.
    function recapitalize(uint256 reserveAssetAmount) external nonReentrant {
        if (reserveAssetAmount == 0) revert InvalidAmount();
        _pullExactReserveAsset(msg.sender, reserveAssetAmount);
        emit ReserveRecapitalized(msg.sender, reserveAssetAmount);
    }

    /// @notice Redeem at the MXN $1 target using the live USDT0/MXN quote; no reserve withdrawal fee.
    /// @dev Rounds down so repeated dust redemptions cannot extract more than par value.
    function redeem(uint256 ajopAmount, address recipient) external nonReentrant returns (uint256 reserveAssetOut) {
        if (ajopAmount == 0 || recipient == address(0)) revert InvalidAmount();
        uint256 price = _currentPrice();
        reserveAssetOut = Math.mulDiv(ajopAmount, RESERVE_ASSET_SCALE, price * PRICE_SCALE_TO_WAD);
        if (reserveAssetOut == 0) revert ZeroMintOutput();
        _recordAcceptedPrice(price);
        emit AjopRedeemed(msg.sender, recipient, ajopAmount, reserveAssetOut);
        uint256 available = reserveAsset.balanceOf(address(this));
        if (available < reserveAssetOut) revert ReserveUnderfunded(available, reserveAssetOut);

        ajop.burnFrom(msg.sender, ajopAmount);
        reserveAsset.safeTransfer(recipient, reserveAssetOut);
    }

    /// @notice Buy one AXO per AJOP plus AJOP's 120% reserve contribution for MXN $2 per AJOP.
    /// @dev Of the MXN $0.80 AXO component, $0.25 goes to the operator; the remaining $0.55
    ///      is split equally between the disclosed liquidity and development treasuries.
    function buySupportPackage(
        uint256 ajopAmount,
        uint8 lockMonths,
        address recipient,
        uint256 maxReserveAssetIn
    ) external nonReentrant returns (uint256 totalUsdt) {
        if (!issuanceEnabled) revert IssuanceDisabled();
        if (ajopAmount == 0 || recipient == address(0)) revert InvalidAmount();
        if (ajopAmount % WAD != 0) revert PackageTooSmall();
        if (lockMonths != 0 && lockMonths != 3 && lockMonths != 6 && lockMonths != 12) {
            revert UnsupportedLockDuration(lockMonths);
        }

        uint256 price = _currentPrice();
        uint256 reserveUsdt = _quoteReserveAssetForMxn(Math.mulDiv(ajopAmount, RESERVE_RATIO, WAD), price);
        uint256 operatorUsdt = _quoteReserveAssetForMxn(Math.mulDiv(ajopAmount, OPERATOR_PER_PACKAGE_MXN, WAD), price);
        totalUsdt = _quoteReserveAssetForMxn(ajopAmount * 2, price);
        if (reserveUsdt + operatorUsdt > totalUsdt) revert InvalidAmount();
        uint256 projectUsdt = totalUsdt - reserveUsdt - operatorUsdt;
        uint256 liquidityUsdt = Math.mulDiv(projectUsdt, LIQUIDITY_SHARE_OF_PROJECT_FUNDS_BPS, 10_000);
        uint256 developmentUsdt = projectUsdt - liquidityUsdt;
        if (totalUsdt > maxReserveAssetIn) revert MaxReserveAssetExceeded(totalUsdt, maxReserveAssetIn);
        if (ajop.totalSupply() + ajopAmount > maxAjopSupply) {
            revert MaxAjopSupplyExceeded(ajop.totalSupply() + ajopAmount, maxAjopSupply);
        }
        uint256 axoAmount = Math.mulDiv(ajopAmount, AXO_PER_PACKAGE, WAD);
        _recordAcceptedPrice(price);
        emit SupportPackagePurchased(
            msg.sender,
            recipient,
            ajopAmount,
            axoAmount,
            lockMonths,
            reserveUsdt,
            operatorUsdt,
            liquidityUsdt,
            developmentUsdt
        );
        _pullExactReserveAsset(msg.sender, totalUsdt);
        reserveAsset.safeTransfer(operator, operatorUsdt);
        reserveAsset.safeTransfer(liquidityTreasury, liquidityUsdt);
        reserveAsset.safeTransfer(developmentTreasury, developmentUsdt);
        totalLiquidityFunding += liquidityUsdt;
        ajop.mint(recipient, ajopAmount);
        // Reuse this transaction's validated feed quote for coverage instead of reading the oracle again.
        _requireMinimumCoverage(ajop.totalSupply(), price);
        _deliverAxolote(recipient, axoAmount, lockMonths);
    }

    function _pullExactReserveAsset(address from, uint256 amount) private {
        uint256 beforeBalance = reserveAsset.balanceOf(address(this));
        reserveAsset.safeTransferFrom(from, address(this), amount);
        uint256 received = reserveAsset.balanceOf(address(this)) - beforeBalance;
        if (received != amount) revert InvalidAmount();
    }

    function _deliverAxolote(address recipient, uint256 amount, uint8 lockMonths) private {
        if (lockMonths == 0) {
            axo.mint(recipient, amount);
            return;
        }

        axo.mint(address(vesting), amount);
        // AxoloteVesting emits GrantCreated with the grant ID and beneficiary.
        // forge-lint: disable-next-line(unused-return)
        vesting.createGrant(recipient, amount, _durationForMonths(lockMonths));
    }

    function _currentPrice() private view returns (uint256 price) {
        price = _readOraclePrice();
        uint256 accepted = lastAcceptedMxnPerReserveAsset;
        uint256 difference = price > accepted ? price - accepted : accepted - price;
        uint256 deviationBps = Math.mulDiv(difference, 10_000, accepted);
        if (deviationBps > MAX_ORACLE_DEVIATION_BPS) {
            revert OraclePriceDeviation(price, accepted, deviationBps);
        }
    }

    function _readOraclePrice() private view returns (uint256 price) {
        (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound) =
            reserveAssetMxnFeed.latestRoundData();
        if (
            answer <= 0 || roundId == 0 || answeredInRound < roundId || startedAt == 0 || updatedAt == 0
                || startedAt > updatedAt || updatedAt > block.timestamp
        ) {
            revert InvalidPrice();
        }
        if (block.timestamp - updatedAt > maxPriceAge) revert StalePrice();
        // `answer > 0` above proves this signed value fits in uint256.
        // forge-lint: disable-next-line(unsafe-typecast)
        price = uint256(answer);
    }

    function _quoteReserveAssetForMxn(uint256 mxnWad, uint256 price) private pure returns (uint256) {
        return Math.mulDiv(mxnWad, RESERVE_ASSET_SCALE, price * PRICE_SCALE_TO_WAD, Math.Rounding.Ceil);
    }

    function _recordAcceptedPrice(uint256 price) private {
        uint256 previousPrice = lastAcceptedMxnPerReserveAsset;
        lastAcceptedMxnPerReserveAsset = price;
        if (price != previousPrice) emit OraclePriceAccepted(previousPrice, price);
    }

    function _requireMinimumCoverage(uint256 supply, uint256 price) private view {
        if (supply == 0) return;
        uint256 actualBps = Math.mulDiv(_reserveValueMxn(price), 10_000, supply);
        if (actualBps < MIN_COVERAGE_BPS) {
            revert CoverageBelowRequirement(actualBps, MIN_COVERAGE_BPS);
        }
    }

    function _durationForMonths(uint8 monthsLocked) private pure returns (uint64) {
        if (monthsLocked == 3) return 90 days;
        if (monthsLocked == 6) return 180 days;
        return 365 days;
    }
}

interface IERC20Metadata is IERC20 {
    function decimals() external view returns (uint8);
}
