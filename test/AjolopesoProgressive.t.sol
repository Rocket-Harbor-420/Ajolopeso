// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoProgressive} from "../src/tokens/AjolopesoProgressive.sol";
import {BaseUsdcAjopProgressiveSale, IAjopProceedsAllocator} from "../src/sales/BaseUsdcAjopProgressiveSale.sol";
import {AjopUsdcProceedsVault} from "../src/launch/AjopUsdcProceedsVault.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface VmProgressive {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
}

contract ProgressiveUsdcMock is ERC20 {
    constructor() ERC20("Mock USDC", "USDC") {}
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract ProgressiveProceedsMock is IAjopProceedsAllocator {
    address public constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address public immutable liquidityManager;
    address public constant budgetVault = address(0xB0B);
    address public sale;
    uint256 public allocated;
    constructor() { liquidityManager = address(new ProgressiveLiquidityMock()); }
    function bind(address sale_) external { require(sale == address(0)); sale = sale_; }
    function allocate(uint256 amount) external { require(msg.sender == sale); allocated += amount; }
    function allocateTreasury(uint256 amount) external { require(msg.sender == sale); allocated += amount; }
}

contract ProgressiveLiquidityMock {
    uint256 public requested;
    function provide(uint256 amount) external { requested += amount; }
}
contract ProgressiveBudgetMock {}

contract AjolopesoProgressiveTest {
    VmProgressive private constant vm = VmProgressive(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    AjolopesoProgressive private token;
    BaseUsdcAjopProgressiveSale private sale;
    ProgressiveProceedsMock private proceeds;

    function setUp() public {
        vm.chainId(8453);
        ProgressiveUsdcMock implementation = new ProgressiveUsdcMock();
        vm.etch(USDC, address(implementation).code);
        token = new AjolopesoProgressive(address(this), address(0xBEEF), address(this));
        proceeds = new ProgressiveProceedsMock();
        sale = new BaseUsdcAjopProgressiveSale(token, proceeds, address(this), 100);
        token.bindSale(address(sale));
        proceeds.bind(address(sale));
        ProgressiveUsdcMock(USDC).mint(address(this), 2_000_000);
        ProgressiveUsdcMock(USDC).approve(address(sale), 2_000_000);
    }

    function testMintOnlyOnPaidPurchase() public {
        uint256 initial = token.totalSupply();
        require(initial == token.MAX_SUPPLY() / 10, "initial");
        (bool pausedBuy,) = address(sale).call(abi.encodeCall(sale.buy, (1_000_000, 100 ether, block.timestamp)));
        require(!pausedBuy, "paused");
        sale.unpause();
        sale.buy(1_000_000, 100 ether, block.timestamp);
        require(token.totalSupply() == initial + 125 ether, "mint including liquidity");
        require(token.balanceOf(proceeds.liquidityManager()) == 25 ether, "liquidity inventory");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(proceeds)) == 1_000_000, "payment");
        require(proceeds.allocated() == 1_000_000, "allocation");
        require(sale.totalUsdcReceived() == 1_000_000, "accounting");
    }

    function testTeamUnlocksOnlyAfterEntireSaleDistribution() public {
        require(token.balanceOf(address(this)) == token.OPERATOR_SUPPLY(), "operator 5 percent");
        require(token.balanceOf(address(token.teamVault())) == token.TEAM_SUPPLY(), "team 5 percent locked");
        (bool early,) = address(token.teamVault()).call(abi.encodeCall(token.teamVault().release, ()));
        require(!early, "early release");
        sale.unpause();
        uint256 payment = token.remainingForSale() / 125 / 1e12;
        ProgressiveUsdcMock(USDC).mint(address(this), payment);
        ProgressiveUsdcMock(USDC).approve(address(sale), payment);
        sale.buy(payment, payment * 100 * 1e12, block.timestamp);
        token.teamVault().release();
        require(token.balanceOf(address(0xBEEF)) == token.TEAM_SUPPLY(), "team received");
        (bool twice,) = address(token.teamVault()).call(abi.encodeCall(token.teamVault().release, ()));
        require(!twice, "no double release");
    }

    function testUnauthorizedMintAndRebindingFail() public {
        (bool minted,) = address(token).call(abi.encodeCall(token.mintForSale, (address(this), 1)));
        (bool rebound,) = address(token).call(abi.encodeCall(token.bindSale, (address(sale))));
        require(!minted && !rebound, "unauthorized");
    }

    function testInvalidQuoteAndExpiredPurchaseDoNotMint() public {
        sale.unpause();
        uint256 initial = token.totalSupply();
        (bool lot,) = address(sale).call(abi.encodeCall(sale.quote, (1)));
        (bool slippage,) = address(sale).call(abi.encodeCall(sale.buy, (1_000_000, 101 ether, block.timestamp)));
        require(!lot && !slippage && token.totalSupply() == initial, "invalid purchase");
        if (block.timestamp > 0) {
            (bool expired,) = address(sale).call(abi.encodeCall(sale.buy, (1_000_000, 0, block.timestamp - 1)));
            require(!expired, "deadline");
        }
    }

    function testCapCannotBeExceeded() public {
        uint256 remaining = token.remainingForSale();
        (bool oversized,) = address(sale).call(abi.encodeCall(sale.quote, (remaining / 1e14 + 4)));
        require(!oversized, "cap");
    }

    function testRealProceedsVaultSplitsGrossUsdc() public {
        ProgressiveLiquidityMock liquidity = new ProgressiveLiquidityMock();
        ProgressiveBudgetMock budget = new ProgressiveBudgetMock();
        AjopUsdcProceedsVault vault = new AjopUsdcProceedsVault(address(liquidity), address(budget));
        AjolopesoProgressive newToken = new AjolopesoProgressive(address(this), address(0xBEEF), address(this));
        BaseUsdcAjopProgressiveSale newSale = new BaseUsdcAjopProgressiveSale(
            newToken, IAjopProceedsAllocator(address(vault)), address(this), 100
        );
        newToken.bindSale(address(newSale));
        vault.bindSale(address(newSale));
        ProgressiveUsdcMock(USDC).approve(address(newSale), 1_000_000);
        newSale.unpause();
        newSale.buy(1_000_000, 100 ether, block.timestamp);
        require(ProgressiveUsdcMock(USDC).balanceOf(address(vault)) == 500_000, "treasury");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(liquidity)) == 250_000, "liquidity");
        require(ProgressiveUsdcMock(USDC).balanceOf(address(budget)) == 250_000, "budget");
        require(vault.locked() == 500_000 && liquidity.requested() == 250_000, "accounting");
    }
}
