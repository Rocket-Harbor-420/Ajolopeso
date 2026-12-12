// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IReserveAssetMxnPriceFeed} from "./AjolopesoReserve.sol";

/// @title MxnPerReserveAssetFeedAdapter
/// @notice Composes MXN-per-USD × USD-per-reserve-token feeds into an 8-decimal MXN/reserve-token answer.
/// @dev For AJOP, the second input must price the exact reserve token (USDT0), not assume its peg.
///      Both feed legs must be deployed and supported on the same chain.
contract MxnPerReserveAssetFeedAdapter is IReserveAssetMxnPriceFeed {
    uint8 public constant override decimals = 8;
    uint256 public constant SEQUENCER_GRACE_PERIOD = 1 hours;

    IReserveAssetMxnPriceFeed public immutable mxnPerUsdFeed;
    IReserveAssetMxnPriceFeed public immutable reserveUsdFeed;
    IReserveAssetMxnPriceFeed public immutable sequencerUptimeFeed;
    uint8 public immutable mxnPerUsdDecimals;
    uint8 public immutable reserveUsdDecimals;
    uint256 public immutable maxPriceAge;
    uint256 public immutable maxTimestampSkew;

    struct FeedValue {
        uint80 roundId;
        int256 answer;
        uint256 startedAt;
        uint256 updatedAt;
        uint80 answeredInRound;
    }

    error ZeroAddress();
    error InvalidAgeConfiguration();
    error UnsupportedDecimals(uint8 usdMxnDecimals, uint8 reserveUsdDecimals);
    error InvalidFeedRound(address feed);
    error StaleFeed(address feed, uint256 updatedAt);
    error FeedTimestampSkew(uint256 usdMxnUpdatedAt, uint256 reserveUsdUpdatedAt);
    error SequencerFeedNotInitialized();
    error SequencerDown();
    error InvalidSequencerStatus(int256 status);
    error SequencerTimestampInFuture(uint256 startedAt);
    error SequencerGracePeriodNotOver(uint256 startedAt);
    error PriceRoundsToZero();
    error PriceOverflow();

    constructor(
        IReserveAssetMxnPriceFeed mxnPerUsdFeed_,
        IReserveAssetMxnPriceFeed reserveUsdFeed_,
        IReserveAssetMxnPriceFeed sequencerUptimeFeed_,
        uint256 maxPriceAge_,
        uint256 maxTimestampSkew_
    ) {
        if (
            address(mxnPerUsdFeed_) == address(0) || address(reserveUsdFeed_) == address(0)
                || address(sequencerUptimeFeed_) == address(0)
        ) revert ZeroAddress();
        if (maxPriceAge_ == 0 || maxTimestampSkew_ > maxPriceAge_) revert InvalidAgeConfiguration();

        uint8 mxnPerUsdDecimals_ = mxnPerUsdFeed_.decimals();
        uint8 reserveUsdDecimals_ = reserveUsdFeed_.decimals();
        uint256 combinedDecimals = uint256(mxnPerUsdDecimals_) + uint256(reserveUsdDecimals_);
        // The result is normalized to 8 decimals. Limiting the exponent keeps 10**n in range.
        if (combinedDecimals < decimals || combinedDecimals > 85) {
            revert UnsupportedDecimals(mxnPerUsdDecimals_, reserveUsdDecimals_);
        }

        mxnPerUsdFeed = mxnPerUsdFeed_;
        reserveUsdFeed = reserveUsdFeed_;
        sequencerUptimeFeed = sequencerUptimeFeed_;
        mxnPerUsdDecimals = mxnPerUsdDecimals_;
        reserveUsdDecimals = reserveUsdDecimals_;
        maxPriceAge = maxPriceAge_;
        maxTimestampSkew = maxTimestampSkew_;
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        _checkSequencerUptime();
        FeedValue memory fx = _read(mxnPerUsdFeed);
        FeedValue memory reserveUsd = _read(reserveUsdFeed);
        uint256 skew = fx.updatedAt > reserveUsd.updatedAt
            ? fx.updatedAt - reserveUsd.updatedAt
            : reserveUsd.updatedAt - fx.updatedAt;
        if (skew > maxTimestampSkew) revert FeedTimestampSkew(fx.updatedAt, reserveUsd.updatedAt);

        uint256 denominator = 10 ** (uint256(mxnPerUsdDecimals) + uint256(reserveUsdDecimals) - decimals);
        uint256 combinedPrice = Math.mulDiv(uint256(fx.answer), uint256(reserveUsd.answer), denominator);
        if (combinedPrice == 0) revert PriceRoundsToZero();
        if (combinedPrice > uint256(type(int256).max)) revert PriceOverflow();

        // The result is MXN/USD × USD/reserve-asset. Timestamps are the authority for freshness.
        roundId = fx.roundId > reserveUsd.roundId ? fx.roundId : reserveUsd.roundId;
        answeredInRound = roundId;
        answer = int256(combinedPrice);
        startedAt = fx.startedAt < reserveUsd.startedAt ? fx.startedAt : reserveUsd.startedAt;
        updatedAt = fx.updatedAt < reserveUsd.updatedAt ? fx.updatedAt : reserveUsd.updatedAt;
    }

    function _read(IReserveAssetMxnPriceFeed feed) private view returns (FeedValue memory value) {
        (value.roundId, value.answer, value.startedAt, value.updatedAt, value.answeredInRound) = feed.latestRoundData();
        if (
            value.roundId == 0 || value.answeredInRound < value.roundId || value.answer <= 0 || value.startedAt == 0
                || value.updatedAt == 0 || value.startedAt > value.updatedAt || value.updatedAt > block.timestamp
        ) revert InvalidFeedRound(address(feed));
        if (block.timestamp - value.updatedAt > maxPriceAge) revert StaleFeed(address(feed), value.updatedAt);
    }

    function _checkSequencerUptime() private view {
        (, int256 status, uint256 startedAt,,) = sequencerUptimeFeed.latestRoundData();
        if (startedAt == 0) revert SequencerFeedNotInitialized();
        if (status == 1) revert SequencerDown();
        if (status != 0) revert InvalidSequencerStatus(status);
        if (startedAt > block.timestamp) revert SequencerTimestampInFuture(startedAt);
        if (block.timestamp - startedAt <= SEQUENCER_GRACE_PERIOD) {
            revert SequencerGracePeriodNotOver(startedAt);
        }
    }
}
