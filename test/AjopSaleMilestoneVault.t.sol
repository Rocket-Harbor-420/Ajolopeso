// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {BaseUsdcAjopSale} from "../src/sales/BaseUsdcAjopSale.sol";
import {AjopSaleMilestoneVault} from "../src/vesting/AjopSaleMilestoneVault.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmMilestoneTest {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function warp(uint256) external;
  }

contract FixedSupplyTestToken is ERC20 {
    constructor() ERC20("Test AJOP", "TAJOP") { _mint(msg.sender, 1000 ether); }
}

contract AjopSaleMilestoneVaultTest {
    VmMilestoneTest private constant vm =
        VmMilestoneTest(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant BUYER = address(0xCAFE);
    address private constant TREASURY = address(0xB0B);
    address private constant BENEFICIARY = address(0xBEEF);
    FixedSupplyTestToken private token;
    BaseUsdcAjopSale private sale;
    AjopSaleMilestoneVault private vault;

    function setUp() public {
        vm.chainId(8453);
        vm.warp(100);
        BaseSaleTokenMock usdc = new BaseSaleTokenMock(6);
        vm.etch(USDC, address(usdc).code);
        BaseSaleTokenMock(USDC).mint(BUYER, 100_000_000);
        token = new FixedSupplyTestToken();
        uint256[] memory caps = new uint256[](1);
        uint256[] memory rates = new uint256[](1);
        caps[0] = 500 ether;
        rates[0] = 50;
        sale = new BaseUsdcAjopSale(address(token), TREASURY, address(this), address(this), 110, 1000, caps, rates);
        uint256[3] memory thresholds = [uint256(100 ether), 250 ether, 400 ether];
        address[3] memory beneficiaries = [BENEFICIARY, BENEFICIARY, BENEFICIARY];
        vault = new AjopSaleMilestoneVault(address(token), address(sale), thresholds, beneficiaries);
        token.transfer(address(sale), 500 ether);
        token.transfer(address(vault), 300 ether);
        vm.warp(110);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(address(sale), 100_000_000);
    }

    function buy(uint256 amount) private {
        vm.prank(BUYER);
        sale.buyTokens(amount, 100_000_000);
    }

    function expectReleaseFailure(uint256 index, bytes4 selector) private {
        (bool ok, bytes memory result) = address(vault).call(abi.encodeCall(vault.release, (index)));
        require(!ok && result.length >= 4 && bytes4(result) == selector, "unexpected release result");
    }

    function testOnlyPaidPurchasesUnlockEachTranche() public {
        expectReleaseFailure(0, AjopSaleMilestoneVault.MilestoneNotReached.selector);
        buy(100 ether);
        require(BaseSaleTokenMock(USDC).balanceOf(TREASURY) == 2_000_000, "payment missing");
        vault.release(0);
        require(token.balanceOf(BENEFICIARY) == 100 ether, "first tranche");
        expectReleaseFailure(0, AjopSaleMilestoneVault.AlreadyReleased.selector);
        expectReleaseFailure(1, AjopSaleMilestoneVault.MilestoneNotReached.selector);
        buy(150 ether);
        vault.release(1);
        buy(150 ether);
        vault.release(2);
        require(token.balanceOf(BENEFICIARY) == 300 ether, "total tranches");
        require(vault.releasedCount() == 3, "release count");
        require(sale.totalSold() == 400 ether, "paid sold");
        expectReleaseFailure(3, AjopSaleMilestoneVault.InvalidTranche.selector);
    }

    function testUnderfundedVaultCannotRelease() public {
        uint256[3] memory thresholds = [uint256(100 ether), 250 ether, 400 ether];
        address[3] memory beneficiaries = [BENEFICIARY, BENEFICIARY, BENEFICIARY];
        vault = new AjopSaleMilestoneVault(address(token), address(sale), thresholds, beneficiaries);
        token.transfer(address(vault), 100 ether);
        buy(100 ether);
        expectReleaseFailure(0, AjopSaleMilestoneVault.VaultNotFunded.selector);
        require(!vault.released(0), "must remain locked");
    }

    function testRejectsInvalidThresholdsAndBeneficiaries() public {
        uint256[3] memory thresholds = [uint256(100 ether), 100 ether, 400 ether];
        address[3] memory beneficiaries = [BENEFICIARY, BENEFICIARY, BENEFICIARY];
        try new AjopSaleMilestoneVault(address(token), address(sale), thresholds, beneficiaries) {
            revert("duplicate threshold accepted");
        } catch {}
        thresholds[1] = 250 ether;
        beneficiaries[2] = address(0);
        try new AjopSaleMilestoneVault(address(token), address(sale), thresholds, beneficiaries) {
            revert("zero beneficiary accepted");
        } catch {}
    }

    function testRejectsWrongTokenAndChain() public {
        uint256[3] memory thresholds = [uint256(100 ether), 250 ether, 400 ether];
        address[3] memory beneficiaries = [BENEFICIARY, BENEFICIARY, BENEFICIARY];
        FixedSupplyTestToken other = new FixedSupplyTestToken();
        try new AjopSaleMilestoneVault(address(other), address(sale), thresholds, beneficiaries) {
            revert("wrong token accepted");
        } catch {}
        vm.chainId(1);
        try new AjopSaleMilestoneVault(address(token), address(sale), thresholds, beneficiaries) {
            revert("wrong chain accepted");
        } catch {}
    }
}
