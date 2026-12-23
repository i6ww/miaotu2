"""Call the ztyunjuan image channel using Python's standard library."""

import argparse
import base64
import json
import mimetypes
import os
import re
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

MODELS = {
    "banana-2": "gemini-3.1-flash-image-preview",
    "gemini_3.1_flash_image_preview": "gemini-3.1-flash-image-preview",
    "banana-pro": "gemini-3-pro-image-preview",
    "gemini_3.0_pro_image_preview": "gemini-3-pro-image-preview",
}


def payload(args):
    parts = [{"text": args.prompt}]
    for path in args.image:
        mime = mimetypes.guess_type(path.name)[0] or ""
        if not mime.startswith("image/") or not path.stat().st_size:
            raise ValueError(f"Expected a nonempty image: {path}")
        encoded = base64.b64encode(path.read_bytes()).decode("ascii")
        parts.append({"inlineData": {"mimeType": mime, "data": encoded}})
    config = {"responseModalities": ["TEXT", "IMAGE"]}
    options = {"aspectRatio": args.ratio, "imageSize": args.size}
    if any(options.values()):
        config["imageConfig"] = {k: v for k, v in options.items() if v}
    return {"contents": [{"role": "user", "parts": parts}], "generationConfig": config}


def images(value):
    if isinstance(value, list):
        for item in value:
            yield from images(item)
    elif isinstance(value, dict):
        mime = value.get("mimeType") or value.get("mime_type") or ""
        for key, item in value.items():
            if isinstance(item, str):
                if key in ("url", "image_url", "imageUrl", "fileUri", "file_uri",
                           "preview_url", "previewUrl", "output_url", "outputUrl", "text"):
                    match = re.search(r'https?://[^\s<>"\])]+', item)
                    if match:
                        yield match.group(), None
                if item.startswith("data:image/") and ";base64," in item:
                    yield None, item.split(",", 1)[1]
                elif key == "b64_json" or (key == "data" and mime.startswith("image/")):
                    yield None, item
            else:
                yield from images(item)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prompt")
    parser.add_argument("--model", default="banana-2")
    parser.add_argument("--image", action="append", type=Path, default=[])
    parser.add_argument("--ratio")
    parser.add_argument("--size", choices=["1K", "2K", "4K"])
    parser.add_argument("--idempotency-key")
    parser.add_argument("--output", type=Path, default=Path("result.img"))
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    model = MODELS.get(args.model.lower(), args.model)
    if not args.prompt.strip() or not re.fullmatch(r"[\w.-]+", model):
        parser.error("Provide a prompt and a valid model ID")
    endpoint = f"/v1beta/models/{model}:generateContent"
    body = payload(args)
    if args.dry_run:
        for part in body["contents"][0]["parts"][1:]:
            part["inlineData"]["data"] = "<base64>"
        print("POST", endpoint)
        print(json.dumps(body, indent=2, ensure_ascii=False))
        return

    base = os.getenv("ZTYUNJUAN_BASE_URL", "").strip().rstrip("/")
    key = os.getenv("ZTYUNJUAN_API_KEY", "").strip()
    if not base.startswith("https://") or not key:
        parser.error("Set HTTPS ZTYUNJUAN_BASE_URL and ZTYUNJUAN_API_KEY")
    if args.output.exists():
        parser.error("Output exists. Choose another --output before submitting")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if args.idempotency_key:
        headers["Idempotency-Key"] = headers["X-Idempotency-Key"] = args.idempotency_key
    request = Request(base + endpoint, json.dumps(body).encode(), headers)
    with urlopen(request, timeout=300) as response:
        result = json.load(response)

    encoded = None
    for url, data in images(result):
        if url:
            print(url)
            return
        encoded = encoded or data
    if not encoded:
        raise ValueError("No image returned. Check model access and finishReason")
    content = base64.b64decode("".join(encoded.split()), validate=True)
    with args.output.open("xb") as output:
        output.write(content)
    print(args.output)


if __name__ == "__main__":
    try:
        main()
    except HTTPError as exc:
        sys.exit(f"HTTP {exc.code}: {exc.reason}")
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
