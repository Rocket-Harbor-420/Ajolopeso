// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice USDC budget proposals approved by historical AJOP voting power.
/// @dev Holders must delegate voting power before the snapshot. Parameters are deployment decisions.
contract AjopBudgetVault is ReentrancyGuard {
    using SafeERC20 for IERC20;
    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address public immutable binder;
    uint64 public immutable votingDelay;
    uint64 public immutable votingPeriod;
    uint64 public immutable executionDelay;
    uint16 public immutable quorumBps;
    IVotes public token;
    uint256 public proposalCount;
    struct Proposal {
        address recipient;
        uint256 amount;
        bytes32 descriptionHash;
        uint256 snapshot;
        uint256 deadline;
        uint256 forVotes;
        uint256 againstVotes;
        bool executed;
    }
    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(address => bool)) public voted;
    error InvalidConfiguration();
    error Unauthorized();
    error InvalidProposal();
    error VotingClosed();
    error NotApproved();
    event TokenBound(address indexed token);
    event Proposed(uint256 indexed id, address indexed recipient, uint256 amount, bytes32 descriptionHash, uint256 snapshot, uint256 deadline);
    event Voted(uint256 indexed id, address indexed voter, bool support, uint256 weight);
    event Executed(uint256 indexed id, address indexed recipient, uint256 amount);

    constructor(address binder_, uint64 delay_, uint64 period_, uint64 executionDelay_, uint16 quorumBps_) {
        if (block.chainid != 8453 || binder_ == address(0) || delay_ == 0 || period_ == 0 ||
            executionDelay_ == 0 || quorumBps_ == 0 || quorumBps_ > 10000) revert InvalidConfiguration();
        binder = binder_;
        votingDelay = delay_;
        votingPeriod = period_;
        executionDelay = executionDelay_;
        quorumBps = quorumBps_;
    }

    function bindToken(address token_) external {
        if (msg.sender != binder || address(token) != address(0)) revert Unauthorized();
        if (token_.code.length == 0) revert InvalidConfiguration();
        token = IVotes(token_);
        emit TokenBound(token_);
    }

    function propose(address recipient, uint256 amount, bytes32 descriptionHash) external returns (uint256 id) {
        if (address(token) == address(0) || recipient == address(0) || recipient == address(this) ||
            amount == 0 || amount > USDC.balanceOf(address(this)) || descriptionHash == bytes32(0) ||
            token.getPastVotes(msg.sender, block.number - 1) == 0) revert InvalidProposal();
        id = ++proposalCount;
        uint256 snapshot = block.number + votingDelay;
        uint256 deadline = snapshot + votingPeriod;
        proposals[id] = Proposal(recipient, amount, descriptionHash, snapshot, deadline, 0, 0, false);
        emit Proposed(id, recipient, amount, descriptionHash, snapshot, deadline);
    }

    function castVote(uint256 id, bool support) external {
        Proposal storage p = proposals[id];
        if (p.recipient == address(0) || block.number <= p.snapshot || block.number > p.deadline ||
            voted[id][msg.sender]) revert VotingClosed();
        uint256 weight = token.getPastVotes(msg.sender, p.snapshot);
        if (weight == 0) revert Unauthorized();
        voted[id][msg.sender] = true;
        if (support) p.forVotes += weight;
        else p.againstVotes += weight;
        emit Voted(id, msg.sender, support, weight);
    }

    function execute(uint256 id) external nonReentrant {
        Proposal storage p = proposals[id];
        if (p.recipient == address(0) || p.executed || block.number <= p.deadline + executionDelay ||
            p.forVotes <= p.againstVotes ||
            p.forVotes + p.againstVotes < Math.mulDiv(token.getPastTotalSupply(p.snapshot), quorumBps, 10000, Math.Rounding.Ceil) ||
            p.amount > USDC.balanceOf(address(this))) revert NotApproved();
        p.executed = true;
        USDC.safeTransfer(p.recipient, p.amount);
        emit Executed(id, p.recipient, p.amount);
    }
}