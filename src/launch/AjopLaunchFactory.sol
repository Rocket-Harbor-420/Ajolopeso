// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AjolopesoFixedSupply, AjopDeveloperSchedule} from "../tokens/AjolopesoFixedSupply.sol";
import {BaseUsdcAjopSale} from "../sales/BaseUsdcAjopSale.sol";
import {AjopUsdcProceedsVault, IAjopLiquidityManager, IAjopBudgetVault} from "./AjopUsdcProceedsVault.sol";
import {AjopTokenDeployer} from "./AjopTokenDeployer.sol";
import {AjopLiquidityManager} from "./AjopLiquidityManager.sol";
import {AjopBudgetVault} from "./AjopBudgetVault.sol";
import {AjopStakingPool} from "../staking/AjopStakingPool.sol";
import {BaseUsdcAjopSplitSale} from "../sales/BaseUsdcAjopSplitSale.sol";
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
        uint64 developerUnlockAt;
        address liquidityManager;
        address budgetVault;
        uint256 stakingBudget;
        uint64 stakingDuration;
        address stakingRefundRecipient;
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
    AjopTokenDeployer public tokenDeployer;
    bool public launched;
    address public stakingPool;

    error Unauthorized();
    error InvalidConfiguration();
    error AlreadyLaunched();
    error AllocationMismatch(uint256 expected, uint256 actual);

    event ProceedsVaultCreated(address indexed sale, address indexed proceedsVault);
    event StakingPoolCreated(address indexed pool, uint256 budget, uint64 duration, address refundRecipient);
    event LaunchCreated(address indexed token, address indexed sale, address indexed vault, address developerVesting);

    constructor(address operator_) {
        if (operator_ == address(0)) revert InvalidConfiguration();
        operator = operator_;
        tokenDeployer = new AjopTokenDeployer();
    }

    function launch(LaunchConfig calldata config)
        external nonReentrant returns (address tokenAddress, address saleAddress, address vaultAddress)
    {
        if (msg.sender != operator) revert Unauthorized();
        if (launched) revert AlreadyLaunched();
        uint256 saleInventory = _validate(config);
        launched = true;

        AjolopesoFixedSupply token = tokenDeployer.create(
            config.supply, config.developer, config.developerShareBps, config.developerUnlockAt
        );
        AjopUsdcProceedsVault proceeds = new AjopUsdcProceedsVault(config.liquidityManager, config.budgetVault);
        if (IAjopLiquidityManager(config.liquidityManager).binder() != address(this) ||
            IAjopBudgetVault(config.budgetVault).binder() != address(this)) revert InvalidConfiguration();
        AjopLiquidityManager(config.liquidityManager).bind(address(token), address(proceeds));
        AjopBudgetVault(config.budgetVault).bindToken(address(token));
        BaseUsdcAjopSale sale = _createSale(address(token), address(proceeds), config);
        proceeds.bindSale(address(sale));
        emit ProceedsVaultCreated(address(sale), address(proceeds));
        AjopSaleMilestoneVault vault = new AjopSaleMilestoneVault(
            address(token), address(sale), config.milestoneThresholds, config.milestoneBeneficiaries
        );
        if (_isLaunchContract(config.saleOwner, address(token), address(sale), address(vault)) ||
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
        AjopStakingPool staking = new AjopStakingPool(asset, address(this), config.stakingRefundRecipient, config.stakingDuration);
        stakingPool = address(staking);
        asset.forceApprove(address(staking), config.stakingBudget);
        staking.fund(config.stakingBudget, config.saleStartsAt);
        asset.forceApprove(address(staking), 0);
        emit StakingPoolCreated(address(staking), config.stakingBudget, config.stakingDuration, config.stakingRefundRecipient);
        asset.safeTransfer(address(sale), saleInventory);
        asset.safeTransfer(address(vault), config.supply / 10 * 3);
        asset.safeTransfer(config.liquidityManager, saleInventory / 4);
        for (uint256 i; i < config.otherAllocations.length; ++i) {
            Allocation calldata allocation = config.otherAllocations[i];
            if (allocation.recipient == address(token) || allocation.recipient == address(sale)
                || allocation.recipient == address(vault) || allocation.recipient == address(proceeds)
                || allocation.recipient == config.liquidityManager || allocation.recipient == config.budgetVault) revert InvalidConfiguration();
            if (allocation.recipient == address(staking)) revert InvalidConfiguration();
            asset.safeTransfer(allocation.recipient, allocation.amount);
        }
        if (asset.balanceOf(address(this)) != 0) revert InvalidConfiguration();
        tokenAddress = address(token);
        saleAddress = address(sale);
        vaultAddress = address(vault);
        emit LaunchCreated(tokenAddress, saleAddress, vaultAddress, token.developerVesting());
    }

    function _createSale(address token, address proceeds, LaunchConfig calldata config) private returns (BaseUsdcAjopSale) {
        return new BaseUsdcAjopSplitSale(
            token, proceeds, config.saleOwner, config.unsoldRecipient,
            config.saleStartsAt, config.saleEndsAt, config.tierCaps, config.ajopPerUsdc
        );
    }

    function _isLaunchContract(address candidate, address token, address sale, address vault)
        private pure returns (bool)
    {
        return candidate == token || candidate == sale || candidate == vault;
    }

    function _validate(LaunchConfig calldata config) private view returns (uint256 saleInventory) {
        if (block.chainid != 8453 || config.supply != 42_000_000_000_000 ether ||
            config.developer == address(0) || config.developer == address(this) ||
            config.developerShareBps == 0 || config.developerShareBps >= 10_000 ||
            config.developerUnlockAt != AjopDeveloperSchedule.UNLOCK_AT ||
            config.stakingBudget == 0 || config.stakingBudget > config.supply / 10 ||
            config.stakingDuration == 0 || config.stakingRefundRecipient == address(0) ||
            config.stakingRefundRecipient == address(this) ||
            config.liquidityManager == address(this) || config.budgetVault == address(this) ||
            config.liquidityManager == config.budgetVault ||
            config.saleOwner == address(this) ||
            config.unsoldRecipient == address(this) ||
            config.otherAllocations.length > 16 || config.tierCaps.length == 0 ||
            config.tierCaps.length > 8 || config.tierCaps.length != config.ajopPerUsdc.length) {
            revert InvalidConfiguration();
        }
        for (uint256 i; i < config.tierCaps.length; ++i) {
            if (config.ajopPerUsdc[i] != 100) revert InvalidConfiguration();
            saleInventory += config.tierCaps[i];
        }
        if (saleInventory == 0 || saleInventory % 4 != 0) revert InvalidConfiguration();
        for (uint256 i; i < 3; ++i) {
            if (config.milestoneBeneficiaries[i] == address(this)) revert InvalidConfiguration();
        }
        uint256 allocated = (config.supply / 10_000) * config.developerShareBps
            + config.supply / 10 * 3 + config.stakingBudget + saleInventory + saleInventory / 4;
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
