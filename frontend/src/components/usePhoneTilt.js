// Reads the phone's tilt sensor (accelerometer) while the camera is on, and says
// whether the phone is standing up straight. Laptops have no sensor: tilt stays null.
//
// The sensor gives gravity's direction as x, y, z:
//   z large      -> the phone is leaning back / forward (or lying flat on the table)
//   x vs y angle -> the phone is turned sideways (crooked, not portrait or landscape)
import { useEffect, useState } from "react";

const MAX_LEAN = 25;     // degrees the phone may lean back or forward
const MAX_CROOKED = 8;   // degrees off straight portrait / landscape

// iPhones only give sensor data after the user allows it, and only from a tap.
export async function askTiltPermission() {
  try {
    if (typeof DeviceMotionEvent?.requestPermission === "function") await DeviceMotionEvent.requestPermission();
  } catch {
    /* refused or not available: no tilt warnings, recording still works */
  }
}

export function usePhoneTilt(active) {
  const [tilt, setTilt] = useState(null); // { lean, crooked, ok } or null (no sensor)

  useEffect(() => {
    if (!active || typeof window === "undefined" || !("DeviceMotionEvent" in window)) return;
    let smooth = null;

    function onMotion(e) {
      const g = e.accelerationIncludingGravity;
      if (!g || g.x === null) return;
      // Smooth the readings a little so the warning doesn't flicker.
      smooth = smooth ? { x: smooth.x * 0.8 + g.x * 0.2, y: smooth.y * 0.8 + g.y * 0.2, z: smooth.z * 0.8 + g.z * 0.2 } : { ...g };
      const total = Math.hypot(smooth.x, smooth.y, smooth.z) || 1;
      const lean = (Math.asin(Math.min(1, Math.abs(smooth.z) / total)) * 180) / Math.PI;
      const turn = (Math.atan2(Math.abs(smooth.x), Math.abs(smooth.y)) * 180) / Math.PI; // 0 portrait, 90 landscape
      const crooked = Math.min(turn, 90 - turn);
      setTilt({ lean: Math.round(lean), crooked: Math.round(crooked), ok: lean <= MAX_LEAN && crooked <= MAX_CROOKED });
    }

    window.addEventListener("devicemotion", onMotion);
    return () => window.removeEventListener("devicemotion", onMotion);
  }, [active]);

  return tilt;
}
