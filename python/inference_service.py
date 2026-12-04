"""Pose inference service for the AERIS rescue prototype.

The service accepts frames from a drone, runs a pose model, and emits compact
tracks for the AR client. A raised wrist is treated as a signal-receiving cue.
Occlusion is supplied by the scene mapper when a detected person is behind a
known structure. A normal RGB camera is not used as an x-ray sensor.
"""

import base64
import os
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

try:
    from ultralytics import YOLO
except ImportError:  # The API remains inspectable before optional model setup.
    YOLO = None


class FrameRequest(BaseModel):
    drone_id: str
    frame_base64: str
    timestamp: str | None = None
    scene_people: list[dict[str, Any]] = Field(default_factory=list)


class Detection(BaseModel):
    track_id: str
    category: str
    confidence: float
    bbox: list[float]
    pose: str
    keypoints: list[list[float]]
    behind_wall: bool = False
    occluded_by: str = ""
    source: str


class InferenceResponse(BaseModel):
    drone_id: str
    model: str
    detections: list[Detection]
    frame_width: int
    frame_height: int


app = FastAPI(title="AERIS Pose Rescue Inference", version="0.1.0")
MODEL_PATH = os.getenv("POSE_MODEL", "yolo11n-pose.pt")
model = None


def load_model() -> None:
    global model
    if YOLO is None:
        return
    try:
        model = YOLO(MODEL_PATH)
    except Exception:
        model = None


def decode_image(encoded: str) -> np.ndarray:
    try:
        raw = base64.b64decode(encoded.split(",")[-1])
        image = cv2.imdecode(np.frombuffer(raw, dtype=np.uint8), cv2.IMREAD_COLOR)
    except Exception as error:
        raise HTTPException(status_code=400, detail=f"Could not decode frame: {error}") from error
    if image is None:
        raise HTTPException(status_code=400, detail="Frame payload did not contain an image")
    return image


def hand_raised(keypoints: list[list[float]], bbox: list[float]) -> bool:
    """COCO pose indices 5/6 are shoulders and 9/10 are wrists."""
    if len(keypoints) < 11:
        return False
    left_shoulder, right_shoulder = keypoints[5], keypoints[6]
    left_wrist, right_wrist = keypoints[9], keypoints[10]
    shoulder_y = min(left_shoulder[1], right_shoulder[1])
    wrist_y = min(left_wrist[1], right_wrist[1])
    body_height = max(float(bbox[3]) - float(bbox[1]), 1.0)
    return wrist_y < shoulder_y - body_height * 0.05


def map_occlusion(index: int, scene_people: list[dict[str, Any]]) -> tuple[bool, str]:
    if index >= len(scene_people):
        return False, ""
    scene_person = scene_people[index]
    return bool(scene_person.get("behind_wall")), str(scene_person.get("occluded_by", ""))


def infer(image: np.ndarray, request: FrameRequest) -> list[Detection]:
    if model is None:
        return []

    results = model.predict(source=image, conf=0.35, verbose=False)
    detections: list[Detection] = []
    for index, result in enumerate(results[0].boxes):
        if int(result.cls.item()) != 0:
            continue
        box = [round(float(value), 4) for value in result.xyxy[0].tolist()]
        confidence = round(float(result.conf.item()), 3)
        pose_points: list[list[float]] = []
        if results[0].keypoints is not None and index < len(results[0].keypoints.xy):
            pose_points = [[round(float(value), 4) for value in point] for point in results[0].keypoints.xy[index].tolist()]
        is_signal = hand_raised(pose_points, box)
        behind_wall, occluded_by = map_occlusion(index, request.scene_people)
        detections.append(Detection(
            track_id=f"{request.drone_id}-P-{index + 1:03d}",
            category="signal" if is_signal else "regular",
            confidence=confidence,
            bbox=box,
            pose="signal" if is_signal else "standing",
            keypoints=pose_points,
            behind_wall=behind_wall,
            occluded_by=occluded_by,
            source=request.drone_id,
        ))
    return detections


@app.on_event("startup")
def startup() -> None:
    load_model()


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "model": MODEL_PATH,
        "model_loaded": model is not None,
        "signal_rule": "raised wrist above shoulder",
    }


@app.post("/infer", response_model=InferenceResponse)
def infer_frame(request: FrameRequest) -> InferenceResponse:
    image = decode_image(request.frame_base64)
    height, width = image.shape[:2]
    detections = infer(image, request)
    return InferenceResponse(
        drone_id=request.drone_id,
        model=MODEL_PATH if model is not None else "unavailable",
        detections=detections,
        frame_width=width,
        frame_height=height,
    )
