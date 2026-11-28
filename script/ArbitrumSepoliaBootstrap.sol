// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {Ajolopeso} from "../src/Ajolopeso.sol";
import {AjolopesoReserve} from "../src/AjolopesoReserve.sol";
import {Axolote} from "../src/Axolote.sol";
import {AxoloteVesting} from "../src/AxoloteVesting.sol";
import {MockUSDT0, MockMxnUsdt0Feed} from "../src/testnet/ArbitrumSepoliaMocks.sol";

/// @notice Atomic testnet-only bootstrap intended to produce one Ledger-signed CREATE transaction.
/// @dev The constructor composes the same contracts as DeployAjolopeso.s.sol. It is permanently
///      restricted to Arbitrum Sepolia and leaves issuance disabled. Never use on production.
contract ArbitrumSepoliaBootstrap {
    uint256 public constant ARBITRUM_SEPOLIA_CHAIN_ID = 421614;
    uint256 public constant GOVERNANCE_DELAY = 2 days;
    uint256 public constant EXAMPLE_AJOP_MAX_SUPPLY = 1_000 ether;
    uint256 public constant EXAMPLE_AXO_MAX_SUPPLY = 10_000 ether;
    uint256 public constant EXAMPLE_MAX_PRICE_AGE = 86_400;
    int256 public constant MOCK_MXN_PER_USDT0 = 17e8;
    address public constant OPERATOR = 0x556cA364EA9512fca9E501349630EfF15f16B9a9;

    TimelockController public immutable governanceTimelock;
    MockUSDT0 public immutable mockUsdt0;
    MockMxnUsdt0Feed public immutable mockFeed;
    OperatorTestnetTreasury public immutable liquidityTreasury;
    OperatorTestnetTreasury public immutable developmentTreasury;
    Ajolopeso public immutable ajop;
    Axolote public immutable axo;
    AxoloteVesting public immutable vesting;
    AjolopesoReserve public immutable reserve;

    error WrongChain(uint256 actualChainId);
    error UnauthorizedDeployer(address actualDeployer);
    error InvalidTestnetRoles();
    error ZeroTestnetParameter();
    error UnauthorizedOperator(address actualOperator);

    event TestnetDeploymentCompleted(
        address indexed bootstrap,
        address indexed governanceTimelock,
        address mockUsdt0,
        address mockFeed,
        address ajop,
        address axo,
        address vesting,
        address reserve,
        address guardian,
        address liquidityTreasury,
        address developmentTreasury,
        uint256 maxAjopSupply,
        uint256 maxAxoSupply,
        uint256 maxPriceAge
    );

    modifier onlyOperator() {
        if (msg.sender != OPERATOR) revert UnauthorizedOperator(msg.sender);
        _;
    }

    constructor(address guardian_) {
        if (block.chainid != ARBITRUM_SEPOLIA_CHAIN_ID) revert WrongChain(block.chainid);
        if (msg.sender != OPERATOR) revert UnauthorizedDeployer(msg.sender);
        if (guardian_ == address(0) || guardian_ == OPERATOR) revert InvalidTestnetRoles();
        if (
            EXAMPLE_AJOP_MAX_SUPPLY == 0 || EXAMPLE_AXO_MAX_SUPPLY == 0 || EXAMPLE_MAX_PRICE_AGE == 0
        ) revert ZeroTestnetParameter();

        // This contract becomes the Timelock proposer after its constructor completes.
        // The Timelock only records role membership here; it does not call the proposer during setup.
        address[] memory proposers = new address[](1);
        proposers[0] = address(this);
        address[] memory executors = new address[](1);
        executors[0] = address(0);
        governanceTimelock = new TimelockController(GOVERNANCE_DELAY, proposers, executors, address(0));

        liquidityTreasury = new OperatorTestnetTreasury(OPERATOR);
        developmentTreasury = new OperatorTestnetTreasury(OPERATOR);

        mockUsdt0 = new MockUSDT0();
        mockFeed = new MockMxnUsdt0Feed(MOCK_MXN_PER_USDT0);

        // The bootstrap contract has temporary setup roles only during this constructor call.
        ajop = new Ajolopeso(address(this));
        axo = new Axolote(address(this), EXAMPLE_AXO_MAX_SUPPLY);
        vesting = new AxoloteVesting(IERC20(address(axo)), address(this));
        reserve = new AjolopesoReserve(
            ajop,
            axo,
            vesting,
            IERC20(address(mockUsdt0)),
            mockFeed,
            address(this),
            OPERATOR,
            address(liquidityTreasury),
            address(developmentTreasury),
            EXAMPLE_AJOP_MAX_SUPPLY,
            EXAMPLE_MAX_PRICE_AGE
        );

        ajop.setReserveManager(address(reserve));
        axo.setPackageSale(address(reserve));
        vesting.setPackageSale(address(reserve));
        reserve.setEmergencyGuardian(guardian_);
        _handoffSetupRoles(address(governanceTimelock));

        emit TestnetDeploymentCompleted(
            address(this),
            address(governanceTimelock),
            address(mockUsdt0),
            address(mockFeed),
            address(ajop),
            address(axo),
            address(vesting),
            address(reserve),
            guardian_,
            address(liquidityTreasury),
            address(developmentTreasury),
            EXAMPLE_AJOP_MAX_SUPPLY,
            EXAMPLE_AXO_MAX_SUPPLY,
            EXAMPLE_MAX_PRICE_AGE
        );
    }

    /// @notice Queue a governance action; the 48-hour Timelock remains the only contract admin.
    function schedule(
        address target,
        uint256 value,
        bytes calldata data,
        bytes32 predecessor,
        bytes32 salt,
        uint256 delay
    ) external onlyOperator {
        governanceTimelock.schedule(target, value, data, predecessor, salt, delay);
    }

    /// @notice Cancel a queued governance action.
    function cancel(bytes32 operationId) external onlyOperator {
        governanceTimelock.cancel(operationId);
    }

    function hashOperation(
        address target,
        uint256 value,
        bytes calldata data,
        bytes32 predecessor,
        bytes32 salt
    ) external view returns (bytes32) {
        return governanceTimelock.hashOperation(target, value, data, predecessor, salt);
    }

    function _handoffSetupRoles(address governance) private {
        bytes32 adminRole = ajop.DEFAULT_ADMIN_ROLE();
        ajop.grantRole(adminRole, governance);
        ajop.renounceRole(adminRole, address(this));

        adminRole = axo.DEFAULT_ADMIN_ROLE();
        axo.grantRole(adminRole, governance);
        axo.renounceRole(adminRole, address(this));

        adminRole = reserve.DEFAULT_ADMIN_ROLE();
        bytes32 saleAdminRole = reserve.SALE_ADMIN_ROLE();
        reserve.grantRole(adminRole, governance);
        reserve.grantRole(saleAdminRole, governance);
        reserve.revokeRole(saleAdminRole, address(this));
        reserve.renounceRole(adminRole, address(this));
    }
}

/// @notice Testnet-only payout vault whose sole withdrawal destination is the operator wallet.
/// @dev The bootstrap deploys two instances so reserve distributions remain separately traceable.
contract OperatorTestnetTreasury {
    using SafeERC20 for IERC20;

    address public immutable operator;

    error WrongChain(uint256 actualChainId);
    error Unauthorized(address caller);
    error NativeTransferFailed();

    constructor(address operator_) {
        if (block.chainid != 421614) revert WrongChain(block.chainid);
        if (operator_ == address(0)) revert Unauthorized(operator_);
        operator = operator_;
    }

    modifier onlyOperator() {
        if (msg.sender != operator) revert Unauthorized(msg.sender);
        _;
    }

    receive() external payable {}

    function sweepERC20(IERC20 token, uint256 amount) external onlyOperator {
        token.safeTransfer(operator, amount);
    }

    function sweepNative() external onlyOperator {
        (bool success,) = payable(operator).call{value: address(this).balance}("");
        if (!success) revert NativeTransferFailed();
    }
}
