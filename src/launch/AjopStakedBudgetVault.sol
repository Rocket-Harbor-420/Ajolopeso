// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IAjopBudgetSale {
    function token() external view returns (address);
    function proceeds() external view returns (address);
    function buyForBudget(address recipient, uint256 usdcAmount) external returns (uint256);
}
interface IAjopBudgetProceeds { function budgetVault() external view returns (address); }
interface IAjopBudgetSupply { function remainingForSale() external view returns (uint256); }

/// @notice Candidate USDC development budget with holder voting and proposal-specific AJOP locks.
/// @dev The conversion rate is an explicit governance design parameter, not a market oracle.
contract AjopStakedBudgetVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    uint256 public constant LOCK_DURATION = 365 days;
    uint256 public constant COLLATERAL_MULTIPLIER = 4;
    IERC20 public immutable ajop;
    address public immutable binder;
    IAjopBudgetSale public sale;
    IVotes public immutable votes;
    uint256 public immutable ajopPerUsdc;
    uint64 public immutable votingDuration;
    uint64 public immutable executionDelay;
    uint16 public immutable quorumBps;
    uint256 public proposalCount;

    struct Proposal {
        address recipient;
        uint256 usdcAmount;
        uint256 requestedAjop;
        bytes32 descriptionHash;
        uint256 snapshot;
        uint256 voteEnd;
        uint256 expires;
        uint256 forVotes;
        uint256 againstVotes;
        uint256 locked;
        uint256 executedAt;
    }
    struct Lock { uint256 amount; uint256 unlockAt; }
    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(address => Lock)) public locks;
    mapping(uint256 => mapping(address => bool)) public voted;

    error InvalidConfiguration();
    error InvalidProposal();
    error VotingClosed();
    error InvalidLock();
    error NotApproved();
    error InexactTransfer();
    event Proposed(uint256 indexed id, address indexed recipient, uint256 usdcAmount, uint256 requestedAjop, bytes32 descriptionHash);
    event Voted(uint256 indexed id, address indexed voter, bool support, uint256 weight);
    event Locked(uint256 indexed id, address indexed holder, uint256 amount, uint256 unlockAt);
    event Unlocked(uint256 indexed id, address indexed holder, uint256 amount);
    event Executed(uint256 indexed id, address indexed recipient, uint256 usdcAmount);

    constructor(IERC20 token_, uint256 rate_, uint64 votingDuration_, uint64 executionDelay_, uint16 quorumBps_) {
        if (block.chainid != 8453 || address(token_).code.length == 0 || rate_ == 0 || rate_ > 1e18 ||
            votingDuration_ == 0 || executionDelay_ == 0 ||
            uint256(votingDuration_) + executionDelay_ + 30 days >= LOCK_DURATION ||
            quorumBps_ > 10000) revert InvalidConfiguration();
        ajop = token_;
        binder = msg.sender;
        votes = IVotes(address(token_));
        ajopPerUsdc = rate_;
        votingDuration = votingDuration_;
        executionDelay = executionDelay_;
        quorumBps = quorumBps_;
    }

    function bindSale(address saleAddress) external {
        IAjopBudgetSale sale_ = IAjopBudgetSale(saleAddress);
        if (msg.sender != binder || address(sale) != address(0) || address(sale_).code.length == 0 ||
            sale_.token() != address(ajop) || IAjopBudgetProceeds(sale_.proceeds()).budgetVault() != address(this)) {
            revert InvalidConfiguration();
        }
        sale = sale_;
    }

    /// @notice Round the AJOP equivalent up to the smallest token unit.
    function requiredLock(uint256 usdcAmount) public view returns (uint256) {
        uint256 requested = Math.mulDiv(usdcAmount, ajopPerUsdc * 1 ether, 1e6, Math.Rounding.Ceil);
        return requested * COLLATERAL_MULTIPLIER;
    }

    function propose(address recipient, uint256 usdcAmount, bytes32 descriptionHash) external returns (uint256 id) {
        if (address(sale) == address(0) || recipient == address(0) || recipient == address(this) || usdcAmount == 0 ||
            usdcAmount > USDC.balanceOf(address(this)) || descriptionHash == bytes32(0) ||
            block.number == 0 || ajop.balanceOf(msg.sender) == 0) revert InvalidProposal();
        uint256 requested = Math.mulDiv(usdcAmount, ajopPerUsdc * 1 ether, 1e6, Math.Rounding.Ceil);
        if (requested > type(uint256).max / COLLATERAL_MULTIPLIER ||
            requested > IAjopBudgetSupply(address(ajop)).remainingForSale()) revert InvalidProposal();
        id = ++proposalCount;
        Proposal storage p = proposals[id];
        p.recipient = recipient;
        p.usdcAmount = usdcAmount;
        p.requestedAjop = requested;
        p.descriptionHash = descriptionHash;
        p.snapshot = block.number - 1;
        p.voteEnd = block.timestamp + votingDuration;
        p.expires = p.voteEnd + executionDelay + 30 days;
        emit Proposed(id, recipient, usdcAmount, requested, descriptionHash);
    }

    /// @notice Multiple holders may contribute to the same proposal. Each deposit locks for a year.
    /// @dev Deposits do not reserve the voting threshold. Only votes count toward approval.
    function lock(uint256 id, uint256 amount) external nonReentrant {
        Proposal storage p = proposals[id];
        if (p.recipient == address(0) || block.timestamp >= p.voteEnd || voted[id][msg.sender] || amount == 0 ||
            p.executedAt != 0) revert InvalidLock();
        uint256 beforeBalance = ajop.balanceOf(address(this));
        ajop.safeTransferFrom(msg.sender, address(this), amount);
        if (ajop.balanceOf(address(this)) != beforeBalance + amount) revert InexactTransfer();
        Lock storage l = locks[id][msg.sender];
        l.amount += amount;
        l.unlockAt = block.timestamp + LOCK_DURATION;
        p.locked += amount;
        emit Locked(id, msg.sender, amount, l.unlockAt);
    }

    /// @notice Each vote uses only the principal locked for this proposal. It cannot be reused.
    function castVote(uint256 id, bool support) external {
        Proposal storage p = proposals[id];
        if (p.recipient == address(0) || block.timestamp >= p.voteEnd || voted[id][msg.sender]) revert VotingClosed();
        uint256 weight = locks[id][msg.sender].amount;
        if (weight == 0) revert VotingClosed();
        voted[id][msg.sender] = true;
        if (support) p.forVotes += weight;
        else p.againstVotes += weight;
        emit Voted(id, msg.sender, support, weight);
    }

    function execute(uint256 id) external nonReentrant {
        Proposal storage p = proposals[id];
        if (p.recipient == address(0) || p.executedAt != 0 ||
            block.timestamp < p.voteEnd + executionDelay || block.timestamp >= p.expires ||
            p.locked < p.requestedAjop * COLLATERAL_MULTIPLIER || p.forVotes <= p.againstVotes ||
            p.forVotes + p.againstVotes < p.requestedAjop * COLLATERAL_MULTIPLIER ||
            p.forVotes + p.againstVotes < Math.mulDiv(votes.getPastTotalSupply(p.snapshot), quorumBps, 10000, Math.Rounding.Ceil) ||
            p.usdcAmount > USDC.balanceOf(address(this))) revert NotApproved();
        p.executedAt = block.timestamp;
        if (address(sale) == address(0)) revert InvalidConfiguration();
        USDC.forceApprove(address(sale), p.usdcAmount);
        uint256 receivedAjop = sale.buyForBudget(p.recipient, p.usdcAmount);
        USDC.forceApprove(address(sale), 0);
        if (receivedAjop != p.requestedAjop) revert InexactTransfer();
        emit Executed(id, p.recipient, p.usdcAmount);
    }

    /// @notice Each holder can recover principal one year after their last deposit.
    function unlock(uint256 id) external nonReentrant {
        Proposal storage p = proposals[id];
        Lock memory l = locks[id][msg.sender];
        if (l.amount == 0 || block.timestamp < l.unlockAt) revert InvalidLock();
        delete locks[id][msg.sender];
        p.locked -= l.amount;
        ajop.safeTransfer(msg.sender, l.amount);
        emit Unlocked(id, msg.sender, l.amount);
    }
}
