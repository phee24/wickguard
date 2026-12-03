// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";

/// @notice Hello-world callback contract (docs skeleton + recorded state).
contract HelloCallback is AbstractCallback {
    event Handled(address indexed reactive_, uint256 value_);

    uint256 public lastValue;
    address public lastReactive;
    uint256 public callCount;

    constructor(IPayable callbackProxy_, address callbackSender_)
        payable
        AbstractCallback(callbackProxy_, callbackSender_)
    {}

    function myCallback(address reactive_, uint256 value_)
        external
        onlyServiceProvider
        onlyCallbackSender(reactive_)
    {
        lastReactive = reactive_;
        lastValue = value_;
        callCount++;
        emit Handled(reactive_, value_);
    }

    /// @notice Settles outstanding debt from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }
}
