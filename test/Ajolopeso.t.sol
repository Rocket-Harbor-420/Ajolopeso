// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ajolopeso} from "../src/Ajolopeso.sol";
import {AjolopesoReserve, IReserveAssetMxnPriceFeed} from "../src/AjolopesoReserve.sol";
import {Axolote} from "../src/Axolote.sol";
import {AxoloteVesting} from "../src/AxoloteVesting.sol";
import {MxnPerReserveAssetFeedAdapter} from "../src/MxnPerReserveAssetFeedAdapter.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

interface Vm {
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
}

contract MockUsdt is ERC20 {
    constructor() ERC20("Mock USDT", "USDT") {}
    function decimals() public pure override returns (uint8) { return 6; }
    function faucet(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockUsdtMxnFeed is IReserveAssetMxnPriceFeed {
    uint8 public constant override decimals = 8;
    uint80 public roundId = 1;
    int256 public answer = 17e8;
    uint256 public startedAt = block.timestamp;
    uint256 public updatedAt = block.timestamp;
    uint80 public answeredInRound = 1;

    function latestRoundData() external view override returns (uint80, int256, uint256, uint256, uint80) {
        return (roundId, answer, startedAt, updatedAt, answeredInRound);
    }

    function setPrice(int256 nextAnswer) external { answer = nextAnswer; roundId++; answeredInRound = roundId; }
    function setStartedAt(uint256 timestamp) external { startedAt = timestamp; }
    function setUpdatedAt(uint256 timestamp) external { updatedAt = timestamp; }
    function setAnsweredInRound(uint80 round) external { answeredInRound = round; }
}

/// @dev Self-contained Foundry tests; no forge-std dependency.
contract AjolopesoTest {
    uint256 private constant WAD = 1 ether;
    uint256 private constant USDT_UNIT = 1e6;
    address private constant OPERATOR = address(0xA11CE);
    address private constant LIQUIDITY = address(0x115B);
    address private constant DEVELOPMENT = address(0xD3E10);
    address private constant EMERGENCY_GUARDIAN = address(0xE911);
    address private constant GOVERNANCE_PROPOSER = address(0xB055);
    address private constant BUYER = address(0xB0B);
    address private constant RECIPIENT = address(0xCAFE);
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    Ajolopeso private ajop;
    Axolote private axo;
    AxoloteVesting private vesting;
    MockUsdt private usdt;
    MockUsdtMxnFeed private feed;
    AjolopesoReserve private reserve;

    function setUp() public {
        ajop = new Ajolopeso(address(this));
        axo = new Axolote(address(this), 2 ether);
        usdt = new MockUsdt();
        feed = new MockUsdtMxnFeed();
        vesting = new AxoloteVesting(axo, address(this));
        reserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            usdt,
            feed,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        reserve.setEmergencyGuardian(EMERGENCY_GUARDIAN);
        vesting.setPackageSale(address(reserve));
        ajop.setReserveManager(address(reserve));
        axo.setPackageSale(address(reserve));
        reserve.grantRole(reserve.SALE_ADMIN_ROLE(), address(this));
        reserve.setIssuanceEnabled(true);
        usdt.faucet(address(this), 1_000_000_000 * USDT_UNIT);
        usdt.approve(address(reserve), type(uint256).max);
    }

    function testMintRequires120PercentReserveAndRedeemsAtOnePeso() public {
        uint256 usdtIn = reserve.quoteReserveAssetForMxn(1.2 ether);
        uint256 mintedUsdt = reserve.mintWithReserveAsset(WAD, usdtIn, address(this));

        require(mintedUsdt == usdtIn, "incorrect USDT collected");
        require(ajop.balanceOf(address(this)) == WAD, "incorrect AJOP balance");
        require(reserve.coverageBps() >= 12_000, "reserve coverage below 120 percent");

        uint256 usdtBefore = usdt.balanceOf(address(this));
        uint256 redeemed = reserve.redeem(WAD, address(this));
        require(redeemed == reserve.quoteReserveAssetForMxn(WAD) || redeemed + 1 == reserve.quoteReserveAssetForMxn(WAD), "not near MXN par");
        require(usdt.balanceOf(address(this)) > usdtBefore, "redemption not transferred");
        require(ajop.totalSupply() == 0, "redeemed AJOP remains in supply");
        require(reserve.coverageBps() == type(uint256).max, "empty supply coverage sentinel");
    }

    function testFuzzMintMaintainsMinimumCoverage(uint256 amountSeed) public {
        uint256 ajopOut = amountSeed % (10 ether) + 1;
        uint256 reserveIn = reserve.quoteReserveAssetForMxn((ajopOut * 120) / 100);
        reserve.mintWithReserveAsset(ajopOut, reserveIn, address(this));
        require(reserve.coverageBps() >= 12_000, "fuzzed mint fell below coverage");
    }

    function testSupportPackageSplitsReserveOperatorAndDevelopmentFunds() public {
        uint256 packageUsdt = reserve.quoteReserveAssetForMxn(2 ether);
        uint256 operatorBefore = usdt.balanceOf(OPERATOR);
        uint256 liquidityBefore = usdt.balanceOf(LIQUIDITY);
        uint256 developmentBefore = usdt.balanceOf(DEVELOPMENT);
        uint256 reserveBefore = usdt.balanceOf(address(reserve));

        reserve.buySupportPackage(WAD, 0, BUYER, packageUsdt);

        require(ajop.balanceOf(BUYER) == WAD, "package AJOP amount");
        require(axo.balanceOf(BUYER) == WAD, "package AXO amount");
        require(usdt.balanceOf(address(reserve)) - reserveBefore == reserve.quoteReserveAssetForMxn(1.2 ether), "reserve allocation");
        require(usdt.balanceOf(OPERATOR) - operatorBefore == reserve.quoteReserveAssetForMxn(0.25 ether), "operator allocation");
        uint256 projectUsdt = packageUsdt - reserve.quoteReserveAssetForMxn(1.2 ether) - reserve.quoteReserveAssetForMxn(0.25 ether);
        uint256 liquidityUsdt = projectUsdt / 2;
        require(usdt.balanceOf(LIQUIDITY) - liquidityBefore == liquidityUsdt, "liquidity allocation");
        require(
            usdt.balanceOf(DEVELOPMENT) - developmentBefore
                == projectUsdt - liquidityUsdt,
            "development allocation"
        );
        require(reserve.totalLiquidityFunding() == liquidityUsdt, "liquidity contribution accounting");
        require(reserve.coverageBps() >= 12_000, "package reserve coverage below 120 percent");
    }

    function testFuzzPackageSplitsProjectShareEqually(uint256 packageSeed) public {
        uint256 packageCount = packageSeed % 2 + 1;
        uint256 ajopAmount = packageCount * WAD;
        uint256 packageUsdt = reserve.quoteReserveAssetForMxn(ajopAmount * 2);
        uint256 liquidityBefore = usdt.balanceOf(LIQUIDITY);
        uint256 developmentBefore = usdt.balanceOf(DEVELOPMENT);
        reserve.buySupportPackage(ajopAmount, 0, BUYER, packageUsdt);

        uint256 reserveAssetForAjop = reserve.quoteReserveAssetForMxn(ajopAmount * 120 / 100);
        uint256 operatorFunds = reserve.quoteReserveAssetForMxn(ajopAmount / 4);
        uint256 projectFunds = packageUsdt - reserveAssetForAjop - operatorFunds;
        uint256 expectedLiquidity = projectFunds / 2;
        uint256 actualLiquidity = usdt.balanceOf(LIQUIDITY) - liquidityBefore;
        uint256 actualDevelopment = usdt.balanceOf(DEVELOPMENT) - developmentBefore;
        require(actualLiquidity == expectedLiquidity, "fuzzed liquidity split incorrect");
        require(actualLiquidity + actualDevelopment == projectFunds, "fuzzed project funds not fully allocated");
        require(actualDevelopment - actualLiquidity <= 1, "split rounding exceeds one base unit");
    }

    function testLockedPackageVestsSameAmountWithNoMultiplier() public {
        uint256 packageUsdt = reserve.quoteReserveAssetForMxn(2 ether);
        reserve.buySupportPackage(WAD, 3, RECIPIENT, packageUsdt);

        require(axo.balanceOf(address(vesting)) == WAD, "AXO not held in vesting");
        require(axo.balanceOf(RECIPIENT) == 0, "locked AXO released early");
        (address beneficiary, uint128 amount, uint64 unlockAt, bool released) = vesting.grants(0);
        require(beneficiary == RECIPIENT && amount == WAD && !released, "incorrect grant");
        require(unlockAt == block.timestamp + 90 days, "incorrect 3-month unlock");

        vm.warp(unlockAt);
        vm.prank(RECIPIENT);
        vesting.release(0);
        require(axo.balanceOf(RECIPIENT) == WAD, "vested AXO not released");
        require(axo.balanceOf(address(vesting)) == 0, "vesting balance not cleared");
    }

    function testSixAndTwelveMonthOptionsUseTheirPublishedUnlockDurations() public {
        uint256 packageUsdt = reserve.quoteReserveAssetForMxn(2 ether);
        reserve.buySupportPackage(WAD, 6, address(0x606), packageUsdt);
        reserve.buySupportPackage(WAD, 12, address(0x1212), packageUsdt);

        (,, uint64 sixMonthUnlock,) = vesting.grants(0);
        (,, uint64 twelveMonthUnlock,) = vesting.grants(1);
        require(sixMonthUnlock == block.timestamp + 180 days, "incorrect 6-month unlock");
        require(twelveMonthUnlock == block.timestamp + 365 days, "incorrect 12-month unlock");
        require(axo.balanceOf(address(vesting)) == 2 * WAD, "vesting schedule changed token amount");
    }

    function testGovernanceCanDisableIssuance() public {
        reserve.setIssuanceEnabled(false);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, reserve.quoteReserveAssetForMxn(1.2 ether), address(this)))
        );
        require(!success, "issuance remained enabled");
    }

    function testEmergencyGuardianCanPauseButCannotResumeIssuance() public {
        vm.prank(EMERGENCY_GUARDIAN);
        reserve.pauseIssuance();
        require(!reserve.issuanceEnabled(), "emergency pause did not stop issuance");

        vm.prank(EMERGENCY_GUARDIAN);
        (bool success,) = address(reserve).call(abi.encodeCall(reserve.setIssuanceEnabled, (true)));
        require(!success, "emergency guardian resumed issuance");

        success = _resumeIssuanceAsGovernance();
        require(success, "governance should be able to resume after incident review");
    }

    function testNonGuardianCannotPauseIssuance() public {
        address outsider = address(0xBAD);
        vm.prank(outsider);
        (bool success,) = address(reserve).call(abi.encodeWithSignature("pauseIssuance()"));
        require(!success, "untrusted account paused issuance");
    }

    function _resumeIssuanceAsGovernance() private returns (bool success) {
        (success,) = address(reserve).call(abi.encodeCall(reserve.setIssuanceEnabled, (true)));
    }

    function testAjopSupplyCapCannotBeExceededAndMintDoesNotPayOperator() public {
        uint256 operatorBefore = usdt.balanceOf(OPERATOR);
        uint256 reserveIn = reserve.quoteReserveAssetForMxn(12 ether);
        reserve.mintWithReserveAsset(10 ether, reserveIn, address(this));
        require(ajop.totalSupply() == 10 ether, "AJOP cap not reached");
        require(usdt.balanceOf(OPERATOR) == operatorBefore, "operator paid outside AXO package sale");

        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, reserve.quoteReserveAssetForMxn(1.2 ether), address(this)))
        );
        require(!success, "AJOP cap exceeded");
    }

    function testNewReserveStartsWithIssuanceDisabled() public {
        AjolopesoReserve freshReserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            usdt,
            feed,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        freshReserve.setEmergencyGuardian(EMERGENCY_GUARDIAN);
        require(!freshReserve.issuanceEnabled(), "issuance enabled during deployment");
    }

    function testIssuanceCannotOpenBeforeEmergencyGuardianConfiguration() public {
        AjolopesoReserve freshReserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            usdt,
            feed,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        (bool success,) = address(freshReserve).call(abi.encodeCall(freshReserve.setIssuanceEnabled, (true)));
        require(!success, "issuance opened without emergency guardian");
    }

    function testEmergencyGuardianCannotBeOperatorOrTreasury() public {
        AjolopesoReserve operatorGuardianReserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            usdt,
            feed,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        (bool success,) = address(operatorGuardianReserve).call(
            abi.encodeCall(operatorGuardianReserve.setEmergencyGuardian, (OPERATOR))
        );
        require(!success, "operator became emergency guardian");

        AjolopesoReserve treasuryGuardianReserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            usdt,
            feed,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        (success,) = address(treasuryGuardianReserve).call(
            abi.encodeCall(treasuryGuardianReserve.setEmergencyGuardian, (LIQUIDITY))
        );
        require(!success, "liquidity treasury became emergency guardian");
    }

    function testGovernanceChangesWaitForTimelockDelay() public {
        address[] memory proposers = new address[](1);
        proposers[0] = GOVERNANCE_PROPOSER;
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        TimelockController timelock = new TimelockController(2 days, proposers, executors, address(0));
        reserve.grantRole(reserve.DEFAULT_ADMIN_ROLE(), address(timelock));
        reserve.grantRole(reserve.SALE_ADMIN_ROLE(), address(timelock));
        reserve.revokeRole(reserve.SALE_ADMIN_ROLE(), address(this));
        reserve.renounceRole(reserve.DEFAULT_ADMIN_ROLE(), address(this));

        bytes memory callData = abi.encodeCall(reserve.setIssuanceEnabled, (false));
        bytes32 salt = keccak256("ajop-governance-delay-test");
        vm.prank(GOVERNANCE_PROPOSER);
        timelock.schedule(address(reserve), 0, callData, bytes32(0), salt, 2 days);

        (bool directCall,) = address(reserve).call(callData);
        require(!directCall, "former administrator bypassed the timelock");
        (bool executedEarly,) = address(timelock).call(
            abi.encodeCall(timelock.execute, (address(reserve), 0, callData, bytes32(0), salt))
        );
        require(!executedEarly, "timelocked change executed too early");
        require(reserve.issuanceEnabled(), "early attempt changed reserve configuration");

        vm.warp(block.timestamp + 2 days);
        timelock.execute(address(reserve), 0, callData, bytes32(0), salt);
        require(!reserve.issuanceEnabled(), "ready governance change did not execute");
        require(timelock.getMinDelay() == 2 days, "unexpected governance delay");
    }

    function testOnlyConfiguredReserveCanMintOrBurnAndCannotBeReplaced() public {
        (bool success,) = address(ajop).call(abi.encodeCall(ajop.mint, (address(this), WAD)));
        require(!success, "governance directly minted AJOP");
        (success,) = address(ajop).call(abi.encodeCall(ajop.burnFrom, (address(this), WAD)));
        require(!success, "governance directly burned AJOP");
        (success,) = address(ajop).call(abi.encodeCall(ajop.setReserveManager, (address(this))));
        require(!success, "reserve manager was replaced");

        (success,) = address(axo).call(abi.encodeCall(axo.mint, (address(this), WAD)));
        require(!success, "governance directly minted AXO");
        (success,) = address(axo).call(abi.encodeCall(axo.setPackageSale, (address(this))));
        require(!success, "AXO package sale was replaced");
    }

    function testStaleOrInvalidOracleBlocksMintAndRedemption() public {
        uint256 usdtIn = reserve.quoteReserveAssetForMxn(1.2 ether);
        vm.warp(10 days);
        feed.setUpdatedAt(block.timestamp - 2 days);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, usdtIn, address(this)))
        );
        require(!success, "stale price quote accepted");

        feed.setUpdatedAt(block.timestamp);
        feed.setPrice(0);
        (success,) = address(reserve).call(abi.encodeCall(reserve.redeem, (WAD, address(this))));
        require(!success, "zero oracle price accepted");
    }

    function testOracleRejectsStartedAtAfterUpdatedAt() public {
        uint256 usdtIn = reserve.quoteReserveAssetForMxn(1.2 ether);
        feed.setStartedAt(block.timestamp + 1);
        feed.setUpdatedAt(block.timestamp);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, usdtIn, address(this)))
        );
        require(!success, "malformed oracle round accepted");
    }

    function testOracleRejectsRoundNotFullyAnswered() public {
        uint256 usdtIn = reserve.quoteReserveAssetForMxn(1.2 ether);
        feed.setAnsweredInRound(0);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, usdtIn, address(this)))
        );
        require(!success, "incomplete oracle round accepted");
    }

    function testMxnPerReserveAssetFeedAdapterComposesMxnPerUsdAndUsdPerUsdt0() public {
        vm.warp(2 days);
        MockUsdtMxnFeed mxnPerUsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed usdt0UsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed sequencerUptimeFeed = new MockUsdtMxnFeed();
        mxnPerUsdFeed.setPrice(17e8); // 17 MXN per USD.
        usdt0UsdFeed.setPrice(1e8); // 1 USD per USDT0.
        sequencerUptimeFeed.setPrice(0); // Sequencer is up.
        sequencerUptimeFeed.setStartedAt(block.timestamp - 1 hours - 1);
        MxnPerReserveAssetFeedAdapter adapter = new MxnPerReserveAssetFeedAdapter(
            mxnPerUsdFeed, usdt0UsdFeed, sequencerUptimeFeed, 1 days, 60
        );

        (uint80 roundId, int256 answer,, uint256 updatedAt, uint80 answeredInRound) = adapter.latestRoundData();
        require(answer == 17e8, "composed price incorrect");
        require(roundId != 0 && answeredInRound == roundId, "synthetic round invalid");
        require(updatedAt == block.timestamp, "composed timestamp incorrect");
        require(adapter.decimals() == 8, "composed feed decimals incorrect");
    }

    function testMxnPerReserveAssetFeedAdapterRejectsStaleAndSkewedFeeds() public {
        vm.warp(10 days);
        MockUsdtMxnFeed mxnPerUsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed usdt0UsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed sequencerUptimeFeed = new MockUsdtMxnFeed();
        mxnPerUsdFeed.setPrice(17e8);
        usdt0UsdFeed.setPrice(1e8);
        sequencerUptimeFeed.setPrice(0);
        sequencerUptimeFeed.setStartedAt(block.timestamp - 1 hours - 1);
        MxnPerReserveAssetFeedAdapter adapter = new MxnPerReserveAssetFeedAdapter(
            mxnPerUsdFeed, usdt0UsdFeed, sequencerUptimeFeed, 1 days, 60
        );

        mxnPerUsdFeed.setUpdatedAt(block.timestamp - 61);
        (bool success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "timestamp-skewed feed pair accepted");

        mxnPerUsdFeed.setUpdatedAt(block.timestamp - 2 days);
        usdt0UsdFeed.setUpdatedAt(block.timestamp - 2 days);
        (success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "stale feed pair accepted");
    }

    function testMxnPerReserveAssetFeedAdapterRejectsSequencerDown() public {
        vm.warp(2 days);
        MockUsdtMxnFeed mxnPerUsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed usdt0UsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed sequencerUptimeFeed = new MockUsdtMxnFeed();
        sequencerUptimeFeed.setPrice(1); // Sequencer is down.
        sequencerUptimeFeed.setStartedAt(block.timestamp - 2 hours);
        MxnPerReserveAssetFeedAdapter adapter = new MxnPerReserveAssetFeedAdapter(
            mxnPerUsdFeed, usdt0UsdFeed, sequencerUptimeFeed, 1 days, 60
        );

        (bool success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "price accepted while Arbitrum sequencer is down");
    }

    function testMxnPerReserveAssetFeedAdapterRequiresInitializedSequencerAndElapsedGracePeriod() public {
        vm.warp(2 days);
        MockUsdtMxnFeed mxnPerUsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed usdt0UsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed sequencerUptimeFeed = new MockUsdtMxnFeed();
        sequencerUptimeFeed.setPrice(0);
        sequencerUptimeFeed.setStartedAt(block.timestamp - 1 hours);
        MxnPerReserveAssetFeedAdapter adapter = new MxnPerReserveAssetFeedAdapter(
            mxnPerUsdFeed, usdt0UsdFeed, sequencerUptimeFeed, 1 days, 60
        );
        (bool success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "price accepted before sequencer grace period elapsed");

        sequencerUptimeFeed.setStartedAt(0); // Arbitrum feed is not initialized.
        (success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "uninitialized uptime feed accepted");

        sequencerUptimeFeed.setStartedAt(block.timestamp + 1);
        (success,) = address(adapter).staticcall(abi.encodeCall(adapter.latestRoundData, ()));
        require(!success, "future sequencer timestamp accepted");
    }

    function testReserveMintAndRedeemWorkThroughComposedOracle() public {
        vm.warp(2 days);
        MockUsdtMxnFeed mxnPerUsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed usdt0UsdFeed = new MockUsdtMxnFeed();
        MockUsdtMxnFeed sequencerUptimeFeed = new MockUsdtMxnFeed();
        mxnPerUsdFeed.setPrice(17e8);
        usdt0UsdFeed.setPrice(1e8);
        sequencerUptimeFeed.setPrice(0);
        sequencerUptimeFeed.setStartedAt(block.timestamp - 1 hours - 1);
        MxnPerReserveAssetFeedAdapter adapter = new MxnPerReserveAssetFeedAdapter(
            mxnPerUsdFeed, usdt0UsdFeed, sequencerUptimeFeed, 1 days, 60
        );

        Ajolopeso adapterAjop = new Ajolopeso(address(this));
        Axolote adapterAxo = new Axolote(address(this), 2 ether);
        AxoloteVesting adapterVesting = new AxoloteVesting(adapterAxo, address(this));
        AjolopesoReserve adapterReserve = new AjolopesoReserve(
            adapterAjop,
            adapterAxo,
            adapterVesting,
            usdt,
            adapter,
            address(this),
            OPERATOR,
            LIQUIDITY,
            DEVELOPMENT,
            10 ether,
            1 days
        );
        adapterAjop.setReserveManager(address(adapterReserve));
        adapterAxo.setPackageSale(address(adapterReserve));
        adapterVesting.setPackageSale(address(adapterReserve));
        adapterReserve.setEmergencyGuardian(EMERGENCY_GUARDIAN);
        adapterReserve.setIssuanceEnabled(true);
        usdt.approve(address(adapterReserve), type(uint256).max);

        uint256 reserveInput = adapterReserve.quoteReserveAssetForMxn(1.2 ether);
        adapterReserve.mintWithReserveAsset(WAD, reserveInput, RECIPIENT);
        require(adapterAjop.balanceOf(RECIPIENT) == WAD, "composed oracle mint failed");
        require(adapterReserve.coverageBps() >= 12_000, "composed oracle coverage below 120 percent");
        vm.prank(RECIPIENT);
        adapterReserve.redeem(WAD, RECIPIENT);
        require(adapterAjop.totalSupply() == 0, "composed oracle redemption failed");
    }

    function testAxoloteSupplyCapCannotBeExceeded() public {
        uint256 cap = axo.maxSupply();
        reserve.buySupportPackage(cap, 0, address(this), reserve.quoteReserveAssetForMxn(cap * 2));
        require(axo.totalSupply() == cap, "cap allocation not reached");
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.buySupportPackage, (WAD, 0, address(this), reserve.quoteReserveAssetForMxn(2 ether)))
        );
        require(!success, "AXO cap exceeded");
    }

    function testUsdtValueDropBlocksIssuanceUntilReserveIsRecapitalized() public {
        uint256 initialUsdt = reserve.quoteReserveAssetForMxn(1.2 ether);
        reserve.mintWithReserveAsset(WAD, initialUsdt, address(this));

        feed.setPrice(136e7); // USDT falls 20% against MXN.
        (bool priceAccepted,) = address(reserve).staticcall(abi.encodeCall(reserve.coverageBps, ()));
        require(!priceAccepted, "large oracle jump was accepted without review");
        reserve.acceptCurrentOraclePrice();
        require(reserve.coverageBps() < 12_000, "depeg did not reduce coverage");

        uint256 nextMintUsdt = reserve.quoteReserveAssetForMxn(1.2 ether);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.mintWithReserveAsset, (WAD, nextMintUsdt, address(this)))
        );
        require(!success, "issuance continued below required coverage");

        reserve.recapitalize(reserve.quoteReserveAssetForMxn(0.24 ether));
        require(reserve.coverageBps() >= 12_000, "recapitalization did not restore coverage");
        reserve.mintWithReserveAsset(WAD, nextMintUsdt, address(this));
        require(reserve.coverageBps() >= 12_000, "issuance after recapitalization diluted reserve");
    }

    function testUnderfundedRedemptionRevertsWithoutBurningAjop() public {
        uint256 reserveIn = reserve.quoteReserveAssetForMxn(1.2 ether);
        reserve.mintWithReserveAsset(WAD, reserveIn, address(this));
        feed.setPrice(136e7);
        reserve.acceptCurrentOraclePrice();

        (bool success,) = address(reserve).call(abi.encodeCall(reserve.redeem, (WAD, address(this))));
        require(!success, "underfunded redemption transferred reserve assets");
        require(ajop.balanceOf(address(this)) == WAD, "failed redemption burned AJOP");
        require(usdt.balanceOf(address(reserve)) == reserveIn, "failed redemption changed reserve balance");
    }

    function testUnsupportedLockDurationReverts() public {
        uint256 packageUsdt = reserve.quoteReserveAssetForMxn(2 ether);
        (bool success,) = address(reserve).call(
            abi.encodeCall(reserve.buySupportPackage, (WAD, 9, BUYER, packageUsdt))
        );
        require(!success, "unsupported vesting duration accepted");
    }

    function testReserveHasNoWithdrawSelector() public {
        (bool success,) = address(reserve).call(abi.encodeWithSignature("withdraw(address,uint256)", address(this), 1));
        require(!success, "unexpected reserve withdrawal function");
    }
}
