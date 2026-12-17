// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

import {AjolopesoFixedSupply, AjopDeveloperVesting} from "../src/tokens/AjolopesoFixedSupply.sol";

interface VmMarketProposal {
    function warp(uint256 timestamp) external;
    function prank(address sender) external;
}

contract AjopProposalFactory {
    uint256 private constant SUPPLY = 1_000_000_000 ether;
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);

    function deployWrongTotal() external {
        AjolopesoFixedSupply.Allocation[] memory allocations =
            new AjolopesoFixedSupply.Allocation[](1);
        allocations[0] = AjolopesoFixedSupply.Allocation({recipient: TREASURY, amount: 1 ether});
        new AjolopesoFixedSupply(SUPPLY, DEVELOPER, 2_000, 1798783200, allocations);
    }

    function deployDeveloperAsPublicRecipient() external {
        AjolopesoFixedSupply.Allocation[] memory allocations =
            new AjolopesoFixedSupply.Allocation[](1);
        allocations[0] = AjolopesoFixedSupply.Allocation({
            recipient: DEVELOPER,
            amount: SUPPLY * 8_000 / 10_000
        });
        new AjolopesoFixedSupply(SUPPLY, DEVELOPER, 2_000, 1798783200, allocations);
    }

    function deployDuplicateRecipients() external {
        AjolopesoFixedSupply.Allocation[] memory allocations =
            new AjolopesoFixedSupply.Allocation[](2);
        allocations[0] = AjolopesoFixedSupply.Allocation({
            recipient: TREASURY,
            amount: SUPPLY * 4_000 / 10_000
        });
        allocations[1] = AjolopesoFixedSupply.Allocation({
            recipient: TREASURY,
            amount: SUPPLY * 4_000 / 10_000
        });
        new AjolopesoFixedSupply(SUPPLY, DEVELOPER, 2_000, 1798783200, allocations);
    }
}

contract AjolopesoFixedSupplyTest {
    address private constant DEVELOPER = address(0xA11CE);
    address private constant TREASURY = address(0xB0B);
    uint256 private constant SUPPLY = 1_000_000_000 ether;
    VmMarketProposal private constant vm = VmMarketProposal(address(uint160(uint256(keccak256("hevm cheat code")))));

    function _deploy(uint16 developerBps) private returns (AjolopesoFixedSupply token) {
        return _deployAt(developerBps, 1798783200 - 90 days);
    }

    function _deployAt(uint16 developerBps, uint256 launchTime) private returns (AjolopesoFixedSupply token) {
        vm.warp(launchTime);
        AjolopesoFixedSupply.Allocation[] memory allocations =
            new AjolopesoFixedSupply.Allocation[](1);
        allocations[0] = AjolopesoFixedSupply.Allocation({
            recipient: TREASURY,
            amount: SUPPLY - SUPPLY * developerBps / 10_000
        });
        token = new AjolopesoFixedSupply(SUPPLY, DEVELOPER, developerBps, 1798783200, allocations);
    }

    function testApprovedDateAndThreeYearVesting() public {
        AjolopesoFixedSupply token = _deploy(500);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        require(vesting.UNLOCK_AT() == 1798783200, "wrong unlock date");
        vm.warp(uint256(vesting.UNLOCK_AT()) - 1);
        require(vesting.releasable() == 0, "early release");
        vm.warp(vesting.UNLOCK_AT());
        require(vesting.releasable() == vesting.allocation() * 90 / 1095, "cliff amount");
    }

    function testLaunchAfterUnlockHasNoAdditionalCliff() public {
        AjolopesoFixedSupply token = _deployAt(500, 1798783200 + 1 days);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        require(vesting.vestedAmount(uint256(vesting.start()) - 1) == 0, "vested before launch");
        vm.warp(uint256(vesting.start()) + 30 days);
        require(vesting.releasable() == vesting.allocation() * 30 / 1095, "unexpected extra cliff");
    }

    function testFixedSupplyAndDeveloperAllocationIsVested() public {
        AjolopesoFixedSupply token = _deploy(2_000);
        uint256 developerAmount = SUPPLY * 2_000 / 10_000;

        require(token.totalSupply() == SUPPLY, "wrong total supply");
        require(token.fixedSupply() == SUPPLY, "fixed supply mismatch");
        require(token.balanceOf(TREASURY) == SUPPLY - developerAmount, "wrong treasury allocation");
        require(token.balanceOf(token.developerVesting()) == developerAmount, "wrong vested allocation");
        require(token.balanceOf(DEVELOPER) == 0, "developer tokens bypass vesting");
        require(token.developer() == DEVELOPER, "wrong developer");
        require(token.developerShareBps() == 2_000, "wrong developer share");
    }

    function testDeveloperCannotReleaseBeforeApprovedDate() public {
        AjolopesoFixedSupply token = _deploy(2_000);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        uint256 developerAmount = SUPPLY * 2_000 / 10_000;

        vm.warp(uint256(vesting.UNLOCK_AT()) - 1);
        require(vesting.releasable() == 0, "tokens vested before cliff");
        vm.prank(DEVELOPER);
        (bool earlyRelease,) = address(vesting).call(abi.encodeCall(vesting.release, ()));
        require(!earlyRelease, "developer released before cliff");

        vm.warp(vesting.UNLOCK_AT());
        uint256 vested = developerAmount * 90 / 1095;
        require(vesting.releasable() == vested, "wrong cliff vesting amount");
        vm.prank(DEVELOPER);
        vesting.release();
        require(token.balanceOf(DEVELOPER) == vested, "cliff release failed");
        require(vesting.released() == vested, "released amount not recorded");
    }

    function testVestingCompletesAtThreeYearsAndCannotReleaseTwice() public {
        AjolopesoFixedSupply token = _deploy(2_000);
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
        AjolopesoFixedSupply token = _deploy(2_000);
        AjopDeveloperVesting vesting = AjopDeveloperVesting(token.developerVesting());
        vm.warp(vesting.UNLOCK_AT());
        (bool succeeded,) = address(vesting).call(abi.encodeCall(vesting.release, ()));
        require(!succeeded, "non-developer released allocation");
    }
}
