---
name: low-latency-game-engine
description: Apply C++-grade zero-copy binary buffer views, contiguous ArenaSlab packing, off-main-thread Transferable Worker streaming, partial GPU bufferSubData uploads, SoA ring buffers, fixed-point binary wire protocols, and raw unadjusted-movement input-to-photon optimizations to browser, WebGL2/WebGPU, and multiplayer realtime games.
---

# Low-Latency Browser Game Engine Playbook

Bring native C++ engine discipline—zero-copy `mmap`-style buffer views, contiguous memory slabs, thread-isolated asset streaming with `O(1)` ownership transfer, minimal DMA GPU uploads, Data-Oriented SoA loops, and unbuffered raw input—to browser WebGL2/WebGPU and realtime multiplayer games.

## 1. Zero-Copy `mmap`-Style Binary Layout & Contiguous `ArenaSlab`

Never `.slice()` subranges out of decompressed binary asset buffers unless unaligned legacy payloads require fallback.

1. **4-Byte Aligned Container Headers:** Pad header bytes with trailing ASCII whitespace (`align4(4 + header.byteLength) - 4`) so downstream `Int16Array` / `Uint32Array` / `Float32Array` payloads start at 4-byte boundaries with zero version bump (`JSON.parse` ignores trailing spaces).
2. **`viewTypedArray` Direct Mapping:** Check `byteOffset % Type.BYTES_PER_ELEMENT === 0` and return `new Type(buffer, byteOffset, length)`. Fall back to copying only when reading legacy unaligned assets.
3. **Single `ArenaSlab` for Persistent GPU Buffers:** Pack long-lived geometry/skin attributes into one contiguous `new ArrayBuffer(totalBytes)` aligned per element type so huge temporary decompression + header buffers release to GC immediately upon load without pinning dead bytes.
4. **Scalar Power-of-Two Dequantization:** Replace polymorphic `Float32Array.from(int16View, v => v / scale)` with a tight indexed loop multiplying by the reciprocal `dst[i] = src[i] * invScale` (`1 / 1024` is bit-exact in IEEE-754).

## 2. Off-Main-Thread Streaming Workers & `O(1)` `Transferable` Ownership Move

Keep decompression, WASM meshopt decoding, and `ImageBitmap` decoding completely off the render loop.

1. **Tiny Engine-Free Worker Entry:** Bundle only the container parser, gunzip reader, and WASM decoder into an isolated IIFE worker string (~15 KB vs full 3D renderer) loaded lazily from a `Blob` URL (`0` extra precached URLs).
2. **`O(1)` Zero-Copy `Transferable` Handoff:** Decode mesh streams into one contiguous `ArrayBuffer` `slab` and decode `WebP`/`AVIF` via `createImageBitmap` concurrently (`Promise.allSettled`), then transfer `[slab, bitmap]` via `postMessage(payload, [slab, bitmap])` so ownership moves across threads with `0` bytes copied.
3. **Worker Reliability & Security Guards:**
   - Resolve relative URLs on the main thread (`new URL(url, location.href).href`) before `postMessage` (`blob:` workers cannot resolve relative paths against page base).
   - Wire `AbortSignal` to post `{ type: 'abort', reqId }` and close any late-arriving `bitmap` (`bitmap.close?.()`) to prevent GPU surface leaks.
   - Skip Worker instantiation cleanly under `worker-src 'none'` (`script[nonce]` probe) or non-HTTP(S) test environments, falling back seamlessly in-thread.

## 3. GPU Memory & Partial VBO `bufferSubData` Discipline

1. **Sub-Range Dynamic Uploads (`uploadRange`):** Before setting `attr.needsUpdate = true` on `DynamicDrawUsage` particle, ribbon, wake, and `InstancedMesh` buffers (`instanceMatrix`, `instanceColor`), call `attr.clearUpdateRanges(); attr.addUpdateRange(0, activeElements)` so WebGL2 DMA-transfers only live geometry via `gl.bufferSubData`.
2. **Release Duplicate CPU Backing Stores:** Call `image?.close?.()` or detach `canvas.width = 0` inside `texture.onUpdate` immediately after initial WebGL upload (while preserving small preview thumbnails if an offline chart/minimap needs CPU access).
3. **Physical-Distance Detail Hysteresis & Anti-Oscillation Caps:** Evict high-resolution 4K atlases by physical distance (not camera-frustum score) to stop 360-degree camera turn thrashing, and cap mobile/low-RAM `auto` quality to prevent mid-match MSAA/4K OOM freeze-reload loops.

## 4. Data-Oriented SoA Hot Loops & Binary Wire Protocols

1. **Power-of-Two SoA Circular Ring Buffers:** Replace frame/prediction object history arrays (`{ time, x, y, z }` + `.shift()`) with fixed-size power-of-two `Float64Array` columns (`index = (head + i) & (CAP - 1)`), pre-allocated scratch vectors (`est`, `segFrom`, `segTo`), and bitmask/TypedArray lookup slots.
2. **Zero Per-Frame DOM Layout Reflows:** Cache viewport dimensions inside `resize()` observers instead of reading `canvas.clientWidth` / `clientHeight` inside the 60-120 Hz HUD `draw()` loop; memoize static HUD string widths in a bounded cache.
3. **Compact Binary Protocols with Safe Rollout:** Pack player inputs into fixed 16-byte Little-Endian datagrams (`u8 magic`, `u8 weapon`, `u16 bits`, `u32 seq`, `4× i16` quantized axes/angles) and pack snapshots with 2-bit per-field tags (`0` = 0 bytes, `u16`, milli-fixed `i16`, fallback `f32`) while retaining dual JSON compatibility and direct string serialization when harnesses require it.

## 5. Input-to-Photon Latency & Game-Mode Browser Locks

1. **Raw Hardware Mouse Input:** Request pointer lock with `{ unadjustedMovement: true }` to bypass OS pointer ballistics, falling back cleanly on `NotSupportedError` or legacy `TypeError`.
2. **Immediate Edge Dispatch & Touch Locks:** Flush discrete button rising/falling edges directly to the socket before the next animation frame, and enforce gameplay-scoped `touch-action: none`, `user-select: none`, `overscroll-behavior: none`, `-webkit-touch-callout: none`, `ctrlKey` wheel pinch guards, and Safari `gesture*` suppression.

## 6. Single-Slot GPU Pacer, Zero-Alloc Flight Recorder & Live DO Health Monitor

Eliminate first-combat and mid-match WebGL2/Metal hitches while giving operators continuous zero-touch visibility into client frame health:

1. **Single-Slot Per-Frame GPU Auxiliary Pacer:**
   - Set `renderer.debug.checkShaderErrors = false` after creating production `WebGL2` renderers so `onFirstUse()` never stalls the driver with synchronous `getProgramInfoLog` / `getShaderInfoLog` flushes.
   - Run an off-screen boot warmup (`warmBoot`) behind the opaque loading screen after `compileAsync`: pre-size reflection/mirror render targets (`initRenderTarget`), upload static visible textures (`initTexture`), temporarily disable `frustumCulled`, mark `shadowMap.needsUpdate = true`, and execute one zero-area scissor (`setScissor(0,0,0,0)`) render pass to force all static VBOs (`bufferData`), shadow-depth shader variants, and PMREM CubeUV generation before Hangar dismissal.
   - Arbitrate auxiliary GPU work with at most **1 expensive operation per frame**: interleave secondary `planarMirror` passes (`claimMirrorSlot()`) onto alternating frames, queue streamed `4K`/`1K` atlases in a paced FIFO (`initTexture` every 2–4 frames when idle on frame slot and previous frame `< 24 ms`), and defer mesh visibility / uniform swap to the **next** frame (`1`-frame decoupling between mipmap generation and VBO activation).
2. **Zero-Alloc Hitch Flight Recorder & Black-Box Crash Survival:**
   - Keep hot-loop profiling allocation-free using fixed TypedArray phase rings (`sim`, `world`, `mirror`, `render`, `hud`, `gap`) + pre-allocated hitch/worst object pools (`0` GC during smooth play).
   - Capture multi-second (`> 1000 ms`) visible gameplay freezes alongside `33/50/120/250 ms` spikes (explicitly resetting gaps on pause/tab-hide), auto-classify root causes via `renderer.info` deltas (`programs`, `textures`, `geometries`), recent streaming tags, and `PerformanceObserver('longtask')`.
   - Persist a compact numeric/enum black-box (`active && !cleanExit` flag + worst spikes + last event tag, `< 3 KB`, zero PII) to `localStorage` on session start, `>= 120 ms` freezes, and `webglcontextlost` so pre-reload OOM/WebContent crashes survive tab reloads.
3. **Zero-Touch Auto-Upload & Durable Object WebSocket Health Monitor (`/monitor`):**
   - Auto-report anonymous client telemetry via `POST /telemetry/report` (`credentials: 'omit'`, `keepalive: true`): prior-session crash recovery (`crash-recovery`), periodic active-play `heartbeat` (`15s`/`20s`, `>= 120` frames), immediate `>= 250 ms` `freeze-alert`, and idempotent `session-end` / `contextlost` flushes.
   - Aggregate reports in SQLite (`STRICT` tables: 5-minute buckets, cause breakdown, bounded event stream, salted-IP rate limit) inside an isolated Durable Object instance, and broadcast live updates instantly over WebSocket (`/telemetry/stream`) to a strict CSP-nonced `/monitor` dashboard (zero HTTP polling).
   - Enforce an **Admin-Only Read / Public Write-Only Ingest** boundary by default: keep `POST /telemetry/report` public write-only (zero cookies/PII, zero readback), omit `/monitor` links from end-user player UI, protect `/monitor`, `/telemetry/summary`, and `/telemetry/stream` with **path-scoped** Cloudflare Access (never Worker-wide Access, which breaks public routes and WebSockets), and double-verify `Cf-Access-Jwt-Assertion` / `CF_Authorization` RS256 JWKS inside the Worker (`aud`, `iss`, `exp`, `nbf`, cached `/cdn-cgi/access/certs` with key-rotation cooldown, failing closed on non-local hosts; `AUD`/`ISSUER` stored strictly as runtime secrets, never committed to public Git).

## Verification Checklist

- Confirm `viewTypedArray` preserves `.buffer === sourceBuffer` on 4-byte-aligned fixtures and falls back cleanly on unaligned legacy payloads.
- Confirm Worker `postMessage` transfer list includes both `[slab, bitmap]`, aborts close orphaned bitmaps, and fallback runs in Node/strict CSP.
- Assert byte-for-byte parity for zero-alloc text encoders and `< 0.00051` numeric fidelity + >45% byte savings for binary codecs.
- Verify GPU pacer mutual exclusion (no mirror + `initTexture` collision on the same frame), zero-alloc profiler classification (`> 1000 ms` freeze survival), strict CSP compliance (`0` inline `style` attributes), real WebSocket push updates on `/monitor`, and two-principal Access enforcement (public `POST /telemetry/report` returns `202`, unauthenticated read/stream blocked, authorized RS256 JWKS returns `200`/`101`, zero `/monitor` link in player UI).
- Measure concrete before/after timings, wire sizes, and real browser WebGL + multiplayer E2E latency (`0` uncaught page/console errors).
