// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

library AjopDeveloperSchedule {
    // 2027-01-01 00:00 America/Mexico_City (06:00 UTC).
    uint64 internal constant UNLOCK_AT = 1798783200;
}

/// @title AjolopesoFixedSupply
/// @notice Fixed-supply, freely transferable AJOP.
/// @dev The token does not implement a sale, reserve or redemption promise. Code and transactions are intended for
///      public community review after deployment; no pre-deployment external audit is required.
contract AjolopesoFixedSupply is ERC20, ERC20Permit, ERC20Votes {
    uint16 public constant BPS = 10_000;

    struct Allocation {
        address recipient;
        uint256 amount;
    }

    uint256 public immutable fixedSupply;
    uint16 public immutable developerShareBps;
    address public immutable developer;
    address public immutable developerVesting;

    error ZeroAddress();
    error InvalidSupply();
    error InvalidDeveloperShare(uint16 shareBps);
    error InvalidAllocation(address recipient, uint256 amount);
    error DuplicateRecipient(address recipient);
    error AllocationTotalMismatch(uint256 expected, uint256 actual);

    constructor(uint256 supply_, address developer_, uint16 developerShareBps_, uint64 developerUnlockAt_, Allocation[] memory allocations)
        ERC20("Ajolopeso", "AJOP") ERC20Permit("Ajolopeso")
    {
        if (developer_ == address(0)) revert ZeroAddress();
        if (developer_ == address(this)) revert InvalidAllocation(developer_, 0);
        if (supply_ == 0) revert InvalidSupply();
        if (developerShareBps_ == 0 || developerShareBps_ >= BPS) {
            revert InvalidDeveloperShare(developerShareBps_);
        }
        if (allocations.length == 0) revert AllocationTotalMismatch(supply_, 0);

        uint256 developerAmount = Math.mulDiv(supply_, developerShareBps_, BPS);
        if (developerAmount == 0) revert InvalidSupply();
        uint256 publicAllocation = supply_ - developerAmount;
        uint256 allocated;
        for (uint256 i; i < allocations.length; ++i) {
            Allocation memory allocation = allocations[i];
            if (
                allocation.recipient == address(0) || allocation.recipient == developer_
                    || allocation.recipient == address(this) || allocation.amount == 0
            ) {
                revert InvalidAllocation(allocation.recipient, allocation.amount);
            }
            for (uint256 j; j < i; ++j) {
                if (allocations[j].recipient == allocation.recipient) revert DuplicateRecipient(allocation.recipient);
            }
            allocated += allocation.amount;
        }
        if (allocated != publicAllocation) revert AllocationTotalMismatch(publicAllocation, allocated);

        fixedSupply = supply_;
        developerShareBps = developerShareBps_;
        developer = developer_;

        AjopDeveloperVesting vesting = new AjopDeveloperVesting(IERC20(address(this)), developer_, developerAmount, developerUnlockAt_);
        developerVesting = address(vesting);
        _mint(address(vesting), developerAmount);

        for (uint256 i; i < allocations.length; ++i) {
            _mint(allocations[i].recipient, allocations[i].amount);
        }
    }

    function _update(address from, address to, uint256 amount) internal override(ERC20, ERC20Votes) {
        super._update(from, to, amount);
    }
    function nonces(address owner) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}

/// @notice Non-revocable developer allocation with a fixed unlock date and three-year total vesting period.
/// @dev Vesting accrues from launch. No release is possible before the approved unlock date.
contract AjopDeveloperVesting {
    using SafeERC20 for IERC20;

    uint64 public constant UNLOCK_AT = AjopDeveloperSchedule.UNLOCK_AT;
    uint64 public constant DURATION = 3 * 365 days;

    IERC20 public immutable token;
    address public immutable beneficiary;
    uint64 public immutable start;
    uint256 public immutable allocation;
    uint256 public released;

    error ZeroAddress();
    error ZeroAllocation();
    error TimestampOverflow();
    error NotBeneficiary();
    error NothingToRelease();
    error InvalidCliff();

    event TokensReleased(address indexed beneficiary, uint256 amount);

    constructor(IERC20 token_, address beneficiary_, uint256 allocation_, uint64 unlockAt_) {
        if (address(token_) == address(0) || beneficiary_ == address(0)) revert ZeroAddress();
        if (allocation_ == 0) revert ZeroAllocation();
        if (unlockAt_ != UNLOCK_AT) revert InvalidCliff();
        if (block.timestamp > type(uint64).max) revert TimestampOverflow();
        token = token_;
        beneficiary = beneficiary_;
        start = uint64(block.timestamp);
        allocation = allocation_;
    }

    function vestedAmount(uint256 timestamp) public view returns (uint256) {
        if (timestamp < UNLOCK_AT || timestamp < start) return 0;
        if (timestamp >= uint256(start) + DURATION) return allocation;
        return Math.mulDiv(allocation, timestamp - uint256(start), DURATION);
    }

    function releasable() public view returns (uint256) {
        return vestedAmount(block.timestamp) - released;
    }

    function release() external {
        if (msg.sender != beneficiary) revert NotBeneficiary();
        uint256 amount = releasable();
        if (amount == 0) revert NothingToRelease();
        released += amount;
        token.safeTransfer(beneficiary, amount);
        emit TokensReleased(beneficiary, amount);
    }
}
