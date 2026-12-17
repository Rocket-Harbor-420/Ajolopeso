// SPDX-License-Identifier: UNLICENSED
// Ajolopeso project creator and director: José Roberto de la Vega Arvizu.
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unapproved local candidate with separate sale and distribution reserves.
/// @dev Fixed prices, full issuance at construction and owner-controlled releases require review.
contract AjopDistributionReserveProposal is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant UNIT = 1 ether;
    uint256 public constant BPS = 10_000;
    uint256 public constant DEVELOPMENT_BPS = 500;
    uint256 public constant RESERVE_BPS = 500;
    uint256 public constant MAX_RECIPIENT_BPS = 50;
    IERC20 public immutable stablecoin;
    address payable public immutable treasury;
    uint256 public immutable saleAllocation;
    uint256 public immutable reserveAllocation;
    uint256 public immutable stablecoinPrice;
    uint256 public immutable ethPrice;
    uint256 public sold;
    uint256 public reserveReleased;
    mapping(address => uint256) public recipientReleased;

    error InvalidConfiguration();
    error InvalidAmount();
    error InventoryExceeded();
    error IncorrectPayment();
    error TreasuryTransferFailed();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed paymentAsset, uint256 ajopAmount, uint256 paid);
    event ReserveReleased(address indexed recipient, uint256 amount, bytes32 indexed agreementReference);

    constructor(uint256 distribution, address development, address payable treasury_, address owner_,
        address stablecoin_, uint256 stablecoinPrice_, uint256 ethPrice_) ERC20("Ajolopeso", "AJOP") Ownable(owner_) {
        if (distribution == 0 || distribution % 20 != 0 || development == address(0) ||
            development == address(this) || treasury_ == address(0) || treasury_ == address(this) ||
            stablecoin_.code.length == 0 || stablecoin_ == address(this) || stablecoinPrice_ == 0 || ethPrice_ == 0) {
            revert InvalidConfiguration();
        }
        uint256 developmentAmount = Math.mulDiv(distribution, DEVELOPMENT_BPS, BPS);
        reserveAllocation = Math.mulDiv(distribution, RESERVE_BPS, BPS);
        saleAllocation = distribution - developmentAmount - reserveAllocation;
        stablecoin = IERC20(stablecoin_);
        treasury = treasury_;
        stablecoinPrice = stablecoinPrice_;
        ethPrice = ethPrice_;
        _mint(development, developmentAmount);
        _mint(address(this), distribution - developmentAmount);
        _pause();
    }

    function quoteStablecoin(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, stablecoinPrice, UNIT, Math.Rounding.Ceil);
    }

    function quoteEth(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, ethPrice, UNIT, Math.Rounding.Ceil);
    }

    function buyWithStablecoin(uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        _checkSale(amount);
        uint256 payment = quoteStablecoin(amount);
        if (payment > maxPayment) revert IncorrectPayment();
        uint256 beforeBalance = stablecoin.balanceOf(treasury);
        stablecoin.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = stablecoin.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        _deliver(amount);
        emit Purchased(msg.sender, address(stablecoin), amount, payment);
    }

    function buyWithEth(uint256 amount) external payable whenNotPaused nonReentrant {
        _checkSale(amount);
        uint256 payment = quoteEth(amount);
        if (msg.value != payment) revert IncorrectPayment();
        (bool success,) = treasury.call{value: payment}("");
        if (!success) revert TreasuryTransferFailed();
        _deliver(amount);
        emit Purchased(msg.sender, address(0), amount, payment);
    }

    /// @notice Release only against an externally approved agreement reference.
    function releaseReserve(address recipient, uint256 amount, bytes32 agreementReference) external onlyOwner whenNotPaused nonReentrant {
        if (recipient == address(0) || recipient == address(this) || amount == 0 || agreementReference == bytes32(0)) {
            revert InvalidAmount();
        }
        if (amount > reserveAllocation - reserveReleased) revert InventoryExceeded();
        uint256 recipientLimit = Math.mulDiv(totalSupply(), MAX_RECIPIENT_BPS, BPS);
        if (amount > recipientLimit - recipientReleased[recipient]) revert InventoryExceeded();
        reserveReleased += amount;
        recipientReleased[recipient] += amount;
        _transfer(address(this), recipient, amount);
        emit ReserveReleased(recipient, amount, agreementReference);
    }

    function _checkSale(uint256 amount) private view {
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
