---
type: "query"
date: "2026-11-29T15:30:32.373803+00:00"
question: "Fix Biometric Python service is unavailable; OCR API verifies IDs and face-api.js verifies faces"
contributor: "graphify"
source_nodes: ["biometricEngine.js", "verify.py"]
---

# Q: Fix Biometric Python service is unavailable; OCR API verifies IDs and face-api.js verifies faces

## Answer

Expanded from graph vocabulary: biometric engine python identity face preview. The saved graph pointed to services/biometricEngine.js:L16 and biometrics/verify.py:L524; the query was truncated and direct reads verified the current code. Initial failure was a missing configured .venv-id-ocr/Scripts/python.exe. User clarified the intended split and required re-enrollment of two legacy templates. Installed face-api.js and sharp, restored the document interpreter, wired identityEngine to a Paddle-compatible OCR API and server face-api.js, and added a guarded admin re-enrollment flow. Stored-template model markers are server-controlled Auth metadata bound to the vector fingerprint. Tests: 61 JS API, 18 Python, build and UI checks. Real facial inference passed. The configured OCR API on 127.0.0.1:18080 remains offline; provider clarification is pending. No real member data was changed.

## Source Nodes

- biometricEngine.js
- verify.py