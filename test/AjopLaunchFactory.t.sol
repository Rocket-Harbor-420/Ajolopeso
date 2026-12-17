// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjopLaunchFactory} from "../src/launch/AjopLaunchFactory.sol";
import {AjolopesoFixedSupply, AjopDeveloperVesting} from "../src/tokens/AjolopesoFixedSupply.sol";
import {BaseUsdcAjopSale} from "../src/sales/BaseUsdcAjopSale.sol";
import {AjopSaleMilestoneVault} from "../src/vesting/AjopSaleMilestoneVault.sol";
import {BaseSaleTokenMock} from "./BaseUsdcAjopSale.t.sol";

interface VmLaunchTest {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
    function prank(address) external;
    function warp(uint256) external;
    function getCode(string calldata) external returns (bytes memory);
}

contract AjopLaunchFactoryTest {
    VmLaunchTest private constant vm = VmLaunchTest(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);
    address private constant OTHER = address(0xBEEF);
    address private constant BUYER = address(0xCAFE);
    uint64 private constant UNLOCK_AT = 1798783200;
    uint64 private constant TEST_START = UNLOCK_AT - 90 days;
    AjopLaunchFactory private factory;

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
    }

    function config() private view returns (AjopLaunchFactory.LaunchConfig memory c) {
        c.supply = 1000 ether;
        c.developer = DEVELOPER;
        c.developerShareBps = 500;
        c.developerUnlockAt = UNLOCK_AT;
        c.treasury = TREASURY;
        c.saleOwner = address(this);
        c.unsoldRecipient = OTHER;
        c.saleStartsAt = TEST_START + 10;
        c.saleEndsAt = TEST_START + 900;
        c.tierCaps = new uint256[](1);
        c.ajopPerUsdc = new uint256[](1);
        c.tierCaps[0] = 500 ether;
        c.ajopPerUsdc[0] = 50;
        c.milestoneThresholds = [uint256(100 ether), 250 ether, 400 ether];
        c.milestoneBeneficiaries = [OTHER, OTHER, OTHER];
        c.otherAllocations = new AjopLaunchFactory.Allocation[](1);
        c.otherAllocations[0] = AjopLaunchFactory.Allocation(OTHER, 150 ether);
    }

    function testAtomicLaunchFundsSaleVaultAndVesting() public {
        (address tokenAddress, address saleAddress, address vaultAddress) = factory.launch(config());
        AjolopesoFixedSupply token = AjolopesoFixedSupply(tokenAddress);
        BaseUsdcAjopSale sale = BaseUsdcAjopSale(saleAddress);
        AjopSaleMilestoneVault vault = AjopSaleMilestoneVault(vaultAddress);
        require(token.totalSupply() == 1000 ether, "supply");
        require(token.balanceOf(token.developerVesting()) == 50 ether, "developer vesting");
        require(AjopDeveloperVesting(token.developerVesting()).UNLOCK_AT() == UNLOCK_AT, "developer unlock date");
        require(token.balanceOf(saleAddress) == 500 ether, "sale inventory");
        require(token.balanceOf(vaultAddress) == 300 ether, "vault inventory");
        require(token.balanceOf(OTHER) == 150 ether, "other allocation");
        require(token.balanceOf(address(factory)) == 0, "factory balance");
        require(factory.launched(), "launch flag");
        vm.warp(TEST_START + 10);
        BaseSaleTokenMock(USDC).mint(BUYER, 2_000_000);
        vm.prank(BUYER);
        BaseSaleTokenMock(USDC).approve(saleAddress, 2_000_000);
        vm.prank(BUYER);
        sale.buyTokens(100 ether, 2_000_000);
        vault.release(0);
        require(token.balanceOf(OTHER) == 250 ether, "released tranche");
        require(BaseSaleTokenMock(USDC).balanceOf(TREASURY) == 2_000_000, "treasury receipt");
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
        c.otherAllocations[0].amount = 149 ether;
        (bool ok,) = address(factory).call(abi.encodeCall(factory.launch, (c)));
        require(!ok && !factory.launched(), "invalid allocation accepted");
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
