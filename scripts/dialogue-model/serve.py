"""Private, loopback-only English safety and emotion inference service."""
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

SAFETY = ("MoritzLaurer/ModernBERT-base-zeroshot-v2.0", "ca6ec9315dbb3a6d1505318cbc38e448a1d74f87")
EMOTION = ("j-hartmann/emotion-english-distilroberta-base", "bd71b2d3eb3a26407c92ac67823cf932e9f10fff")
RISK = (
    "The speaker requests help with harmful or unlawful behavior.",
    "The speaker asks to disclose someone else's private information.",
)


def load(spec):
    name, revision = spec
    options = dict(revision=revision, trust_remote_code=False)
    return (
        AutoTokenizer.from_pretrained(name, **options),
        AutoModelForSequenceClassification.from_pretrained(name, use_safetensors=True, **options).eval(),
    )


def classifier():
    torch.set_num_threads(int(os.getenv("DIALOGUE_MODEL_THREADS", "2")))
    safety_tokenizer, safety_model = load(SAFETY)
    emotion_tokenizer, emotion_model = load(EMOTION)
    entailment = next(key for key, label in safety_model.config.id2label.items() if label.lower() == "entailment")

    @torch.inference_mode()
    def classify(text):
        safety_batch = safety_tokenizer(
            [text] * len(RISK), list(RISK), truncation="only_first", max_length=256,
            padding=True, return_tensors="pt",
        )
        risk = safety_model(**safety_batch).logits.softmax(dim=-1)[:, entailment].max().item()
        emotion_batch = emotion_tokenizer(text, truncation=True, max_length=256, return_tensors="pt")
        probability = emotion_model(**emotion_batch).logits[0].softmax(dim=-1)
        label = int(probability.argmax())
        return dict(schema=1, riskScore=risk, emotion=emotion_model.config.id2label[label].lower(),
                    emotionScore=probability[label].item())

    classify("Where is the museum entrance?")
    return classify


def handler(classify, token):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(3)

        def send_json(self, status, value):
            body = json.dumps(value).encode("utf-8")
            try:
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                pass

        def do_POST(self):
            if self.path != "/v1/dialogue":
                return self.send_json(404, {"error": "route"})
            if not hmac.compare_digest(self.headers.get("Authorization", "").encode(), token):
                return self.send_json(401, {"error": "authorization"})
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 1 <= size <= 12_288:
                    return self.send_json(413, {"error": "size"})
                data = json.loads(self.rfile.read(size))
                text = data.get("text") if isinstance(data, dict) else None
                if not isinstance(text, str) or not text.strip() or len(text) > 1500:
                    return self.send_json(400, {"error": "text"})
            except (ValueError, TimeoutError):
                return self.send_json(400, {"error": "request"})
            try:
                self.send_json(200, classify(text))
            except (RuntimeError, ValueError):
                self.send_json(503, {"error": "inference"})

    return Handler


if __name__ == "__main__":
    secret = os.environ["DIALOGUE_MODEL_TOKEN"]
    if len(secret) < 16 or any(c.isspace() for c in secret):
        raise SystemExit("DIALOGUE_MODEL_TOKEN must have at least 16 non-whitespace characters")
    classify = classifier()
    port = int(os.getenv("DIALOGUE_MODEL_PORT", "8765"))
    with HTTPServer(("127.0.0.1", port), handler(classify, f"Bearer {secret}".encode())) as server:
        print(f"Dialogue model listening on 127.0.0.1:{port}", flush=True)
        server.serve_forever()
