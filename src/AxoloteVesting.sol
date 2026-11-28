// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title AxoloteVesting
/// @notice Holds package AXO until a fixed 3, 6, or 12 month release date.
/// @dev No multipliers, yield, cancellation, or administrator withdrawal are provided.
contract AxoloteVesting {
    using SafeERC20 for IERC20;

    uint64 public constant THREE_MONTHS = 90 days;
    uint64 public constant SIX_MONTHS = 180 days;
    uint64 public constant TWELVE_MONTHS = 365 days;

    struct Grant {
        address beneficiary;
        uint128 amount;
        uint64 unlockAt;
        bool released;
    }

    IERC20 public immutable axo;
    address public packageSale;
    uint256 public nextGrantId;
    mapping(uint256 grantId => Grant grant) public grants;

    error ZeroAddress();
    error SaleAlreadyConfigured();
    error PackageSaleMustBeContract();
    error Unauthorized();
    error UnsupportedDuration(uint64 duration);
    error AmountTooLarge();
    error UnlockTimestampOverflow();
    error GrantNotFound();
    error NotBeneficiary();
    error StillLocked(uint64 unlockAt);
    error AlreadyReleased();

    event GrantCreated(uint256 indexed grantId, address indexed beneficiary, uint256 amount, uint64 unlockAt);
    event GrantReleased(uint256 indexed grantId, address indexed beneficiary, uint256 amount);
    event PackageSaleConfigured(address indexed packageSale);

    constructor(IERC20 axo_, address governance_) {
        if (address(axo_) == address(0) || governance_ == address(0)) revert ZeroAddress();
        axo = axo_;
        _governance = governance_;
    }

    address private immutable _governance;

    function setPackageSale(address packageSale_) external {
        if (msg.sender != _governance) revert Unauthorized();
        if (packageSale != address(0)) revert SaleAlreadyConfigured();
        if (packageSale_ == address(0)) revert ZeroAddress();
        if (packageSale_.code.length == 0) revert PackageSaleMustBeContract();
        packageSale = packageSale_;
        emit PackageSaleConfigured(packageSale_);
    }

    function createGrant(address beneficiary, uint256 amount, uint64 duration)
        external
        returns (uint256 grantId)
    {
        if (msg.sender != packageSale) revert Unauthorized();
        if (beneficiary == address(0)) revert ZeroAddress();
        if (duration != THREE_MONTHS && duration != SIX_MONTHS && duration != TWELVE_MONTHS) {
            revert UnsupportedDuration(duration);
        }
        if (amount > type(uint128).max) revert AmountTooLarge();

        uint256 unlockTimestamp = block.timestamp + duration;
        if (unlockTimestamp > type(uint64).max) revert UnlockTimestampOverflow();
        grantId = nextGrantId++;
        // The bound above proves this narrowing conversion fits in uint64.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint64 unlockAt = uint64(unlockTimestamp);
        // The amount bound above proves this narrowing conversion fits in uint128.
        // forge-lint: disable-next-line(unsafe-typecast)
        grants[grantId] = Grant(beneficiary, uint128(amount), unlockAt, false);
        emit GrantCreated(grantId, beneficiary, amount, unlockAt);
    }

    function release(uint256 grantId) external {
        Grant storage grant = grants[grantId];
        if (grant.beneficiary == address(0)) revert GrantNotFound();
        if (msg.sender != grant.beneficiary) revert NotBeneficiary();
        if (grant.released) revert AlreadyReleased();
        if (block.timestamp < grant.unlockAt) revert StillLocked(grant.unlockAt);

        grant.released = true;
        axo.safeTransfer(grant.beneficiary, grant.amount);
        emit GrantReleased(grantId, grant.beneficiary, grant.amount);
    }
}
