// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoProgressive} from "../tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale, IAjopProceedsAllocator} from "../sales/BaseUsdcAjopProgressiveSale.sol";
import {AjopLiquidityManager} from "./AjopLiquidityManager.sol";
import {AjopStakedBudgetVault} from "./AjopStakedBudgetVault.sol";
import {AjopUsdcProceedsVault} from "./AjopUsdcProceedsVault.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev Separates token creation code to keep the coordinator below the EVM runtime size limit.
contract AjopProgressiveTokenDeployer {
    address public immutable coordinator;
    constructor(address coordinator_) { coordinator = coordinator_; }
    function create(address operatorRecipient, address teamBeneficiary) external returns (AjolopesoProgressive) {
        require(msg.sender == coordinator, "coordinator only");
        return new AjolopesoProgressive(operatorRecipient, teamBeneficiary, coordinator);
    }
}

/// @notice First deployment step. No tokens are minted and no sale opens in the constructor.
/// @dev Only the operator can later launch once with explicit allocation and governance parameters.
contract AjopProgressiveLaunchCoordinator is ReentrancyGuard {
    address public immutable operator;
    AjopProgressiveTokenDeployer public immutable tokenDeployer;
    address public token;
    address public sale;
    address public liquidity;
    address public budget;
    address public proceeds;

    error InvalidConfiguration();
    error Unauthorized();
    error AlreadyLaunched();
    event Launched(address indexed token, address indexed sale, address liquidity, address budget, address proceeds);

    constructor(address operator_) {
        if (block.chainid != 8453 || operator_ == address(0)) revert InvalidConfiguration();
        operator = operator_;
        tokenDeployer = new AjopProgressiveTokenDeployer(address(this));
    }

    struct Config {
        address operatorRecipient;
        address teamBeneficiary;
        address lpRecipient;
        address saleOwner;
        uint64 votingSeconds;
        uint64 executionDelaySeconds;
        uint16 quorumBps;
    }

    /// @notice Creates the system once. Sale remains paused until its owner activates it.
    /// @dev 5% is transferable to the operator recipient. The other 5% stays in a vault
    ///      until paid purchases and matching liquidity have minted the remaining 90%.
    function launch(Config calldata config) external nonReentrant {
        if (msg.sender != operator) revert Unauthorized();
        if (token != address(0)) revert AlreadyLaunched();
        if (config.operatorRecipient == address(0) || config.teamBeneficiary == address(0) ||
            config.lpRecipient == address(0) || config.saleOwner == address(0)) {
            revert InvalidConfiguration();
        }
        // The existing liquidity manager uses 100 AJOP per USDC.
        uint256 rate = 100;
        AjolopesoProgressive newToken = tokenDeployer.create(config.operatorRecipient, config.teamBeneficiary);
        AjopLiquidityManager newLiquidity = new AjopLiquidityManager(address(this), config.lpRecipient);
        AjopStakedBudgetVault newBudget = new AjopStakedBudgetVault(newToken, rate, config.votingSeconds,
            config.executionDelaySeconds, config.quorumBps);
        AjopUsdcProceedsVault newProceeds = new AjopUsdcProceedsVault(address(newLiquidity), address(newBudget));
        BaseUsdcAjopProgressiveSale newSale = new BaseUsdcAjopProgressiveSale(newToken,
            IAjopProceedsAllocator(address(newProceeds)), config.saleOwner, rate);
        newToken.bindSale(address(newSale));
        newLiquidity.bind(address(newToken), address(newProceeds));
        newProceeds.bindSale(address(newSale));
        newBudget.bindSale(address(newSale));
        token = address(newToken);
        sale = address(newSale);
        liquidity = address(newLiquidity);
        budget = address(newBudget);
        proceeds = address(newProceeds);
        emit Launched(token, sale, liquidity, budget, proceeds);
    }
}
