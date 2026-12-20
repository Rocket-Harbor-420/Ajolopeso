// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title BaseUsdcInvoiceRouter
/// @notice Production candidate for one-to-one Base USDC invoice settlement.
/// @dev Not deployed or independently reviewed. Payments require an exact, pre-registered
///      invoice, the bound payer, and an explicit USDC allowance. Funds go directly to
///      the operator-controlled treasury; this contract does not custody balances.
contract BaseUsdcInvoiceRouter {
    using SafeERC20 for IERC20;

    uint256 public constant BASE_CHAIN_ID = 8453;
    uint256 public constant MAX_USDC_BASE_UNITS = 1_000_000_000_000; // 1,000,000 USDC
    uint64 public constant MAX_INVOICE_TTL = 7 days;
    address public constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    enum InvoiceStatus {
        none,
        open,
        paid,
        cancelled
    }

    struct Invoice {
        address payer;
        uint128 amount;
        uint64 expiresAt;
        InvoiceStatus status;
    }

    address public immutable treasury;
    address public invoiceManager;
    address public pendingInvoiceManager;
    /// @notice Payments start paused until the manager explicitly enables them.
    bool public paused = true;
    mapping(bytes32 invoiceId => Invoice invoice) public invoices;

    error WrongChain(uint256 actualChainId);
    error InvalidAddress();
    error InvalidUsdcDecimals(uint8 decimals_);
    error InvalidInvoiceId();
    error InvoiceAlreadyExists(bytes32 invoiceId);
    error InvoiceNotOpen(bytes32 invoiceId);
    error InvalidPayer();
    error InexactPayment();
    error InvalidAmount(uint256 amount);
    error InvalidExpiry(uint64 expiresAt);
    error UnauthorizedManager();
    error PayerMismatch(address expected, address actual);
    error InvoiceExpired(bytes32 invoiceId);
    error PaymentsPaused();
    error ManagerRotationRequiresPause();

    event InvoiceCreated(
        bytes32 indexed invoiceId,
        address indexed payer,
        uint256 amount,
        uint64 expiresAt
    );
    event InvoicePaid(
        bytes32 indexed invoiceId,
        address indexed payer,
        address indexed token,
        uint256 amount
    );
    event InvoiceCancelled(bytes32 indexed invoiceId);
    event PaymentsPausedChanged(bool paused, address indexed manager);
    event InvoiceManagerProposed(address indexed currentManager, address indexed nextManager);
    event InvoiceManagerChanged(address indexed previousManager, address indexed nextManager);

    constructor(address treasury_, address invoiceManager_) {
        if (block.chainid != BASE_CHAIN_ID) revert WrongChain(block.chainid);
        if (treasury_ == address(0) || invoiceManager_ == address(0)) revert InvalidAddress();
        if (IERC20Metadata(USDC).decimals() != 6) {
            revert InvalidUsdcDecimals(IERC20Metadata(USDC).decimals());
        }
        treasury = treasury_;
        invoiceManager = invoiceManager_;
    }

    modifier onlyManager() {
        if (msg.sender != invoiceManager) revert UnauthorizedManager();
        _;
    }

    /// @notice Nominate a replacement while payments are paused. Zero cancels a nomination.
    function proposeInvoiceManager(address nextManager) external onlyManager {
        if (!paused) revert ManagerRotationRequiresPause();
        if (nextManager == invoiceManager) revert InvalidAddress();
        pendingInvoiceManager = nextManager;
        emit InvoiceManagerProposed(msg.sender, nextManager);
    }

    /// @notice The nominated account must accept control itself while payments remain paused.
    function acceptInvoiceManager() external {
        if (!paused) revert ManagerRotationRequiresPause();
        if (msg.sender != pendingInvoiceManager || msg.sender == address(0)) revert UnauthorizedManager();
        address previous = invoiceManager;
        invoiceManager = msg.sender;
        pendingInvoiceManager = address(0);
        emit InvoiceManagerChanged(previous, msg.sender);
    }

    /// @notice Registers an immutable invoice for one payer and exact USDC amount.
    /// @dev An expired or cancelled invoice ID cannot be reused. The manager should store
    ///      its invoice ID off-chain before sending this transaction and reconcile the
    ///      emitted event before showing the payment instructions to the buyer.
    function createInvoice(bytes32 invoiceId, address payer, uint128 amount, uint64 expiresAt)
        external
        onlyManager
    {
        if (invoiceId == bytes32(0)) revert InvalidInvoiceId();
        if (invoices[invoiceId].status != InvoiceStatus.none) revert InvoiceAlreadyExists(invoiceId);
        if (payer == address(0) || payer == treasury) revert InvalidPayer();
        if (amount == 0 || amount > MAX_USDC_BASE_UNITS) revert InvalidAmount(amount);
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_INVOICE_TTL) {
            revert InvalidExpiry(expiresAt);
        }

        invoices[invoiceId] = Invoice({
            payer: payer,
            amount: amount,
            expiresAt: expiresAt,
            status: InvoiceStatus.open
        });
        emit InvoiceCreated(invoiceId, payer, amount, expiresAt);
    }

    /// @notice Cancels an unpaid invoice. Paid invoices are final and require a separate treasury refund.
    function cancelInvoice(bytes32 invoiceId) external onlyManager {
        Invoice storage invoice = invoices[invoiceId];
        if (invoice.status != InvoiceStatus.open) revert InvoiceNotOpen(invoiceId);
        invoice.status = InvoiceStatus.cancelled;
        emit InvoiceCancelled(invoiceId);
    }

    /// @notice Stops or resumes new invoice payments. Manager control should be a recoverable multisig.
    function setPaused(bool paused_) external onlyManager {
        if (paused == paused_) return;
        if (!paused_ && pendingInvoiceManager != address(0)) {
            pendingInvoiceManager = address(0);
            emit InvoiceManagerProposed(msg.sender, address(0));
        }
        paused = paused_;
        emit PaymentsPausedChanged(paused_, msg.sender);
    }

    /// @notice Settles one registered invoice, transferring the exact amount directly to the treasury.
    function payInvoice(bytes32 invoiceId) external {
        if (paused) revert PaymentsPaused();
        Invoice storage invoice = invoices[invoiceId];
        if (invoice.status != InvoiceStatus.open) revert InvoiceNotOpen(invoiceId);
        if (block.timestamp >= invoice.expiresAt) revert InvoiceExpired(invoiceId);
        if (msg.sender != invoice.payer) revert PayerMismatch(invoice.payer, msg.sender);

        uint256 amount = invoice.amount;
        uint256 treasuryBalanceBefore = IERC20(USDC).balanceOf(treasury);
        // Effects precede the token call. A failed transfer reverts the status change.
        invoice.status = InvoiceStatus.paid;
        IERC20(USDC).safeTransferFrom(msg.sender, treasury, amount);
        if (IERC20(USDC).balanceOf(treasury) != treasuryBalanceBefore + amount) revert InexactPayment();
        emit InvoicePaid(invoiceId, msg.sender, USDC, amount);
    }
}
