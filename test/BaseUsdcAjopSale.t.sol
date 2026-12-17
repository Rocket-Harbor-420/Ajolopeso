// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {BaseUsdcAjopSale} from "../src/sales/BaseUsdcAjopSale.sol";

interface VmAjopSaleTest {
    function chainId(uint256 newChainId) external;
    function etch(address target, bytes calldata newRuntimeBytecode) external;
    function prank(address sender) external;
    function warp(uint256 timestamp) external;
}

contract BaseSaleTokenMock {
    uint8 public immutable decimals;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor(uint8 decimals_) { decimals = decimals_; }

    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - amount;
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract BaseUsdcAjopSaleTest {
    VmAjopSaleTest private constant vm =
        VmAjopSaleTest(address(uint160(uint256(keccak256("hevm cheat code")))));

    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant TREASURY = address(0xB0B);
    address private constant OWNER = address(0xA11CE);
    address private constant UNSOLD_RECIPIENT = address(0xBEEF);
    address private constant BUYER = address(0xCAFE);
    uint256 private constant E18 = 1 ether;

    BaseSaleTokenMock private ajop;
    BaseUsdcAjopSale private sale;

    function setUp() public {
        vm.chainId(8453);
        vm.warp(100);

        BaseSaleTokenMock usdcImplementation = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(usdcImplementation).code);

        ajop = new BaseSaleTokenMock(18);
        uint256[] memory caps = new uint256[](3);
        uint256[] memory rates = new uint256[](3);
        caps[0] = 300 * E18;
        caps[1] = 60 * E18;
        caps[2] = 50 * E18;
        rates[0] = 300;
        rates[1] = 60;
        rates[2] = 50;
        sale = new BaseUsdcAjopSale(
            address(ajop), TREASURY, OWNER, UNSOLD_RECIPIENT, 110, 1_000, caps, rates
        );
        ajop.mint(address(sale), 410 * E18);
        BaseSaleTokenMock(USDC).mint(BUYER, 5_000_000);
    }

    function testQuoteAndPurchaseCrossTwoTranchesAtomically() public {
        vm.warp(110);
        uint256 tokenAmount = 360 * E18;
        require(sale.quoteTokens(tokenAmount) == 2_000_000, "quote mismatch");

        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 2_000_000);
        vm.prank(BUYER);
        sale.buyTokens(tokenAmount, 2_000_000);

        require(BaseSaleTokenMock(USDC).balanceOf(TREASURY) == 2_000_000, "treasury payment mismatch");
        require(BaseSaleTokenMock(USDC).balanceOf(address(sale)) == 0, "sale held USDC");
        require(ajop.balanceOf(BUYER) == tokenAmount, "AJOP delivery mismatch");
        require(sale.totalSold() == tokenAmount, "total sold mismatch");
        (,, uint256 firstRate) = sale.tiers(0);
        (uint256 firstCap, uint256 firstSold,) = sale.tiers(0);
        (uint256 secondCap, uint256 secondSold,) = sale.tiers(1);
        require(firstRate == 300 && firstCap == firstSold, "first tier not filled");
        require(secondSold == secondCap, "second tier not filled");
    }

    function testThirdTrancheCostsOneUsdcForFiftyAjop() public {
        vm.warp(110);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 2_000_000);
        vm.prank(BUYER);
        sale.buyTokens(360 * E18, 2_000_000);

        require(sale.quoteTokens(50 * E18) == 1_000_000, "third tranche quote mismatch");
    }

    function testMaxUsdcBoundRevertsWithoutChangingBalancesOrCounters() public {
        vm.warp(110);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 2_000_000);
        vm.prank(BUYER);
        (bool succeeded,) = address(sale).call(
            abi.encodeCall(sale.buyTokens, (360 * E18, 1_999_999))
        );

        require(!succeeded, "slippage bound ignored");
        require(BaseSaleTokenMock(USDC).balanceOf(TREASURY) == 0, "USDC moved on revert");
        require(ajop.balanceOf(BUYER) == 0, "AJOP moved on revert");
        require(sale.totalSold() == 0, "counter moved on revert");
    }

    function testInsufficientInventoryAndWrongWindowFailClosed() public {
        uint256[] memory caps = new uint256[](1);
        uint256[] memory rates = new uint256[](1);
        caps[0] = 10 * E18;
        rates[0] = 50;
        BaseUsdcAjopSale emptySale = new BaseUsdcAjopSale(
            address(ajop), TREASURY, OWNER, UNSOLD_RECIPIENT, 110, 1_000, caps, rates
        );
        vm.warp(110);
        (bool notFunded,) = address(emptySale).call(
            abi.encodeCall(emptySale.buyTokens, (1 * E18, 100_000))
        );
        require(!notFunded, "unfunded sale accepted purchase");

        (bool noInventory,) = address(sale).call(
            abi.encodeCall(sale.quoteTokens, (411 * E18))
        );
        require(!noInventory, "quote exceeded sale cap");

        vm.warp(1_000);
        (bool ended,) = address(sale).call(
            abi.encodeCall(sale.buyTokens, (1 * E18, 100_000))
        );
        require(!ended, "purchase accepted after end");
    }

    function testOwnerPauseAndTreasurySelfPurchaseAreRejected() public {
        vm.warp(110);
        vm.prank(OWNER);
        sale.pause();
        (bool paused,) = address(sale).call(abi.encodeCall(sale.buyTokens, (1 * E18, 100_000)));
        require(!paused, "paused sale accepted purchase");

        vm.prank(OWNER);
        sale.unpause();
        vm.prank(TREASURY);
        (bool selfPurchase,) = address(sale).call(
            abi.encodeCall(sale.buyTokens, (1 * E18, 100_000))
        );
        require(!selfPurchase, "treasury self-purchase accepted");
    }

    function testOwnerCannotRenounceEmergencyPauseControl() public {
        vm.prank(OWNER);
        (bool succeeded,) = address(sale).call(abi.encodeCall(sale.renounceOwnership, ()));
        require(!succeeded, "owner renounced pause control");
        require(sale.owner() == OWNER, "owner changed after failed renunciation");
    }

    function testNonBaseDeploymentRejected() public {
        vm.chainId(1);
        uint256[] memory caps = new uint256[](1);
        uint256[] memory rates = new uint256[](1);
        caps[0] = E18;
        rates[0] = 50;
        (bool succeeded,) = address(this).call(
            abi.encodeCall(
                this.deploySale,
                (address(ajop), TREASURY, OWNER, UNSOLD_RECIPIENT, uint64(110), uint64(1_000), caps, rates)
            )
        );
        require(!succeeded, "non-Base deployment accepted");
    }

    function deploySale(
        address ajop_,
        address treasury_,
        address owner_,
        address unsoldRecipient_,
        uint64 startAt_,
        uint64 endAt_,
        uint256[] memory caps_,
        uint256[] memory rates_
    ) external returns (address) {
        return address(new BaseUsdcAjopSale(
            ajop_, treasury_, owner_, unsoldRecipient_, startAt_, endAt_, caps_, rates_
        ));
    }

    function testUnsoldInventoryReturnsOnlyAfterSaleEndToFixedRecipient() public {
        (bool early,) = address(sale).call(abi.encodeCall(sale.recoverUnsold, ()));
        require(!early, "unsold inventory recovered early");

        vm.warp(1_000);
        sale.recoverUnsold();
        require(ajop.balanceOf(UNSOLD_RECIPIENT) == 410 * E18, "unsold inventory sent to wrong recipient");
        require(ajop.balanceOf(address(sale)) == 0, "sale inventory remains after recovery");
        require(sale.unsoldRecovered(), "recovery not recorded");
        ajop.mint(address(sale), 410 * E18);
        (bool repeated,) = address(sale).call(abi.encodeCall(sale.recoverUnsold, ()));
        require(!repeated, "repeated recovery accepted");
        require(ajop.balanceOf(address(sale)) == 410 * E18, "repeat consumed unrelated deposit");
    }
}
