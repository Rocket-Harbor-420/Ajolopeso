// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IAjopLiquidityHook} from "./AjopLiquidityManager.sol";

/// @notice Unlaunched candidate. Direct purchases and DAO purchases have distinct routing.
/// @dev The owner can pause purchases and DAO execution but cannot mint or withdraw custody.
contract AjopGovernedDistribution is ERC20, Ownable, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_ISSUANCE = 42_000_000_000_000 ether;
    uint256 public constant OPERATOR_ALLOCATION = MAX_ISSUANCE / 20;
    uint256 public constant RATE = 100 ether;
    uint256 public constant LOCK_PERIOD = 365 days;
    uint256 public constant EXECUTION_WINDOW = 30 days;
    uint256 public immutable votingPeriod;
    address public immutable treasury;
    address public immutable liquidityReceiver;
    IERC20 public immutable usdc;
    IERC20 public immutable usdt;
    uint256 public immutable usdcUnit;
    uint256 public immutable usdtUnit;
    uint256 public issued;
    uint256 public reservedIssuance;
    mapping(address => uint256) public developmentBalance;

    struct Position {
        address owner;
        uint256 principal;
        uint256 unlockAt;
        uint256 reserved;
        uint256 consumed;
    }
    enum State { Voting, Approved, Rejected, Executed, Expired }
    struct Proposal {
        address beneficiary;
        address asset;
        uint256 ajopAmount;
        uint256 voteEnds;
        uint256 yes;
        uint256 no;
        State state;
        bytes32 descriptionHash;
    }
    struct Vote {
        uint256 weight;
        bool support;
        bool settled;
    }
    uint256 public nextPosition = 1;
    uint256 public nextProposal = 1;
    mapping(uint256 => Position) public positions;
    mapping(uint256 => Proposal) public proposals;
    mapping(uint256 => mapping(uint256 => Vote)) public votes;

    error InvalidConfiguration();
    error UnsupportedAsset();
    error InvalidAmount();
    error IssuanceLimit();
    error UnexpectedPayment();
    error InvalidPosition();
    error InvalidProposal();
    error InsufficientCapacity();
    error InsufficientBudget();
    error LockedVote();
    error RenunciationDisabled();

    event ExternalPurchase(address indexed buyer, address indexed asset, uint256 ajop, uint256 paid,
        uint256 treasuryAmount, uint256 developmentAmount, uint256 liquidityAmount);
    event LiquidityDeferred(address indexed asset);
    event Staked(uint256 indexed positionId, address indexed holder, uint256 amount, uint256 unlockAt);
    event Withdrawn(uint256 indexed positionId, address indexed holder, uint256 returnedAmount, uint256 penalty);
    event Proposed(uint256 indexed proposalId, address indexed beneficiary, address asset, uint256 ajop, bytes32 descriptionHash);
    event Voted(uint256 indexed proposalId, uint256 indexed positionId, uint256 weight, bool support);
    event Finalized(uint256 indexed proposalId, State state);
    event VoteSettled(uint256 indexed proposalId, uint256 indexed positionId, bool consumed);
    event DaoPurchase(uint256 indexed proposalId, address indexed beneficiary, address indexed asset, uint256 ajop, uint256 paid);

    constructor(address operator_, address owner_, address treasury_, address liquidityReceiver_,
        address usdc_, address usdt_, uint256 votingPeriod_)
        ERC20("Ajolopeso", "AJOP") Ownable(owner_)
    {
        if (operator_ == address(0) || operator_ == address(this) || treasury_ == address(0) ||
            treasury_ == address(this) || liquidityReceiver_ == address(0) || liquidityReceiver_ == address(this) ||
            treasury_ == liquidityReceiver_ || usdc_ == usdt_ || usdc_.code.length == 0 || usdt_.code.length == 0 ||
            votingPeriod_ == 0 || votingPeriod_ >= LOCK_PERIOD) revert InvalidConfiguration();
        uint8 d1 = IERC20Metadata(usdc_).decimals();
        uint8 d2 = IERC20Metadata(usdt_).decimals();
        if (d1 < 2 || d1 > 18 || d2 < 2 || d2 > 18) revert InvalidConfiguration();
        treasury = treasury_;
        liquidityReceiver = liquidityReceiver_;
        usdc = IERC20(usdc_);
        usdt = IERC20(usdt_);
        usdcUnit = 10 ** uint256(d1);
        usdtUnit = 10 ** uint256(d2);
        votingPeriod = votingPeriod_;
        issued = OPERATOR_ALLOCATION;
        _mint(operator_, OPERATOR_ALLOCATION);
        _pause();
    }

    function unit(address asset) public view returns (uint256) {
        if (asset == address(usdc)) return usdcUnit;
        if (asset == address(usdt)) return usdtUnit;
        revert UnsupportedAsset();
    }

    /// @notice Exact quote only. Amounts that cannot be represented in payment units revert.
    function quote(address asset, uint256 ajopAmount) public view returns (uint256) {
        uint256 u = unit(asset);
        if (ajopAmount == 0 || mulmod(ajopAmount, u, RATE) != 0) revert InvalidAmount();
        return Math.mulDiv(ajopAmount, u, RATE);
    }

    function _collect(IERC20 asset, address from, uint256 amount) private {
        uint256 beforeBalance = asset.balanceOf(address(this));
        asset.safeTransferFrom(from, address(this), amount);
        uint256 afterBalance = asset.balanceOf(address(this));
        if (afterBalance < beforeBalance || afterBalance - beforeBalance != amount) revert UnexpectedPayment();
    }

    function _issue(address to, uint256 amount) private {
        if (to == address(0) || to == address(this)) revert InvalidAmount();
        if (amount > MAX_ISSUANCE - issued) revert IssuanceLimit();
        issued += amount;
        _mint(to, amount);
    }

    /// @notice External purchase. Rounding residue goes to the managed treasury.
    function buy(address asset, uint256 ajopAmount, uint256 maxPayment) external whenNotPaused nonReentrant {
        uint256 payment = quote(asset, ajopAmount);
        if (payment > maxPayment || ajopAmount > MAX_ISSUANCE - issued - reservedIssuance) revert InvalidAmount();
        IERC20 token = IERC20(asset);
        _collect(token, msg.sender, payment);
        uint256 dev = payment / 4;
        uint256 liquidity = payment / 4;
        uint256 treasuryShare = payment - dev - liquidity;
        developmentBalance[asset] += dev;
        token.safeTransfer(treasury, treasuryShare);
        token.safeTransfer(liquidityReceiver, liquidity);
        _issue(msg.sender, ajopAmount);
        emit ExternalPurchase(msg.sender, asset, ajopAmount, payment, treasuryShare, dev, liquidity);
        if (liquidityReceiver.code.length != 0) {
            try IAjopLiquidityHook(liquidityReceiver).onPurchase{gas: 600000}(asset) {} catch {
                emit LiquidityDeferred(asset);
            }
        } else {
            emit LiquidityDeferred(asset);
        }
    }

    function stake(uint256 amount) external nonReentrant returns (uint256 id) {
        if (amount == 0) revert InvalidAmount();
        _transfer(msg.sender, address(this), amount);
        id = nextPosition++;
        uint256 unlockAt = block.timestamp + LOCK_PERIOD;
        positions[id] = Position(msg.sender, amount, unlockAt, 0, 0);
        emit Staked(id, msg.sender, amount, unlockAt);
    }

    /// @notice Unused positions may exit early with a 50% fee to treasury. Used positions must mature.
    function withdraw(uint256 id) external nonReentrant {
        Position storage p = positions[id];
        if (p.owner != msg.sender || p.principal == 0) revert InvalidPosition();
        if (p.reserved != 0) revert LockedVote();
        if (p.consumed != 0 && block.timestamp < p.unlockAt) revert LockedVote();
        uint256 amount = p.principal;
        uint256 penalty = block.timestamp < p.unlockAt ? Math.ceilDiv(amount, 2) : 0;
        delete positions[id];
        if (penalty != 0) _transfer(address(this), treasury, penalty);
        _transfer(address(this), msg.sender, amount - penalty);
        emit Withdrawn(id, msg.sender, amount - penalty, penalty);
    }

    function propose(address beneficiary, address asset, uint256 ajopAmount, bytes32 descriptionHash)
        external returns (uint256 id)
    {
        if (beneficiary == address(0) || beneficiary == address(this) || descriptionHash == bytes32(0)) revert InvalidProposal();
        uint256 payment = quote(asset, ajopAmount);
        if (developmentBalance[asset] < payment) revert InsufficientBudget();
        if (ajopAmount > MAX_ISSUANCE / 4 || ajopAmount > MAX_ISSUANCE - issued - reservedIssuance) revert InvalidAmount();
        id = nextProposal++;
        proposals[id] = Proposal(beneficiary, asset, ajopAmount, block.timestamp + votingPeriod, 0, 0, State.Voting, descriptionHash);
        emit Proposed(id, beneficiary, asset, ajopAmount, descriptionHash);
    }

    /// @notice Reserve voting weight immediately. Yes votes are capped at four times the request.
    function vote(uint256 proposalId, uint256 positionId, uint256 weight, bool support) external {
        Proposal storage q = proposals[proposalId];
        Position storage p = positions[positionId];
        if (q.beneficiary == address(0) || q.state != State.Voting || block.timestamp >= q.voteEnds) revert InvalidProposal();
        if (p.owner != msg.sender || p.principal == 0 || p.unlockAt < q.voteEnds) revert InvalidPosition();
        if (weight == 0 || votes[proposalId][positionId].weight != 0 ||
            weight > p.principal - p.reserved - p.consumed) revert InsufficientCapacity();
        if (support && weight > q.ajopAmount * 4 - q.yes) revert InsufficientCapacity();
        p.reserved += weight;
        votes[proposalId][positionId] = Vote(weight, support, false);
        if (support) q.yes += weight;
        else q.no += weight;
        emit Voted(proposalId, positionId, weight, support);
    }

    function finalize(uint256 id) external {
        Proposal storage q = proposals[id];
        if (q.beneficiary == address(0) || q.state != State.Voting || block.timestamp < q.voteEnds) revert InvalidProposal();
        if (block.timestamp >= q.voteEnds + EXECUTION_WINDOW) q.state = State.Expired;
        else if (q.yes == q.ajopAmount * 4 && q.yes > q.no &&
            q.ajopAmount <= MAX_ISSUANCE - issued - reservedIssuance &&
            developmentBalance[q.asset] >= quote(q.asset, q.ajopAmount)) {
            developmentBalance[q.asset] -= quote(q.asset, q.ajopAmount);
            reservedIssuance += q.ajopAmount;
            q.state = State.Approved;
        }
        else q.state = State.Rejected;
        emit Finalized(id, q.state);
    }

    /// @notice DAO purchase routes 100% of its payment to treasury, without the external split.
    function execute(uint256 id) external whenNotPaused nonReentrant {
        Proposal storage q = proposals[id];
        if (q.state != State.Approved || block.timestamp >= q.voteEnds + EXECUTION_WINDOW) revert InvalidProposal();
        uint256 payment = quote(q.asset, q.ajopAmount);
        if (q.ajopAmount > MAX_ISSUANCE - issued) revert IssuanceLimit();
        q.state = State.Executed;
        reservedIssuance -= q.ajopAmount;
        IERC20(q.asset).safeTransfer(treasury, payment);
        _issue(q.beneficiary, q.ajopAmount);
        emit DaoPurchase(id, q.beneficiary, q.asset, q.ajopAmount, payment);
    }

    function expire(uint256 id) external {
        Proposal storage q = proposals[id];
        if (q.state != State.Approved || block.timestamp < q.voteEnds + EXECUTION_WINDOW) revert InvalidProposal();
        q.state = State.Expired;
        reservedIssuance -= q.ajopAmount;
        developmentBalance[q.asset] += quote(q.asset, q.ajopAmount);
        emit Finalized(id, q.state);
    }

    /// @notice Release failed votes, or permanently consume successful yes weight for this position.
    function settleVote(uint256 proposalId, uint256 positionId) external {
        Proposal storage q = proposals[proposalId];
        Vote storage v = votes[proposalId][positionId];
        if (q.state == State.Voting || q.state == State.Approved || v.weight == 0 || v.settled) revert InvalidProposal();
        v.settled = true;
        Position storage p = positions[positionId];
        p.reserved -= v.weight;
        bool consume = q.state == State.Executed && v.support;
        if (consume) p.consumed += v.weight;
        emit VoteSettled(proposalId, positionId, consume);
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }
    function renounceOwnership() public view override onlyOwner { revert RenunciationDisabled(); }
}