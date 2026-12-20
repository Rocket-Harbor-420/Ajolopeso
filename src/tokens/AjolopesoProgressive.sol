// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";
import {AjopTeamDistributionVault, IProgressiveSupply} from "../vesting/AjopTeamDistributionVault.sol";

interface IAjopProgressiveSaleIdentity {
    function token() external view returns (address);
}

/// @notice Candidate for a 10% initial mint and 90% minted on paid purchases for buyers and liquidity.
/// @dev 5% is transferable by the operator and 5% is locked until full paid distribution.
contract AjolopesoProgressive is ERC20, ERC20Permit, ERC20Votes {
    uint256 public constant MAX_SUPPLY = 42_000_000_000_000 ether;
    uint256 public constant INITIAL_SUPPLY = MAX_SUPPLY / 10;
    uint256 public constant OPERATOR_SUPPLY = MAX_SUPPLY / 20;
    uint256 public constant TEAM_SUPPLY = MAX_SUPPLY / 20;
    address public immutable binder;
    AjopTeamDistributionVault public immutable teamVault;
    address public sale;

    error InvalidConfiguration();
    error Unauthorized();
    error SupplyExceeded();
    event SaleBound(address indexed sale);

    constructor(address operatorRecipient, address teamBeneficiary, address binder_)
        ERC20("Ajolopeso", "AJOP") ERC20Permit("Ajolopeso")
    {
        if (block.chainid != 8453 || operatorRecipient == address(0) || teamBeneficiary == address(0) ||
            binder_ == address(0) || operatorRecipient == address(this) || teamBeneficiary == address(this)) revert InvalidConfiguration();
        binder = binder_;
        teamVault = new AjopTeamDistributionVault(IProgressiveSupply(address(this)), teamBeneficiary, TEAM_SUPPLY, MAX_SUPPLY);
        _mint(operatorRecipient, OPERATOR_SUPPLY);
        _mint(address(teamVault), TEAM_SUPPLY);
    }

    /// @notice Bind once after verifying the deployed sale and its parameters.
    function bindSale(address sale_) external {
        if (msg.sender != binder || sale != address(0)) revert Unauthorized();
        if (sale_.code.length == 0 || IAjopProgressiveSaleIdentity(sale_).token() != address(this)) {
            revert InvalidConfiguration();
        }
        sale = sale_;
        emit SaleBound(sale_);
    }

    function remainingForSale() external view returns (uint256) { return MAX_SUPPLY - totalSupply(); }

    function mintForSale(address recipient, uint256 amount) external {
        if (msg.sender != sale || sale == address(0)) revert Unauthorized();
        if (recipient == address(0) || amount == 0) revert InvalidConfiguration();
        if (amount > MAX_SUPPLY - totalSupply()) revert SupplyExceeded();
        _mint(recipient, amount);
    }

    function _update(address from, address to, uint256 amount) internal override(ERC20, ERC20Votes) {
        super._update(from, to, amount);
    }

    function nonces(address owner) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}
