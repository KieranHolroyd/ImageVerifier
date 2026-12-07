# Security policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub's private vulnerability reporting](https://github.com/KieranHolroyd/openwebui-classifier/security/advisories/new),
not in a public issue. Include the affected version, your OS, steps to reproduce and
the impact you expect. You should get a response within a week.

## Security model

- **The renderer is untrusted web content.** It runs sandboxed with context isolation
  and no Node.js access, under a Content-Security-Policy. It can't navigate away from
  the app or open windows; external links open in your browser. IPC handlers only
  answer the app's own pages.
- **Images stay on the device**, except for the external API detectors you connect:
  each image you verify is sent to those providers.
- **API keys** are encrypted with the OS keychain (Electron `safeStorage`) before
  they're stored, and decrypted only in the main process when a request is sent. If no
  keychain is available, the app warns you and stores the key unencrypted. The browser
  build always stores keys unencrypted in the browser profile.
- **Models.** ONNX models run in the browser sandbox. PyTorch models run in a local
  Python process with your user's permissions. Loading weights can execute code:
  pickle-based `.bin`/`.pt` files can, and custom-code repos (`trust_remote_code`) do
  by design. The app asks before enabling custom code. Only add models from authors
  you trust.
- **Python runtime.** The Python environment is created by uv from PyPI and PyTorch's
  package index. Installing extra packages for a custom-code model only installs the
  names shown to you, with PyTorch pinned.
