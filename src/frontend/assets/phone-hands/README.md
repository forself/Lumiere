# Local phone hand inference assets

The model is the fixed official **Hand Landmarker float16 / version 1**:

- Model: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
- 7,819,105 bytes; SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`
- Official model card: https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20%28Lite_Full%29%20with%20Fairness%20Oct%202021.pdf
- The model card states Apache License 2.0 on page 2. It is retained as `model-card.pdf`.
- Official documentation: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker

The repository intentionally includes this pinned `hand_landmarker.task`,
`model-card.pdf`, and the complete upstream [LICENSE](LICENSE) and
[NOTICE](NOTICE). These public hand-inference assets are the explicit exception
to the repository's exclusion of private model weights. SAM/private weights,
credentials, user photos, and reconstruction case files are not included.

The JavaScript and WebAssembly runtime comes from exact npm dependency
`@mediapipe/tasks-vision@1.3.0`, restored by `npm ci`; `node_modules/` is not
tracked. The local `LICENSE` and `NOTICE` are byte-for-byte copies from that
official package, including its additional third-party notices. The full
Apache-2.0 terms and upstream attribution are retained without modification.
These licenses apply to their respective third-party components; placing them
here does not grant a license to all Lumiere code, B4A, or unrelated assets.
The complete package `LICENSE` and `NOTICE` are also embedded in the trusted
single HTML runtime asset bundle, together with
the model card. The package provides classic and ES module loader variants;
the classic loader and its paired WASM are selected for the dedicated worker.
The package does not ship a separately named non-SIMD fallback in this version.

No camera permission is requested until the explicit camera-hands command.
Inference uses a CPU delegate in a dedicated local worker. This worker accepts
only the pinned blob resources and denies external fetch/XHR/WebSocket requests,
including vendor performance/usage telemetry. Images are not uploaded. The
single HTML embeds all required bytes and does not fetch npm, Google or the
original Lumiere server. Re-export old HTML files to include these assets.

Model/runtime assets add about 32 MB of base64 to an export. Trusted runtime
JSON is capped at 64 MiB; source modules retain their 32 MiB cap; complete HTML
is still capped at 160 MiB. User scene JSON remains capped at 10 MiB.
