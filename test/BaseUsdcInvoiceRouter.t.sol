// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {BaseUsdcInvoiceRouter} from "../src/payments/BaseUsdcInvoiceRouter.sol";

interface VmBaseRouterTest {
    function chainId(uint256 newChainId) external;
    function etch(address target, bytes calldata newRuntimeBytecode) external;
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
}

/// @dev Local ERC-20 stand-in installed at the canonical Base USDC address. It proves
///      router accounting/transfer behavior only; it is not evidence about Circle USDC.
contract BaseUsdcMock {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    bool public shortTransfer;

    function decimals() external pure returns (uint8) { return 6; }

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }

    function setShortTransfer(bool enabled) external { shortTransfer = enabled; }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 approved = allowance[from][msg.sender];
        require(approved >= amount, "insufficient allowance");
        if (approved != type(uint256).max) allowance[from][msg.sender] = approved - amount;
        require(balanceOf[from] >= amount, "insufficient balance");
        balanceOf[from] -= amount;
        balanceOf[to] += shortTransfer && amount > 0 ? amount - 1 : amount;
        return true;
    }
}

contract BaseUsdcInvoiceRouterTest {
    VmBaseRouterTest private constant vm =
        VmBaseRouterTest(address(uint160(uint256(keccak256("hevm cheat code")))));

    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant TREASURY = address(0xB0B);
    address private constant MANAGER = address(0xA11CE);
    address private constant PAYER = address(0xCAFE);
    uint256 private constant INVOICE_AMOUNT = 25_000_000; // 25 USDC (6 decimals)

    BaseUsdcInvoiceRouter private router;

    function setUp() public {
        vm.chainId(8453);
        BaseUsdcMock mockImplementation = new BaseUsdcMock();
        vm.etch(USDC, address(mockImplementation).code);
        router = new BaseUsdcInvoiceRouter(TREASURY, MANAGER);
        vm.prank(MANAGER);
        router.setPaused(false);
        BaseUsdcMock(USDC).mint(PAYER, INVOICE_AMOUNT * 2);
    }

    function testDeploymentStartsPausedUntilManagerEnablesPayments() public {
        BaseUsdcInvoiceRouter fresh = new BaseUsdcInvoiceRouter(TREASURY, MANAGER);
        require(fresh.paused(), "new router must start paused");
        bytes32 invoiceId = keccak256("initially-paused");
        vm.prank(MANAGER);
        fresh.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(PAYER);
        BaseUsdcMock(USDC).approve(address(fresh), INVOICE_AMOUNT);
        vm.prank(PAYER);
        (bool paidWhilePaused,) = address(fresh).call(abi.encodeCall(fresh.payInvoice, (invoiceId)));
        require(!paidWhilePaused, "new router accepted payment before activation");
        (bool unauthorized,) = address(fresh).call(abi.encodeCall(fresh.setPaused, (false)));
        require(!unauthorized, "non-manager resumed payments");
        vm.prank(MANAGER);
        fresh.setPaused(false);
        require(!fresh.paused(), "manager could not resume");
        vm.prank(PAYER);
        fresh.payInvoice(invoiceId);
        require(BaseUsdcMock(USDC).balanceOf(TREASURY) == INVOICE_AMOUNT, "payment failed after activation");
    }

    function testManagerRotationRequiresPauseAndAcceptanceByNominee() public {
        address next = address(0xBEEF);
        vm.prank(MANAGER);
        (bool activeProposal,) = address(router).call(abi.encodeCall(router.proposeInvoiceManager, (next)));
        require(!activeProposal, "rotation allowed while active");
        vm.prank(MANAGER);
        router.setPaused(true);
        (bool unauthorized,) = address(router).call(abi.encodeCall(router.proposeInvoiceManager, (next)));
        require(!unauthorized, "non-manager nominated a replacement");
        vm.prank(MANAGER);
        router.proposeInvoiceManager(next);
        (bool wrongAcceptor,) = address(router).call(abi.encodeCall(router.acceptInvoiceManager, ()));
        require(!wrongAcceptor, "non-nominee accepted");
        vm.prank(next);
        router.acceptInvoiceManager();
        require(router.invoiceManager() == next && router.pendingInvoiceManager() == address(0), "rotation failed");
        vm.prank(MANAGER);
        (bool oldManager,) = address(router).call(abi.encodeCall(router.setPaused, (false)));
        require(!oldManager, "old manager retained control");
        vm.prank(next);
        router.setPaused(false);
        require(!router.paused(), "new manager cannot resume");
    }

    function testResumingCancelsPendingManagerNomination() public {
        address next = address(0xBEEF);
        vm.prank(MANAGER);
        router.setPaused(true);
        vm.prank(MANAGER);
        router.proposeInvoiceManager(next);
        vm.prank(MANAGER);
        router.setPaused(false);
        vm.prank(MANAGER);
        router.setPaused(true);
        vm.prank(next);
        (bool accepted,) = address(router).call(abi.encodeCall(router.acceptInvoiceManager, ()));
        require(!accepted && router.pendingInvoiceManager() == address(0), "stale nomination accepted");
    }

    function testRegistersExactPayerAmountAndExpiry() public {
        bytes32 invoiceId = keccak256("order-1");
        uint64 expiry = uint64(block.timestamp + 1 hours);

        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), expiry);

        (address payer, uint128 amount, uint64 expiresAt, BaseUsdcInvoiceRouter.InvoiceStatus status) =
            router.invoices(invoiceId);
        require(payer == PAYER, "payer mismatch");
        require(amount == INVOICE_AMOUNT, "amount mismatch");
        require(expiresAt == expiry, "expiry mismatch");
        require(status == BaseUsdcInvoiceRouter.InvoiceStatus.open, "invoice not open");
    }

    function testPaymentTransfersExactUsdcDirectlyToTreasuryAndIsOneTime() public {
        bytes32 invoiceId = keccak256("order-2");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));

        vm.prank(PAYER);
        BaseUsdcMock(USDC).approve(address(router), INVOICE_AMOUNT);
        vm.prank(PAYER);
        router.payInvoice(invoiceId);

        require(BaseUsdcMock(USDC).balanceOf(TREASURY) == INVOICE_AMOUNT, "treasury did not receive exact amount");
        require(BaseUsdcMock(USDC).balanceOf(PAYER) == INVOICE_AMOUNT, "payer balance incorrect");
        (,,, BaseUsdcInvoiceRouter.InvoiceStatus status) = router.invoices(invoiceId);
        require(status == BaseUsdcInvoiceRouter.InvoiceStatus.paid, "invoice not paid");

        (bool replaySucceeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!replaySucceeded, "replay unexpectedly succeeded");
    }

    function testRejectsPaymentFromDifferentPayer() public {
        bytes32 invoiceId = keccak256("order-3");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        (bool succeeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!succeeded, "unbound payer accepted");
    }

    function testRejectsTreasuryAsPayer() public {
        vm.prank(MANAGER);
        (bool succeeded,) = address(router).call(abi.encodeCall(router.createInvoice,
            (keccak256("self-payment"), TREASURY, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours))));
        require(!succeeded, "treasury could pay itself");
    }

    function testRejectsInexactTreasuryReceiptAndRollsBack() public {
        bytes32 invoiceId = keccak256("short-payment");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(PAYER);
        BaseUsdcMock(USDC).approve(address(router), INVOICE_AMOUNT);
        BaseUsdcMock(USDC).setShortTransfer(true);
        vm.prank(PAYER);
        (bool succeeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!succeeded, "inexact receipt accepted");
        (,,, BaseUsdcInvoiceRouter.InvoiceStatus status) = router.invoices(invoiceId);
        require(status == BaseUsdcInvoiceRouter.InvoiceStatus.open, "invoice status did not roll back");
        require(BaseUsdcMock(USDC).balanceOf(TREASURY) == 0, "treasury balance did not roll back");
        require(BaseUsdcMock(USDC).balanceOf(PAYER) == INVOICE_AMOUNT * 2, "payer balance did not roll back");
    }

    function testRejectsExpiredInvoice() public {
        bytes32 invoiceId = keccak256("order-4");
        uint64 expiry = uint64(block.timestamp + 1);
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), expiry);
        vm.warp(expiry);
        vm.prank(PAYER);
        (bool succeeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!succeeded, "expired invoice paid");
    }

    function testRejectsCreationByNonManagerAndDuplicateIds() public {
        bytes32 invoiceId = keccak256("order-5");
        (bool unauthorized,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours)))
        );
        require(!unauthorized, "non-manager created invoice");

        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(MANAGER);
        (bool duplicate,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours)))
        );
        require(!duplicate, "duplicate invoice id accepted");
    }

    function testRejectsInvalidInvoiceParameters() public {
        uint64 validExpiry = uint64(block.timestamp + 1 hours);
        vm.prank(MANAGER);
        (bool zeroId,) = address(router).call(
            abi.encodeCall(router.createInvoice, (bytes32(0), PAYER, uint128(INVOICE_AMOUNT), validExpiry))
        );
        require(!zeroId, "zero invoice id accepted");

        bytes32 invoiceId = keccak256("invalid-order");
        vm.prank(MANAGER);
        (bool zeroPayer,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, address(0), uint128(INVOICE_AMOUNT), validExpiry))
        );
        require(!zeroPayer, "zero payer accepted");

        vm.prank(MANAGER);
        (bool zeroAmount,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(0), validExpiry))
        );
        require(!zeroAmount, "zero amount accepted");

        vm.prank(MANAGER);
        (bool excessiveAmount,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(router.MAX_USDC_BASE_UNITS() + 1), validExpiry))
        );
        require(!excessiveAmount, "amount above cap accepted");

        vm.prank(MANAGER);
        (bool alreadyExpired,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp)))
        );
        require(!alreadyExpired, "already expired invoice accepted");

        vm.prank(MANAGER);
        (bool ttlTooLong,) = address(router).call(
            abi.encodeCall(router.createInvoice, (invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + router.MAX_INVOICE_TTL() + 1)))
        );
        require(!ttlTooLong, "invoice beyond TTL accepted");
    }

    function testPauseBlocksPaymentButManagerCanResume() public {
        bytes32 invoiceId = keccak256("order-6");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(PAYER);
        BaseUsdcMock(USDC).approve(address(router), INVOICE_AMOUNT);

        vm.prank(MANAGER);
        router.setPaused(true);
        vm.prank(PAYER);
        (bool pausedPay,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!pausedPay, "payment accepted while paused");

        vm.prank(MANAGER);
        router.setPaused(false);
        vm.prank(PAYER);
        router.payInvoice(invoiceId);
        require(BaseUsdcMock(USDC).balanceOf(TREASURY) == INVOICE_AMOUNT, "payment failed after resume");
    }

    function testCancellationIsFinalAndUnpayable() public {
        bytes32 invoiceId = keccak256("order-7");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(MANAGER);
        router.cancelInvoice(invoiceId);
        vm.prank(PAYER);
        (bool succeeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!succeeded, "cancelled invoice paid");
    }

    function testTransferFailureDoesNotMarkInvoicePaid() public {
        bytes32 invoiceId = keccak256("order-8");
        vm.prank(MANAGER);
        router.createInvoice(invoiceId, PAYER, uint128(INVOICE_AMOUNT), uint64(block.timestamp + 1 hours));
        vm.prank(PAYER);
        (bool succeeded,) = address(router).call(abi.encodeCall(router.payInvoice, (invoiceId)));
        require(!succeeded, "payment without allowance succeeded");
        (,,, BaseUsdcInvoiceRouter.InvoiceStatus status) = router.invoices(invoiceId);
        require(status == BaseUsdcInvoiceRouter.InvoiceStatus.open, "failed transfer consumed invoice");
    }
}
