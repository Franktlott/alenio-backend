/**
 * Workspace weather for the Overview row. Uses Open-Meteo (free, no API key):
 * geocode the workspace's free-text location, then fetch current + hourly + daily.
 * Results are cached in memory so the app never hammers the upstream service.
 */

export type WeatherIcon =
  | "sun"
  | "moon"
  | "partly"
  | "partlyNight"
  | "cloud"
  | "fog"
  | "rain"
  | "storm"
  | "snow";

export type WeatherTip = {
  kind: "storm" | "rain" | "snow" | "heat" | "cold" | "wind";
  text: string;
};

export type WorkspaceWeather = {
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
  /** Chance of precipitation today (max over the day), 0-100. */
  rainChance: number;
  uvMax: number | null;
  sunrise: string | null;
  sunset: string | null;
  /** Next 24 hours starting now. */
  hours: Array<{
    label: string;
    temp: number;
    icon: WeatherIcon;
    precipChance: number;
  }>;
  /** Today + the next days. */
  days: Array<{
    label: string;
    high: number;
    low: number;
    icon: WeatherIcon;
    precipChance: number;
  }>;
  tip: WeatherTip | null;
};

export type WorkspaceWeatherResult =
  | { status: "ok"; weather: WorkspaceWeather }
  | { status: "no_location" }
  | { status: "location_not_found" }
  | { status: "unavailable" };

const GEOCODE_TTL_MS = 24 * 60 * 60 * 1000;
const FORECAST_TTL_MS = 30 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;

export function weatherIconFor(code: number, isDay = true): WeatherIcon {
  if (code === 0 || code === 1) return isDay ? "sun" : "moon";
  if (code === 2) return isDay ? "partly" : "partlyNight";
  if (code === 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  return "cloud";
}

export function weatherConditionFor(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 95) return "Thunderstorms";
  return "Cloudy";
}

/** "2026-12-11T14:00" -> "2 PM" (the string is already in the place's local time). */
export function hourLabel(isoLocal: string): string {
  const hour = Number(isoLocal.slice(11, 13));
  if (!Number.isFinite(hour)) return "";
  const suffix = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve} ${suffix}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** "2026-12-11" -> "Fri" (calendar math only, no timezone involved). */
export function dayLabel(isoDate: string, index: number): string {
  if (index === 0) return "Today";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return "";
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
}

/** "2026-12-11T06:42" -> "6:42 AM". */
export function clockLabel(isoLocal: string | undefined): string | null {
  if (!isoLocal) return null;
  const hour = Number(isoLocal.slice(11, 13));
  const minutes = isoLocal.slice(14, 16);
  if (!Number.isFinite(hour) || minutes.length !== 2) return null;
  const suffix = hour >= 12 ? "PM" : "AM";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${twelve}:${minutes} ${suffix}`;
}

type HourPoint = {
  label: string;
  tempF: number;
  icon: WeatherIcon;
  precipChance: number;
  gustMph: number;
};

/** Pure rules: the single most useful "what it means for the shift" line. */
export function weatherTip(input: {
  hours: HourPoint[];
  highF: number;
  lowF: number;
}): WeatherTip | null {
  const { hours, highF, lowF } = input;
  const firstWhere = (predicate: (hour: HourPoint) => boolean) =>
    hours.find(predicate);
  const when = (hour: HourPoint, index: number) =>
    index === 0 ? "now" : `from ${hour.label}`;
  const at = (predicate: (hour: HourPoint) => boolean) => {
    const index = hours.findIndex(predicate);
    return index === -1 ? null : { hour: hours[index]!, index };
  };

  const storm = at((h) => h.icon === "storm" && h.precipChance >= 30);
  if (storm) {
    return {
      kind: "storm",
      text: `Thunderstorms ${when(storm.hour, storm.index)} \u2014 secure outdoor items and plan for delays.`,
    };
  }
  const snow = at((h) => h.icon === "snow" && h.precipChance >= 40);
  if (snow) {
    return {
      kind: "snow",
      text: `Snow ${when(snow.hour, snow.index)} \u2014 watch for slick entrances and slower deliveries.`,
    };
  }
  const rain = at((h) => h.icon === "rain" && h.precipChance >= 50);
  if (rain) {
    return {
      kind: "rain",
      text: `Rain ${when(rain.hour, rain.index)} \u2014 expect wet floors and slower foot traffic.`,
    };
  }
  if (highF >= 90) {
    return {
      kind: "heat",
      text: `Hot today (high ${Math.round(highF)}\u00B0) \u2014 remind the team to take water breaks.`,
    };
  }
  if (lowF <= 28 || (firstWhere(() => true)?.tempF ?? 99) <= 25) {
    return {
      kind: "cold",
      text: "Freezing temperatures \u2014 check entrances and walkways for ice.",
    };
  }
  const wind = at((h) => h.gustMph >= 35);
  if (wind) {
    return {
      kind: "wind",
      text: `Strong gusts ${when(wind.hour, wind.index)} \u2014 secure signs and outdoor displays.`,
    };
  }
  return null;
}

type CacheEntry<T> = { value: T; expiresAt: number };
const geocodeCache = new Map<string, CacheEntry<Place | null>>();
const forecastCache = new Map<string, CacheEntry<WorkspaceWeather>>();

type Place = {
  name: string;
  latitude: number;
  longitude: number;
  countryCode: string;
};

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`weather upstream ${response.status}`);
  return response.json();
}

async function geocode(location: string): Promise<Place | null> {
  const key = location.trim().toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const [cityPart, ...rest] = location.split(",").map((part) => part.trim());
  const hint = rest.join(" ").toLowerCase();
  const url =
    "https://geocoding-api.open-meteo.com/v1/search?count=10&language=en&format=json&name=" +
    encodeURIComponent(cityPart ?? location);
  const body = (await getJson(url)) as {
    results?: Array<{
      name: string;
      latitude: number;
      longitude: number;
      country_code?: string;
      country?: string;
      admin1?: string;
      population?: number;
    }>;
  };
  const results = body.results ?? [];
  const matchesHint = (r: (typeof results)[number]) =>
    !!hint &&
    [r.admin1, r.country, r.country_code]
      .filter((v): v is string => !!v)
      .some((v) => {
        const value = v.toLowerCase();
        return hint.includes(value) || value.includes(hint) || hint.split(/\s+/).includes(value);
      });
  const pick =
    results.find(matchesHint) ??
    // US state abbreviations like "PA" are not in admin1; prefer a US result then.
    (/\b[a-z]{2}\b/i.test(hint) ? results.find((r) => r.country_code === "US") : undefined) ??
    results[0];
  const place: Place | null = pick
    ? {
        name: pick.name,
        latitude: pick.latitude,
        longitude: pick.longitude,
        countryCode: pick.country_code ?? "",
      }
    : null;
  geocodeCache.set(key, { value: place, expiresAt: Date.now() + GEOCODE_TTL_MS });
  return place;
}

const toF = (value: number, unit: "F" | "C") =>
  unit === "F" ? value : (value * 9) / 5 + 32;
const toMph = (value: number, unit: "F" | "C") =>
  unit === "F" ? value : value * 0.621371;

async function forecast(place: Place): Promise<WorkspaceWeather> {
  const unit: "F" | "C" = place.countryCode === "US" ? "F" : "C";
  const key = `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}:${unit}`;
  const cached = forecastCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_gusts_10m",
    hourly: "temperature_2m,weather_code,precipitation_probability,wind_gusts_10m,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset",
    temperature_unit: unit === "F" ? "fahrenheit" : "celsius",
    wind_speed_unit: unit === "F" ? "mph" : "kmh",
    timezone: "auto",
    forecast_days: "7",
  });
  const body = (await getJson(
    `https://api.open-meteo.com/v1/forecast?${params.toString()}`,
  )) as {
    current?: {
      time: string;
      temperature_2m: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      weather_code: number;
      is_day?: number;
      wind_speed_10m?: number;
      wind_gusts_10m?: number;
    };
    hourly?: {
      time: string[];
      temperature_2m: number[];
      weather_code: number[];
      precipitation_probability: Array<number | null>;
      wind_gusts_10m: number[];
      is_day?: number[];
    };
    daily?: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: Array<number | null>;
      uv_index_max?: Array<number | null>;
      sunrise?: string[];
      sunset?: string[];
    };
  };
  const { current, hourly, daily } = body;
  if (!current || !hourly || !daily) throw new Error("weather upstream shape");

  const nowHour = current.time.slice(0, 13);
  let start = hourly.time.findIndex((t) => t.slice(0, 13) === nowHour);
  if (start < 0) start = 0;
  const isDay = current.is_day !== 0;

  const hourIcon = (i: number) =>
    weatherIconFor(hourly.weather_code[i] ?? 0, hourly.is_day?.[i] !== 0);

  const upcoming: HourPoint[] = [];
  const hours: WorkspaceWeather["hours"] = [];
  for (let i = start; i < Math.min(hourly.time.length, start + 24); i += 1) {
    const label = i === start ? "Now" : hourLabel(hourly.time[i]!);
    hours.push({
      label,
      temp: Math.round(hourly.temperature_2m[i] ?? 0),
      icon: hourIcon(i),
      precipChance: hourly.precipitation_probability[i] ?? 0,
    });
    if (i < start + 12) {
      upcoming.push({
        label,
        tempF: toF(hourly.temperature_2m[i] ?? 0, unit),
        icon: weatherIconFor(hourly.weather_code[i] ?? 0),
        precipChance: hourly.precipitation_probability[i] ?? 0,
        gustMph: toMph(hourly.wind_gusts_10m[i] ?? 0, unit),
      });
    }
  }

  const days: WorkspaceWeather["days"] = daily.time.map((date, i) => ({
    label: dayLabel(date, i),
    high: Math.round(daily.temperature_2m_max[i] ?? 0),
    low: Math.round(daily.temperature_2m_min[i] ?? 0),
    icon: weatherIconFor(daily.weather_code[i] ?? 0),
    precipChance: daily.precipitation_probability_max[i] ?? 0,
  }));

  const high = daily.temperature_2m_max[0] ?? current.temperature_2m;
  const low = daily.temperature_2m_min[0] ?? current.temperature_2m;

  const weather: WorkspaceWeather = {
    placeName: place.name,
    unit,
    windUnit: unit === "F" ? "mph" : "km/h",
    isDay,
    current: {
      temp: Math.round(current.temperature_2m),
      feelsLike: Math.round(current.apparent_temperature ?? current.temperature_2m),
      condition: weatherConditionFor(current.weather_code),
      icon: weatherIconFor(current.weather_code, isDay),
      humidity: Math.round(current.relative_humidity_2m ?? 0),
      wind: Math.round(current.wind_speed_10m ?? 0),
      gust: Math.round(current.wind_gusts_10m ?? 0),
    },
    high: Math.round(high),
    low: Math.round(low),
    rainChance: daily.precipitation_probability_max[0] ?? 0,
    uvMax:
      daily.uv_index_max?.[0] != null ? Math.round(daily.uv_index_max[0]!) : null,
    sunrise: clockLabel(daily.sunrise?.[0]),
    sunset: clockLabel(daily.sunset?.[0]),
    hours,
    days,
    tip: weatherTip({ hours: upcoming, highF: toF(high, unit), lowF: toF(low, unit) }),
  };
  forecastCache.set(key, { value: weather, expiresAt: Date.now() + FORECAST_TTL_MS });
  return weather;
}

export async function getWorkspaceWeather(
  location: string | null | undefined,
): Promise<WorkspaceWeatherResult> {
  const text = location?.trim();
  if (!text) return { status: "no_location" };
  try {
    const place = await geocode(text);
    if (!place) return { status: "location_not_found" };
    return { status: "ok", weather: await forecast(place) };
  } catch (error) {
    console.warn("[weather] unavailable", error instanceof Error ? error.message : error);
    return { status: "unavailable" };
  }
}
