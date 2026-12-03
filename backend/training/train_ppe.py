"""Training helper for fine-tuning YOLOv8 on custom Helmet & Mask PPE datasets."""

from __future__ import annotations

import argparse
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[1]
os.environ.setdefault("YOLO_CONFIG_DIR", str(BASE_DIR / ".yolo_config"))

from ultralytics import YOLO


def train_ppe_model(
    data_yaml: str,
    base_weights: str,
    epochs: int,
    imgsz: int,
    batch: int,
    target_name: str,
) -> None:
    """Fine-tune YOLOv8 and copy the best checkpoint into backend/models/."""
    model = YOLO(base_weights)
    results = model.train(
        data=data_yaml,
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        project=str(BASE_DIR / "training" / "runs"),
        name=target_name,
        exist_ok=True,
    )
    best_pt = Path(results.save_dir) / "weights" / "best.pt"
    if best_pt.exists():
        dest = BASE_DIR / "models" / f"{target_name}.pt"
        dest.write_bytes(best_pt.read_bytes())
        print(f"Exported trained weights to {dest}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train custom YOLOv8 PPE detector")
    parser.add_argument("--data", default=str(Path(__file__).with_name("dataset.yaml")))
    parser.add_argument("--weights", default=str(BASE_DIR / "models" / "yolov8n.pt"))
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--name", default="helmet_yolov8", choices=["helmet_yolov8", "mask_yolov8"])
    args = parser.parse_args()

    train_ppe_model(
        data_yaml=args.data,
        base_weights=args.weights,
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        target_name=args.name,
    )
