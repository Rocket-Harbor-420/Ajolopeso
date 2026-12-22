// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract TaskMockToken is ERC20 {
    constructor(string memory name_) ERC20(name_, name_) {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract TaskMockSale {
    TaskMockToken public immutable token;
    IERC20 public immutable USDC;
    bool public fail;
    constructor(TaskMockToken token_, IERC20 usdc_) { token = token_; USDC = usdc_; }
    function setFail(bool value) external { fail = value; }
    function buy(uint256 amount, uint256 minimum, uint256 deadline) external returns (uint256 out) {
        require(!fail && block.timestamp <= deadline);
        out = amount * 100;
        require(out >= minimum && USDC.transferFrom(msg.sender, address(this), amount));
        token.mint(msg.sender, out);
    }
}
