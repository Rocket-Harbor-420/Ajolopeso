// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopLaunchFactory} from "../src/launch/AjopLaunchFactory.sol";
import {AjolopesoFixedSupply, AjopDeveloperVesting} from "../src/tokens/AjolopesoFixedSupply.sol";
import {BaseUsdcAjopSale} from "../src/sales/BaseUsdcAjopSale.sol";
import {AjopLiquidityManager} from "../src/launch/AjopLiquidityManager.sol";
import {AjopBudgetVault} from "../src/launch/AjopBudgetVault.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {AjopUsdcProceedsVault} from "../src/launch/AjopUsdcProceedsVault.sol";
import {BaseUsdcAjopSplitSale} from "../src/sales/BaseUsdcAjopSplitSale.sol";
import {AjopSaleMilestoneVault} from "../src/vesting/AjopSaleMilestoneVault.sol";
import {AjopStakingPool} from "../src/staking/AjopStakingPool.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmLaunchTest {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function roll(uint256) external;
    function warp(uint256) external;
    function getCode(string calldata) external returns (bytes memory);
}

contract MockV2Router {
    function addLiquidity(address a, address b, uint256 x, uint256 y, uint256 minA, uint256 minB, address, uint256)
        external returns (uint256, uint256, uint256)
    {
        require(x >= minA && y >= minB, "minimum");
        require(IERC20(a).transferFrom(msg.sender, address(this), x), "AJOP");
        require(IERC20(b).transferFrom(msg.sender, address(this), y), "USDC");
        return (x, y, 1);
    }
}

contract RevertingV2Router {
    fallback() external { revert("pool unavailable"); }
}

contract SkewedV2Router {
    function addLiquidity(address a, address b, uint256 x, uint256 y, uint256 minA, uint256 minB, address, uint256)
        external returns (uint256, uint256, uint256)
    {
        uint256 usedA = x * 995 / 1000;
        require(usedA >= minA && y >= minB, "minimum");
        require(IERC20(a).transferFrom(msg.sender, address(this), usedA), "AJOP");
        require(IERC20(b).transferFrom(msg.sender, address(this), y), "USDC");
        return (usedA, y, 1);
    }
}

contract PartialV2Router {
    function addLiquidity(address a, address b, uint256 x, uint256 y, uint256 minA, uint256 minB, address, uint256)
        external returns (uint256, uint256, uint256)
    {
        uint256 usedB = y * 995 / 1000;
        require(x >= minA && usedB >= minB, "minimum");
        require(IERC20(a).transferFrom(msg.sender, address(this), x), "AJOP");
        require(IERC20(b).transferFrom(msg.sender, address(this), usedB), "USDC");
        return (x, usedB, 1);
    }
}

contract AjopLaunchFactoryTest {
    VmLaunchTest private constant vm = VmLaunchTest(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);
    address private constant LIQUIDITY = address(0x1111);
    address private constant TEAM = address(0x2222);
    address private constant OTHER = address(0xBEEF);
    address private constant BUYER = address(0xCAFE);
    uint64 private constant UNLOCK_AT = 1798783200;
    uint64 private constant TEST_START = UNLOCK_AT - 90 days;
    AjopLaunchFactory private factory;
    AjopLiquidityManager private liquidity;
    AjopBudgetVault private budget;

    function setUp() public {
        vm.chainId(8453);
        vm.warp(TEST_START);
        BaseSaleTokenMock usdc = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(usdc).code);
        bytes memory code = abi.encodePacked(vm.getCode("AjopLaunchFactory.sol:AjopLaunchFactory"), abi.encode(address(this)));
        address deployed;
        assembly { deployed := create(0, add(code, 32), mload(code)) }
        require(deployed != address(0), "factory deployment failed");
        factory = AjopLaunchFactory(deployed);
        MockV2Router router = new MockV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(router).code);
        liquidity = new AjopLiquidityManager(address(factory), LIQUIDITY);
        budget = new AjopBudgetVault(address(factory), 1, 10, 2, 100);
    }

    function config() private view returns (AjopLaunchFactory.LaunchConfig memory c) {
        c.supply = 42_000_000_000_000 ether;
        c.developer = DEVELOPER;
        c.developerShareBps = 500;
        c.developerUnlockAt = UNLOCK_AT;
        c.liquidityManager = address(liquidity);
        c.budgetVault = address(budget);
        c.stakingBudget = 4_200_000_000_000 ether;
        c.stakingDuration = 365 days;
        c.stakingRefundRecipient = OTHER;
        c.saleOwner = address(this);
        c.unsoldRecipient = OTHER;
        c.saleStartsAt = TEST_START + 10;
        c.saleEndsAt = TEST_START + 900;
        c.tierCaps = new uint256[](1);
        c.ajopPerUsdc = new uint256[](1);
        c.tierCaps[0] = 16_800_000_000_000 ether;
        c.ajopPerUsdc[0] = 100;
        c.milestoneThresholds = [uint256(100 ether), 250 ether, 400 ether];
        c.milestoneBeneficiaries = [OTHER, OTHER, OTHER];
        c.otherAllocations = new AjopLaunchFactory.Allocation[](1);
        c.otherAllocations[0] = AjopLaunchFactory.Allocation(OTHER, 2_100_000_000_000 ether);
    }

    function testAtomicLaunchFundsSaleVaultAndVesting() public {
        (address tokenAddress, address saleAddress, address vaultAddress) = factory.launch(config());
        AjolopesoFixedSupply token = AjolopesoFixedSupply(tokenAddress);
        BaseUsdcAjopSale sale = BaseUsdcAjopSale(saleAddress);
        AjopSaleMilestoneVault vault = AjopSaleMilestoneVault(vaultAddress);
        require(token.totalSupply() == 42_000_000_000_000 ether, "supply");
        require(token.balanceOf(token.developerVesting()) == 2_100_000_000_000 ether, "developer vesting");
        require(AjopDeveloperVesting(token.developerVesting()).UNLOCK_AT() == UNLOCK_AT, "developer unlock date");
        require(token.balanceOf(saleAddress) == 16_800_000_000_000 ether, "sale inventory");
        AjopStakingPool staking = AjopStakingPool(factory.stakingPool());
        require(staking.budget() == 4_200_000_000_000 ether &&
            token.balanceOf(address(staking)) == staking.budget(), "staking budget");
        require(staking.start() == config().saleStartsAt, "staking start");
        require(token.balanceOf(vaultAddress) == 12_600_000_000_000 ether, "vault inventory");
        require(token.balanceOf(OTHER) == 2_100_000_000_000 ether, "other allocation");
        require(token.balanceOf(address(factory)) == 0, "factory balance");
        require(factory.launched(), "launch flag");
        vm.warp(TEST_START + 10);
        BaseUsdcAjopSale(saleAddress).unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        sale.buyTokens(200 ether, 2_000_000);
        vault.release(0);
        require(token.balanceOf(OTHER) == 6_300_000_000_000 ether, "released tranche");
        AjopUsdcProceedsVault proceeds = BaseUsdcAjopSplitSale(saleAddress).proceedsVault();
        require(proceeds.locked() == 1_000_000, "locked receipt");
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 1_000_000, "vault balance");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 500_000, "budget receipt");
        require(BaseSaleTokenMock(USDC).balanceOf(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24) == 500_000, "liquidity USDC");
        require(token.balanceOf(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24) == 50 ether, "liquidity AJOP");
        (bool release,) = address(proceeds).call(abi.encodeWithSignature("releaseTreasury()"));
        require(!release && proceeds.locked() == 1_000_000, "permanent treasury");
    }

    function testLiquidityFailureQueuesWithoutBlockingPurchaseAndCanRetry() public {
        (address tokenAddress, address saleAddress,) = factory.launch(config());
        RevertingV2Router broken = new RevertingV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(broken).code);
        vm.warp(TEST_START + 10);
        BaseUsdcAjopSale(saleAddress).unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        BaseUsdcAjopSale(saleAddress).buyTokens(200 ether, 2_000_000);
        require(BaseSaleTokenMock(USDC).balanceOf(BUYER) == 0, "USDC not paid");
        require(AjolopesoFixedSupply(tokenAddress).balanceOf(BUYER) == 200 ether, "AJOP not delivered");
        require(BaseUsdcAjopSale(saleAddress).totalSold() == 200 ether, "sale counter");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 500_000, "budget");
        require(liquidity.pendingUsdc() == 500_000, "queued");
        MockV2Router router = new MockV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(router).code);
        liquidity.retry();
        require(liquidity.pendingUsdc() == 0, "retry did not clear");
        require(BaseSaleTokenMock(USDC).balanceOf(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24) == 500_000, "retry USDC");
    }

    function testBoundedLiquidityAcceptsSmallDeviationAndRejectsDirectExecution() public {
        (, address saleAddress,) = factory.launch(config());
        SkewedV2Router router = new SkewedV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(router).code);
        vm.warp(TEST_START + 10);
        BaseUsdcAjopSale(saleAddress).unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        BaseUsdcAjopSale(saleAddress).buyTokens(200 ether, 2_000_000);
        require(liquidity.pendingUsdc() == 0, "partial USDC queued");
        require(BaseSaleTokenMock(USDC).balanceOf(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24) == 500_000, "USDC");
        (bool direct,) = address(liquidity).call(abi.encodeCall(liquidity.executePending, ()));
        require(!direct, "direct execution");
    }

    function testPartialLiquidityThatWouldUnderfundQueueIsDeferred() public {
        (, address saleAddress,) = factory.launch(config());
        PartialV2Router partialRouter = new PartialV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(partialRouter).code);
        vm.warp(TEST_START + 10);
        BaseUsdcAjopSale(saleAddress).unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        BaseUsdcAjopSale(saleAddress).buyTokens(200 ether, 2_000_000);
        require(liquidity.pendingUsdc() == 500_000, "full queue retained");
        require(BaseSaleTokenMock(USDC).balanceOf(address(liquidity)) == 500_000, "queue balance");
        MockV2Router exact = new MockV2Router();
        vm.etch(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24, address(exact).code);
        liquidity.retry();
        require(liquidity.pendingUsdc() == 0, "remainder retry");
        require(BaseSaleTokenMock(USDC).balanceOf(0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24) == 500_000, "total USDC");
    }

    function testHolderBudgetVoteCannotSpendPermanentTreasury() public {
        (address tokenAddress, address saleAddress,) = factory.launch(config());
        vm.warp(TEST_START + 10);
        BaseUsdcAjopSale(saleAddress).unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        BaseUsdcAjopSale(saleAddress).buyTokens(200 ether, 2_000_000);

        AjopUsdcProceedsVault proceeds = BaseUsdcAjopSplitSale(saleAddress).proceedsVault();
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 1_000_000, "treasury receipt");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 500_000, "budget receipt");

        // OTHER holds enough allocated AJOP to meet the test configuration's quorum.
        vm.prank(OTHER);
        AjolopesoFixedSupply(tokenAddress).delegate(OTHER);
        vm.roll(block.number + 1);
        vm.prank(OTHER);
        (bool oversized,) = address(budget).call(
            abi.encodeCall(budget.propose, (TEAM, 500_001, keccak256("oversized")))
        );
        require(!oversized, "budget cannot use treasury balance");
        vm.prank(OTHER);
        uint256 id = budget.propose(TEAM, 500_000, keccak256("approved budget"));
        (,,,uint256 snapshot,uint256 deadline,,,) = budget.proposals(id);
        vm.roll(snapshot + 1);
        vm.prank(OTHER);
        budget.castVote(id, true);
        vm.roll(deadline + 3);
        budget.execute(id);

        require(BaseSaleTokenMock(USDC).balanceOf(TEAM) == 500_000, "approved payment");
        require(BaseSaleTokenMock(USDC).balanceOf(address(budget)) == 0, "budget spent");
        require(proceeds.locked() == 1_000_000, "treasury accounting unchanged");
        require(BaseSaleTokenMock(USDC).balanceOf(address(proceeds)) == 1_000_000, "treasury remains locked");
    }

    function testRejectsUnalignedTierCaps() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        uint256 total = c.tierCaps[0];
        c.tierCaps = new uint256[](2);
        c.ajopPerUsdc = new uint256[](2);
        c.tierCaps[0] = total / 2 + 1;
        c.tierCaps[1] = total / 2 - 1;
        c.ajopPerUsdc[0] = 100;
        c.ajopPerUsdc[1] = 100;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "unaligned tiers accepted");
    }

    function testAlignedTierBoundaryPurchase() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        uint256 total = c.tierCaps[0];
        c.tierCaps = new uint256[](2);
        c.ajopPerUsdc = new uint256[](2);
        c.tierCaps[0] = 100 ether;
        c.tierCaps[1] = total - 100 ether;
        c.ajopPerUsdc[0] = 100;
        c.ajopPerUsdc[1] = 100;
        (, address saleAddress,) = factory.launch(c);
        BaseUsdcAjopSale sale = BaseUsdcAjopSale(saleAddress);
        vm.warp(TEST_START + 10);
        sale.unpause();
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        sale.buyTokens(200 ether, 2_000_000);
        require(sale.totalSold() == 200 ether, "cross-tier purchase");
    }

    function testRejectsChangedSupplyAndPrice() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.supply += 1 ether;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "supply changed");
        c = config();
        c.ajopPerUsdc[0] = 50;
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "price changed");
    }

    function testRejectsUnauthorizedAndRepeatedLaunch() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        vm.prank(BUYER);
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "unauthorized");
        factory.launch(c);
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok, "duplicate launch");
    }

    function testRejectsIncompleteAllocationWithoutChangingState() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.otherAllocations[0].amount = 2_099_999_999_999 ether;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "invalid allocation accepted");
    }

    function testHalfPublicSaleNeedsAdditionalLiquidityInventory() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.tierCaps[0] = c.supply / 2;
        c.otherAllocations = new AjopLaunchFactory.Allocation[](0);
        (bool ok, bytes memory reason) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "overallocated launch accepted");
        require(reason.length == 68 && bytes4(reason) == AjopLaunchFactory.AllocationMismatch.selector, "wrong error");
        (uint256 expected, uint256 allocated) = abi.decode(_withoutSelector(reason), (uint256, uint256));
        require(expected == c.supply && allocated == c.supply * 1075 / 1000, "liquidity allocation");
    }

    function testRejectsTierWithUnsellableRemainder() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.tierCaps[0] -= 4;
        c.otherAllocations[0].amount += 5;
        (bool ok, bytes memory reason) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched() && bytes4(reason) == AjopLaunchFactory.InvalidConfiguration.selector,
            "unaligned tier accepted");
    }

    function testSplitRoundingRejectsDustWithoutTakingFunds() public {
        (, address saleAddress,) = factory.launch(config());
        BaseUsdcAjopSale sale = BaseUsdcAjopSale(saleAddress);
        vm.warp(TEST_START + 10);
        sale.unpause();
        (bool quoted,) = saleAddress.staticcall(abi.encodeCall(sale.quoteTokens, (1)));
        require(!quoted && sale.quoteTokens(400_000_000_000_000) == 4, "quote lot mismatch");
        BaseSaleTokenMock(USDC).mint(BUYER, 4);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 4);
        vm.prank(BUYER);
        (bool ok,) = saleAddress.call(abi.encodeCall(sale.buyTokens, (1, 1)));
        require(!ok && sale.totalSold() == 0 && BaseSaleTokenMock(USDC).balanceOf(BUYER) == 4, "dust charged");
        vm.prank(BUYER);
        uint256 paid = sale.buyTokens(400_000_000_000_000, 4);
        require(paid == 4 && sale.totalSold() == 400_000_000_000_000, "minimum exact purchase");
    }

    function _withoutSelector(bytes memory data) private pure returns (bytes memory result) {
        result = new bytes(data.length - 4);
        for (uint256 i; i < result.length; ++i) result[i] = data[i + 4];
    }

    function testRejectsInvalidStakingConfiguration() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.stakingBudget += 1;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "staking cap");
        c = config();
        c.stakingBudget -= 1;
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "staking below allocation");
        c = config();
        c.developerShareBps = 499;
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "developer share changed");
        c = config();
        c.stakingDuration = 0;
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "staking duration");
        c = config();
        c.stakingRefundRecipient = address(0);
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "staking recipient");
    }

    function testRejectsOtherUnlockDates() public {
        AjopLaunchFactory.LaunchConfig memory c = config();
        c.developerUnlockAt = UNLOCK_AT - 1;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "earlier unlock accepted");
        c.developerUnlockAt = UNLOCK_AT + 1;
        (ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "invalid cliff accepted");
    }
}
