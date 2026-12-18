"""
Train the exercise classifier (Random Forest) and save it.

Run from the cv-service folder:   python -m ml.train

Steps:
1. Build the dataset (videos in dataset/<label>/ -> windows -> features)
2. TEST the model honestly: on videos it was NOT trained on
3. Train the final model on all the data and save it to models/exercise_classifier.joblib
"""

import datetime
import os
import sys
from collections import Counter

import joblib
import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import LeaveOneGroupOut

import config
from ml.dataset import build_dataset
from ml.features import FEATURE_NAMES


def new_model():
    return RandomForestClassifier(
        n_estimators=config.ML_N_TREES,
        max_depth=config.ML_MAX_DEPTH,
        class_weight="balanced",   # classes with fewer examples count more, so none is ignored
        random_state=config.ML_RANDOM_SEED,
        n_jobs=-1,                 # use all CPU cores
    )


def evaluate_leave_one_video_out(X, y, groups):
    """
    The honest test: for each video, train on ALL OTHER videos, then predict this one.
    Windows from the same video look alike, so testing on windows of a video the
    model has already seen would give a score that is too good.
    """
    predictions = np.empty_like(y)
    for train_idx, test_idx in LeaveOneGroupOut().split(X, y, groups):
        model = new_model().fit(X[train_idx], y[train_idx])
        predictions[test_idx] = model.predict(X[test_idx])
    return predictions


def evaluate_time_split(X, y, groups):
    """
    Fallback when some label has only ONE video: train on the first 60% of each
    video and test on the rest. Windows that overlap both parts are dropped.
    This is still optimistic (same person, same room), so we say so clearly.
    """
    gap = int(np.ceil(config.ML_WINDOW_SECONDS / config.ML_WINDOW_STEP_SECONDS))  # windows overlapping the split
    train_idx, test_idx = [], []
    for video in np.unique(groups):
        idx = np.where(groups == video)[0]
        cut = int(len(idx) * 0.6)
        train_idx += list(idx[:cut])
        test_idx += list(idx[cut + gap:])
    model = new_model().fit(X[train_idx], y[train_idx])
    return np.array(test_idx), model.predict(X[test_idx])


def main():
    print("1. Building the dataset from", config.DATASET_DIR)
    X, y, groups, summary = build_dataset()
    for item in summary:
        print(f"   {item['video']:<45} {item['windows']:>4} windows")
    if len(summary) == 0:
        sys.exit(f"No videos found. Put videos in {config.DATASET_DIR}\\<label>\\ (labels: {', '.join(config.ML_LABELS)}).")

    videos_per_label = Counter(item["label"] for item in summary if item["windows"] > 0)
    labels = sorted(videos_per_label)
    print("   Videos per label:", dict(videos_per_label), "| windows:", len(y))
    if len(labels) < 2:
        sys.exit("Need videos for at least 2 different labels to train a classifier.")

    print("\n2. Testing on data the model has not seen")
    if min(videos_per_label.values()) >= 2:
        method = "leave-one-video-out"
        print("   Method: leave-one-video-out (each video is predicted by a model that never saw it)")
        test_idx = np.arange(len(y))
        predictions = evaluate_leave_one_video_out(X, y, groups)
    else:
        method = "time-split (optimistic)"
        print("   WARNING: some labels have only 1 video, so the model can't be tested on a NEW video.")
        print("   Using a time split instead (train: first 60% of each video, test: the rest).")
        print("   This score is too optimistic. Add more videos per label for an honest score.")
        test_idx, predictions = evaluate_time_split(X, y, groups)

    y_test = y[test_idx]
    untested = [label for label in labels if label not in set(y_test)]
    print(f"   Test windows: {len(y_test)}", f"| NOT tested (videos too short to split): {', '.join(untested)}" if untested else "")
    if len(y_test) < 30:
        print("   (Fewer than 30 test windows: treat this score as a rough check only.)")
    accuracy = accuracy_score(y_test, predictions)
    baseline = Counter(y_test).most_common(1)[0][1] / len(y_test)  # always guessing the most common label
    print(f"   Accuracy per window: {accuracy:.1%}  (always guessing the most common label: {baseline:.1%})")

    # Per video: average the windows' votes, like the app does.
    video_correct = []
    for video in np.unique(groups[test_idx]):
        mask = groups[test_idx] == video
        vote = Counter(predictions[mask]).most_common(1)[0][0]
        video_correct.append(vote == y_test[mask][0])
    print(f"   Videos classified correctly: {sum(video_correct)} of {len(video_correct)}")
    print("\n" + classification_report(y_test, predictions, labels=labels, zero_division=0))
    print("   Confusion matrix (rows = real label, columns = predicted):")
    matrix = confusion_matrix(y_test, predictions, labels=labels)
    print("   " + " " * 8 + "".join(f"{label:>8}" for label in labels))
    for label, row in zip(labels, matrix):
        print(f"   {label:>8}" + "".join(f"{n:>8}" for n in row))

    print("\n3. Training the final model on all data")
    model = new_model().fit(X, y)
    ranked = sorted(zip(model.feature_importances_, FEATURE_NAMES), reverse=True)[:8]
    print("   Most useful features:")
    for importance, name in ranked:
        print(f"     {name:<28} {importance:.3f}")

    os.makedirs(os.path.dirname(config.EXERCISE_MODEL_PATH), exist_ok=True)
    joblib.dump({
        "model": model,
        "feature_names": FEATURE_NAMES,
        "labels": labels,
        "window_seconds": config.ML_WINDOW_SECONDS,
        "window_step_seconds": config.ML_WINDOW_STEP_SECONDS,
        "evaluation": {"method": method, "window_accuracy": round(accuracy, 3), "baseline": round(baseline, 3),
                       "videos_correct": int(sum(video_correct)), "videos_tested": len(video_correct),
                       "test_windows": int(len(y_test)), "untested_labels": untested},
        "videos_per_label": dict(videos_per_label),
        "trained_at": datetime.datetime.now().isoformat(timespec="seconds"),
        "sklearn_version": sklearn.__version__,
    }, config.EXERCISE_MODEL_PATH)
    print(f"   Saved to {config.EXERCISE_MODEL_PATH}")


if __name__ == "__main__":
    main()
