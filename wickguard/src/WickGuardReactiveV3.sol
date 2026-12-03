// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";
import { NNWeights } from "./NNWeights.sol";

/// @notice WickGuard reactive contract v3 (Day 3): AI-gated stop-loss sentinel
/// with an on-chain neural network.
/// Subscribes to PriceUpdated (PriceFeed) and PositionOpened (GuardedVault)
/// on Base Sepolia. On every price move it updates feed state, computes risk
/// features (drawdown from high-water, 1-step change, window volatility,
/// recovery from the window low) and scores them with a small fixed-point
/// MLP (4 -> 6 ReLU -> 1 sigmoid-approx, weights in NNWeights.sol, trained
/// off-chain in ml/train.py on synthetic wick-vs-crash paths).
///
/// Bands (PLAN.md §4.1):
///   - HARD (score >= 850, OR drawdown >= 35% while still falling as a
///     safety backstop inherited from Day 2): request a stop-loss callback
///     for every tracked active position immediately.
///   - REVIEW (550 <= score < 850): store a pending decision and emit
///     DecisionRequested; the off-chain AI agent (Day 4) calls
///     confirmStopLoss / dismissDecision. A dismissed position cools down
///     for 1h (timestamp-based, per Base Sepolia ground rules).
///   - Below 550: fall through, no action, never revert.
/// Never reverts on irrelevant logs (a reverting react() is billed in full).
contract WickGuardReactiveV3 is AbstractReactive {
    event PositionTracked(bytes32 indexed positionId, address indexed owner, uint256 amountAsset);
    event PriceObserved(uint256 price, uint256 drawdownBps, int256 stepChangeBps, uint256 volatilityBps);
    event StopLossRequested(bytes32 indexed positionId, uint256 drawdownBps, int256 stepChangeBps);
    event DecisionRequested(
        bytes32 indexed positionId,
        uint256 score,
        uint256 drawdownBps,
        int256 stepChangeBps,
        uint256 volatilityBps,
        uint256 recoveryBps
    );
    event DecisionConfirmed(bytes32 indexed positionId, uint256 score);
    event DecisionDismissed(bytes32 indexed positionId, uint256 score);

    uint256 public constant BASE_SEPOLIA = 84532;
    uint256 public constant HARD_DRAWDOWN_BPS = 3500; // 35% (backstop, Day 2 rule)
    uint256 public constant HARD_SCORE = 850;
    uint256 public constant REVIEW_MIN_SCORE = 550;
    uint256 public constant REVIEW_COOLDOWN = 3600; // seconds after a dismiss
    uint256 public constant REVIEW_TTL = 3600; // pending decision expiry, seconds
    uint256 public constant WINDOW = 16;
    uint64 private constant CALLBACK_GAS_LIMIT = 1_000_000;

    // Piecewise-linear sigmoid breakpoints (fixed-point scale 1000).
    // Values are round(sigmoid(z) * 1000); max interpolation error ~3 points.
    // (Solidity forbids constant arrays, so these are pure getters.)
    function _sigZ() internal pure returns (int256[17] memory) {
        return [
            int256(-6000), -4000, -3000, -2500, -2000, -1500, -1000, -500, 0, 500, 1000, 1500, 2000, 2500, 3000, 4000, 6000
        ];
    }

    function _sigS() internal pure returns (uint256[17] memory) {
        return [uint256(2), 18, 47, 76, 119, 182, 269, 378, 500, 622, 731, 818, 881, 924, 953, 982, 998];
    }

    struct PendingDecision {
        uint256 score;
        uint256 drawdownBps;
        int256 stepChangeBps;
        uint256 volatilityBps;
        uint256 recoveryBps;
        uint256 requestedAt;
        bool exists;
    }

    address public immutable feed;
    address public immutable vault;
    uint256 public immutable priceUpdatedTopic0;
    uint256 public immutable positionOpenedTopic0;

    address public recipient;
    address public owner;
    address public agent;

    uint256 public lastPrice;
    uint256 public highWater;
    uint256 public reactCount;
    uint256 public stopLossCount;
    uint256 public reviewCount;
    uint256 public lastScore;

    uint256[16] internal priceWindow;
    uint256 public windowCount;

    bytes32[] public trackedPositions;
    mapping(bytes32 => bool) public isTracked;
    mapping(bytes32 => bool) public stopLossRequested;
    mapping(bytes32 => PendingDecision) public pendingDecisions;
    mapping(bytes32 => uint256) public reviewCooldownUntil;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    modifier onlyAgent() {
        require(msg.sender == agent, "not agent");
        _;
    }

    constructor(address feed_, address vault_, address agent_) payable {
        owner = msg.sender;
        agent = agent_;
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

    function setAgent(address agent_) external onlyOwner {
        agent = agent_;
    }

    /// @notice Settles outstanding debt from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }

    function trackedCount() external view returns (uint256) {
        return trackedPositions.length;
    }

    function pendingActive(bytes32 positionId_) public view returns (bool) {
        PendingDecision storage p = pendingDecisions[positionId_];
        return p.exists && block.timestamp < p.requestedAt + REVIEW_TTL;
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

    /// @notice Recovery from the window low, in bps of the low.
    /// 0 on a fresh low (no bounce yet); high after a wick that recovered.
    function recoveryBps() public view returns (uint256) {
        if (windowCount == 0) return 0;
        uint256 n = windowCount > WINDOW ? WINDOW : windowCount;
        uint256 wmin = priceWindow[0];
        for (uint256 i = 1; i < n; i++) {
            if (priceWindow[i] < wmin) wmin = priceWindow[i];
        }
        if (wmin == 0 || lastPrice <= wmin) return 0;
        return (lastPrice - wmin) * 10_000 / wmin;
    }

    /// @notice On-chain NN risk score 0..1000 for a feature set (fixed-point, scale 1000).
    /// Inputs are the bps features scaled down by 10 and clamped to [-1000,1000].
    function riskScore(uint256 drawdownBps_, int256 stepChangeBps_, uint256 volatilityBps_, uint256 recoveryBps_)
        public
        pure
        returns (uint256)
    {
        int256 x0 = int256(drawdownBps_ / 10);
        if (x0 > 1000) x0 = 1000;
        int256 x1 = stepChangeBps_ / 10;
        if (x1 > 1000) x1 = 1000;
        if (x1 < -1000) x1 = -1000;
        int256 x2 = int256(volatilityBps_ / 10);
        if (x2 > 1000) x2 = 1000;
        int256 x3 = int256(recoveryBps_ / 10);
        if (x3 > 1000) x3 = 1000;
        int256[4] memory x = [x0, x1, x2, x3];
        int256[24] memory w1 = NNWeights.W1();
        int256[6] memory b1 = NNWeights.B1();
        int256[6] memory w2 = NNWeights.W2();
        int256 b2 = NNWeights.B2();
        int256[6] memory h;
        for (uint256 j; j < 6; j++) {
            int256 s;
            for (uint256 i; i < 4; i++) {
                s += x[i] * w1[i * 6 + j];
            }
            int256 acc = s / 1000 + b1[j];
            h[j] = acc > 0 ? acc : int256(0);
        }
        int256 s2;
        for (uint256 j; j < 6; j++) {
            s2 += h[j] * w2[j];
        }
        int256 z = s2 / 1000 + b2;
        return _sigmoid(z);
    }

    /// @notice Piecewise-linear sigmoid (logit fixed-point scale 1000) -> score 0..1000.
    function _sigmoid(int256 z) internal pure returns (uint256) {
        int256[17] memory zs = _sigZ();
        uint256[17] memory ss = _sigS();
        if (z <= zs[0]) return ss[0];
        if (z >= zs[16]) return ss[16];
        for (uint256 i; i < 16; i++) {
            if (z < zs[i + 1]) {
                uint256 s0 = ss[i];
                uint256 s1 = ss[i + 1];
                int256 z0 = zs[i];
                int256 z1 = zs[i + 1];
                return s0 + ((s1 - s0) * uint256(z - z0)) / uint256(z1 - z0);
            }
        }
        return ss[16];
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
        uint256 rec = recoveryBps();
        uint256 score = riskScore(dd, stepChangeBps, vol, rec);
        lastScore = score;
        emit PriceObserved(price, dd, stepChangeBps, vol);
        // HARD band: NN confident OR the Day-2 rule backstop (deep + still falling).
        if (score >= HARD_SCORE || (dd >= HARD_DRAWDOWN_BPS && stepChangeBps < 0)) {
            _requestStopLosses(dd, stepChangeBps);
        } else if (score >= REVIEW_MIN_SCORE) {
            _requestReviews(score, dd, stepChangeBps, vol, rec);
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
            _requestStopLoss(positionId, drawdownBps_, stepChangeBps_);
        }
    }

    function _requestStopLoss(bytes32 positionId_, uint256 drawdownBps_, int256 stepChangeBps_) internal {
        stopLossRequested[positionId_] = true;
        stopLossCount++;
        delete pendingDecisions[positionId_]; // a HARD execution moots any review
        bytes memory payload = abi.encodeWithSignature(
            "executeStopLoss(address,bytes32)", address(0), positionId_
        );
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: BASE_SEPOLIA,
                recipient: recipient,
                gasLimit: CALLBACK_GAS_LIMIT,
                payload: payload
            })
        );
        emit StopLossRequested(positionId_, drawdownBps_, stepChangeBps_);
    }

    function _requestReviews(
        uint256 score_,
        uint256 drawdownBps_,
        int256 stepChangeBps_,
        uint256 volatilityBps_,
        uint256 recoveryBps_
    ) internal {
        for (uint256 i; i < trackedPositions.length; i++) {
            bytes32 positionId = trackedPositions[i];
            if (stopLossRequested[positionId]) continue;
            if (pendingActive(positionId)) continue;
            if (block.timestamp < reviewCooldownUntil[positionId]) continue;
            pendingDecisions[positionId] = PendingDecision({
                score: score_,
                drawdownBps: drawdownBps_,
                stepChangeBps: stepChangeBps_,
                volatilityBps: volatilityBps_,
                recoveryBps: recoveryBps_,
                requestedAt: block.timestamp,
                exists: true
            });
            reviewCount++;
            emit DecisionRequested(positionId, score_, drawdownBps_, stepChangeBps_, volatilityBps_, recoveryBps_);
        }
    }

    /// @notice AI agent confirms the review: execute the stop-loss now.
    function confirmStopLoss(bytes32 positionId_) external onlyAgent {
        require(pendingActive(positionId_), "no active review");
        uint256 score = pendingDecisions[positionId_].score;
        uint256 dd = pendingDecisions[positionId_].drawdownBps;
        int256 step = pendingDecisions[positionId_].stepChangeBps;
        require(recipient != address(0), "no recipient");
        _requestStopLoss(positionId_, dd, step);
        emit DecisionConfirmed(positionId_, score);
    }

    /// @notice AI agent dismisses the review: position stays open, 1h cooldown.
    function dismissDecision(bytes32 positionId_) external onlyAgent {
        require(pendingActive(positionId_), "no active review");
        uint256 score = pendingDecisions[positionId_].score;
        delete pendingDecisions[positionId_];
        reviewCooldownUntil[positionId_] = block.timestamp + REVIEW_COOLDOWN;
        emit DecisionDismissed(positionId_, score);
    }
}
