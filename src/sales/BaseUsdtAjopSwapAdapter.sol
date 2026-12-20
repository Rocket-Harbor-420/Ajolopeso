// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {BaseUsdcAjopSale} from "./BaseUsdcAjopSale.sol";

interface IExactOutputRouter {
    function swapTokensForExactTokens(uint256 amountOut, uint256 amountInMax,
        address[] calldata path, address to, uint256 deadline) external returns (uint256[] memory amounts);
}

/// @notice Optional Base adapter for an explicitly reviewed USDT representation.
/// @dev Deploy only after verifying the asset, router and route. No token address is inferred from a symbol.
/// Swaps to native USDC and purchases in one transaction. A failed leg reverts the entire operation.
contract BaseUsdtAjopSwapAdapter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    IERC20 public immutable usdt;
    IERC20 public immutable ajop;
    BaseUsdcAjopSale public immutable sale;
    IExactOutputRouter public immutable router;

    error InvalidConfiguration();
    error InvalidPurchase();
    error InexactTransfer();
    event PurchasedWithUsdt(address indexed buyer, uint256 ajopAmount, uint256 usdtSpent, uint256 usdcPaid);

    constructor(address usdt_, address sale_, address router_) {
        if (block.chainid != 8453 || usdt_ == address(USDC) || usdt_.code.length == 0 ||
            sale_.code.length == 0 || router_.code.length == 0 || usdt_ == router_ || sale_ == router_ ||
            IERC20Metadata(usdt_).decimals() != 6 || IERC20Metadata(address(USDC)).decimals() != 6) {
            revert InvalidConfiguration();
        }
        BaseUsdcAjopSale saleContract = BaseUsdcAjopSale(sale_);
        address token = address(saleContract.ajop());
        if (token.code.length == 0 || token == usdt_ || token == address(USDC) || token == router_) {
            revert InvalidConfiguration();
        }
        usdt = IERC20(usdt_);
        ajop = IERC20(token);
        sale = saleContract;
        router = IExactOutputRouter(router_);
    }

    /// @notice Buy an exact AJOP quantity with a user-supplied maximum USDT spend.
    /// @dev The buyer approves only maxUsdtIn. Unspent USDT is returned immediately.
    function buyWithUsdt(uint256 ajopAmount, uint256 maxUsdtIn, uint256 deadline)
        external nonReentrant returns (uint256 spent)
    {
        if (ajopAmount == 0 || maxUsdtIn == 0 || deadline < block.timestamp || msg.sender == sale.treasury()) {
            revert InvalidPurchase();
        }
        uint256 usdcCost = sale.quoteTokens(ajopAmount);
        uint256 usdtBefore = usdt.balanceOf(address(this));
        uint256 usdcBefore = USDC.balanceOf(address(this));
        uint256 ajopBefore = ajop.balanceOf(address(this));
        usdt.safeTransferFrom(msg.sender, address(this), maxUsdtIn);
        if (usdt.balanceOf(address(this)) != usdtBefore + maxUsdtIn) revert InexactTransfer();
        usdt.forceApprove(address(router), maxUsdtIn);
        address[] memory path = new address[](2);
        path[0] = address(usdt);
        path[1] = address(USDC);
        uint256[] memory amounts = router.swapTokensForExactTokens(usdcCost, maxUsdtIn, path, address(this), deadline);
        usdt.forceApprove(address(router), 0);
        if (amounts.length != 2 || amounts[1] != usdcCost || amounts[0] > maxUsdtIn ||
            usdt.balanceOf(address(this)) != usdtBefore + maxUsdtIn - amounts[0] ||
            USDC.balanceOf(address(this)) != usdcBefore + usdcCost) revert InexactTransfer();
        spent = amounts[0];
        USDC.forceApprove(address(sale), usdcCost);
        uint256 paid = sale.buyTokens(ajopAmount, usdcCost);
        USDC.forceApprove(address(sale), 0);
        if (paid != usdcCost || USDC.balanceOf(address(this)) != usdcBefore ||
            ajop.balanceOf(address(this)) != ajopBefore + ajopAmount) revert InexactTransfer();
        ajop.safeTransfer(msg.sender, ajopAmount);
        if (maxUsdtIn > spent) usdt.safeTransfer(msg.sender, maxUsdtIn - spent);
        emit PurchasedWithUsdt(msg.sender, ajopAmount, spent, usdcCost);
    }
}
