// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

import { Test } from "forge-std/Test.sol";
import { MockToken } from "../src/MockToken.sol";
import { PriceFeed } from "../src/PriceFeed.sol";
import { GuardedVault } from "../src/GuardedVault.sol";
import { IPayable } from "@reactive/src/interfaces/IPayable.sol";

/// @notice Day-1 unit tests: PriceFeed gating, mock token, GuardedVault
/// deposit/valuation and the double-guarded stop-loss callback path.
contract Day1Test is Test {
    address constant PROXY = 0x476F44b11F5C942c58f4c8E3d0300E5710743585; // Base Sepolia callback proxy
    address constant RSC = 0x01C974bc50999102Afe5BA22b4932c3e361f17C5; // predicted WickGuardReactive

    MockToken asset;
    MockToken stable;
    PriceFeed feed;
    GuardedVault vault;
    address user = makeAddr("user");

    function setUp() public {
        asset = new MockToken("WickGuard Mock Asset", "MOCK", 1_000_000 ether);
        stable = new MockToken("WickGuard Mock USD", "mUSD", 1_000_000 ether);
        feed = new PriceFeed();
        vault = new GuardedVault(IPayable(payable(PROXY)), RSC, feed, asset, stable);
        // Fund the vault with stable for stop-loss payouts.
        stable.transfer(address(vault), 100_000 ether);
        // Give the test user some asset.
        asset.transfer(user, 1_000 ether);
        feed.updatePrice(100 ether);
    }

    // ---- MockToken ----

    function testTokenTransferAndApprove() public {
        vm.prank(user);
        asset.transfer(address(0x1234), 10 ether);
        assertEq(asset.balanceOf(address(0x1234)), 10 ether);
        vm.prank(user);
        asset.approve(address(vault), 500 ether);
        assertEq(asset.allowance(user, address(vault)), 500 ether);
    }

    // ---- PriceFeed ----

    function testFirstSetEmitsWithPrevZero() public {
        PriceFeed fresh = new PriceFeed();
        vm.expectEmit(false, false, false, true, address(fresh));
        emit PriceFeed.PriceUpdated(50 ether, 0, block.timestamp);
        fresh.updatePrice(50 ether);
        assertEq(fresh.price(), 50 ether);
        assertEq(fresh.prevPrice(), 0);
    }

    function testSmallChangeReverts() public {
        // +0.4% must not emit (would burn lREACT on Lasna for nothing).
        vm.expectRevert(abi.encodeWithSelector(PriceFeed.PriceChangeTooSmall.selector, 100.4 ether, 100 ether));
        feed.updatePrice(100.4 ether);
    }

    function testExactHalfPercentPasses() public {
        feed.updatePrice(100.5 ether);
        assertEq(feed.price(), 100.5 ether);
        assertEq(feed.prevPrice(), 100 ether);
    }

    function testDownMovePasses() public {
        feed.updatePrice(60 ether);
        assertEq(feed.price(), 60 ether);
    }

    function testZeroPriceReverts() public {
        vm.expectRevert(PriceFeed.PriceZero.selector);
        feed.updatePrice(0);
    }

    function testOnlyOwnerCanUpdate() public {
        vm.prank(user);
        vm.expectRevert(PriceFeed.NotOwner.selector);
        feed.updatePrice(90 ether);
    }

    // ---- GuardedVault: deposit + valuation ----

    function _openPosition(uint256 amount) internal returns (bytes32 id) {
        vm.prank(user);
        asset.approve(address(vault), amount);
        vm.prank(user);
        id = vault.deposit(amount);
    }

    function testDepositAndValue() public {
        bytes32 id = _openPosition(100 ether);
        (address owner_, uint256 amount_, bool active_,) = vault.getPosition(id);
        assertEq(owner_, user);
        assertEq(amount_, 100 ether);
        assertTrue(active_);
        assertEq(asset.balanceOf(address(vault)), 100 ether);
        // At $100: 100 MOCK = $10,000.
        assertEq(vault.positionValue(id), 10_000 ether);
        // Price drops to $60: same position now worth $6,000.
        feed.updatePrice(60 ether);
        assertEq(vault.positionValue(id), 6_000 ether);
    }

    function testZeroDepositReverts() public {
        vm.prank(user);
        vm.expectRevert(GuardedVault.ZeroAmount.selector);
        vault.deposit(0);
    }

    // ---- GuardedVault: executeStopLoss guards ----

    function testStopLossRejectsNonProxyCaller() public {
        bytes32 id = _openPosition(100 ether);
        vm.expectRevert();
        vault.executeStopLoss(RSC, id);
    }

    function testStopLossRejectsWrongSender() public {
        bytes32 id = _openPosition(100 ether);
        vm.prank(PROXY);
        vm.expectRevert();
        vault.executeStopLoss(address(0xdead), id);
    }

    function testStopLossSuccessPath() public {
        bytes32 id = _openPosition(100 ether);
        feed.updatePrice(60 ether); // crash to $60
        uint256 userStableBefore = stable.balanceOf(user);
        vm.prank(PROXY);
        vault.executeStopLoss(RSC, id);
        // 100 MOCK * $60 = 6,000 mUSD paid to the position owner.
        assertEq(stable.balanceOf(user) - userStableBefore, 6_000 ether);
        (, , bool active_,) = vault.getPosition(id);
        assertFalse(active_);
        // Second execution must fail: position already closed.
        vm.prank(PROXY);
        vm.expectRevert(abi.encodeWithSelector(GuardedVault.PositionNotActive.selector, id));
        vault.executeStopLoss(RSC, id);
    }

    function testStopLossRevertsWhenStableShort() public {
        // A fresh vault with almost no stable cannot pay out.
        GuardedVault poor = new GuardedVault(IPayable(payable(PROXY)), RSC, feed, asset, stable);
        vm.prank(user);
        asset.approve(address(poor), 100 ether);
        vm.prank(user);
        bytes32 id = poor.deposit(100 ether);
        vm.prank(PROXY);
        vm.expectRevert(
            abi.encodeWithSelector(GuardedVault.InsufficientStable.selector, 10_000 ether, 0)
        );
        poor.executeStopLoss(RSC, id);
    }
}
