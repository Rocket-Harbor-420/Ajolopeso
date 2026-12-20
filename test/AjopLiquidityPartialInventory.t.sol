// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AjopLiquidityManager} from "../src/launch/AjopLiquidityManager.sol";

interface VmLiquidityInventory {
    function chainId(uint256) external;
    function etch(address, bytes calldata) external;
}

contract InventoryToken is ERC20 {
    constructor() ERC20("Test", "TEST") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract InventoryRouter {
    function addLiquidity(address a, address b, uint256 desiredA, uint256 desiredB,
        uint256 minA, uint256 minB, address, uint256) external returns (uint256, uint256, uint256)
    {
        require(desiredA >= minA && desiredB >= minB);
        require(IERC20(a).transferFrom(msg.sender, address(this), desiredA));
        require(IERC20(b).transferFrom(msg.sender, address(this), desiredB));
        return (desiredA, desiredB, 1);
    }
}

contract AjopLiquidityPartialInventoryTest {
    VmLiquidityInventory private constant vm = VmLiquidityInventory(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;
    address private constant ROUTER = 0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24;

    function testProcessesCoveredInventoryAndKeepsRemainderQueued() public {
        vm.chainId(8453);
        InventoryToken implementation = new InventoryToken();
        InventoryRouter router = new InventoryRouter();
        vm.etch(USDC, address(implementation).code);
        vm.etch(ROUTER, address(router).code);
        InventoryToken ajop = new InventoryToken();
        AjopLiquidityManager manager = new AjopLiquidityManager(address(this), address(0xBEEF));
        manager.bind(address(ajop), address(this));
        InventoryToken(USDC).mint(address(manager), 3_000_000);
        manager.provide(3_000_000);
        require(manager.pendingUsdc() == 3_000_000, "no inventory remains queued");
        ajop.mint(address(manager), 100 ether);
        manager.retry();
        require(manager.pendingUsdc() == 2_000_000, "only covered amount processed");
        require(InventoryToken(USDC).balanceOf(address(manager)) == 2_000_000, "USDC remains queued");
        require(ajop.balanceOf(ROUTER) == 100 ether, "exact AJOP used");
        require(ajop.allowance(address(manager), ROUTER) == 0, "approval cleared");
        ajop.mint(address(manager), 200 ether);
        manager.retry();
        require(manager.pendingUsdc() == 0, "queue drained");
        require(InventoryToken(USDC).balanceOf(address(manager)) == 0, "USDC used");
        (bool direct,) = address(manager).call(abi.encodeCall(manager.executePending, ()));
        require(!direct, "internal execution restricted");
    }
}
