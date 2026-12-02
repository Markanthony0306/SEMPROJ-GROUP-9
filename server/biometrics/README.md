# FitPulse offline ID and facial verification

The current integration uses **Tesseract.js locally in the Node backend for ID text** and **face-api.js for facial detection and recognition**. The existing `/admin/identity/verify-id` and `/admin/identity/id-guidance` endpoints call `server/services/identityEngine.js`. Python still handles document framing, existing name/type validation and PDF rendering; facial operations do not start the Python worker.

## Current setup

- Install the JavaScript dependencies with `npm install`. `tesseract.js` is pinned to version 7.0.0. The existing `face-api.js` and `sharp` dependencies use the models in `vendor/face-api.js/weights`.
- The first scan downloads Tesseract's English language model and caches it in the ignored `server/biometrics/ocr-cache/` folder. Later scans can run offline with that cache. Allow the model download during setup; ID images and recognized text stay in local process memory and are never sent to an external OCR service.
- `tesseractOcr.js` serializes scans through one reusable isolated worker, limits the queue to four requests, and enforces a two-minute timeout including queue time. A failed worker is stopped and the next scan can restart it; an idle worker is stopped after 30 seconds. Words below 50 percent OCR confidence are ignored. No external OCR service or OCR endpoint setting is required.
- Set `FITPULSE_BIOMETRIC_PYTHON` to the document worker's interpreter, currently `.venv-id-ocr/Scripts/python.exe`. Its document paths require OpenCV, NumPy and PyMuPDF for PDFs. The API flow does not require a Tesseract executable or SFace/YuNet models.
- Restart the Node API after installing dependencies or changing its environment.
- Run `npm run check:id-ocr` to download/cache the English model and check real OCR using generated sample text and a blank image. This check uses no personal ID and does not test the camera or face matching.

Existing SFace templates cannot be compared with face-api.js descriptors. Members with those templates must be re-enrolled: **Members → View member → Re-enroll face**. The existing consent, ID check and head-turn steps run again. This updates the existing account's face template without creating an account or payment.

The server stores a model identifier and template fingerprint in private-authority Supabase Auth `app_metadata`. These are checked against the private database template before sign-in. During re-enrollment, both the current and proposed verified fingerprints are staged before the template write, keeping provider/database failures retryable. No database migration is required for the model marker, and no raw biometric template is put in the metadata or browser-visible tickets.

Live guidance is advisory; final ID details and face comparisons are verified by the backend. Keep member consent, protected endpoints, the existing email confirmation step and private service credentials.

OCR reads printed text; it does not establish that an ID is genuine. The existing server checks still compare the selected ID type, first/last name and portrait before issuing an enrollment ticket. PDF uploads are rendered by the existing Python document worker because Tesseract.js reads images, not PDFs directly.

Sources: [Tesseract.js worker API](https://github.com/naptha/tesseract.js/blob/v7.0.0/docs/api.md), [Tesseract.js PDF limitations](https://github.com/naptha/tesseract.js/blob/v7.0.0/docs/faq.md), [face-api.js usage and model loading](https://github.com/justadudewhohacks/face-api.js#usage), [Supabase server-side Auth metadata updates](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid).

## Repair verification — 29 November 2026

Historical checks below describe the earlier face-api.js migration. Use the current setup above for ID text recognition.

- Installed `face-api.js@0.22.2` and `sharp@0.35.5`; restored the missing local Python interpreter and document dependencies. The local environment is excluded from Git.
- The real face-api.js detector, landmarks and recognition network produced a finite 128-value descriptor from a bundled test fixture. Facial guidance also ran with an intentionally invalid Python interpreter path.
- Passed 61 connected JavaScript API tests, 18 document-worker tests, component render checks, the production build, and isolated browser checks including the re-enrollment form. Tests cover legacy-template blocking, proof replay/expiry, concurrent submissions, Auth failure and a database failure after staging.
- Existing account/template records were preserved. Real Auth/database re-enrollment writes and a user's camera/ID were not exercised; those checks used fixtures.
- Patched the old TensorFlow dependency's `node-fetch` to compatible version 2.7.0 through an npm override. Existing unrelated advisories remain in `body-parser`, `nodemailer`, and `qs`; no forced framework/library upgrades were performed. See the [node-fetch advisory](https://github.com/advisories/GHSA-r683-j2x4-v87g).

Primary changes: `server/services/identityEngine.js` dispatches the providers;
`faceApiEngine.js` verifies faces; `tesseractOcr.js` reads ID text locally;
`faceTemplate.js` binds the model marker to the stored template. The existing
identity/login/registration routes enforce those results. `identityProof.js`
reserves a re-enrollment proof during a save, preventing overlapping requests
from reusing it while allowing a failed provider call to be retried.
`CreateMemberSheet.jsx` and the member profile reuse the current UI for re-enrollment.

Suggested commit: `Separate OCR API and face-api.js verification with safe re-enrollment`.

## Legacy local-worker setup (reference only)

These older Tesseract/SFace instructions describe the retired all-Python engine. They are retained for reference and are not needed by the current API integration.

From the existing project root (`C:\Users\Admin\SEMPROJ-GROUP-9`):

```powershell
py -3 -m pip install --upgrade -r .\server\biometrics\requirements.txt
```

This installs the supported OpenCV version and PyMuPDF for PDF uploads.

Install Tesseract OCR from the [UB Mannheim Windows builds](https://github.com/UB-Mannheim/tesseract/wiki) if it is not already installed. Ensure `tesseract.exe` is available on your PATH; alternatively set `FITPULSE_TESSERACT_EXE` to its complete filename in the backend environment (for example `C:\Program Files\Tesseract-OCR\tesseract.exe`).

Create the models folder and download **both original model files** from OpenCV Zoo:

```powershell
New-Item -ItemType Directory -Force .\server\biometrics\models | Out-Null
Invoke-WebRequest 'https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx' -OutFile '.\server\biometrics\models\face_detection_yunet_2023mar.onnx'
Invoke-WebRequest 'https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx' -OutFile '.\server\biometrics\models\face_recognition_sface_2021dec.onnx'
```

**Verify** the files downloaded are model binaries, not Git LFS pointers or HTML. YuNet is approximately 230 KB and SFace is approximately 37 MB. If direct downloads are blocked, get them from the [YuNet](https://github.com/opencv/opencv_zoo/blob/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx) and [SFace](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx) GitHub file pages instead.

Test the installation:

```powershell
py -3 -c "import cv2, numpy, pytesseract; print(cv2.__version__); print(pytesseract.get_tesseract_version())"
```

On Windows, the verification worker uses `py -3` by default. On other platforms it uses `python`. If the app server should use a different Python environment, set `FITPULSE_BIOMETRIC_PYTHON` to that interpreter's executable path and restart the backend.

## Supabase migration

1. Open your existing project's **Supabase SQL Editor**.
2. Run `supabase/migrations/027_payment_methods_and_face_enrollment.sql` once. It adds both **Cash** and **GCash** when missing, and creates biometric enrollments and an atomic member-registration wrapper.
3. Verify that `public.payment_methods` contains `Cash` and `GCash`. The older `026_configure_gcash_payment_method.sql` added only GCash.
4. Do **not** rerun the destructive `025_remove_identity_verification.sql` after this migration.
5. Do not expose `SUPABASE_SECRET_KEY` or `JWT_SECRET` to the Vite frontend.

The new tables are distinct from the retired identity-verification schema. **No old facial templates are recovered**; a member created after applying this migration must have face enrollment. Existing members without an enrollment record retain their prior password-login behavior (created before the migration's policy timestamp).

## Test the workflow

Start the original backend and frontend as usual (`npm run server`, `npm run dev`). Sign in as admin and select **Create Member**. Proceed through member details, payment, ID type, consent, live ID capture, and the right/left/front face scans. If verification passes, the existing credentials modal shows the temporary password once. After password sign-in, the newly created member will see the facial login challenge and must turn right, left, then face forward to receive a session.

The system checks the **ID's printed ID-type label and the member's first/last name**, since a government ID generally does not contain the member's email or phone number. Poor OCR may require retaking the ID. Face matching thresholds and head-turn estimates are best-effort and require evaluation on representative devices and ID styles; this **does not provide production-grade anti-spoofing**. Static images or recorded videos may fool pose-only challenges. Do not rely on this alone for consequential or regulated identity checks; offer manual review and an accessible non-biometric alternative before real deployment.

Privacy: The worker does not save ID photos or webcam images. The database saves a 128-number biometric face embedding associated with each new member; member deletion removes it through `ON DELETE CASCADE`. Obtain clear consent, restrict database credentials, use HTTPS for off-device cameras, define retention requirements, and safeguard biometric data under applicable privacy rules.
