"""
Command-line tool: analyse an exercise video.

Usage:
  python analyze_video.py <video_path> --exercise situp|pushup|squat [options]

Options:
  --print-keypoints   print joint positions + angle for every frame
  --save-json FILE    save the full result (and keypoints) to a JSON file
  --no-video          skip creating the annotated video (faster)

Examples:
  python analyze_video.py samples\\situps.mp4 --exercise situp
  python analyze_video.py samples\\pushups.mp4 --exercise pushup --save-json output\\pushups.json
"""

import argparse
import json
import os

import config
from core.analyzer import analyze_video
from core.pose_extractor import LANDMARK_INDEX, extract_keypoints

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
        print(f"frame {f['frame']:5d} | people {f['num_people']} | angle {angle_text} | " + " ".join(parts))


def main():
    parser = argparse.ArgumentParser(description="Count exercise reps and check form in a video.")
    parser.add_argument("video", help="Path to the video file")
    parser.add_argument("--exercise", required=True, choices=list(config.EXERCISES))
    parser.add_argument("--print-keypoints", action="store_true", help="Print keypoints for every frame")
    parser.add_argument("--save-json", help="Save keypoints + result to this JSON file")
    parser.add_argument("--no-video", action="store_true", help="Don't create the annotated video")
    args = parser.parse_args()

    annotated_path = None
    if not args.no_video:
        name = os.path.splitext(os.path.basename(args.video))[0]
        annotated_path = os.path.join(config.OUTPUT_DIR, f"{name}_annotated.mp4")

    print(f"Reading {args.video} ...")
    keypoints = extract_keypoints(args.video)
    result = analyze_video(args.video, args.exercise, annotated_path, keypoints=keypoints)

    v, q = result["video"], result["quality"]
    print(f"{v['frame_count']} frames, {v['width']}x{v['height']} @ {v['fps']:.1f} fps")
    print(f"Quality  : {'PASSED' if q['passed'] else 'FAILED'}  {q['stats']}")

    if args.print_keypoints and "angles" in result:
        print_keypoints(keypoints, result["angles"])

    print()
    if result["status"] == "rejected":
        print(q["message"])
    else:
        print(f"Exercise : {config.EXERCISES[args.exercise]['label']}")
        print(f"Reps     : {result['rep_count']}  (good form: {result['good_rep_count']})")
        for rep in result["reps"]:
            verdict = "good form" if rep["good_form"] else "; ".join(rep["feedback"])
            print(f"  rep {rep['rep']:2d}: {rep['start_time_s']}s - {rep['end_time_s']}s, "
                  f"deepest angle {rep['min_angle']} deg -> {verdict}")
        if result["annotated_video"]:
            print(f"\nAnnotated video: {result['annotated_video']}")

    if args.save_json:
        os.makedirs(os.path.dirname(args.save_json) or ".", exist_ok=True)
        with open(args.save_json, "w") as fh:
            json.dump({"keypoints": keypoints, "result": result}, fh)
        print(f"Saved JSON: {args.save_json}")


if __name__ == "__main__":
    main()
