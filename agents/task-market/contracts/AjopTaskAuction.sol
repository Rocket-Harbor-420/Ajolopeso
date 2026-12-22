// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface ITaskAjopSale {
    function token() external view returns (address);
    function USDC() external view returns (address);
    function buy(uint256 amount, uint256 minimum, uint256 deadline) external returns (uint256);
}

/// @notice Candidate funded task auction. Deploy only after independent review.
/// @dev USDC purchases through the sale are irreversible. Refunds are in AJOP.
contract AjopTaskAuction is ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 public constant SELECTION_WINDOW = 7 days;
    uint256 public constant REVIEW_WINDOW = 3 days;
    uint256 public constant DISPUTE_WINDOW = 7 days;
    IERC20 public immutable ajop;
    IERC20 public immutable usdc;
    ITaskAjopSale public immutable sale;
    address public guardian;
    address public pendingGuardian;
    // New deployments start closed. Existing tasks can always be settled.
    bool public intakePaused = true;

    enum State { None, Open, Assigned, Submitted, Disputed, Closed }
    struct Task {
        address sponsor;
        address resolver;
        address agent;
        uint256 budget;
        uint256 award;
        uint256 bidDeadline;
        uint256 workDuration;
        uint256 nextDeadline;
        bytes32 termsHash;
        bytes32 deliveryHash;
        State state;
    }
    uint256 public taskCount;
    mapping(uint256 => Task) public tasks;
    mapping(uint256 => mapping(address => uint256)) public bids;
    mapping(address => uint256) public credits;

    error InvalidConfiguration();
    error InvalidTask();
    error WrongState();
    error Unauthorized();
    error Deadline();
    error InexactTransfer();
    error NoCredit();
    event Opened(uint256 indexed id, address indexed sponsor, address indexed resolver, uint256 budget, bytes32 termsHash, uint256 bidDeadline, uint256 workDuration);
    event Bid(uint256 indexed id, address indexed agent, uint256 amount);
    event Assigned(uint256 indexed id, address indexed agent, uint256 amount);
    event Submitted(uint256 indexed id, bytes32 deliveryHash);
    event Disputed(uint256 indexed id);
    event Closed(uint256 indexed id, uint256 agentAmount, uint256 sponsorAmount);
    event Withdrawn(address indexed recipient, uint256 amount);
    event IntakePaused(bool paused);
    event GuardianProposed(address indexed candidate);
    event GuardianChanged(address indexed previous, address indexed current);

    constructor(IERC20 ajop_, IERC20 usdc_, ITaskAjopSale sale_) {
        if (address(ajop_).code.length == 0 || address(usdc_).code.length == 0 ||
            address(sale_).code.length == 0 || address(ajop_) == address(usdc_) ||
            sale_.token() != address(ajop_) || sale_.USDC() != address(usdc_)) revert InvalidConfiguration();
        ajop = ajop_;
        usdc = usdc_;
        sale = sale_;
        guardian = msg.sender;
        emit GuardianChanged(address(0), msg.sender);
    }

    /// @notice Controls new task funding only. Existing tasks and withdrawals remain available.
    function setIntakePaused(bool paused) external {
        if (msg.sender != guardian) revert Unauthorized();
        intakePaused = paused;
        emit IntakePaused(paused);
    }

    /// @notice Propose a replacement guardian. Zero cancels a pending proposal.
    function proposeGuardian(address candidate) external {
        if (msg.sender != guardian) revert Unauthorized();
        if (candidate == guardian) revert InvalidConfiguration();
        pendingGuardian = candidate;
        emit GuardianProposed(candidate);
    }

    /// @notice The proposed guardian must accept from its own address.
    function acceptGuardian() external {
        if (msg.sender != pendingGuardian || msg.sender == address(0)) revert Unauthorized();
        address previous = guardian;
        guardian = msg.sender;
        pendingGuardian = address(0);
        emit GuardianChanged(previous, msg.sender);
    }

    /// @notice Approve this contract for the exact AJOP budget first.
    function open(uint256 budget, address resolver, bytes32 termsHash, uint256 bidDeadline, uint256 workDuration)
        external nonReentrant returns (uint256 id)
    {
        _validate(resolver, termsHash, bidDeadline, workDuration);
        if (budget == 0) revert InvalidTask();
        uint256 beforeBalance = ajop.balanceOf(address(this));
        ajop.safeTransferFrom(msg.sender, address(this), budget);
        if (ajop.balanceOf(address(this)) != beforeBalance + budget) revert InexactTransfer();
        return _open(budget, resolver, termsHash, bidDeadline, workDuration);
    }

    /// @notice Buy AJOP and open a funded task atomically. Sale proceeds cannot be reclaimed.
    function openWithUsdc(uint256 amount, uint256 minAjop, uint256 purchaseDeadline, address resolver,
        bytes32 termsHash, uint256 bidDeadline, uint256 workDuration)
        external nonReentrant returns (uint256 id)
    {
        _validate(resolver, termsHash, bidDeadline, workDuration);
        if (amount == 0 || minAjop == 0 || block.timestamp > purchaseDeadline) revert InvalidTask();
        uint256 usdcBefore = usdc.balanceOf(address(this));
        uint256 ajopBefore = ajop.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        if (usdc.balanceOf(address(this)) != usdcBefore + amount) revert InexactTransfer();
        usdc.forceApprove(address(sale), amount);
        uint256 bought = sale.buy(amount, minAjop, purchaseDeadline);
        usdc.forceApprove(address(sale), 0);
        if (bought < minAjop || ajop.balanceOf(address(this)) != ajopBefore + bought ||
            usdc.balanceOf(address(this)) != usdcBefore) revert InexactTransfer();
        return _open(bought, resolver, termsHash, bidDeadline, workDuration);
    }

    function _validate(address resolver, bytes32 termsHash, uint256 deadline, uint256 duration) private view {
        if (intakePaused) revert WrongState();
        if (resolver == address(0) || resolver == msg.sender || termsHash == bytes32(0) ||
            deadline < block.timestamp + 1 hours || deadline > block.timestamp + 30 days ||
            duration < 1 hours || duration > 30 days) revert InvalidTask();
    }

    function _open(uint256 budget, address resolver, bytes32 termsHash, uint256 deadline, uint256 duration)
        private returns (uint256 id)
    {
        id = ++taskCount;
        tasks[id] = Task(msg.sender, resolver, address(0), budget, 0, deadline, duration, 0, termsHash, bytes32(0), State.Open);
        emit Opened(id, msg.sender, resolver, budget, termsHash, deadline, duration);
    }

    function bid(uint256 id, uint256 amount) external {
        Task storage t = tasks[id];
        if (t.state != State.Open) revert WrongState();
        if (block.timestamp >= t.bidDeadline) revert Deadline();
        if (msg.sender == t.sponsor || msg.sender == t.resolver) revert Unauthorized();
        if (amount == 0 || amount > t.budget || bids[id][msg.sender] != 0) revert InvalidTask();
        bids[id][msg.sender] = amount;
        emit Bid(id, msg.sender, amount);
    }

    function assign(uint256 id, address agent) external {
        Task storage t = tasks[id];
        if (t.state != State.Open) revert WrongState();
        if (msg.sender != t.sponsor) revert Unauthorized();
        if (block.timestamp < t.bidDeadline || block.timestamp > t.bidDeadline + SELECTION_WINDOW) revert Deadline();
        uint256 amount = bids[id][agent];
        if (amount == 0) revert InvalidTask();
        t.agent = agent;
        t.award = amount;
        t.nextDeadline = block.timestamp + t.workDuration;
        t.state = State.Assigned;
        credits[t.sponsor] += t.budget - amount;
        emit Assigned(id, agent, amount);
    }

    function submit(uint256 id, bytes32 deliveryHash) external {
        Task storage t = tasks[id];
        if (t.state != State.Assigned) revert WrongState();
        if (msg.sender != t.agent) revert Unauthorized();
        if (block.timestamp > t.nextDeadline) revert Deadline();
        if (deliveryHash == bytes32(0)) revert InvalidTask();
        t.deliveryHash = deliveryHash;
        t.state = State.Submitted;
        t.nextDeadline = block.timestamp + REVIEW_WINDOW;
        emit Submitted(id, deliveryHash);
    }

    function accept(uint256 id) external {
        Task storage t = tasks[id];
        if (t.state != State.Submitted) revert WrongState();
        if (msg.sender != t.sponsor) revert Unauthorized();
        _close(id, t, t.award);
    }

    function dispute(uint256 id) external {
        Task storage t = tasks[id];
        if (t.state != State.Submitted) revert WrongState();
        if (msg.sender != t.sponsor) revert Unauthorized();
        if (block.timestamp > t.nextDeadline) revert Deadline();
        t.state = State.Disputed;
        t.nextDeadline = block.timestamp + DISPUTE_WINDOW;
        emit Disputed(id);
    }

    function resolve(uint256 id, uint256 agentAmount) external {
        Task storage t = tasks[id];
        if (t.state != State.Disputed) revert WrongState();
        if (msg.sender != t.resolver) revert Unauthorized();
        if (block.timestamp > t.nextDeadline) revert Deadline();
        if (agentAmount > t.award) revert InvalidTask();
        _close(id, t, agentAmount);
    }

    /// @notice Anyone can settle expired tasks. Unresolved disputes split the award equally.
    function expire(uint256 id) external {
        Task storage t = tasks[id];
        if (t.state == State.Open) {
            if (block.timestamp <= t.bidDeadline + SELECTION_WINDOW) revert Deadline();
            t.award = t.budget;
            _close(id, t, 0);
        } else {
            if (t.state != State.Assigned && t.state != State.Submitted && t.state != State.Disputed) revert WrongState();
            if (block.timestamp <= t.nextDeadline) revert Deadline();
            uint256 payout = t.state == State.Assigned ? 0 : t.state == State.Submitted ? t.award : t.award / 2;
            _close(id, t, payout);
        }
    }

    function _close(uint256 id, Task storage t, uint256 agentAmount) private {
        uint256 sponsorAmount = t.award - agentAmount;
        t.state = State.Closed;
        if (agentAmount != 0) credits[t.agent] += agentAmount;
        credits[t.sponsor] += sponsorAmount;
        emit Closed(id, agentAmount, sponsorAmount);
    }

    /// @notice Pull payments avoid a recipient blocking settlement of other tasks.
    function withdraw() external nonReentrant {
        uint256 amount = credits[msg.sender];
        if (amount == 0) revert NoCredit();
        credits[msg.sender] = 0;
        ajop.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount);
    }
}
