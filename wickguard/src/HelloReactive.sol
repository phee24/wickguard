// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { ISystemContract } from "@reactive/src/interfaces/ISystemContract.sol";
import { IReactive } from "@reactive/src/interfaces/IReactive.sol";
import { AbstractReactive } from "@reactive/src/base/AbstractReactive.sol";

/// @notice Hello-world reactive contract (docs skeleton + callback request).
/// Subscribes to Ping(uint256) on the origin chain; on each matching log it
/// requests a callback to the recipient on the same chain.
contract HelloReactive is AbstractReactive {
    event CallbackRequested(uint256 indexed value);

    uint256 public originChainId;
    address public originContract;
    uint256 public pingTopic0;
    address public recipient;
    address public owner;
    uint256 public lastValue;
    uint256 public reactCount;

    uint64 private constant CALLBACK_GAS_LIMIT = 1_000_000;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(uint256 originChainId_, address originContract_, uint256 pingTopic0_) payable {
        owner = msg.sender;
        originChainId = originChainId_;
        originContract = originContract_;
        pingTopic0 = pingTopic0_;
        SYSTEM.subscribe(
            originChainId_,
            originContract_,
            pingTopic0_,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE,
            REACTIVE_IGNORE
        );
    }

    function setRecipient(address recipient_) external onlyOwner {
        recipient = recipient_;
    }

    /// @notice Settles outstanding debt from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }

    /// @inheritdoc IReactive
    function react(LogRecord calldata log_) external onlySystem {
        if (log_.topic0 != pingTopic0 || log_.opCode != 1) return;
        uint256 value = abi.decode(log_.data, (uint256));
        lastValue = value;
        reactCount++;
        if (recipient == address(0)) return;
        bytes memory payload = abi.encodeWithSignature(
            "myCallback(address,uint256)",
            address(0),
            value
        );
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: log_.chainId,
                recipient: recipient,
                gasLimit: CALLBACK_GAS_LIMIT,
                payload: payload
            })
        );
        emit CallbackRequested(value);
    }
}
