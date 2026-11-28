// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ajolopeso} from "../src/Ajolopeso.sol";
import {AjolopesoReserve} from "../src/AjolopesoReserve.sol";
import {Axolote} from "../src/Axolote.sol";
import {AxoloteVesting} from "../src/AxoloteVesting.sol";
import {MockUSDT0, MockMxnUsdt0Feed} from "../src/testnet/ArbitrumSepoliaMocks.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

interface Vm {
    function envAddress(string calldata name) external returns (address value);
    function envUint(string calldata name) external returns (uint256 value);
    function startBroadcast() external;
    function stopBroadcast() external;
}

/// @notice Arbitrum Sepolia-only deployment with faucet assets and a mock FX feed.
/// @dev Keep production deployment disabled until audits, legal review, and governance setup are complete.
contract DeployAjolopeso {
    Vm private constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 private constant ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
    uint256 private constant GOVERNANCE_DELAY = 2 days;
    address private constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;
    int256 private constant MOCK_MXN_PER_USDT0 = 17e8;

    struct DeploymentConfig {
        address deployer;
        address governanceProposer;
        address emergencyGuardian;
        address operator;
        address liquidityTreasury;
        address developmentTreasury;
        uint256 maxAjopSupply;
        uint256 axoMaxSupply;
        uint256 maxPriceAge;
    }

    error WrongChain(uint256 actualChainId);
    error OperatorAddressMismatch();
    error InvalidGovernanceOrDeployer();
    error EmergencyGuardianMustBeIndependent();
    error TimelockProposerMustBeContract();

    function run()
        external
        returns (
            Ajolopeso ajop,
            Axolote axo,
            AxoloteVesting vesting,
            AjolopesoReserve reserve,
            TimelockController governanceTimelock
        )
    {
        if (block.chainid != ARBITRUM_SEPOLIA_CHAIN_ID) revert WrongChain(block.chainid);

        DeploymentConfig memory config;
        config.deployer = vm.envAddress("AJOP_DEPLOYER_ADDRESS");
        config.governanceProposer = vm.envAddress("AJOP_TIMELOCK_PROPOSER");
        config.emergencyGuardian = vm.envAddress("AJOP_EMERGENCY_GUARDIAN");
        config.operator = vm.envAddress("AJOP_OPERATOR_ADDRESS");
        config.liquidityTreasury = vm.envAddress("AJOP_LIQUIDITY_TREASURY");
        config.developmentTreasury = vm.envAddress("AJOP_DEVELOPMENT_TREASURY");
        config.maxAjopSupply = vm.envUint("AJOP_MAX_SUPPLY");
        config.axoMaxSupply = vm.envUint("AXO_MAX_SUPPLY");
        config.maxPriceAge = vm.envUint("AJOP_MAX_PRICE_AGE");
        if (config.governanceProposer == address(0) || config.deployer == address(0)) {
            revert InvalidGovernanceOrDeployer();
        }
        if (config.governanceProposer.code.length == 0) revert TimelockProposerMustBeContract();
        if (
            config.governanceProposer == config.operator || config.governanceProposer == config.liquidityTreasury
                || config.governanceProposer == config.developmentTreasury
        ) revert InvalidGovernanceOrDeployer();
        if (
            config.emergencyGuardian == address(0) || config.emergencyGuardian == config.deployer
                || config.emergencyGuardian == config.governanceProposer || config.emergencyGuardian == config.operator
                || config.emergencyGuardian == config.liquidityTreasury
                || config.emergencyGuardian == config.developmentTreasury
        ) {
            revert EmergencyGuardianMustBeIndependent();
        }
        if (config.operator != OPERATOR) revert OperatorAddressMismatch();

        vm.startBroadcast();
        governanceTimelock = _deployGovernanceTimelock(config.governanceProposer);
        address governance = address(governanceTimelock);
        MockUSDT0 mockUsdt0 = new MockUSDT0();
        MockMxnUsdt0Feed mockFeed = new MockMxnUsdt0Feed(MOCK_MXN_PER_USDT0);
        // Deployer temporarily owns setup roles, then hands them to the 48-hour timelock.
        ajop = new Ajolopeso(config.deployer);
        axo = new Axolote(config.deployer, config.axoMaxSupply);
        vesting = new AxoloteVesting(IERC20(address(axo)), config.deployer);
        reserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            IERC20(address(mockUsdt0)),
            mockFeed,
            config.deployer,
            config.operator,
            config.liquidityTreasury,
            config.developmentTreasury,
            config.maxAjopSupply,
            config.maxPriceAge
        );

        ajop.setReserveManager(address(reserve));
        axo.setPackageSale(address(reserve));
        vesting.setPackageSale(address(reserve));
        reserve.setEmergencyGuardian(config.emergencyGuardian);
        _handoffGovernance(ajop, axo, reserve, config.deployer, governance);
        // Issuance is false by default. The faucet asset and adjustable mock feed have no real value.
        vm.stopBroadcast();
    }

    function _deployGovernanceTimelock(address proposer) private returns (TimelockController) {
        address[] memory proposers = new address[](1);
        proposers[0] = proposer;
        address[] memory executors = new address[](1);
        executors[0] = address(0); // Anyone may execute only after the full public delay.
        return new TimelockController(GOVERNANCE_DELAY, proposers, executors, address(0));
    }

    function _handoffGovernance(
        Ajolopeso ajop,
        Axolote axo,
        AjolopesoReserve reserve,
        address deployer,
        address governance
    ) private {
        if (governance == deployer) return;

        ajop.grantRole(ajop.DEFAULT_ADMIN_ROLE(), governance);
        ajop.renounceRole(ajop.DEFAULT_ADMIN_ROLE(), deployer);
        axo.grantRole(axo.DEFAULT_ADMIN_ROLE(), governance);
        axo.renounceRole(axo.DEFAULT_ADMIN_ROLE(), deployer);

        reserve.grantRole(reserve.DEFAULT_ADMIN_ROLE(), governance);
        reserve.grantRole(reserve.SALE_ADMIN_ROLE(), governance);
        reserve.revokeRole(reserve.SALE_ADMIN_ROLE(), deployer);
        reserve.renounceRole(reserve.DEFAULT_ADMIN_ROLE(), deployer);
    }
}
