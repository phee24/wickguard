// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { Vm } from "forge-std/Vm.sol";
import { console } from "forge-std/console.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { MockToken } from "../src/MockToken.sol";
import { PriceFeed } from "../src/PriceFeed.sol";
import { GuardedVault } from "../src/GuardedVault.sol";
import { WickGuardReactiveV3 } from "../src/WickGuardReactiveV3.sol";
import { MockOmniSystem, MockProxy } from "./OmniLoop.t.sol";

/// @notice Day-3 tests: on-chain NN scores, REVIEW band (DecisionRequested),
/// confirm/dismiss (onlyAgent), cooldown + TTL, and the HARD band still
/// working. Mirrors the Day-2 harness (hand-rolled Omni mocks).
contract Day3Test is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE_SEPOLIA = 84532;

    bytes32 internal constant DECISION_REQUESTED_TOPIC =
        keccak256("DecisionRequested(bytes32,uint256,uint256,int256,uint256,uint256)");

    MockToken internal asset;
    MockToken internal stable;
    PriceFeed internal feed;
    GuardedVault internal vault;
    WickGuardReactiveV3 internal rsc;
    MockProxy internal proxy;
    address internal user = makeAddr("user");
    address internal agent = makeAddr("agent");

    function setUp() public {
        MockOmniSystem sysImpl = new MockOmniSystem();
        vm.etch(SYSTEM_ADDR, address(sysImpl).code);
        proxy = new MockProxy();
        asset = new MockToken("WickGuard Mock Asset", "MOCK", 1_000_000 ether);
        stable = new MockToken("WickGuard Mock USD", "mUSD", 1_000_000 ether);
        feed = new PriceFeed();
        address predictedRsc = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        vault = new GuardedVault(IPayable(payable(address(proxy))), predictedRsc, feed, asset, stable);
        rsc = new WickGuardReactiveV3(address(feed), address(vault), agent);
        assertEq(address(rsc), predictedRsc);
        rsc.setRecipient(address(vault));
        stable.transfer(address(vault), 10_000 ether);
        asset.transfer(user, 1_000 ether);
        // Deliver the initial $100 price to the RSC first: the NN anchors
        // (ml/train.py) assume the window already holds the $100 level, so
        // the wick/crash events below must see window=[100, ...].
        vm.recordLogs();
        feed.updatePrice(100 ether);
        Vm.Log[] memory initLogs = vm.getRecordedLogs();
        _deliverLog(initLogs[0]);
        vm.deal(address(rsc), 1 ether);
        vm.deal(address(vault), 1 ether);
    }

    function _deliverLog(Vm.Log memory log_) internal {
        IReactive.LogRecord memory rec = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: log_.emitter,
            topic0: uint256(log_.topics[0]),
            topic1: log_.topics.length > 1 ? uint256(log_.topics[1]) : 0,
            topic2: log_.topics.length > 2 ? uint256(log_.topics[2]) : 0,
            topic3: 0,
            data: log_.data,
            blockNumber: block.number,
            opCode: log_.topics.length,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
        vm.prank(SYSTEM_ADDR);
        rsc.react(rec);
    }

    function _deliverLogWithLogs(Vm.Log memory log_) internal returns (Vm.Log[] memory rscLogs) {
        vm.recordLogs();
        _deliverLog(log_);
        rscLogs = vm.getRecordedLogs();
    }

    function _openPosition(uint256 amount) internal returns (bytes32 id, Vm.Log[] memory logs) {
        vm.prank(user);
        asset.approve(address(vault), amount);
        vm.recordLogs();
        vm.prank(user);
        id = vault.deposit(amount);
        logs = vm.getRecordedLogs();
    }

    function _updatePrice(uint256 newPrice) internal returns (Vm.Log[] memory logs) {
        vm.recordLogs();
        feed.updatePrice(newPrice);
        logs = vm.getRecordedLogs();
    }

    function _lastCallback() internal view returns (bytes memory payload) {
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        require(sys.hasCallback(), "no callback recorded");
        (, , , payload) = sys.lastCallback();
    }

    function _stripSelector(bytes memory p) internal pure returns (bytes memory) {
        require(p.length >= 4, "short payload");
        bytes memory args = new bytes(p.length - 4);
        for (uint256 i = 0; i < args.length; i++) {
            args[i] = p[i + 4];
        }
        return args;
    }

    function _hasTopic(Vm.Log[] memory logs, bytes32 topic) internal pure returns (bool) {
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics.length > 0 && logs[i].topics[0] == topic) return true;
        }
        return false;
    }

    function _pendingScore(bytes32 id) internal view returns (uint256 score, bool exists) {
        (score, , , , , , exists) = rsc.pendingDecisions(id);
    }

    // ---- NN score anchors (must match ml/train.py exactly) ----

    function testNnScoreAnchors() public view {
        // Crash -40% single step -> HARD band.
        assertGe(rsc.riskScore(4000, -4000, 2500, 0), 850);
        // Wick -25% single step -> REVIEW band.
        uint256 wick = rsc.riskScore(2500, -2500, 1428, 0);
        assertGe(wick, 550);
        assertLt(wick, 850);
        // Dip -10% -> ignore.
        assertLt(rsc.riskScore(1000, -1000, 526, 0), 550);
        // Recovery after a wick -> ignore.
        assertLt(rsc.riskScore(0, 3333, 1212, 3333), 550);
        console.log("anchor crash score:", rsc.riskScore(4000, -4000, 2500, 0));
        console.log("anchor wick score:", wick);
        console.log("anchor dip score:", rsc.riskScore(1000, -1000, 526, 0));
        console.log("anchor recovery score:", rsc.riskScore(0, 3333, 1212, 3333));
    }

    // ---- REVIEW band: wick -> DecisionRequested, no execution ----

    function testWick25GoesToReview() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        assertTrue(rsc.isTracked(id));

        Vm.Log[] memory priceLogs = _updatePrice(75 ether); // -25% wick
        Vm.Log[] memory rscLogs = _deliverLogWithLogs(priceLogs[0]);
        assertEq(rsc.drawdownBps(), 2500);
        assertTrue(_hasTopic(rscLogs, DECISION_REQUESTED_TOPIC));
        (uint256 score, bool exists) = _pendingScore(id);
        assertTrue(exists);
        assertGe(score, 550);
        assertLt(score, 850);
        assertEq(rsc.stopLossCount(), 0);
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback()); // no stop-loss requested
        (, , bool active_,) = vault.getPosition(id);
        assertTrue(active_); // position survives the wick event
        console.log("wick score:", score);
    }

    function testWickRecoverySurvives() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory wickLogs = _updatePrice(75 ether);
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));

        // Price recovers fully: low score, no new decision, position untouched.
        Vm.Log[] memory recLogs = _updatePrice(100 ether);
        _deliverLog(recLogs[0]);
        assertEq(rsc.drawdownBps(), 0);
        assertLt(rsc.lastScore(), 550);
        (uint256 score, bool exists) = _pendingScore(id);
        assertTrue(exists); // the original review is still pending for the agent
        assertEq(rsc.reviewCount(), 1);
        (, , bool active_,) = vault.getPosition(id);
        assertTrue(active_);
        console.log("recovery score:");
        console.log(rsc.lastScore());
        console.log("pending score:");
        console.log(score);
    }

    // ---- Agent confirm -> stop-loss executes at the wick price ----

    function testConfirmExecutes() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory wickLogs = _updatePrice(75 ether);
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));

        vm.prank(agent);
        rsc.confirmStopLoss(id);
        assertEq(rsc.stopLossCount(), 1);
        assertFalse(rsc.pendingActive(id));

        bytes memory payload = _lastCallback();
        (address placeholder, bytes32 cbPositionId) = abi.decode(
            _stripSelector(payload), (address, bytes32)
        );
        assertEq(placeholder, address(0));
        assertEq(cbPositionId, id);
        uint256 userStableBefore = stable.balanceOf(user);
        proxy.deliver(
            address(vault),
            abi.encodeWithSignature("executeStopLoss(address,bytes32)", address(rsc), id)
        );
        assertEq(stable.balanceOf(user) - userStableBefore, 7_500 ether); // 100 MOCK @ $75
        (, , bool active_,) = vault.getPosition(id);
        assertFalse(active_);
    }

    // ---- Agent dismiss -> cooldown blocks re-review ----

    function testDismissBlocksReReview() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory wickLogs = _updatePrice(75 ether);
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));

        vm.prank(agent);
        rsc.dismissDecision(id);
        assertFalse(rsc.pendingActive(id));
        assertGe(rsc.reviewCooldownUntil(id), block.timestamp + 3600);

        // The same wick log delivered again while in cooldown: the score is
        // REVIEW again, but the cooldown gate must block a new review.
        _deliverLog(wickLogs[0]);
        assertEq(rsc.reviewCount(), 1);
        assertFalse(rsc.pendingActive(id));
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback());
    }

    function testReviewExpiresAfterTtl() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory wickLogs = _updatePrice(75 ether);
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));

        vm.warp(block.timestamp + 3601); // pending expired
        assertFalse(rsc.pendingActive(id));
        vm.prank(agent);
        vm.expectRevert("no active review");
        rsc.confirmStopLoss(id);

        // The same wick log delivered again after expiry: a fresh review
        // is created (the old one expired, no cooldown was set).
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));
        assertEq(rsc.reviewCount(), 2);
    }

    // ---- onlyAgent ----

    function testNonAgentCannotConfirmOrDismiss() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory wickLogs = _updatePrice(75 ether);
        _deliverLog(wickLogs[0]);
        assertTrue(rsc.pendingActive(id));

        vm.prank(user);
        vm.expectRevert("not agent");
        rsc.confirmStopLoss(id);
        vm.prank(user);
        vm.expectRevert("not agent");
        rsc.dismissDecision(id);
        // Owner can rotate the agent.
        rsc.setAgent(user);
        vm.prank(user);
        rsc.dismissDecision(id);
        assertFalse(rsc.pendingActive(id));
    }

    // ---- HARD band still works (crash -40%) ----

    function testHardBandStillWorks() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory crashLogs = _updatePrice(60 ether); // -40%
        _deliverLog(crashLogs[0]);
        assertGe(rsc.lastScore(), 850);
        assertEq(rsc.stopLossCount(), 1);
        assertFalse(rsc.pendingActive(id)); // HARD skips review entirely

        uint256 userStableBefore = stable.balanceOf(user);
        proxy.deliver(
            address(vault),
            abi.encodeWithSignature("executeStopLoss(address,bytes32)", address(rsc), id)
        );
        assertEq(stable.balanceOf(user) - userStableBefore, 6_000 ether);
        (, , bool active_,) = vault.getPosition(id);
        assertFalse(active_);
    }

    // ---- Small dip ignored ----

    function testSmallDipIgnored() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        assertTrue(rsc.isTracked(id));
        Vm.Log[] memory dipLogs = _updatePrice(90 ether); // -10%
        _deliverLog(dipLogs[0]);
        assertEq(rsc.drawdownBps(), 1000);
        assertLt(rsc.lastScore(), 550);
        assertEq(rsc.reviewCount(), 0);
        assertEq(rsc.stopLossCount(), 0);
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback());
    }
}
