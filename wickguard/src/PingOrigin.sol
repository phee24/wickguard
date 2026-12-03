// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

/// @notice Dummy origin contract (stand-in for the Base Sepolia price feed).
/// Emits Ping(value) — the event the hello-world RSC subscribes to.
contract PingOrigin {
    event Ping(uint256 value);

    function ping(uint256 value) external {
        emit Ping(value);
    }
}
