// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unlaunched candidate. Asset addresses and prices must be reviewed for the target chain.
/// @dev Stablecoin prices are smallest payment units per whole AJOP. ETH price is in wei.
contract AjopMultiAssetDistributionProposal is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_SUPPLY = 42_000_000_000_000 ether;
    uint256 public constant OPERATOR_ALLOCATION = MAX_SUPPLY / 20;
    uint256 public constant SALE_ALLOCATION = MAX_SUPPLY - OPERATOR_ALLOCATION;
    address payable public immutable treasury;
    uint256 public immutable ethPriceWei;
    mapping(address => uint256) public stablecoinPriceUnits;
    uint256 public sold;

    error InvalidConfiguration();
    error UnsupportedAsset();
    error InvalidAmount();
    error InventoryExceeded();
    error IncorrectPayment();
    error TreasuryTransferFailed();
    error OwnershipRenunciationDisabled();

    event Purchased(address indexed buyer, address indexed paymentAsset, uint256 ajopAmount, uint256 paid, uint256 totalSold);

    /// @param assets Four distinct, verified token contracts on this chain.
    /// @param prices Corresponding payment units per one AJOP, in each token's decimals.
    constructor(address operator_, address payable treasury_, address owner_,
        address[4] memory assets, uint256[4] memory prices, uint256 ethPriceWei_)
        ERC20("Ajolopeso", "AJOP") Ownable(owner_)
    {
        if (operator_ == address(0) || operator_ == address(this) || treasury_ == address(0) ||
            treasury_ == address(this) || ethPriceWei_ == 0) revert InvalidConfiguration();
        for (uint256 i; i < 4; ++i) {
            address asset = assets[i];
            if (asset == address(this) || asset.code.length == 0 || prices[i] == 0 || stablecoinPriceUnits[asset] != 0)
                revert InvalidConfiguration();
            stablecoinPriceUnits[asset] = prices[i];
        }
        treasury = treasury_;
        ethPriceWei = ethPriceWei_;
        _mint(operator_, OPERATOR_ALLOCATION);
        _mint(address(this), SALE_ALLOCATION);
        _pause();
    }

    function quoteStablecoin(address asset, uint256 amount) public view returns (uint256) {
        uint256 price = stablecoinPriceUnits[asset];
        if (price == 0) revert UnsupportedAsset();
        return Math.mulDiv(amount, price, 1 ether, Math.Rounding.Ceil);
    }

    function quoteEth(uint256 amount) public view returns (uint256) {
        return Math.mulDiv(amount, ethPriceWei, 1 ether, Math.Rounding.Ceil);
    }

    function buyWithStablecoin(address asset, uint256 amount, uint256 maxPayment) external whenNotPaused nonReentrant {
        _checkInventory(amount);
        uint256 payment = quoteStablecoin(asset, amount);
        if (payment > maxPayment) revert IncorrectPayment();
        IERC20 token = IERC20(asset);
        uint256 beforeBalance = token.balanceOf(treasury);
        token.safeTransferFrom(msg.sender, treasury, payment);
        uint256 afterBalance = token.balanceOf(treasury);
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != payment) revert IncorrectPayment();
        _deliver(amount);
        emit Purchased(msg.sender, asset, amount, payment, sold);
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
        if (amount > SALE_ALLOCATION - sold) revert InventoryExceeded();
    }

    function _deliver(uint256 amount) private {
        sold += amount;
        _transfer(address(this), msg.sender, amount);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function renounceOwnership() public view override onlyOwner { revert OwnershipRenunciationDisabled(); }
}
