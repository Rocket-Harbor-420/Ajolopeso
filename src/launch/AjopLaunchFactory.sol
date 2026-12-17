// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AjolopesoFixedSupply} from "../tokens/AjolopesoFixedSupply.sol";
import {BaseUsdcAjopSale} from "../sales/BaseUsdcAjopSale.sol";
import {AjopSaleMilestoneVault} from "../vesting/AjopSaleMilestoneVault.sol";

/// @notice Atomically creates and funds the fixed-supply token, sale and
/// milestone vault using explicit operator-supplied launch parameters.
/// @dev Deploy the factory with the operator's chosen control address. The
/// operator must verify all inputs and contract code before calling launch.
contract AjopLaunchFactory is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Allocation {
        address recipient;
        uint256 amount;
    }

    struct LaunchConfig {
        uint256 supply;
        address developer;
        uint16 developerShareBps;
        uint64 developerCliffSeconds;
        address treasury;
        address saleOwner;
        address unsoldRecipient;
        uint64 saleStartsAt;
        uint64 saleEndsAt;
        uint256[] tierCaps;
        uint256[] ajopPerUsdc;
        uint256[3] milestoneThresholds;
        address[3] milestoneBeneficiaries;
        Allocation[] otherAllocations;
    }

    address public immutable operator;
    bool public launched;

    error Unauthorized();
    error InvalidConfiguration();
    error AlreadyLaunched();
    error AllocationMismatch(uint256 expected, uint256 actual);

    event LaunchCreated(address indexed token, address indexed sale, address indexed vault, address developerVesting);

    constructor(address operator_) {
        if (operator_ == address(0)) revert InvalidConfiguration();
        operator = operator_;
    }

    function launch(LaunchConfig calldata config)
        external nonReentrant returns (address tokenAddress, address saleAddress, address vaultAddress)
    {
        if (msg.sender != operator) revert Unauthorized();
        if (launched) revert AlreadyLaunched();
        uint256 saleInventory = _validate(config);
        launched = true;

        AjolopesoFixedSupply.Allocation[] memory initial = new AjolopesoFixedSupply.Allocation[](1);
        uint256 developerAmount = (config.supply / 10_000) * config.developerShareBps;
        initial[0] = AjolopesoFixedSupply.Allocation(address(this), config.supply - developerAmount);
        AjolopesoFixedSupply token = new AjolopesoFixedSupply(
            config.supply, config.developer, config.developerShareBps, config.developerCliffSeconds, initial
        );
        BaseUsdcAjopSale sale = _createSale(address(token), config);
        AjopSaleMilestoneVault vault = new AjopSaleMilestoneVault(
            address(token), address(sale), config.milestoneThresholds, config.milestoneBeneficiaries
        );
        if (_isLaunchContract(config.treasury, address(token), address(sale), address(vault)) ||
            _isLaunchContract(config.saleOwner, address(token), address(sale), address(vault)) ||
            _isLaunchContract(config.unsoldRecipient, address(token), address(sale), address(vault)) ||
            _isLaunchContract(config.developer, address(token), address(sale), address(vault))) {
            revert InvalidConfiguration();
        }
        for (uint256 i; i < 3; ++i) {
            if (_isLaunchContract(config.milestoneBeneficiaries[i], address(token), address(sale), address(vault))) {
                revert InvalidConfiguration();
            }
        }

        IERC20 asset = IERC20(address(token));
        asset.safeTransfer(address(sale), saleInventory);
        asset.safeTransfer(address(vault), config.supply / 10 * 3);
        for (uint256 i; i < config.otherAllocations.length; ++i) {
            Allocation calldata allocation = config.otherAllocations[i];
            if (allocation.recipient == address(token) || allocation.recipient == address(sale)
                || allocation.recipient == address(vault)) revert InvalidConfiguration();
            asset.safeTransfer(allocation.recipient, allocation.amount);
        }
        if (asset.balanceOf(address(this)) != 0) revert InvalidConfiguration();
        tokenAddress = address(token);
        saleAddress = address(sale);
        vaultAddress = address(vault);
        emit LaunchCreated(tokenAddress, saleAddress, vaultAddress, token.developerVesting());
    }

    function _createSale(address token, LaunchConfig calldata config) private returns (BaseUsdcAjopSale) {
        return new BaseUsdcAjopSale(
            token, config.treasury, config.saleOwner, config.unsoldRecipient,
            config.saleStartsAt, config.saleEndsAt, config.tierCaps, config.ajopPerUsdc
        );
    }

    function _isLaunchContract(address candidate, address token, address sale, address vault)
        private pure returns (bool)
    {
        return candidate == token || candidate == sale || candidate == vault;
    }

    function _validate(LaunchConfig calldata config) private view returns (uint256 saleInventory) {
        if (block.chainid != 8453 || config.supply == 0 || config.supply % 10_000 != 0 ||
            config.developer == address(0) || config.developer == address(this) ||
            config.developerShareBps == 0 || config.developerShareBps >= 10_000 ||
            config.developerCliffSeconds == 365 days || config.developerCliffSeconds >= 3 * 365 days ||
            config.treasury == address(this) || config.saleOwner == address(this) ||
            config.unsoldRecipient == address(this) ||
            config.otherAllocations.length > 16 || config.tierCaps.length == 0 ||
            config.tierCaps.length > 8 || config.tierCaps.length != config.ajopPerUsdc.length) {
            revert InvalidConfiguration();
        }
        for (uint256 i; i < config.tierCaps.length; ++i) saleInventory += config.tierCaps[i];
        for (uint256 i; i < 3; ++i) {
            if (config.milestoneBeneficiaries[i] == address(this)) revert InvalidConfiguration();
        }
        uint256 allocated = (config.supply / 10_000) * config.developerShareBps
            + config.supply / 10 * 3 + saleInventory;
        for (uint256 i; i < config.otherAllocations.length; ++i) {
            Allocation calldata allocation = config.otherAllocations[i];
            if (allocation.recipient == address(0) || allocation.recipient == address(this) ||
                allocation.recipient == config.developer || allocation.amount == 0) revert InvalidConfiguration();
            for (uint256 j; j < i; ++j) {
                if (config.otherAllocations[j].recipient == allocation.recipient) revert InvalidConfiguration();
            }
            allocated += allocation.amount;
        }
        if (allocated != config.supply) revert AllocationMismatch(config.supply, allocated);
    }
}
