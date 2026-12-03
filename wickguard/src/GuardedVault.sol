// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { IPayable } from "@reactive/src/interfaces/IPayable.sol";
import { AbstractCallback } from "@reactive/src/base/AbstractCallback.sol";
import { IPriceFeed } from "./PriceFeed.sol";
import { IERC20Minimal } from "./MockToken.sol";

/// @notice Holds user positions in a mock asset. On a stop-loss callback from
/// the WickGuard reactive contract it converts the position to the mock stable
/// at the current PriceFeed price and pays the position owner.
///
/// Callback sender is the WickGuardReactive RSC address, immutable per the
/// AbstractCallback pattern. At Day-1 deploy time the RSC does not exist yet:
/// the sender wired here is the RSC's PREDICTED address — the next CREATE
/// from the project wallet on Lasna (nonce 2), 0x01C974bc50999102Afe5BA22b4932c3e361f17C5.
/// Day 2 MUST deploy WickGuardReactive as the very next Lasna tx from the
/// project wallet (forge create, not CREATE2) and verify the deployed address
/// matches before setRecipient. If it ever differs, redeploy this vault.
contract GuardedVault is AbstractCallback {
    event PositionOpened(bytes32 indexed positionId, address indexed owner, uint256 amountAsset, uint256 price);
    event StopLossExecuted(
        bytes32 indexed positionId, address indexed owner, uint256 amountAsset, uint256 amountStable, uint256 price
    );

    error PositionNotActive(bytes32 positionId);
    error InsufficientStable(uint256 needed, uint256 available);
    error ZeroAmount();

    struct Position {
        address owner;
        uint256 amountAsset;
        bool active;
        uint256 openedAt;
    }

    IPriceFeed public immutable priceFeed;
    IERC20Minimal public immutable asset;
    IERC20Minimal public immutable stable;
    uint256 public positionCounter;
    mapping(bytes32 => Position) public positions;

    constructor(
        IPayable callbackProxy_,
        address callbackSender_,
        IPriceFeed priceFeed_,
        IERC20Minimal asset_,
        IERC20Minimal stable_
    ) payable AbstractCallback(callbackProxy_, callbackSender_) {
        priceFeed = priceFeed_;
        asset = asset_;
        stable = stable_;
    }

    /// @notice Deposit mock asset and open a position. Caller must approve first.
    function deposit(uint256 amountAsset_) external returns (bytes32 positionId) {
        if (amountAsset_ == 0) revert ZeroAmount();
        positionCounter++;
        positionId = keccak256(abi.encodePacked(msg.sender, positionCounter));
        positions[positionId] = Position({
            owner: msg.sender,
            amountAsset: amountAsset_,
            active: true,
            openedAt: block.timestamp
        });
        uint256 currentPrice = priceFeed.price();
        emit PositionOpened(positionId, msg.sender, amountAsset_, currentPrice);
        require(asset.transferFrom(msg.sender, address(this), amountAsset_), "asset transfer failed");
        return positionId;
    }

    /// @notice USD value (18 decimals) of a position at the current feed price.
    function positionValue(bytes32 positionId_) public view returns (uint256) {
        Position memory p = positions[positionId_];
        uint256 currentPrice = priceFeed.price();
        return p.amountAsset * currentPrice / 1e18;
    }

    /// @notice Stop-loss execution, callable ONLY via the Reactive callback
    /// proxy with the WickGuard RSC as the recorded sender. Converts the
    /// position to mock stable at the current feed price.
    function executeStopLoss(address reactive_, bytes32 positionId_)
        external
        onlyServiceProvider
        onlyCallbackSender(reactive_)
    {
        Position storage p = positions[positionId_];
        if (!p.active) revert PositionNotActive(positionId_);
        uint256 currentPrice = priceFeed.price();
        uint256 amountStable = p.amountAsset * currentPrice / 1e18;
        uint256 available = stable.balanceOf(address(this));
        if (available < amountStable) revert InsufficientStable(amountStable, available);
        p.active = false;
        emit StopLossExecuted(positionId_, p.owner, p.amountAsset, amountStable, currentPrice);
        require(stable.transfer(p.owner, amountStable), "stable transfer failed");
    }

    function getPosition(bytes32 positionId_)
        external
        view
        returns (address owner_, uint256 amountAsset_, bool active_, uint256 openedAt_)
    {
        Position memory p = positions[positionId_];
        return (p.owner, p.amountAsset, p.active, p.openedAt);
    }

    /// @notice Settles outstanding callback debt from this contract's own balance.
    function coverDebt() external {
        _coverDebt();
    }
}
