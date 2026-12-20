// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract MockV2Pair {
    address public immutable token0;
    address public immutable router;
    uint112 private r0;
    uint112 private r1;
    constructor(address a, address r) { token0 = a; router = r; }
    function getReserves() external view returns (uint112, uint112, uint32) { return (r0, r1, 0); }
    function update(uint256 a, uint256 b) external {
        require(msg.sender == router && a <= type(uint112).max && b <= type(uint112).max);
        r0 += uint112(a); r1 += uint112(b);
    }
}

contract MockV2Router {
    using SafeERC20 for IERC20;
    mapping(bytes32 => address) private pairs;
    mapping(address => uint256) public lpBalance;
    function factory() external view returns (address) { return address(this); }
    function key(address a, address b) private pure returns (bytes32) {
        return a < b ? keccak256(abi.encode(a,b)) : keccak256(abi.encode(b,a));
    }
    function getPair(address a, address b) external view returns (address) { return pairs[key(a,b)]; }
    function addLiquidity(address a, address b, uint256 da, uint256 db, uint256 ma, uint256 mb, address to, uint256 deadline)
        external returns (uint256, uint256, uint256)
    {
        require(block.timestamp <= deadline && da >= ma && db >= mb && da > 0 && db > 0);
        bytes32 k = key(a,b);
        address pair = pairs[k];
        if (pair == address(0)) { pair = address(new MockV2Pair(a, address(this))); pairs[k] = pair; }
        IERC20(a).safeTransferFrom(msg.sender, pair, da);
        IERC20(b).safeTransferFrom(msg.sender, pair, db);
        MockV2Pair(pair).update(da, db);
        lpBalance[to] += 1;
        return (da, db, 1);
    }
}