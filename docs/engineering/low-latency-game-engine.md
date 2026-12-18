# Low-Latency Browser Game Engine

## What it does

Codifies C++-grade browser game optimization techniques: 4-byte-aligned zero-copy binary buffer views and contiguous `ArenaSlab` packing, off-main-thread `Blob` Workers with `O(1)` `Transferable` (`ArrayBuffer` + `ImageBitmap`) ownership moves, partial WebGL2 `bufferSubData` upload ranges, Data-Oriented SoA ring buffers, compact Little-Endian binary netcode, and `unadjustedMovement` input-to-photon locks.

## When to reach for it

Use whenever building, profiling, or hardening a WebGL2/WebGPU 3D web game, realtime canvas simulator, or multiplayer realtime client experiencing load stutters, GC pauses, VRAM pressure, or input lag.

## Install

```bash
npx skills@latest add tombelieber/tomstack --skill low-latency-game-engine
```

## It's working if

Binary decoders eliminate redundant whole-buffer `.slice()` copies, asset parsing runs off the main thread with `[slab, bitmap]` transfers and CSP fallback, dynamic GPU buffers upload only active `[0, count)` slices, hot simulation/HUD paths avoid per-frame allocations and layout reflows, and measurable benchmark + live browser WebGL verification report zero regressions.
