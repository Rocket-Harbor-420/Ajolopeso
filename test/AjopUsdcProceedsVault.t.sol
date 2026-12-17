// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopUsdcProceedsVault} from "../src/launch/AjopUsdcProceedsVault.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmProceeds {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
}

contract MockLiquidityManager {
    uint256 public provided;
    function provide(uint256 amount) external { provided += amount; }
}

contract MockBudget {}

contract AjopUsdcProceedsVaultTest {
    VmProceeds private constant vm = VmProceeds(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    MockLiquidityManager private liquidity;
    AjopUsdcProceedsVault private vault;
    address private budget;

    function setUp() public {
        vm.chainId(8453);
        BaseSaleTokenMock implementation = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(implementation).code);
        liquidity = new MockLiquidityManager();
        budget = address(new MockBudget());
        vault = new AjopUsdcProceedsVault(address(liquidity), budget);
        vault.bindSale(address(this));
    }

    function testExactSplitAndNoTreasuryRelease() public {
        BaseSaleTokenMock(USDC).mint(address(vault), 400);
        vault.allocate(400);
        require(vault.locked() == 200, "locked");
        require(BaseSaleTokenMock(USDC).balanceOf(address(vault)) == 200, "vault balance");
        require(BaseSaleTokenMock(USDC).balanceOf(address(liquidity)) == 100, "liquidity");
        require(BaseSaleTokenMock(USDC).balanceOf(budget) == 100, "budget");
        require(liquidity.provided() == 100, "automatic provision");
        (bool release,) = address(vault).call(abi.encodeWithSignature("releaseTreasury()"));
        require(!release, "treasury release");
    }

    function testUnauthorizedInvalidAndDuplicateAllocationFail() public {
        BaseSaleTokenMock(USDC).mint(address(vault), 404);
        vm.prank(address(0x4444));
        (bool unauthorized,) = address(vault).call(abi.encodeCall(vault.allocate, (400)));
        require(!unauthorized, "unauthorized");
        (bool dust,) = address(vault).call(abi.encodeCall(vault.allocate, (401)));
        require(!dust, "rounding");
        vault.allocate(400);
        (bool duplicate,) = address(vault).call(abi.encodeCall(vault.allocate, (400)));
        require(!duplicate && vault.locked() == 200, "duplicate");
        (bool rebind,) = address(vault).call(abi.encodeCall(vault.bindSale, (address(this))));
        require(!rebind, "rebind");
    }
}