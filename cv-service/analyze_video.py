"""
Stage 1 command-line tool.

Usage:
  python analyze_video.py <video_path> [--exercise situp] [--print-keypoints] [--save-json out.json]

Examples:
  python analyze_video.py samples/situps.mp4
  python analyze_video.py samples/situps.mp4 --print-keypoints
  python analyze_video.py samples/situps.mp4 --save-json output/situps_result.json
"""

import argparse
import json
import os

import config
from core.pose_extractor import LANDMARK_INDEX, extract_keypoints
from core.rep_counter import analyze_exercise

# The joints we show when printing keypoints (all 33 would be too much to read).
PRINT_JOINTS = ["LEFT_SHOULDER", "LEFT_HIP", "LEFT_KNEE", "RIGHT_SHOULDER", "RIGHT_HIP", "RIGHT_KNEE"]


def print_keypoints(keypoints, angles):
    """Print one line per frame with a few key joints (pixel coords) and the joint angle."""
    w, h = keypoints["width"], keypoints["height"]
    for f, angle in zip(keypoints["frames"], angles):
        if f["landmarks"] is None:
            print(f"frame {f['frame']:5d} | no person detected")
            continue
        parts = []
        for name in PRINT_JOINTS:
            lm = f["landmarks"][LANDMARK_INDEX[name]]
            parts.append(f"{name}=({lm['x'] * w:.0f},{lm['y'] * h:.0f}) v={lm['visibility']:.2f}")
        angle_text = "  -  " if angle is None else f"{angle:5.1f}"
        print(f"frame {f['frame']:5d} | angle {angle_text} | " + " ".join(parts))


def main():
    parser = argparse.ArgumentParser(description="Count exercise reps in a video.")
    parser.add_argument("video", help="Path to the video file")
    parser.add_argument("--exercise", default="situp", choices=list(config.EXERCISES))
    parser.add_argument("--print-keypoints", action="store_true", help="Print keypoints for every frame")
    parser.add_argument("--save-json", help="Save keypoints + result to this JSON file")
    args = parser.parse_args()

    print(f"Reading {args.video} ...")
    keypoints = extract_keypoints(args.video)
    detected = sum(1 for f in keypoints["frames"] if f["landmarks"] is not None)
    print(
        f"{len(keypoints['frames'])} frames, {keypoints['width']}x{keypoints['height']} "
        f"@ {keypoints['fps']:.1f} fps, person detected in {detected} frames"
    )

    result = analyze_exercise(keypoints, args.exercise)

    if args.print_keypoints:
        print_keypoints(keypoints, result["angles"])

    print()
    print(f"Exercise : {result['exercise']}")
    print(f"Reps     : {result['rep_count']}")
    for rep in result["reps"]:
        print(
            f"  rep {rep['rep']:2d}: frames {rep['start_frame']}-{rep['end_frame']} "
            f"({rep['start_time_s']}s - {rep['end_time_s']}s), deepest angle {rep['min_angle']} deg"
        )

    if args.save_json:
        os.makedirs(os.path.dirname(args.save_json) or ".", exist_ok=True)
        with open(args.save_json, "w") as fh:
            json.dump({"keypoints": keypoints, "result": result}, fh)
        print(f"\nSaved to {args.save_json}")


if __name__ == "__main__":
    main()
