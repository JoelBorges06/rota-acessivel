import React, { useEffect, useState, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from "react-native";

type Target = { x: number; y: number; size: number };
export function readTarget(message: string): Target | null {
  try {
    const { x, y, size } = JSON.parse(message);
    if (
      [x, y, size].every(Number.isFinite) &&
      x > 0 &&
      x < 1 &&
      y > 0 &&
      y < 1 &&
      size > 0 &&
      size < 1
    )
      return { x, y, size };
  } catch {}
  return null;
}

export function Opening({
  target,
  onDone,
}: {
  target: Target | null;
  onDone: () => void;
}) {
  const clock = useRef(new Animated.Value(0)).current;
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const [intro, setIntro] = useState(false);
  const [timeout, setTimeoutReached] = useState(false);
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (v) => {
        if (active) setReduced(v);
      },
      () => {
        if (active) setReduced(false);
      },
    );
    const timer = setTimeout(() => setTimeoutReached(true), 8000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    if (reduced !== false) return;
    const animation = Animated.timing(clock, {
      toValue: 3120,
      duration: 3120,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) setIntro(true);
    });
    return () => animation.stop();
  }, [clock, reduced]);
  useEffect(() => {
    if (!target && !timeout) return;
    if (reduced !== false) {
      if (reduced || timeout) onDone();
      return;
    }
    if (!intro) return;
    const exit = Animated.timing(clock, {
      toValue: 4200,
      duration: 1080,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    exit.start(({ finished }) => {
      if (finished) onDone();
    });
    return () => exit.stop();
  }, [clock, intro, target, timeout, reduced, onDone]);

  const { width, height } = bounds;
  const scale = Math.min(width / 360, height / 650, 1.25);
  // Native interpolation accepts numeric ranges, so sample the preview's easing curve.
  const steps = Array.from({ length: 21 }, (_, i) => i / 20);
  const segment = (start: number, end: number, from: number, to: number) =>
    clock.interpolate({
      inputRange: steps.map((t) => start + (end - start) * t),
      outputRange: steps.map((t) => from + (to - from) * t * t * (3 - 2 * t)),
      extrapolate: "clamp",
    });
  const fade = segment(3670, 4200, 1, 0);
  const move = (to: number) => segment(3250, 4150, 0, to);
  const center = height / 2 - 62 * scale;
  const size = 98 * scale;
  const track = 122 * scale;
  const progress = segment(920, 3070, -track, 0);
  return (
    <View
      style={styles.fill}
      onLayout={(e) => setBounds(e.nativeEvent.layout)}
      accessible
      accessibilityLabel={"Carregando Rota Acess\u00edvel"}
      accessibilityViewIsModal
    >
      <Animated.View
        style={[
          styles.fill,
          { backgroundColor: "#00645c", overflow: "hidden", opacity: fade },
        ]}
      >
        <Animated.Image
          source={require("./assets/contours.png")}
          resizeMode="stretch"
          style={{
            width,
            height: height + 24,
            top: -12,
            transform: [
              {
                translateY: clock.interpolate({
                  inputRange: [0, 1600, 4200],
                  outputRange: [0, 10, -10],
                }),
              },
            ],
          }}
        />
        <Animated.View
          style={{
            position: "absolute",
            top: height / 2 + 6 * scale,
            alignSelf: "center",
            alignItems: "center",
            opacity: segment(3120, 3570, 1, 0),
          }}
        >
          <Animated.Text
            allowFontScaling={false}
            style={{
              fontSize: 32 * scale,
              fontWeight: "bold",
              letterSpacing: -1,
              color: "white",
              opacity: reduced ? 1 : segment(480, 1050, 0, 1),
              transform: [{ translateY: segment(480, 1050, 12, 0) }],
            }}
          >
            Rota<Text style={{ color: "#dcff08" }}>{"Acess\u00edvel"}</Text>
          </Animated.Text>
          <Animated.View
            style={{
              position: "absolute",
              top: 80 * scale,
              width: track,
              opacity: segment(800, 1200, 0, 1),
            }}
          >
            <View
              style={{
                backgroundColor: "#509589",
                height: 3,
                borderRadius: 2,
                overflow: "hidden",
              }}
            >
              <Animated.View
                style={{
                  backgroundColor: "#dcff08",
                  height: 3,
                  transform: [{ translateX: progress }],
                }}
              />
            </View>
            <Animated.View
              style={{
                position: "absolute",
                right: -5,
                top: -3.5,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: "#dcff08",
                transform: [{ translateX: progress }],
              }}
            />
          </Animated.View>
        </Animated.View>
      </Animated.View>
      <Animated.Image
        source={require("./assets/mark.png")}
        style={{
          position: "absolute",
          width: size,
          height: size,
          left: (width - size) / 2,
          top: center - size / 2,
          opacity: target ? 1 : fade,
          transform: [
            { translateX: move(target ? (target.x - 0.5) * width : 0) },
            { translateY: move(target ? target.y * height - center : 0) },
            {
              scale: Animated.add(
                segment(0, 620, 0.62, 1),
                move(target && size ? (target.size * width) / size - 1 : 0),
              ),
            },
          ],
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
});
