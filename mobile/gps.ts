import * as Location from "expo-location";

// Restoring a region or ranking addresses must never trigger a permission prompt.
export async function locateDevice(interactive: boolean) {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && interactive && permission.canAskAgain) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  if (!permission.granted)
    return { error: permission.canAskAgain ? "denied" : "blocked" };
  if (!(await Location.hasServicesEnabledAsync())) return { error: "disabled" };

  const locate = async (accuracy: Location.Accuracy, ms: number) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const fix = await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy,
          mayShowUserSettingsDialog: false,
        }),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), ms);
        }),
      ]);
      return fix?.coords;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };
  const coords =
    (await locate(Location.Accuracy.High, 10000)) ??
    (await locate(Location.Accuracy.Balanced, 7000));
  return coords ? { coords } : { error: "unavailable" };
}
