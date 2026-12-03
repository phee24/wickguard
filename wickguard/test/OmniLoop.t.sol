// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { Vm } from "forge-std/Vm.sol";
import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { PingOrigin } from "../src/PingOrigin.sol";
import { HelloReactive } from "../src/HelloReactive.sol";
import { HelloCallback } from "../src/HelloCallback.sol";

/// @notice Minimal stand-in for the Lasna system contract (Omni model).
/// Records subscriptions and callback requests; etched at the real system
/// address 0x8888...8888 so the Omni library's SYSTEM calls land here.
contract MockOmniSystem is ISystemContract {
    struct Subscription {
        uint256 chainId;
        address contractAddr;
        uint256 topic0;
        uint256 topic1;
        uint256 topic2;
        uint256 topic3;
        address subscriber;
    }

    Subscription[] public subscriptions;
    CallbackConfiguration_V_1_0 public lastCallback;
    bool public hasCallback;

    receive() external payable {}

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function subscribe(uint256 chainId_, address contract_, uint256 t0_, uint256 t1_, uint256 t2_, uint256 t3_)
        external
    {
        subscriptions.push(
            Subscription(chainId_, contract_, t0_, t1_, t2_, t3_, msg.sender)
        );
    }

    function unsubscribe(uint256, address, uint256, uint256, uint256, uint256) external {}

    function requestCallback(CallbackVersion, bytes memory) external {}

    function requestCallbackV_1_0(CallbackConfiguration_V_1_0 memory config_) external {
        lastCallback = config_;
        hasCallback = true;
    }
}

/// @notice Minimal stand-in for a destination-chain callback proxy.
/// Forwards a call so msg.sender inside the callback contract is the proxy.
contract MockProxy is IPayable {
    receive() external payable {}

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function deliver(address target, bytes memory payload) external {
        (bool ok, ) = target.call(payload);
        require(ok, "deliver failed");
    }
}

/// @notice Local simulation of the full hello-world loop:
///   Ping event (origin) -> react() on Lasna -> CallbackRequest
///   -> callback delivery on the destination chain.
/// The official reactive-test-lib CANNOT drive Omni contracts (it targets the
/// legacy model: system contract 0xfffFfF, deprecated Callback events), so the
/// harness below is hand-rolled for the Omni model.
contract OmniLoopTest is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE_SEPOLIA = 84532;

    PingOrigin internal origin;
    HelloReactive internal rsc;
    HelloCallback internal cb;
    MockOmniSystem internal sysImpl;
    MockProxy internal proxy;

    function setUp() public {
        sysImpl = new MockOmniSystem();
        vm.etch(SYSTEM_ADDR, address(sysImpl).code);
        proxy = new MockProxy();
        origin = new PingOrigin();
        bytes32 pingTopic0 = keccak256("Ping(uint256)");
        rsc = new HelloReactive(BASE_SEPOLIA, address(origin), uint256(pingTopic0));
        cb = new HelloCallback(IPayable(payable(address(proxy))), address(rsc));
        rsc.setRecipient(address(cb));
        vm.deal(address(rsc), 1 ether);
        vm.deal(address(cb), 1 ether);
    }

    function testSubscribeRecorded() public view {
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        (uint256 chainId, address contractAddr, uint256 t0, , , , address subscriber) = sys
            .subscriptions(0);
        assertEq(chainId, BASE_SEPOLIA);
        assertEq(contractAddr, address(origin));
        assertEq(t0, uint256(keccak256("Ping(uint256)")));
        assertEq(subscriber, address(rsc));
    }

    function testFullLoop() public {
        // 1. Origin event, captured as a real log.
        vm.recordLogs();
        origin.ping(42);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].emitter, address(origin));
        assertEq(logs[0].topics[0], keccak256("Ping(uint256)"));

        // 2. Network delivers the log to react() (called by the system contract).
        IReactive.LogRecord memory log = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(origin),
            topic0: uint256(logs[0].topics[0]),
            topic1: 0,
            topic2: 0,
            topic3: 0,
            data: logs[0].data,
            blockNumber: block.number,
            opCode: 1,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
        vm.prank(SYSTEM_ADDR);
        rsc.react(log);
        assertEq(rsc.lastValue(), 42);
        assertEq(rsc.reactCount(), 1);

        // 3. A callback request was recorded by the system contract.
        MockOmniSystem sys = MockOmniSystem(payable(SYSTEM_ADDR));
        assertTrue(sys.hasCallback());
        (uint256 cbChainId, address cbRecipient, uint64 cbGas, bytes memory cbPayload) = sys
            .lastCallback();
        assertEq(cbChainId, BASE_SEPOLIA);
        assertEq(cbRecipient, address(cb));
        assertEq(cbGas, 1_000_000);

        // 4. Network injects the RSC address as the payload's first argument
        //    and the proxy delivers the callback on the destination chain.
        (address placeholder, uint256 value) = abi.decode(
            _stripSelector(cbPayload),
            (address, uint256)
        );
        assertEq(placeholder, address(0));
        assertEq(value, 42);
        bytes memory injected = abi.encodeWithSignature(
            "myCallback(address,uint256)",
            address(rsc),
            value
        );
        proxy.deliver(cbRecipient, injected);

        // 5. Callback contract recorded the call, authenticated both ways.
        assertEq(cb.lastValue(), 42);
        assertEq(cb.lastReactive(), address(rsc));
        assertEq(cb.callCount(), 1);
    }

    function _stripSelector(bytes memory p) internal pure returns (bytes memory) {
        require(p.length >= 4, "short payload");
        bytes memory args = new bytes(p.length - 4);
        for (uint256 i = 0; i < args.length; i++) {
            args[i] = p[i + 4];
        }
        return args;
    }

    function testReactRejectsNonSystemCaller() public {
        IReactive.LogRecord memory log = IReactive.LogRecord({
            chainId: BASE_SEPOLIA,
            contractAddress: address(origin),
            topic0: uint256(keccak256("Ping(uint256)")),
            topic1: 0,
            topic2: 0,
            topic3: 0,
            data: abi.encode(uint256(7)),
            blockNumber: block.number,
            opCode: 1,
            blockHash: 0,
            txHash: 0,
            logIndex: 0
        });
        vm.expectRevert();
        rsc.react(log);
    }
}
