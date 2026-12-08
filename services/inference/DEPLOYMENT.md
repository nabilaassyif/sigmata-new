# GRACE deployment in Arcane

This is the standalone GRACE project. The Compose file and its Docker build
context are in this directory, so Arcane can sync the whole directory from the
same repository without deploying the API or infrastructure stacks.

After pushing the intended commit, create a new Arcane project from Git:

1. Select the repository and intended branch, with Compose file path
   `services/inference/compose.yaml`.
2. Enable **Sync Files** so Arcane copies this directory recursively, including
   the Dockerfile, `app`, `src`, and `pyproject.toml`. Verify the installed
   Arcane version supports folder sync; copying only the Compose file cannot
   build the image. Check its file-count and size limits if the sync fails.
3. Set `HF_TOKEN` in Arcane's project environment to a read token with access
   to the private model repository. Do not commit the token. Optionally set
   `GRACE_MODEL_REVISION` to a verified full 40-character model commit SHA;
   the default is the SHA used by the local Compose configuration.
4. Keep automatic sync/redeploy disabled for the initial rollout. Build and
   deploy only when ready, then wait for `/readyz` to become healthy. A first
   run downloads the model and can take substantially longer than a warm start.

The service has no published host port. It creates the Docker network
`sigmata-grace`; a later backend project can join it as an external network and
reach `http://inference:8000`. Restrict membership to trusted services: this
internal HTTP endpoint has no application authentication or TLS.

Model artifacts persist in `sigmata-grace-model` across normal container
recreation. Preserve that volume. A complete cached revision is reused; an
incomplete destination is deliberately rejected and requires investigation.
The separate benchmark directory on the VPS is not automatically used.

The starting limits are two CPUs, 6 GiB RAM, two Torch/BLAS threads and one
request admitted at a time. The earlier ARM benchmark used a three-CPU quota;
these exact limits and mixed backend load have not yet been validated. The
healthcheck reports readiness only after the model loads. A healthy result does
not establish model accuracy or end-to-end routing readiness.

The model revision is pinned, but some Python dependencies use version ranges.
Rebuilding later can therefore produce a different dependency set. Verify the
built image, model revision, inference and API integration before production.
