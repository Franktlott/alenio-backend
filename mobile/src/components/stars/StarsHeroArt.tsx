import { Image, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

const heroArt = require("@/assets/stars-hero-mountain.png");

/**
 * Mountain + flag art. Soft left fade only — matches the dusk band so there
 * is no hard vertical seam through the middle of the hero.
 */
export function StarsHeroArt() {
  return (
    <View style={styles.wrap} pointerEvents="none" accessibilityElementsHidden>
      <Image
        source={heroArt}
        style={styles.image}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      />
      <LinearGradient
        colors={[
          "rgba(49,44,71,1)",
          "rgba(49,44,71,0.88)",
          "rgba(60,48,97,0.45)",
          "rgba(74,51,122,0.12)",
          "rgba(74,51,122,0)",
        ]}
        locations={[0, 0.18, 0.4, 0.62, 0.82]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.fade}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: "58%",
    overflow: "hidden",
  },
  image: {
    position: "absolute",
    top: -8,
    right: -24,
    bottom: -20,
    width: "130%",
    opacity: 0.92,
  },
  fade: {
    ...StyleSheet.absoluteFill,
  },
});
