from huggingface_hub import snapshot_download

snapshot_download(
    repo_id='Salesforce/blip-image-captioning-base',
    revision='82a37760796d32b1411fe092ab5d4e227313294b',
    local_dir='/model',
    allow_patterns=['*.json', '*.txt', '*.safetensors', 'pytorch_model.bin'],
)
