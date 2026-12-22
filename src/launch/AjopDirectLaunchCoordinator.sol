// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopProgressiveTokenDeployer} from "./AjopProgressiveLaunchCoordinator.sol";
import {AjolopesoProgressive} from "../tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale, IAjopProceedsAllocator} from "../sales/BaseUsdcAjopProgressiveSale.sol";
import {AjopStakedBudgetVault} from "./AjopStakedBudgetVault.sol";
import {AjopDirectProceedsVault} from "./AjopDirectProceedsVault.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice Candidate coordinator for direct team proceeds on Base.
/// @dev This is a new deployment candidate. It cannot change an existing coordinator.
contract AjopDirectLaunchCoordinator is ReentrancyGuard {
    address public immutable operator;
    AjopProgressiveTokenDeployer public immutable tokenDeployer;
    address public token;
    address public sale;
    address public budget;
    address public proceeds;

    error InvalidConfiguration();
    error Unauthorized();
    error AlreadyLaunched();
    event Launched(address indexed token, address indexed sale, address budget, address proceeds);

    constructor(address operator_) {
        if (block.chainid != 8453 || operator_ == address(0)) revert InvalidConfiguration();
        operator = operator_;
        tokenDeployer = new AjopProgressiveTokenDeployer(address(this));
    }

    struct Config {
        address operatorRecipient;
        address teamBeneficiary;
        address teamProceedsRecipient;
        address saleOwner;
        uint64 votingSeconds;
        uint64 executionDelaySeconds;
        uint16 quorumBps;
    }

    /// @notice Create and bind the system once. The sale starts paused.
    function launch(Config calldata config) external nonReentrant {
        if (msg.sender != operator) revert Unauthorized();
        if (token != address(0)) revert AlreadyLaunched();
        if (config.operatorRecipient == address(0) || config.teamBeneficiary == address(0) ||
            config.teamProceedsRecipient == address(0) || config.saleOwner == address(0) ||
            config.teamProceedsRecipient == address(this)) revert InvalidConfiguration();

        uint256 rate = 100;
        AjolopesoProgressive newToken = tokenDeployer.create(config.operatorRecipient, config.teamBeneficiary);
        AjopStakedBudgetVault newBudget = new AjopStakedBudgetVault(newToken, rate, config.votingSeconds,
            config.executionDelaySeconds, config.quorumBps);
        AjopDirectProceedsVault newProceeds = new AjopDirectProceedsVault(config.teamProceedsRecipient, address(newBudget));
        BaseUsdcAjopProgressiveSale newSale = new BaseUsdcAjopProgressiveSale(newToken,
            IAjopProceedsAllocator(address(newProceeds)), config.saleOwner, rate);
        newToken.bindSale(address(newSale));
        newProceeds.bindSale(address(newSale));
        token = address(newToken);
        sale = address(newSale);
        budget = address(newBudget);
        proceeds = address(newProceeds);
        emit Launched(token, sale, budget, proceeds);
    }
}
