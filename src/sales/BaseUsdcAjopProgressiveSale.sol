// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AjolopesoProgressive} from "../tokens/AjolopesoProgressive.sol";

interface IAjopProceedsAllocator {
    function sale() external view returns (address);
    function USDC() external view returns (address);
    function liquidityManager() external view returns (address);
    function budgetVault() external view returns (address);
    function allocate(uint256 amount) external;
    function allocateTreasury(uint256 amount) external;
}

/// @notice Candidate sale that mints buyer and matching liquidity inventory on payment.
/// @dev Requires approval of the 72% buyer / 18% liquidity distribution.
contract BaseUsdcAjopProgressiveSale is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    AjolopesoProgressive public immutable token;
    IAjopProceedsAllocator public immutable proceeds;
    address public immutable liquidityManager;
    uint256 public immutable ajopPerUsdc;
    uint256 public totalUsdcReceived;
    uint256 public totalDaoUsdcReceived;
    error InvalidConfiguration();
    error InvalidPurchase();
    error InexactPayment();
    error OwnershipRenunciationDisabled();
    event Purchased(address indexed buyer, uint256 usdcAmount, uint256 ajopAmount);
    event LiquidityInventoryMinted(address indexed manager, uint256 ajopAmount);
    event DaoPurchased(address indexed recipient, uint256 usdcAmount, uint256 ajopAmount);

    constructor(AjolopesoProgressive token_, IAjopProceedsAllocator proceeds_, address owner_, uint256 rate_)
        Ownable(owner_)
    {
        if (block.chainid != 8453 || address(token_).code.length == 0 || address(proceeds_).code.length == 0 ||
            rate_ == 0 || rate_ > token_.MAX_SUPPLY() / 1 ether || proceeds_.USDC() != address(USDC)) {
            revert InvalidConfiguration();
        }
        token = token_;
        proceeds = proceeds_;
        address manager = proceeds_.liquidityManager();
        if (manager.code.length == 0) revert InvalidConfiguration();
        liquidityManager = manager;
        ajopPerUsdc = rate_;
        _pause();
    }

    function quote(uint256 usdcAtomic) public view returns (uint256 ajopAmount) {
        // Four equal USDC base-unit parts are required by the proceeds allocator.
        if (usdcAtomic == 0 || usdcAtomic % 4 != 0) revert InvalidPurchase();
        ajopAmount = usdcAtomic * ajopPerUsdc * 1e12;
        // The liquidity allocation consumes the same absolute supply cap.
        if (ajopAmount + ajopAmount / 4 > token.remainingForSale()) revert InvalidPurchase();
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
        uint256 liquidityAjop = ajopAmount / 4;
        token.mintForSale(liquidityManager, liquidityAjop);
        emit LiquidityInventoryMinted(liquidityManager, liquidityAjop);
        proceeds.allocate(usdcAtomic);
        token.mintForSale(msg.sender, ajopAmount);
        totalUsdcReceived += usdcAtomic;
        emit Purchased(msg.sender, usdcAtomic, ajopAmount);
    }

    /// @notice A voted budget purchase mints to its recipient and sends all USDC to treasury.
    function buyForBudget(address recipient, uint256 usdcAtomic) external whenNotPaused nonReentrant returns (uint256 ajopAmount) {
        if (msg.sender != proceeds.budgetVault() || recipient == address(0) || usdcAtomic == 0) revert InvalidPurchase();
        ajopAmount = usdcAtomic * ajopPerUsdc * 1e12;
        if (ajopAmount > token.remainingForSale()) revert InvalidPurchase();
        uint256 beforeBalance = USDC.balanceOf(address(proceeds));
        USDC.safeTransferFrom(msg.sender, address(proceeds), usdcAtomic);
        if (USDC.balanceOf(address(proceeds)) != beforeBalance + usdcAtomic) revert InexactPayment();
        proceeds.allocateTreasury(usdcAtomic);
        token.mintForSale(recipient, ajopAmount);
        totalUsdcReceived += usdcAtomic;
        totalDaoUsdcReceived += usdcAtomic;
        emit DaoPurchased(recipient, usdcAtomic, ajopAmount);
    }

    function pause() external onlyOwner { _pause(); }

    function unpause() external onlyOwner {
        if (token.sale() != address(this) || proceeds.sale() != address(this)) revert InvalidConfiguration();
        _unpause();
    }

    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
