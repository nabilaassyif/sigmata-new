"""Optional local image description service; never changes official routing."""
import asyncio
import io
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from PIL import Image, UnidentifiedImageError

MAX_BYTES = 8 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 20_000_000


@asynccontextmanager
async def lifespan(app: FastAPI):
    import torch
    from transformers import BlipForConditionalGeneration, BlipProcessor

    torch.set_num_threads(int(os.getenv('VISION_TORCH_THREADS', '2')))
    torch.set_num_interop_threads(1)
    path = os.getenv('VISION_MODEL_PATH', '/model')
    app.state.processor = BlipProcessor.from_pretrained(path, local_files_only=True)
    model = BlipForConditionalGeneration.from_pretrained(path, local_files_only=True).eval()
    precision = os.getenv('VISION_PRECISION', 'fp32')
    if precision == 'dynamic_int8':
        model = torch.ao.quantization.quantize_dynamic(model, {torch.nn.Linear}, dtype=torch.qint8)
    elif precision != 'fp32':
        raise ValueError('VISION_PRECISION must be fp32 or dynamic_int8')
    app.state.model = model
    app.state.semaphore = asyncio.Semaphore(1)
    app.state.precision = precision
    yield


app = FastAPI(title='Local image description', lifespan=lifespan)


@app.get('/readyz')
def ready():
    return {'status': 'ready'}


def describe(app: FastAPI, image_bytes: bytes) -> str:
    import torch
    try:
        with Image.open(io.BytesIO(image_bytes)) as image:
            if image.format not in ('JPEG', 'PNG', 'WEBP') or image.width * image.height > 20_000_000:
                raise ValueError('Unsupported image format')
            inputs = app.state.processor(images=image.convert('RGB'), return_tensors='pt')
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ValueError('Invalid or unsupported image') from exc
    with torch.inference_mode():
        output = app.state.model.generate(**inputs, max_new_tokens=20)
    return app.state.processor.decode(output[0], skip_special_tokens=True).strip()


@app.post('/v1/image-description')
async def image_description(request: Request):
    image = bytearray()
    async for chunk in request.stream():
        if len(image) + len(chunk) > MAX_BYTES:
            raise HTTPException(status_code=413, detail='Image is too large')
        image.extend(chunk)
    if not image:
        raise HTTPException(status_code=400, detail='Image is required')
    async with request.app.state.semaphore:
        try:
            caption = await asyncio.to_thread(describe, request.app, bytes(image))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {'caption': caption, 'precision': request.app.state.precision, 'advisoryOnly': True}
