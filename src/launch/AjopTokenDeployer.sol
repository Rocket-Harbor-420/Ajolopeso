// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoFixedSupply} from "../tokens/AjolopesoFixedSupply.sol";

/// @notice Separates token creation bytecode from the launch factory runtime.
contract AjopTokenDeployer {
    address public immutable factory;
    bool public deployed;
    error Unauthorized();

    constructor() { factory = msg.sender; }

    function create(uint256 supply, address developer, uint16 share, uint64 unlockAt)
        external returns (AjolopesoFixedSupply token)
    {
        if (msg.sender != factory || deployed) revert Unauthorized();
        deployed = true;
        AjolopesoFixedSupply.Allocation[] memory initial = new AjolopesoFixedSupply.Allocation[](1);
        uint256 developerAmount = (supply / 10_000) * share;
        initial[0] = AjolopesoFixedSupply.Allocation(factory, supply - developerAmount);
        token = new AjolopesoFixedSupply(supply, developer, share, unlockAt, initial);
    }
}