// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ArbitrumSepoliaBootstrap} from "../script/ArbitrumSepoliaBootstrap.sol";
import {Ajolopeso} from "../src/Ajolopeso.sol";
import {AjolopesoReserve} from "../src/AjolopesoReserve.sol";
import {Axolote} from "../src/Axolote.sol";
import {AxoloteVesting} from "../src/AxoloteVesting.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

interface VmBootstrap {
    function chainId(uint256 newChainId) external;
    function prank(address sender) external;
    function expectRevert(bytes calldata revertData) external;
}

contract ArbitrumSepoliaBootstrapTest {
    uint256 private constant SEPOLIA_CHAIN_ID = 421_614;
    address private constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;
    address private constant GUARDIAN = 0x1c4a9c99A076F8220529DeF180b3C128D1538584;
    uint256 private constant WAD = 1 ether;

    VmBootstrap private constant vm = VmBootstrap(address(uint160(uint256(keccak256("hevm cheat code")))));
    ArbitrumSepoliaBootstrap private bootstrap;

    function setUp() public {
        vm.chainId(SEPOLIA_CHAIN_ID);
        vm.prank(OPERATOR);
        bootstrap = new ArbitrumSepoliaBootstrap(GUARDIAN);
    }

    function testAtomicBootstrapWiresRolesCapsAndIssuanceSafely() public view {
        TimelockController timelock = TimelockController(payable(address(bootstrap.governanceTimelock())));
        Ajolopeso ajop = bootstrap.ajop();
        Axolote axo = bootstrap.axo();
        AxoloteVesting vesting = bootstrap.vesting();
        AjolopesoReserve reserve = bootstrap.reserve();

        require(timelock.getMinDelay() == 2 days, "timelock delay");
        require(timelock.hasRole(timelock.PROPOSER_ROLE(), address(bootstrap)), "bootstrap proposer");
        require(timelock.hasRole(timelock.CANCELLER_ROLE(), address(bootstrap)), "bootstrap canceller");
        require(timelock.hasRole(timelock.EXECUTOR_ROLE(), address(0)), "open executor");
        require(timelock.hasRole(timelock.DEFAULT_ADMIN_ROLE(), address(timelock)), "timelock self-admin");

        require(address(ajop.reserveManager()) == address(reserve), "AJOP issuer");
        require(ajop.totalSupply() == 0, "AJOP initial supply");
        require(ajop.hasRole(ajop.DEFAULT_ADMIN_ROLE(), address(timelock)), "AJOP timelock admin");
        require(!ajop.hasRole(ajop.DEFAULT_ADMIN_ROLE(), address(bootstrap)), "AJOP setup role removed");

        require(axo.packageSale() == address(reserve), "AXO sale");
        require(axo.maxSupply() == 10_000 * WAD, "AXO cap");
        require(axo.totalSupply() == 0, "AXO initial supply");
        require(axo.hasRole(axo.DEFAULT_ADMIN_ROLE(), address(timelock)), "AXO timelock admin");
        require(!axo.hasRole(axo.DEFAULT_ADMIN_ROLE(), address(bootstrap)), "AXO setup role removed");

        require(address(vesting.axo()) == address(axo), "vesting token");
        require(vesting.packageSale() == address(reserve), "vesting sale");
        require(address(reserve.ajop()) == address(ajop), "reserve AJOP");
        require(address(reserve.axo()) == address(axo), "reserve AXO");
        require(address(reserve.vesting()) == address(vesting), "reserve vesting");
        require(address(reserve.reserveAsset()) == address(bootstrap.mockUsdt0()), "test reserve asset");
        require(address(reserve.reserveAssetMxnFeed()) == address(bootstrap.mockFeed()), "test price feed");
        require(reserve.operator() == OPERATOR, "operator");
        require(reserve.liquidityTreasury() == address(bootstrap.liquidityTreasury()), "liquidity treasury");
        require(reserve.developmentTreasury() == address(bootstrap.developmentTreasury()), "development treasury");
        require(reserve.maxAjopSupply() == 1_000 * WAD, "AJOP cap");
        require(reserve.maxPriceAge() == 1 days, "oracle age");
        require(reserve.emergencyGuardian() == GUARDIAN, "guardian");
        require(reserve.emergencyGuardianConfigured(), "guardian configured");
        require(!reserve.issuanceEnabled(), "issuance stays disabled");
        require(reserve.hasRole(reserve.DEFAULT_ADMIN_ROLE(), address(timelock)), "reserve timelock admin");
        require(reserve.hasRole(reserve.SALE_ADMIN_ROLE(), address(timelock)), "reserve timelock sale role");
        require(reserve.hasRole(reserve.EMERGENCY_PAUSER_ROLE(), GUARDIAN), "guardian pause role");
        require(!reserve.hasRole(reserve.DEFAULT_ADMIN_ROLE(), address(bootstrap)), "reserve setup role removed");
        require(!reserve.hasRole(reserve.SALE_ADMIN_ROLE(), address(bootstrap)), "reserve sale setup role removed");

        require(bootstrap.liquidityTreasury().operator() == OPERATOR, "liquidity sweep destination");
        require(bootstrap.developmentTreasury().operator() == OPERATOR, "development sweep destination");
        require(bootstrap.mockUsdt0().decimals() == 6, "test asset decimals");
        require(bootstrap.mockFeed().decimals() == 8, "test feed decimals");
        require(bootstrap.mockFeed().answer() == 17e8, "test feed price");
    }

    function testBootstrapRejectsWrongChain() public {
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(ArbitrumSepoliaBootstrap.WrongChain.selector, 1));
        vm.prank(OPERATOR);
        new ArbitrumSepoliaBootstrap(GUARDIAN);
    }

    function testBootstrapRejectsNonOperatorDeployer() public {
        vm.expectRevert(abi.encodeWithSelector(ArbitrumSepoliaBootstrap.UnauthorizedDeployer.selector, address(this)));
        new ArbitrumSepoliaBootstrap(GUARDIAN);
    }

    function testBootstrapRejectsOperatorAsGuardian() public {
        vm.expectRevert(abi.encodeWithSelector(ArbitrumSepoliaBootstrap.InvalidTestnetRoles.selector));
        vm.prank(OPERATOR);
        new ArbitrumSepoliaBootstrap(OPERATOR);
    }
}
