// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { Vm } from "forge-std/Vm.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { MockToken } from "../src/MockToken.sol";
import { PriceFeed } from "../src/PriceFeed.sol";
import { GuardedVault } from "../src/GuardedVault.sol";
import { WickGuardReactive } from "../src/WickGuardReactive.sol";
import { MockOmniSystem, MockProxy } from "./OmniLoop.t.sol";

/// @notice Day-2 tests: WickGuardReactive subscriptions, feature math,
/// HARD-band gating and the full local loop
///   PositionOpened -> PriceUpdated(-40%) -> react() -> CallbackRequest
///   -> proxy delivery -> StopLossExecuted in the vault.
/// Mocks come from OmniLoop.t.sol (hand-rolled Omni harness; the official
/// reactive-test-lib cannot drive Omni contracts).
contract WickGuardTest is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE_SEPOLIA = 84532;

    MockToken internal asset;
    MockToken internal stable;
    PriceFeed internal feed;
    GuardedVault internal vault;
    WickGuardReactive internal rsc;
    MockProxy internal proxy;
    address internal user = makeAddr("user");

    function setUp() public {
        MockOmniSystem sysImpl = new MockOmniSystem();
        vm.etch(SYSTEM_ADDR, address(sysImpl).code);
        proxy = new MockProxy();
        asset = new MockToken("WickGuard Mock Asset", "MOCK", 1_000_000 ether);
        stable = new MockToken("WickGuard Mock USD", "mUSD", 1_000_000 ether);
        feed = new PriceFeed();
        // Predict the RSC address: the vault is the next CREATE (nonce N),
        // the RSC the one after (N+1) — mirrors the live CREATE prediction.
        address predictedRsc = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 1);
        vault = new GuardedVault(IPayable(payable(address(proxy))), predictedRsc, feed, asset, stable);
        rsc = new WickGuardReactive(address(feed), address(vault));
        assertEq(address(rsc), predictedRsc);
        rsc.setRecipient(address(vault));
        stable.transfer(address(vault), 10_000 ether);
        asset.transfer(user, 1_000 ether);
        feed.updatePrice(100 ether);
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

    // ---- Subscriptions ----

    function testSubscriptionsRecorded() public view {
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        (uint256 c0, address a0, uint256 t0, , , , address s0) = sys.subscriptions(0);
        assertEq(c0, BASE_SEPOLIA);
        assertEq(a0, address(feed));
        assertEq(t0, uint256(keccak256("PriceUpdated(uint256,uint256,uint256)")));
        assertEq(s0, address(rsc));
        (uint256 c1, address a1, uint256 t1, , , , address s1) = sys.subscriptions(1);
        assertEq(c1, BASE_SEPOLIA);
        assertEq(a1, address(vault));
        assertEq(t1, uint256(keccak256("PositionOpened(bytes32,address,uint256,uint256)")));
        assertEq(s1, address(rsc));
    }

    // ---- Position tracking ----

    function testPositionTracked() public {
        (bytes32 id, Vm.Log[] memory logs) = _openPosition(100 ether);
        assertEq(logs.length, 2); // PositionOpened + Transfer (vault emits before transferFrom)
        _deliverLog(logs[0]);
        assertTrue(rsc.isTracked(id));
        assertEq(rsc.trackedCount(), 1);
        // Delivering the same log again must not duplicate the position.
        _deliverLog(logs[0]);
        assertEq(rsc.trackedCount(), 1);
    }

    // ---- HARD band: full local loop ----

    function testFullLoopHardBand() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        assertTrue(rsc.isTracked(id));

        // Price crashes -40%: $100 -> $60.
        Vm.Log[] memory priceLogs = _updatePrice(60 ether);
        assertEq(priceLogs.length, 1);
        _deliverLog(priceLogs[0]);
        assertEq(rsc.lastPrice(), 60 ether);
        assertEq(rsc.highWater(), 100 ether);
        assertEq(rsc.drawdownBps(), 4000);
        assertEq(rsc.stopLossCount(), 1);

        // The callback request targets the vault's executeStopLoss.
        bytes memory payload = _lastCallback();
        (address placeholder, bytes32 cbPositionId) = abi.decode(
            _stripSelector(payload), (address, bytes32)
        );
        assertEq(placeholder, address(0));
        assertEq(cbPositionId, id);

        // Network injects the RSC address; proxy delivers on Base Sepolia.
        uint256 userStableBefore = stable.balanceOf(user);
        proxy.deliver(
            address(vault),
            abi.encodeWithSignature("executeStopLoss(address,bytes32)", address(rsc), id)
        );
        assertEq(stable.balanceOf(user) - userStableBefore, 6_000 ether);
        (, , bool active_,) = vault.getPosition(id);
        assertFalse(active_);
        assertEq(asset.balanceOf(address(vault)), 100 ether); // asset stays in vault
    }

    // ---- HARD band gating: no false positives ----

    function testNoCallbackOnSmallDrop() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory priceLogs = _updatePrice(90 ether); // -10%
        _deliverLog(priceLogs[0]);
        assertEq(rsc.drawdownBps(), 1000);
        assertEq(rsc.stopLossCount(), 0);
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback());
        assertTrue(rsc.isTracked(id));
    }

    function testNoCallbackOnWick25() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory priceLogs = _updatePrice(75 ether); // -25%, wick territory
        _deliverLog(priceLogs[0]);
        assertEq(rsc.drawdownBps(), 2500);
        assertEq(rsc.stopLossCount(), 0);
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback());
        assertTrue(rsc.isTracked(id));
    }

    function testNoCallbackOnRecovery() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        feed.updatePrice(60 ether); // crash first, but RSC is not fed this log
        Vm.Log[] memory priceLogs = _updatePrice(100 ether); // recovery +66%
        _deliverLog(priceLogs[0]);
        assertEq(rsc.drawdownBps(), 0);
        assertEq(rsc.stopLossCount(), 0);
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertFalse(sys.hasCallback());
        assertTrue(rsc.isTracked(id));
    }

    function testNoDoubleRequest() public {
        (bytes32 id, Vm.Log[] memory openLogs) = _openPosition(100 ether);
        _deliverLog(openLogs[0]);
        Vm.Log[] memory crashLogs = _updatePrice(60 ether);
        _deliverLog(crashLogs[0]);
        assertEq(rsc.stopLossCount(), 1);
        // Another -40% move must not request a second callback for the same position.
        Vm.Log[] memory crashLogs2 = _updatePrice(36 ether);
        _deliverLog(crashLogs2[0]);
        assertEq(rsc.stopLossCount(), 1);
        assertTrue(rsc.stopLossRequested(id));
    }

    function testReactRejectsNonSystemCaller() public {
        IReactive.LogRecord memory log = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(feed),
            topic0: uint256(keccak256("PriceUpdated(uint256,uint256,uint256)")),
            topic1: 0,
            topic2: 0,
            topic3: 0,
            data: abi.encode(uint256(60 ether), uint256(100 ether), block.timestamp),
            blockNumber: block.number,
            opCode: 1,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
        vm.expectRevert();
        rsc.react(log);
    }

    function testUnrelatedLogFallsThrough() public {
        // A log from another contract with an unknown topic must not revert
        // and must not change state.
        IReactive.LogRecord memory log = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(0x1234),
            topic0: uint256(keccak256("SomethingElse(uint256)")),
            topic1: 0,
            topic2: 0,
            topic3: 0,
            data: abi.encode(uint256(1)),
            blockNumber: block.number,
            opCode: 1,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
        vm.prank(SYSTEM_ADDR);
        rsc.react(log);
        assertEq(rsc.reactCount(), 1);
        assertEq(rsc.stopLossCount(), 0);
    }
}
