// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

interface IPriceFeed {
    function getPrice() external view returns (uint256 price_, uint256 prevPrice_, uint256 updatedAt_);
    function price() external view returns (uint256);
}

/// @notice Mock price feed (origin contract for the WickGuard RSC).
/// Stores a mock-asset price in USD with 18 decimals and emits PriceUpdated
/// on every qualifying change. Only moves of >= 0.5% emit: a chatty feed
/// would burn lREACT, because every matching log triggers a paid react()
/// on Lasna (measured ~0.0173 lREACT per react).
contract PriceFeed is IPriceFeed {
    event PriceUpdated(uint256 price, uint256 prevPrice, uint256 timestamp);

    error NotOwner();
    error PriceZero();
    error PriceChangeTooSmall(uint256 newPrice, uint256 currentPrice);

    uint256 public constant MIN_CHANGE_BPS = 50; // 0.5%
    uint256 public price;
    uint256 public prevPrice;
    uint256 public lastUpdated;
    address public owner;

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /// @notice Publish a new price. The first set always emits; later sets
    /// require an absolute move of >= 0.5% vs the current price.
    function updatePrice(uint256 newPrice_) external onlyOwner {
        if (newPrice_ == 0) revert PriceZero();
        uint256 current = price;
        if (current != 0) {
            uint256 diff = newPrice_ > current ? newPrice_ - current : current - newPrice_;
            if (diff * 10_000 < current * MIN_CHANGE_BPS) {
                revert PriceChangeTooSmall(newPrice_, current);
            }
        }
        prevPrice = current;
        price = newPrice_;
        lastUpdated = block.timestamp;
        emit PriceUpdated(newPrice_, current, block.timestamp);
    }

    function getPrice() external view returns (uint256 price_, uint256 prevPrice_, uint256 updatedAt_) {
        return (price, prevPrice, lastUpdated);
    }
}
