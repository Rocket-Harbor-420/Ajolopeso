// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IReserveAssetMxnPriceFeed} from "../AjolopesoReserve.sol";

/// @notice Faucet token for Arbitrum Sepolia demos. Never use as a mainnet reserve asset.
contract MockUSDT0 is ERC20 {
    constructor() ERC20("Mock USDT0", "mUSDT0") {}

    function decimals() public pure override returns (uint8) { return 6; }

    function faucet(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Manually adjustable 8-decimal MXN/USDT0 feed for Arbitrum Sepolia only.
contract MockMxnUsdt0Feed is IReserveAssetMxnPriceFeed {
    uint8 public constant override decimals = 8;
    uint80 public roundId = 1;
    int256 public answer;
    uint256 public updatedAt;
    uint80 public answeredInRound = 1;

    constructor(int256 initialPrice) {
        setPrice(initialPrice);
    }

    function latestRoundData() external view override returns (uint80, int256, uint256, uint256, uint80) {
        return (roundId, answer, updatedAt, updatedAt, answeredInRound);
    }

    function setPrice(int256 nextPrice) public {
        answer = nextPrice;
        roundId += 1;
        answeredInRound = roundId;
        updatedAt = block.timestamp;
    }
}
