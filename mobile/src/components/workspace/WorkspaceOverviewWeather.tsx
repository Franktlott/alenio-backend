import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import {
  ChevronRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  MapPin,
  Moon,
  Pencil,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  TriangleAlert,
  Umbrella,
  Wind,
  type LucideIcon,
} from "lucide-react-native";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { AlenioBottomSheet } from "@/components/AlenioBottomSheet";
import { AppText } from "@/components/ui";
import { api } from "@/lib/api/api";
import type { Team } from "@/lib/types";
import { workspaceColors } from "./workspace-colors";

const INK = "#14112B";
const MUTED = "#6B6685";
const BORDER = "#E7E3F3";
const PURPLE = "#6D28D9";
const WHITE = "#FFFFFF";

type WeatherIcon =
  | "sun"
  | "moon"
  | "partly"
  | "partlyNight"
  | "cloud"
  | "fog"
  | "rain"
  | "storm"
  | "snow";
type WeatherTipKind = "storm" | "rain" | "snow" | "heat" | "cold" | "wind";

type Weather = {
  placeName: string;
  unit: "F" | "C";
  windUnit: "mph" | "km/h";
  isDay: boolean;
  current: {
    temp: number;
    feelsLike: number;
    condition: string;
    icon: WeatherIcon;
    humidity: number;
    wind: number;
    gust: number;
  };
  high: number;
  low: number;
  rainChance: number;
  uvMax: number | null;
  sunrise: string | null;
  sunset: string | null;
  hours: Array<{ label: string; temp: number; icon: WeatherIcon; precipChance: number }>;
  days: Array<{ label: string; high: number; low: number; icon: WeatherIcon; precipChance: number }>;
  tip: { kind: WeatherTipKind; text: string } | null;
};

type WeatherResponse =
  | { status: "ok"; weather: Weather }
  | { status: "no_location" | "location_not_found" | "unavailable" };

const ICONS: Record<WeatherIcon, LucideIcon> = {
  sun: Sun,
  moon: Moon,
  partly: CloudSun,
  partlyNight: CloudMoon,
  cloud: Cloud,
  fog: CloudFog,
  rain: CloudRain,
  storm: CloudLightning,
  snow: CloudSnow,
};

/** Icon colors tuned for the dark gradient hero. */
const ON_DARK: Record<WeatherIcon, string> = {
  sun: "#FDE047",
  moon: "#FCD34D",
  partly: "#FDE68A",
  partlyNight: "#FCD34D",
  cloud: "#E5E9F5",
  fog: "#DCE2F0",
  rain: "#9CC8FF",
  storm: "#D8C8FF",
  snow: "#E0F2FE",
};

/** Icon colors for white surfaces. */
const ON_LIGHT: Record<WeatherIcon, string> = {
  sun: "#F59E0B",
  moon: "#F59E0B",
  partly: "#F59E0B",
  partlyNight: "#8B5CF6",
  cloud: "#8B93A7",
  fog: "#8B93A7",
  rain: "#3B82F6",
  storm: "#7C3AED",
  snow: "#60A5FA",
};

const FILLED: ReadonlySet<WeatherIcon> = new Set(["moon", "sun"]);

function gradientFor(icon: WeatherIcon): [string, string] {
  switch (icon) {
    case "moon":
    case "partlyNight":
      return ["#1B1740", "#35307A"];
    case "sun":
      return ["#2B5FD9", "#5BA2F0"];
    case "partly":
      return ["#3A66C9", "#6C9FE0"];
    case "rain":
      return ["#2E3A5C", "#4B5C88"];
    case "storm":
      return ["#241A4D", "#4A3A8C"];
    case "snow":
      return ["#476A9F", "#8DB3E2"];
    default:
      return ["#444F70", "#6A7696"];
  }
}

const TIP_TONE: Record<WeatherTipKind, { bg: string; fg: string; Icon: LucideIcon }> = {
  storm: { bg: "#F1ECFE", fg: "#4C1D95", Icon: CloudLightning },
  rain: { bg: "#FFF3DC", fg: "#7A4B00", Icon: Umbrella },
  snow: { bg: "#E8F1FE", fg: "#1E3A8A", Icon: CloudSnow },
  heat: { bg: "#FFE9E2", fg: "#8A2A10", Icon: Thermometer },
  cold: { bg: "#E8F1FE", fg: "#1E3A8A", Icon: Thermometer },
  wind: { bg: "#FFF3DC", fg: "#7A4B00", Icon: Wind },
};

function WeatherGlyph({
  icon,
  size,
  palette,
  strokeWidth = 1.8,
  outlined = false,
}: {
  icon: WeatherIcon;
  size: number;
  palette: "dark" | "light";
  strokeWidth?: number;
  outlined?: boolean;
}) {
  const Glyph = ICONS[icon];
  const color = outlined && FILLED.has(icon)
    ? "#A16A00"
    : (palette === "dark" ? ON_DARK : ON_LIGHT)[icon];
  return (
    <Glyph
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      fill={!outlined && FILLED.has(icon) ? color : "transparent"}
    />
  );
}

type Props = {
  teamId?: string | null;
  location?: string | null;
  /** Owners and leaders can set the workspace location. */
  canEditLocation: boolean;
};

function LocationPrompt({
  teamId,
  initialLocation,
  notFound = false,
  canRemove = false,
  standalone = false,
  onCancel,
  onSaved,
}: {
  teamId: string;
  initialLocation?: string | null;
  notFound?: boolean;
  canRemove?: boolean;
  /** In the editor sheet, the sheet header supplies the title. */
  standalone?: boolean;
  onCancel?: () => void;
  onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(initialLocation ?? "");
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const save = useMutation({
    mutationFn: (location: string | null) => api.patch(`/api/teams/${teamId}`, { location }),
    onSuccess: async (_, location) => {
      const weatherKey = ["team-weather", teamId];
      const teamKey = ["team", teamId];
      await Promise.all([
        queryClient.cancelQueries({ queryKey: weatherKey }),
        queryClient.cancelQueries({ queryKey: teamKey }),
        queryClient.cancelQueries({ queryKey: ["teams"], exact: true }),
      ]);
      queryClient.setQueryData<Team>(teamKey, (team) => team ? { ...team, location } : team);
      queryClient.setQueryData<Team[]>(["teams"], (teams) =>
        teams?.map((team) => team.id === teamId ? { ...team, location } : team),
      );
      if (location === null) {
        queryClient.setQueryData<WeatherResponse>(weatherKey, { status: "no_location" });
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: weatherKey }),
        queryClient.invalidateQueries({ queryKey: teamKey }),
        queryClient.invalidateQueries({ queryKey: ["teams"] }),
      ]);
      setConfirmingRemoval(false);
      onSaved?.();
    },
  });
  const disabled = !value.trim() || save.isPending;
  const submit = () => {
    if (disabled || confirmingRemoval) return;
    Keyboard.dismiss();
    save.mutate(value.trim());
  };

  return (
    <View style={standalone ? styles.editorBody : styles.setupCard} testID="workspace-overview-weather-setup">
      {standalone ? null : <View style={styles.setupHeader}>
        <MapPin size={20} color={PURPLE} strokeWidth={2} />
        <View style={styles.flex}>
          <AppText variant="rowTitle" color={INK} style={styles.setupTitle}>
            {notFound ? "We couldn’t find that place" : canRemove ? "Edit workspace location" : "Add your workspace location"}
          </AppText>
          <AppText variant="meta" color={MUTED} style={styles.setupBody}>
            {notFound
              ? "Try a city and state, like Orlando, FL."
              : canRemove ? "Used for your workspace’s weather forecast." : "Show the local forecast and shift tips here."}
          </AppText>
        </View>
      </View>}
      {confirmingRemoval ? (
        <View style={standalone ? styles.editorNotice : undefined}>
          <AppText variant="rowTitle" color={INK}>Remove this location?</AppText>
          <AppText variant="supporting" color={MUTED}>
            The forecast will be hidden until a location is added again.
          </AppText>
        </View>
      ) : (
        <View style={standalone ? styles.editorFields : styles.setupRow}>
          {standalone ? <AppText variant="rowTitle" color={INK}>City and state</AppText> : null}
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="City, State"
            placeholderTextColor="#9A95B3"
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            maxLength={160}
            editable={!save.isPending}
            accessibilityLabel="Workspace location"
            onSubmitEditing={submit}
            style={[styles.input, standalone && styles.editorInput]}
            testID="workspace-overview-weather-input"
          />
          <Pressable
            onPress={submit}
            disabled={disabled}
            style={[styles.saveButton, disabled ? styles.saveDisabled : null]}
            accessibilityRole="button"
            accessibilityLabel="Save location"
            testID="workspace-overview-weather-save"
          >
            {save.isPending ? (
              <ActivityIndicator size="small" color={WHITE} />
            ) : (
              <AppText variant="meta" color={WHITE} style={styles.saveLabel}>
                {standalone ? "Save changes" : "Save"}
              </AppText>
            )}
          </Pressable>
        </View>
      )}
      {canRemove ? (
        <View style={[styles.locationActions, standalone && styles.editorActions]}>
          {onCancel || confirmingRemoval ? (
            <Pressable
              style={styles.locationAction}
              disabled={save.isPending}
              onPress={() => {
                if (confirmingRemoval) {
                  setConfirmingRemoval(false);
                  save.reset();
                } else {
                  Keyboard.dismiss();
                  onCancel?.();
                }
              }}
              accessibilityRole="button"
              testID="workspace-overview-weather-location-cancel"
            >
              <AppText variant="rowTitle" color={MUTED}>Cancel</AppText>
            </Pressable>
          ) : null}
          <Pressable
            style={styles.locationAction}
            disabled={save.isPending}
            onPress={() => {
              if (confirmingRemoval) save.mutate(null);
              else {
                Keyboard.dismiss();
                save.reset();
                setConfirmingRemoval(true);
              }
            }}
            accessibilityRole="button"
            testID={confirmingRemoval ? "workspace-overview-weather-confirm-remove" : "workspace-overview-weather-remove"}
          >
            {confirmingRemoval && save.isPending
              ? <ActivityIndicator size="small" color="#B42318" />
              : <AppText variant="rowTitle" color="#B42318">{confirmingRemoval ? "Remove" : "Remove location"}</AppText>}
          </Pressable>
        </View>
      ) : null}
      {save.isError ? (
        <AppText variant="meta" color="#B42318" style={styles.setupBody}>
          {confirmingRemoval ? "Couldn’t remove the location. Please try again." : "Couldn’t save the location. Please try again."}
        </AppText>
      ) : null}
    </View>
  );
}

function Tip({ tip }: { tip: NonNullable<Weather["tip"]> }) {
  const tone = TIP_TONE[tip.kind];
  return (
    <View
      style={[styles.tip, { backgroundColor: tone.bg }]}
      testID="workspace-overview-weather-tip"
    >
      <tone.Icon size={16} color={tone.fg} strokeWidth={2} />
      <AppText variant="meta" color={tone.fg} style={styles.tipText}>
        {tip.text}
      </AppText>
    </View>
  );
}

function Detail({
  Icon,
  label,
  value,
}: {
  Icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detail}>
      <Icon size={18} color={PURPLE} strokeWidth={2} />
      <View style={styles.flex}>
        <AppText variant="meta" color={MUTED} style={styles.detailLabel}>
          {label}
        </AppText>
        <AppText variant="rowTitle" color={INK} style={styles.detailValue} numberOfLines={1}>
          {value}
        </AppText>
      </View>
    </View>
  );
}

function uvLabel(uv: number) {
  if (uv <= 2) return `${uv} \u00B7 Low`;
  if (uv <= 5) return `${uv} \u00B7 Moderate`;
  if (uv <= 7) return `${uv} \u00B7 High`;
  return `${uv} \u00B7 Very high`;
}

function WeatherSheet({
  weather, onClose, teamId, location, canEditLocation,
}: {
  weather: Weather;
  onClose: () => void;
  teamId: string;
  location?: string | null;
  canEditLocation: boolean;
}) {
  const [editingLocation, setEditingLocation] = useState(false);
  if (canEditLocation && editingLocation) {
    const backToForecast = () => {
      Keyboard.dismiss();
      setEditingLocation(false);
    };
    return (
      <AlenioBottomSheet
        title="Workspace location"
        subtitle="Weather settings"
        onClose={backToForecast}
        showCloseButton
        testID="workspace-overview-weather-location-editor"
      >
        <LocationPrompt
          teamId={teamId}
          initialLocation={location ?? weather.placeName}
          canRemove
          standalone
          onCancel={backToForecast}
          onSaved={onClose}
        />
      </AlenioBottomSheet>
    );
  }

  const { current } = weather;
  const [from, to] = gradientFor(current.icon);
  const allLow = Math.min(...weather.days.map((d) => d.low));
  const allHigh = Math.max(...weather.days.map((d) => d.high));
  const span = Math.max(1, allHigh - allLow);

  return (
    <AlenioBottomSheet
      title="Weather"
      subtitle={weather.placeName}
      subtitleContent={canEditLocation ? (
        <Pressable
          style={styles.editLocation}
          onPress={() => setEditingLocation(true)}
          hitSlop={{ top: 5, bottom: 8, left: 4, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel={`${weather.placeName}, edit weather location`}
          testID="workspace-overview-weather-edit-location"
        >
          <AppText variant="meta" color={MUTED} style={styles.editLocationLabel} numberOfLines={2}>
            {weather.placeName}
          </AppText>
          <Pencil size={12} color={PURPLE} strokeWidth={1.8} />
        </Pressable>
      ) : null}
      onClose={onClose}
      showCloseButton
      showScrollIndicator
      bodyHeightRatio={0.78}
      testID="workspace-overview-weather-sheet"
    >
      <View style={styles.sheetBody}>
        <View style={styles.hero}>
          <LinearGradient
            colors={[from, to]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <WeatherGlyph icon={current.icon} size={56} palette="dark" strokeWidth={1.6} />
          <View style={styles.heroCopy}>
            <AppText variant="pageTitle" color={WHITE} style={styles.heroTemp}>
              {current.temp}&deg;
            </AppText>
            <AppText variant="rowTitle" color={WHITE} style={styles.heroCondition}>
              {current.condition}
            </AppText>
            <AppText variant="meta" color="rgba(255,255,255,0.8)" style={styles.heroSub}>
              Feels like {current.feelsLike}&deg; &middot; H {weather.high}&deg; L {weather.low}&deg;
            </AppText>
          </View>
        </View>

        {weather.tip ? <Tip tip={weather.tip} /> : null}

        <View style={styles.section}>
          <AppText variant="rowTitle" color={INK} style={styles.sectionTitle}>
            Next 24 hours
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hourScroll}
          >
            {weather.hours.map((hour, index) => (
              <View key={`${hour.label}-${index}`} style={styles.hourCell}>
                <AppText variant="meta" color={MUTED} style={styles.hourLabel}>
                  {hour.label}
                </AppText>
                <WeatherGlyph icon={hour.icon} size={24} palette="light" />
                <AppText variant="meta" color={INK} style={styles.hourTemp}>
                  {hour.temp}&deg;
                </AppText>
                <AppText
                  variant="meta"
                  color={hour.precipChance >= 30 ? "#2563EB" : "transparent"}
                  style={styles.hourRain}
                >
                  {hour.precipChance}%
                </AppText>
              </View>
            ))}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <AppText variant="rowTitle" color={INK} style={styles.sectionTitle}>
            {weather.days.length}-day forecast
          </AppText>
          {weather.days.map((day, index) => {
            const left = ((day.low - allLow) / span) * 100;
            const width = Math.max(8, ((day.high - day.low) / span) * 100);
            return (
              <View
                key={`${day.label}-${index}`}
                style={[styles.dayRow, index > 0 ? styles.dayDivider : null]}
              >
                <AppText variant="rowTitle" color={INK} style={styles.dayLabel}>
                  {day.label}
                </AppText>
                <WeatherGlyph icon={day.icon} size={22} palette="light" />
                <AppText
                  variant="meta"
                  color={day.precipChance >= 30 ? "#2563EB" : "transparent"}
                  style={styles.dayRain}
                >
                  {day.precipChance}%
                </AppText>
                <AppText variant="meta" color={MUTED} style={styles.dayTemp}>
                  {day.low}&deg;
                </AppText>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.bar,
                      { left: `${left}%`, width: `${Math.min(width, 100 - left)}%` },
                    ]}
                  />
                </View>
                <AppText variant="meta" color={INK} style={[styles.dayTemp, styles.dayHigh]}>
                  {day.high}&deg;
                </AppText>
              </View>
            );
          })}
        </View>

        <View style={styles.details}>
          <Detail Icon={Thermometer} label="Feels like" value={`${current.feelsLike}\u00B0`} />
          <Detail Icon={Droplets} label="Humidity" value={`${current.humidity}%`} />
          <Detail
            Icon={Wind}
            label="Wind"
            value={`${current.wind} ${weather.windUnit}${current.gust > current.wind + 5 ? ` \u00B7 gusts ${current.gust}` : ""}`}
          />
          <Detail Icon={Umbrella} label="Chance of rain" value={`${weather.rainChance}%`} />
          {weather.uvMax != null ? (
            <Detail Icon={TriangleAlert} label="UV index" value={uvLabel(weather.uvMax)} />
          ) : null}
          {weather.sunrise ? <Detail Icon={Sunrise} label="Sunrise" value={weather.sunrise} /> : null}
          {weather.sunset ? <Detail Icon={Sunset} label="Sunset" value={weather.sunset} /> : null}
        </View>
      </View>
    </AlenioBottomSheet>
  );
}

export function WorkspaceOverviewWeather({ teamId, location, canEditLocation }: Props) {
  const [open, setOpen] = useState<"forecast" | "location" | null>(null);
  const query = useQuery({
    queryKey: ["team-weather", teamId],
    queryFn: () => api.get<WeatherResponse>(`/api/teams/${teamId}/weather`),
    enabled: !!teamId,
    staleTime: 10 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
  });

  const data = query.data;
  if (!teamId || query.isPending) return null;

  const weather = data?.status === "ok" ? data.weather : null;
  const notFound = data?.status === "location_not_found";
  const needsLocation = data?.status === "no_location";
  const canRemove = notFound || (!needsLocation && !!location);
  const canSetLocation = canEditLocation && (needsLocation || canRemove);
  if (!weather && !canSetLocation) return null;

  const locationTitle = needsLocation ? "Add workspace location" : "Edit workspace location";
  const close = () => setOpen(null);
  return (
    <>
      <Pressable
        onPress={() => setOpen(weather ? "forecast" : "location")}
        style={styles.headerTrigger}
        accessibilityRole="button"
        accessibilityLabel={weather
          ? `Weather in ${weather.placeName}: ${weather.current.temp} degrees, ${weather.current.condition}`
          : locationTitle}
        accessibilityHint={weather ? "Opens the forecast" : undefined}
        testID="workspace-overview-weather"
      >
        <View style={styles.headerRow}>
          <View pointerEvents="none" style={styles.headerDivider} />
          {weather ? (
            <>
              <WeatherGlyph icon={weather.current.icon} size={17} palette="light" outlined />
              <View style={styles.headerWeatherCopy}>
                <AppText variant="rowTitle" color={workspaceColors.light.ink} style={styles.headerTemp}>
                  {weather.current.temp}&deg;
                </AppText>
                <AppText variant="meta" color={workspaceColors.light.secondary} numberOfLines={1}>
                  {weather.placeName}
                </AppText>
              </View>
            </>
          ) : needsLocation ? (
            <>
              <CloudSun size={17} color={workspaceColors.light.accent} strokeWidth={1.8} />
              <View style={styles.headerWeatherCopy}>
                <AppText variant="rowTitle" color={workspaceColors.light.plum} style={styles.headerWeatherLabel} numberOfLines={1}>
                  Weather
                </AppText>
                <AppText variant="meta" color={workspaceColors.light.secondary} numberOfLines={1}>
                  Add location
                </AppText>
              </View>
            </>
          ) : (
            <>
              <MapPin size={16} color={workspaceColors.light.accent} strokeWidth={1.8} />
              <AppText variant="meta" color={workspaceColors.light.plum} style={styles.headerLocationRepair} numberOfLines={2}>
                Edit location
              </AppText>
            </>
          )}
          <ChevronRight size={13} color={workspaceColors.light.muted} strokeWidth={1.8} />
        </View>
      </Pressable>
      {open === "forecast" && weather ? (
        <WeatherSheet
          weather={weather}
          teamId={teamId}
          location={location}
          canEditLocation={canEditLocation}
          onClose={close}
        />
      ) : null}
      {open === "location" && canEditLocation ? (
        <AlenioBottomSheet
          title={locationTitle}
          subtitle={notFound ? "We couldn’t find that place. Try a city and state." : "Used for your workspace’s weather forecast."}
          onClose={close}
          showCloseButton
          testID="workspace-overview-weather-location-editor"
        >
          <LocationPrompt
            key={`${teamId}:${location ?? ""}:${data?.status ?? ""}`}
            teamId={teamId}
            initialLocation={needsLocation ? null : location}
            canRemove={canRemove}
            standalone
            onCancel={close}
            onSaved={close}
          />
        </AlenioBottomSheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  headerTrigger: {
    flexShrink: 1,
    maxWidth: "48%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    gap: 7,
    paddingLeft: 1,
  },
  headerDivider: {
    width: StyleSheet.hairlineWidth,
    alignSelf: "stretch",
    marginVertical: 5,
    marginRight: 2,
    backgroundColor: workspaceColors.light.track,
  },
  headerWeatherCopy: {
    flexShrink: 1,
    minWidth: 0,
    width: 104,
  },
  headerLocationRepair: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: 104,
  },
  headerWeatherLabel: {
    lineHeight: 24,
  },
  headerTemp: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  tipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
  },

  sheetBody: { gap: 16, paddingBottom: 8 },
  hero: {
    borderRadius: 20,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 18,
    backgroundColor: "#2E2A6B",
  },
  heroCopy: { flex: 1, minWidth: 0, gap: 2 },
  heroTemp: {
    fontSize: 46,
    lineHeight: 50,
    fontWeight: "800",
  },
  heroCondition: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "700",
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  section: { gap: 8 },
  sectionTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
  },
  hourScroll: { gap: 6, paddingRight: 8 },
  hourCell: {
    width: 54,
    alignItems: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "#F8F7FC",
  },
  hourLabel: { fontSize: 11, fontWeight: "600" },
  hourTemp: { fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  hourRain: { fontSize: 10, fontWeight: "700" },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 40,
  },
  dayDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: BORDER,
  },
  dayLabel: { width: 48, fontSize: 14, fontWeight: "700" },
  dayRain: { width: 32, fontSize: 11, fontWeight: "700", textAlign: "right" },
  dayTemp: {
    width: 30,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  dayHigh: { fontWeight: "800" },
  track: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#ECE9F6",
  },
  bar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderRadius: 3,
    backgroundColor: PURPLE,
  },
  details: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  detail: {
    flexBasis: "48%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  detailLabel: { fontSize: 11, lineHeight: 14 },
  detailValue: { fontSize: 14, lineHeight: 18, fontWeight: "700" },

  setupCard: {
    width: "100%",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: WHITE,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  setupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  setupTitle: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "700",
  },
  setupBody: {
    fontSize: 12,
    lineHeight: 16,
  },
  editLocation: {
    minHeight: 24,
    maxWidth: "100%",
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  editLocationLabel: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
  editorBody: { gap: 12, paddingTop: 4, paddingBottom: 8 },
  editorFields: { gap: 10 },
  editorInput: { flex: 0, height: 48 },
  editorNotice: { gap: 5, padding: 14, borderRadius: 14, backgroundColor: "#FAF9FD" },
  locationActions: { flexDirection: "row", justifyContent: "flex-end", gap: 12, flexWrap: "wrap" },
  editorActions: { justifyContent: "space-between", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: BORDER },
  locationAction: { minHeight: 44, paddingHorizontal: 6, justifyContent: "center" },
  setupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    fontSize: 15,
    color: INK,
    backgroundColor: "#FAF9FD",
  },
  saveButton: {
    height: 40,
    minWidth: 64,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: PURPLE,
  },
  saveDisabled: {
    opacity: 0.45,
  },
  saveLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
});
