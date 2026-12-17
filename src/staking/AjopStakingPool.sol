// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Unfunded candidate for a finite, time-weighted AJOP rewards pool.
/// @dev No minting, principal withdrawal by an administrator, or guaranteed yield.
/// Funding starts the schedule once. Unallocated emissions can be returned only after it ends.
contract AjopStakingPool is ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 private constant SCALE = 1e27;
    IERC20 public immutable token;
    address public immutable funder;
    address public immutable refundRecipient;
    uint64 public immutable duration;
    uint256 public start;
    uint256 public end;
    uint256 public budget;
    uint256 public emitted;
    uint256 public unallocated;
    uint256 public rewardIndex;
    uint256 public totalStaked;
    mapping(address => uint256) public stakeOf;
    mapping(address => uint256) public paidIndex;
    mapping(address => uint256) public rewards;

    error InvalidConfiguration();
    error InvalidAmount();
    error Unauthorized();
    error PoolInactive();
    error InexactTransfer();
    event Funded(uint256 amount, uint256 start, uint256 end);
    event Staked(address indexed account, uint256 amount);
    event Withdrawn(address indexed account, uint256 amount);
    event Claimed(address indexed account, uint256 amount);
    event UnallocatedReturned(address indexed recipient, uint256 amount);

    constructor(IERC20 token_, address funder_, address refundRecipient_, uint64 duration_) {
        if (address(token_).code.length == 0 || funder_ == address(0) ||
            refundRecipient_ == address(0) || refundRecipient_ == address(this) || duration_ == 0)
            revert InvalidConfiguration();
        token = token_;
        funder = funder_;
        refundRecipient = refundRecipient_;
        duration = duration_;
    }

    /// @notice Fund once, with rewards starting at the specified future timestamp.
    /// @dev The proposed maximum is 10% of the fixed token supply.
    function fund(uint256 amount, uint64 startsAt) external nonReentrant {
        if (msg.sender != funder) revert Unauthorized();
        if (start != 0 || amount == 0 || amount > token.totalSupply() / 10 ||
            startsAt == 0 || startsAt < block.timestamp) revert InvalidAmount();
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert InexactTransfer();
        budget = amount;
        start = startsAt;
        end = start + duration;
        emit Funded(amount, start, end);
    }

    function _update(address account) private {
        if (start != 0) {
            uint256 t = Math.min(block.timestamp, end);
            uint256 scheduled = t <= start ? 0 : Math.mulDiv(budget, t - start, duration);
            uint256 delta = scheduled - emitted;
            emitted = scheduled;
            if (totalStaked == 0) unallocated += delta;
            else rewardIndex += Math.mulDiv(delta, SCALE, totalStaked);
        }
        rewards[account] += Math.mulDiv(stakeOf[account], rewardIndex - paidIndex[account], SCALE);
        paidIndex[account] = rewardIndex;
    }

    function stake(uint256 amount) external nonReentrant {
        if (start == 0 || block.timestamp >= end) revert PoolInactive();
        if (amount == 0) revert InvalidAmount();
        _update(msg.sender);
        uint256 beforeBalance = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != beforeBalance + amount) revert InexactTransfer();
        stakeOf[msg.sender] += amount;
        totalStaked += amount;
        emit Staked(msg.sender, amount);
    }

    /// @notice Principal remains withdrawable during and after the reward period.
    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0 || amount > stakeOf[msg.sender]) revert InvalidAmount();
        _update(msg.sender);
        stakeOf[msg.sender] -= amount;
        totalStaked -= amount;
        token.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }

    function claim() external nonReentrant {
        _update(msg.sender);
        uint256 amount = rewards[msg.sender];
        if (amount == 0) revert InvalidAmount();
        rewards[msg.sender] = 0;
        token.safeTransfer(msg.sender, amount);
        emit Claimed(msg.sender, amount);
    }

    /// @notice Anyone may return only emissions from periods with no stake to the fixed recipient.
    function returnUnallocated() external nonReentrant {
        if (start == 0 || block.timestamp < end) revert PoolInactive();
        _update(msg.sender);
        uint256 amount = unallocated;
        if (amount == 0) revert InvalidAmount();
        unallocated = 0;
        token.safeTransfer(refundRecipient, amount);
        emit UnallocatedReturned(refundRecipient, amount);
    }
}
