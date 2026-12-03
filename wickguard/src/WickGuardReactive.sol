// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";

/// @notice WickGuard reactive contract (Day 2): AI-gated stop-loss sentinel.
/// Subscribes to PriceUpdated (PriceFeed) and PositionOpened (GuardedVault)
/// on Base Sepolia. On every price move it updates feed state, computes risk
/// features (drawdown from high-water, 1-step change, window volatility)
/// and, on the HARD band (drawdown >= 35% and still falling), requests a
/// stop-loss callback to the GuardedVault for every tracked active position.
/// The REVIEW band (on-chain NN score + off-chain AI agent) lands on Day 3;
/// this contract already computes the features the NN consumes.
/// Never reverts on irrelevant logs: unmatched logs fall through cheaply
/// (a reverting react() is still billed in full, so revert is never used
/// as a filter).
contract WickGuardReactive is AbstractReactive {
    event PositionTracked(bytes32 indexed positionId, address indexed owner, uint256 amountAsset);
    event PriceObserved(uint256 price, uint256 drawdownBps, int256 stepChangeBps, uint256 volatilityBps);
    event StopLossRequested(bytes32 indexed positionId, uint256 drawdownBps, int256 stepChangeBps);

    uint256 public constant BASE_SEPOLIA = 84532;
    uint256 public constant HARD_DRAWDOWN_BPS = 3500; // 35%
    uint256 public constant WINDOW = 16;
    uint64 private constant CALLBACK_GAS_LIMIT = 1_000_000;

    address public immutable feed;
    address public immutable vault;
    uint256 public immutable priceUpdatedTopic0;
    uint256 public immutable positionOpenedTopic0;

    address public recipient;
    address public owner;

    uint256 public lastPrice;
    uint256 public highWater;
    uint256 public reactCount;
    uint256 public stopLossCount;

    uint256[16] internal priceWindow;
    uint256 public windowCount;

    bytes32[] public trackedPositions;
    mapping(bytes32 => bool) public isTracked;
    mapping(bytes32 => bool) public stopLossRequested;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(address feed_, address vault_) payable {
        owner = msg.sender;
        feed = feed_;
        vault = vault_;
        priceUpdatedTopic0 = uint256(keccak256("PriceUpdated(uint256,uint256,uint256)"));
        positionOpenedTopic0 = uint256(keccak256("PositionOpened(bytes32,address,uint256,uint256)"));
        SYSTEM.subscribe(
            BASE_SEPOLIA, feed_, priceUpdatedTopic0, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
        SYSTEM.subscribe(
            BASE_SEPOLIA, vault_, positionOpenedTopic0, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
        );
    }

    function setRecipient(address recipient_) external onlyOwner {
        recipient = recipient_;
    }

    /// @notice Settles outstanding debt from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }

    function trackedCount() external view returns (uint256) {
        return trackedPositions.length;
    }

    /// @notice Mean absolute deviation of the price window, in bps of the mean.
    function volatilityBps() public view returns (uint256) {
        if (windowCount < 2) return 0;
        uint256 n = windowCount > WINDOW ? WINDOW : windowCount;
        uint256 sum;
        for (uint256 i; i < n; i++) sum += priceWindow[i];
        uint256 mean = sum / n;
        if (mean == 0) return 0;
        uint256 devSum;
        for (uint256 i; i < n; i++) {
            uint256 p = priceWindow[i];
            devSum += p > mean ? p - mean : mean - p;
        }
        return devSum * 10_000 / n / mean;
    }

    /// @notice Current drawdown from the high-water mark, in bps.
    function drawdownBps() public view returns (uint256) {
        if (highWater == 0 || lastPrice >= highWater) return 0;
        return (highWater - lastPrice) * 10_000 / highWater;
    }

    /// @inheritdoc IReactive
    function react(LogRecord calldata log_) external onlySystem {
        reactCount++;
        if (log_.chainId != BASE_SEPOLIA) return;
        if (log_.topic0 == priceUpdatedTopic0) {
            _onPriceUpdated(log_);
        } else if (log_.topic0 == positionOpenedTopic0) {
            _onPositionOpened(log_);
        }
        // Anything else: fall through, never revert.
    }

    function _onPriceUpdated(LogRecord calldata log_) internal {
        if (log_.contractAddress != feed || log_.opCode != 1) return;
        (uint256 price, uint256 prevPrice,) = abi.decode(log_.data, (uint256, uint256, uint256));
        if (price == 0) return;
        int256 stepChangeBps;
        if (prevPrice != 0) {
            stepChangeBps = int256((price * 10_000) / prevPrice) - 10_000;
        }
        if (prevPrice > highWater) highWater = prevPrice;
        if (price > highWater) highWater = price;
        lastPrice = price;
        priceWindow[windowCount % WINDOW] = price;
        windowCount++;
        uint256 dd = drawdownBps();
        uint256 vol = volatilityBps();
        emit PriceObserved(price, dd, stepChangeBps, vol);
        // HARD band: deep drawdown AND still falling -> stop-loss now.
        if (dd >= HARD_DRAWDOWN_BPS && stepChangeBps < 0) {
            _requestStopLosses(dd, stepChangeBps);
        }
    }

    function _onPositionOpened(LogRecord calldata log_) internal {
        if (log_.contractAddress != vault || log_.opCode != 3) return;
        bytes32 positionId = bytes32(log_.topic1);
        address positionOwner = address(uint160(log_.topic2));
        (uint256 amountAsset,) = abi.decode(log_.data, (uint256, uint256));
        if (positionId == bytes32(0) || isTracked[positionId]) return;
        isTracked[positionId] = true;
        trackedPositions.push(positionId);
        emit PositionTracked(positionId, positionOwner, amountAsset);
    }

    function _requestStopLosses(uint256 drawdownBps_, int256 stepChangeBps_) internal {
        if (recipient == address(0)) return;
        for (uint256 i; i < trackedPositions.length; i++) {
            bytes32 positionId = trackedPositions[i];
            if (stopLossRequested[positionId]) continue;
            stopLossRequested[positionId] = true;
            stopLossCount++;
            bytes memory payload = abi.encodeWithSignature(
                "executeStopLoss(address,bytes32)", address(0), positionId
            );
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: BASE_SEPOLIA,
                    recipient: recipient,
                    gasLimit: CALLBACK_GAS_LIMIT,
                    payload: payload
                })
            );
            emit StopLossRequested(positionId, drawdownBps_, stepChangeBps_);
        }
    }
}
