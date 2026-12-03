// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.29;

interface IERC20Minimal {
    function transfer(address to_, uint256 value_) external returns (bool);
    function transferFrom(address from_, address to_, uint256 value_) external returns (bool);
    function balanceOf(address account_) external view returns (uint256);
}

/// @notice Minimal ERC20 mock for the WickGuard demo: one instance is the
/// position asset (MOCK), another is the mock stable (mUSD). Fixed supply
/// minted to the deployer; the deployer funds the vault and test positions.
contract MockToken is IERC20Minimal {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory name_, string memory symbol_, uint256 initialSupply_) {
        name = name_;
        symbol = symbol_;
        totalSupply = initialSupply_;
        balanceOf[msg.sender] = initialSupply_;
        emit Transfer(address(0), msg.sender, initialSupply_);
    }

    function transfer(address to_, uint256 value_) external returns (bool) {
        _transfer(msg.sender, to_, value_);
        return true;
    }

    function approve(address spender_, uint256 value_) external returns (bool) {
        allowance[msg.sender][spender_] = value_;
        emit Approval(msg.sender, spender_, value_);
        return true;
    }

    function transferFrom(address from_, address to_, uint256 value_) external returns (bool) {
        uint256 allowed = allowance[from_][msg.sender];
        require(allowed >= value_, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from_][msg.sender] = allowed - value_;
        }
        _transfer(from_, to_, value_);
        return true;
    }

    function _transfer(address from_, address to_, uint256 value_) internal {
        require(to_ != address(0), "zero to");
        require(balanceOf[from_] >= value_, "balance");
        balanceOf[from_] -= value_;
        balanceOf[to_] += value_;
        emit Transfer(from_, to_, value_);
    }
}
