// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoMarketTokenProposal, AjopDeveloperVesting} from "../src/proposals/AjolopesoMarketTokenProposal.sol";

interface VmMarketProposal {
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
}

contract AjopProposalFactory {
    uint256 private constant SUPPLY = 1_000_000_000 ether;
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);

    function deployWrongTotal() external {
        AjolopesoMarketTokenProposal.Allocation[] memory allocations =
            new AjolopesoMarketTokenProposal.Allocation[](1);
        allocations[0] = AjolopesoMarketTokenProposal.Allocation({recipient: TREASURY, amount: 1 ether});
        new AjolopesoMarketTokenProposal(SUPPLY, DEVELOPER, 2_000, allocations);
    }

    function deployDeveloperAsPublicRecipient() external {
        AjolopesoMarketTokenProposal.Allocation[] memory allocations =
            new AjolopesoMarketTokenProposal.Allocation[](1);
        allocations[0] = AjolopesoMarketTokenProposal.Allocation({
            recipient: DEVELOPER,
            amount: SUPPLY * 8_000 / 10_000
        });
        new AjolopesoMarketTokenProposal(SUPPLY, DEVELOPER, 2_000, allocations);
    }

    function deployDuplicateRecipients() external {
        AjolopesoMarketTokenProposal.Allocation[] memory allocations =
            new AjolopesoMarketTokenProposal.Allocation[](2);
        allocations[0] = AjolopesoMarketTokenProposal.Allocation({
            recipient: TREASURY,
            amount: SUPPLY * 4_000 / 10_000
        });
        allocations[1] = AjolopesoMarketTokenProposal.Allocation({
            recipient: TREASURY,
            amount: SUPPLY * 4_000 / 10_000
        });
        new AjolopesoMarketTokenProposal(SUPPLY, DEVELOPER, 2_000, allocations);
    }
}

contract AjolopesoMarketTokenProposalTest {
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);
    uint256 private constant SUPPLY = 1_000_000_000 ether;
    VmMarketProposal private constant vm = VmMarketProposal(address(uint160(uint256(keccak256("hevm cheat code")))));

    function _deploy(uint16 developerBps) private returns (AjolopesoMarketTokenProposal token) {
        AjolopesoMarketTokenProposal.Allocation[] memory allocations =
            new AjolopesoMarketTokenProposal.Allocation[](1);
        allocations[0] = AjolopesoMarketTokenProposal.Allocation({
            recipient: TREASURY,
            amount: SUPPLY - SUPPLY * developerBps / 10_000
        });
        token = new AjolopesoMarketTokenProposal(SUPPLY, DEVELOPER, developerBps, allocations);
    }

    function testFixedSupplyAndDeveloperAllocationIsVested() public {
        AjolopesoMarketTokenProposal token = _deploy(2_000);
        uint256 developerAmount = SUPPLY * 2_000 / 10_000;

        require(token.totalSupply() == SUPPLY, "wrong total supply");
        require(token.fixedSupply() == SUPPLY, "fixed supply mismatch");
        require(token.balanceOf(TREASURY) == SUPPLY - developerAmount, "wrong treasury allocation");
        require(token.balanceOf(token.developerVesting()) == developerAmount, "wrong vested allocation");
        require(token.balanceOf(DEVELOPER) == 0, "developer tokens bypass vesting");
        require(token.developer() == DEVELOPER, "wrong developer");
        require(token.developerShareBps() == 2_000, "wrong developer share");
    }

    function testDeveloperCannotReleaseBeforeCliffAndCanReleaseOneThirdAtCliff() public {
        AjolopesoMarketTokenProposal token = _deploy(2_000);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        uint256 developerAmount = SUPPLY * 2_000 / 10_000;

        vm.warp(uint256(vesting.start()) + vesting.CLIFF() - 1);
        require(vesting.releasable() == 0, "tokens vested before cliff");
        vm.prank(DEVELOPER);
        (bool earlyRelease,) = address(vesting).call(abi.encodeCall(vesting.release, ()));
        require(!earlyRelease, "developer released before cliff");

        vm.warp(uint256(vesting.start()) + vesting.CLIFF());
        require(vesting.releasable() == developerAmount / 3, "wrong cliff vesting amount");
        vm.prank(DEVELOPER);
        vesting.release();
        require(token.balanceOf(DEVELOPER) == developerAmount / 3, "cliff release failed");
        require(vesting.released() == developerAmount / 3, "released amount not recorded");
    }

    function testVestingCompletesAtThreeYearsAndCannotReleaseTwice() public {
        AjolopesoMarketTokenProposal token = _deploy(2_000);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        uint256 developerAmount = SUPPLY * 2_000 / 10_000;

        vm.warp(uint256(vesting.start()) + vesting.DURATION());
        require(vesting.releasable() == developerAmount, "full amount not vested at end");
        vm.prank(DEVELOPER);
        vesting.release();
        require(token.balanceOf(DEVELOPER) == developerAmount, "final release failed");
        vm.prank(DEVELOPER);
        (bool duplicateRelease,) = address(vesting).call(abi.encodeCall(vesting.release, ()));
        require(!duplicateRelease, "duplicate release unexpectedly succeeded");
    }

    function testRejectsAllocationTotalMismatch() public {
        AjopProposalFactory factory = new AjopProposalFactory();
        (bool succeeded,) = address(factory).call(abi.encodeCall(factory.deployWrongTotal, ()));
        require(!succeeded, "allocation total mismatch accepted");
    }

    function testRejectsDeveloperAllocationRecipientInPublicAllocations() public {
        AjopProposalFactory factory = new AjopProposalFactory();
        (bool succeeded,) = address(factory).call(abi.encodeCall(factory.deployDeveloperAsPublicRecipient, ()));
        require(!succeeded, "developer allocation bypassed vesting");
    }

    function testRejectsDuplicateAllocationRecipients() public {
        AjopProposalFactory factory = new AjopProposalFactory();
        (bool succeeded,) = address(factory).call(abi.encodeCall(factory.deployDuplicateRecipients, ()));
        require(!succeeded, "duplicate recipients conceal token concentration");
    }

    function testRejectsNonDeveloperRelease() public {
        AjolopesoMarketTokenProposal token = _deploy(2_000);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        vm.warp(uint256(vesting.start()) + vesting.CLIFF());
        (bool succeeded,) = address(vesting).call(abi.encodeCall(vesting.release, ()));
        require(!succeeded, "non-developer released allocation");
    }
}
