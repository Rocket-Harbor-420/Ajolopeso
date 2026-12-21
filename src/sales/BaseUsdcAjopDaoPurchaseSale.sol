// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AjolopesoProgressive} from "../tokens/AjolopesoProgressive.sol";

interface IAjopDaoProceedsAllocator {
    function sale() external view returns (address);
    function USDC() external view returns (address);
    function allocate(uint256 amount) external;
    function allocateDao(uint256 amount) external;
}

/// @notice Candidate Base USDC sale that mints only when payment settles atomically.
/// @dev Proceeds allocator, liquidity inventory and governance must be separately reviewed.
contract BaseUsdcAjopDaoPurchaseSale is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    AjolopesoProgressive public immutable token;
    IAjopDaoProceedsAllocator public immutable proceeds;
    uint256 public immutable ajopPerUsdc;
    address public immutable budgetVault;
    uint256 public totalUsdcReceived;
    error InvalidConfiguration();
    error InvalidPurchase();
    error InexactPayment();
    error OwnershipRenunciationDisabled();
    event DaoPurchased(address indexed beneficiary, uint256 usdcAmount, uint256 ajopAmount);
    event Purchased(address indexed buyer, uint256 usdcAmount, uint256 ajopAmount);

    constructor(AjolopesoProgressive token_, IAjopDaoProceedsAllocator proceeds_, address budget_, address owner_, uint256 rate_)
        Ownable(owner_)
    {
        if (block.chainid != 8453 || address(token_).code.length == 0 || address(proceeds_).code.length == 0 ||
            budget_.code.length == 0 || rate_ == 0 || rate_ > token_.MAX_SUPPLY() / 1 ether || proceeds_.USDC() != address(USDC)) {
            revert InvalidConfiguration();
        }
        token = token_;
        proceeds = proceeds_;
        ajopPerUsdc = rate_;
        budgetVault = budget_;
        _pause();
    }

    function quote(uint256 usdcAtomic) public view returns (uint256 ajopAmount) {
        // Four equal USDC base-unit parts are required by the proceeds allocator.
        if (usdcAtomic == 0 || usdcAtomic % 4 != 0) revert InvalidPurchase();
        ajopAmount = usdcAtomic * ajopPerUsdc * 1e12;
        if (ajopAmount > token.remainingForSale()) revert InvalidPurchase();
    }

    function buy(uint256 usdcAtomic, uint256 minAjopOut, uint256 deadline)
        external whenNotPaused nonReentrant returns (uint256 ajopAmount)
    {
        if (block.timestamp > deadline) revert InvalidPurchase();
        ajopAmount = quote(usdcAtomic);
        if (ajopAmount < minAjopOut) revert InvalidPurchase();
        uint256 beforeBalance = USDC.balanceOf(address(proceeds));
        USDC.safeTransferFrom(msg.sender, address(proceeds), usdcAtomic);
        if (USDC.balanceOf(address(proceeds)) != beforeBalance + usdcAtomic) revert InexactPayment();
        proceeds.allocate(usdcAtomic);
        token.mintForSale(msg.sender, ajopAmount);
        totalUsdcReceived += usdcAtomic;
        emit Purchased(msg.sender, usdcAtomic, ajopAmount);
    }

    /// @notice Only the bound governance budget can spend its USDC on AJOP.
    function buyForDao(address beneficiary, uint256 usdcAtomic)
        external whenNotPaused nonReentrant returns (uint256 ajopAmount)
    {
        if (msg.sender != budgetVault || beneficiary == address(0)) revert InvalidPurchase();
        ajopAmount = quote(usdcAtomic);
        uint256 beforeBalance = USDC.balanceOf(address(proceeds));
        USDC.safeTransferFrom(msg.sender, address(proceeds), usdcAtomic);
        if (USDC.balanceOf(address(proceeds)) != beforeBalance + usdcAtomic) revert InexactPayment();
        proceeds.allocateDao(usdcAtomic);
        token.mintForSale(beneficiary, ajopAmount);
        totalUsdcReceived += usdcAtomic;
        emit DaoPurchased(beneficiary, usdcAtomic, ajopAmount);
    }

    function pause() external onlyOwner { _pause(); }

    function unpause() external onlyOwner {
        if (token.sale() != address(this) || proceeds.sale() != address(this)) revert InvalidConfiguration();
        _unpause();
    }

    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
