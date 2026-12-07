// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Minimal TapeOut TAP-02 processor interface on X Layer (chain ID 196).
interface ITapeoutProcessor {
    function step(uint256 id, bytes calldata state, bytes calldata inputs)
        external
        view
        returns (bytes memory newState, bytes memory outputs);

    function circuitInfo(uint256 id)
        external
        view
        returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);

    function netlist(uint256 id) external view returns (bytes memory);
}

interface IBeacon {
    function implementation() external view returns (address);
}

/// @title TrackBadgeRegistry
/// @notice Registers creator wallets on X Layer before trading begins and evaluates
///         bucketed xStock performance snapshots through a pinned TapeOut TAP-02
///         NAND/LATCH circuit. Once a breach trips the sticky latch, revocation is permanent.
contract TrackBadgeRegistry {
    uint32 public constant EXPECTED_IN = 13;
    uint32 public constant EXPECTED_OUT = 3;
    uint32 public constant EXPECTED_STATE = 1;

    ITapeoutProcessor public immutable processor;
    IBeacon public immutable beacon;
    address public immutable pinnedImplementation;
    uint256 public immutable circuitId;
    bytes32 public immutable netlistHash;

    struct Record {
        address registrant;
        uint64 startBlock;
        uint64 lastUpdated;
        uint32 beatCount;
        bytes1 circuitState; // 1-bit sticky revoked latch (0x00 or 0x01)
        uint8 tier;          // 0=None, 1=Bronze, 2=Silver, 3=Gold
        bool revoked;
        bytes32 lastSnapshotHash;
    }

    mapping(address wallet => Record) public records;
    address[] public registeredWallets;

    event WalletRegistered(address indexed wallet, address indexed registrant, uint64 startBlock);
    event SnapshotSubmitted(
        address indexed wallet,
        uint32 indexed beat,
        uint8 tier,
        bool revoked,
        bytes1 newState,
        bytes32 snapshotHash
    );
    event BadgeRevoked(address indexed wallet, uint32 indexed beat, bytes32 snapshotHash);

    error ZeroAddress();
    error AlreadyRegistered(address wallet);
    error NotRegistered(address wallet);
    error NotRegistrant(address wallet, address caller);
    error InvalidStartBlock(uint64 startBlock);
    error BucketOutOfRange();
    error ProcessorUpgraded(address current, address pinned);
    error CircuitMismatch(uint256 id);

    constructor(
        ITapeoutProcessor processor_,
        IBeacon beacon_,
        uint256 circuitId_,
        bytes32 expectedNetlistHash_
    ) {
        if (address(processor_) == address(0) || address(beacon_) == address(0)) {
            revert ZeroAddress();
        }
        processor = processor_;
        beacon = beacon_;
        pinnedImplementation = beacon_.implementation();
        circuitId = circuitId_;
        netlistHash = expectedNetlistHash_;

        (uint32 nIn, uint32 nOut, uint32 nState,) = processor_.circuitInfo(circuitId_);
        if (
            nIn != EXPECTED_IN ||
            nOut != EXPECTED_OUT ||
            nState != EXPECTED_STATE ||
            keccak256(processor_.netlist(circuitId_)) != expectedNetlistHash_
        ) {
            revert CircuitMismatch(circuitId_);
        }
    }

    /// @notice Declare a wallet and startBlock before trading xStocks.
    ///         Can only be called once per wallet; startBlock cannot be in the future.
    function register(address wallet, uint64 startBlock) external {
        if (wallet == address(0)) revert ZeroAddress();
        if (records[wallet].registrant != address(0)) revert AlreadyRegistered(wallet);
        if (startBlock == 0 || startBlock > block.number) revert InvalidStartBlock(startBlock);

        records[wallet] = Record({
            registrant: msg.sender,
            startBlock: startBlock,
            lastUpdated: uint64(block.timestamp),
            beatCount: 0,
            circuitState: bytes1(0x00),
            tier: 0,
            revoked: false,
            lastSnapshotHash: bytes32(0)
        });
        registeredWallets.push(wallet);

        emit WalletRegistered(wallet, msg.sender, startBlock);
    }

    /// @notice Publish bucketed xStock metrics and step the TapeOut TAP-02 circuit.
    function submitSnapshot(
        address wallet,
        uint8 drawdownBucket,
        uint8 tradesBucket,
        uint8 activeDaysBucket,
        bool breach,
        bytes32 snapshotHash
    ) external returns (uint8 tier, bool revoked) {
        Record storage rec = records[wallet];
        if (rec.registrant == address(0)) revert NotRegistered(wallet);
        if (rec.registrant != msg.sender) revert NotRegistrant(wallet, msg.sender);

        (bytes1 newState, uint8 nextTier, bool nextRevoked) =
            verifyBeat(rec.circuitState, drawdownBucket, tradesBucket, activeDaysBucket, breach);

        bool newlyRevoked = !rec.revoked && nextRevoked;
        rec.circuitState = newState;
        rec.tier = nextTier;
        rec.revoked = nextRevoked;
        rec.beatCount += 1;
        rec.lastUpdated = uint64(block.timestamp);
        rec.lastSnapshotHash = snapshotHash;

        emit SnapshotSubmitted(wallet, rec.beatCount, nextTier, nextRevoked, newState, snapshotHash);
        if (newlyRevoked) {
            emit BadgeRevoked(wallet, rec.beatCount, snapshotHash);
        }
        return (nextTier, nextRevoked);
    }

    /// @notice Read-only verification: calls processor.step() directly on X Layer.
    ///         Fails closed if the TapeOut beacon implementation has changed.
    function verifyBeat(
        bytes1 state,
        uint8 drawdownBucket,
        uint8 tradesBucket,
        uint8 activeDaysBucket,
        bool breach
    ) public view returns (bytes1 newState, uint8 tier, bool revoked) {
        address currentImpl = beacon.implementation();
        if (currentImpl != pinnedImplementation) {
            revert ProcessorUpgraded(currentImpl, pinnedImplementation);
        }
        if (drawdownBucket > 15 || tradesBucket > 15 || activeDaysBucket > 15) {
            revert BucketOutOfRange();
        }

        bytes memory packedInputs = packInputs(drawdownBucket, tradesBucket, activeDaysBucket, breach);
        bytes memory stateBytes = abi.encodePacked(state);

        (bytes memory nextStateBytes, bytes memory outputs) =
            processor.step(circuitId, stateBytes, packedInputs);

        newState = nextStateBytes.length > 0 ? nextStateBytes[0] : bytes1(0x00);
        uint8 outByte = outputs.length > 0 ? uint8(outputs[0]) : 0;
        tier = outByte & 0x03;
        revoked = ((outByte >> 2) & 0x01) == 1;
    }

    /// @notice Pack 4-bit drawdown, 4-bit trades, 4-bit activeDays, and 1-bit breach LSB-first (TAP-02 §5).
    function packInputs(
        uint8 drawdownBucket,
        uint8 tradesBucket,
        uint8 activeDaysBucket,
        bool breach
    ) public pure returns (bytes memory) {
        uint16 v = uint16(drawdownBucket & 0x0f)
            | (uint16(tradesBucket & 0x0f) << 4)
            | (uint16(activeDaysBucket & 0x0f) << 8)
            | (breach ? uint16(1 << 12) : 0);
        return abi.encodePacked(uint8(v & 0xff), uint8(v >> 8));
    }

    function totalRegistered() external view returns (uint256) {
        return registeredWallets.length;
    }
}
