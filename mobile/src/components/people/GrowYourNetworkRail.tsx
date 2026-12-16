import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { X } from "lucide-react-native";
import { toast } from "burnt";
import { api } from "@/lib/api/api";
import { connectionRequestErrorMessage } from "@/lib/connection-request-error";
import {
  connectionRequestOutcome,
  type ConnectionRequestOutcome,
} from "@/lib/connection-request-outcome";
import type {
  ConnectionRequestResponse,
  ConnectionSuggestion,
  ConnectionSuggestionDismissalResponse,
} from "@/lib/types";
import { SuggestionPersonCard } from "@/components/people/SuggestionPersonCard";
import { colors } from "@/theme";

const DISMISS_KEY = "alenio.grow-your-network.dismissed";
const SUGGESTIONS_KEY = ["connection-suggestions", "feed-rail"] as const;

/**
 * Compact rail of real connection suggestions under the Network Welcome Post.
 * Hidden when dismissed or when the API returns no eligible people.
 */
export function GrowYourNetworkRail({
  contentInsetLeft,
  contentInsetRight,
}: {
  contentInsetLeft: number;
  contentInsetRight: number;
}) {
  const queryClient = useQueryClient();
  const [sectionHidden, setSectionHidden] = useState<boolean | null>(null);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<
    Record<string, ConnectionRequestOutcome>
  >({});

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(DISMISS_KEY).then((value) => {
      if (!active) return;
      setSectionHidden(value === "1");
    });
    return () => {
      active = false;
    };
  }, []);

  const suggestionsQuery = useQuery({
    queryKey: SUGGESTIONS_KEY,
    queryFn: () =>
      api.get<ConnectionSuggestion[]>(
        "/api/connections/suggestions?limit=12",
      ),
    enabled: sectionHidden === false,
    staleTime: 60_000,
  });

  const suggestions = (suggestionsQuery.data ?? []).filter(
    (row) => !row.connectionStatus || row.connectionStatus === "none",
  );

  const connectMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post<ConnectionRequestResponse>("/api/connections/request", {
        userId,
      }),
    onMutate: (userId) => setConnectingId(userId),
    onSuccess: (response, userId) => {
      const outcome = connectionRequestOutcome(response);
      setOutcomes((current) => ({ ...current, [userId]: outcome }));
      toast({ title: outcome.toastTitle, preset: "done" });
      void queryClient.invalidateQueries({
        queryKey: ["connection-suggestions"],
      });
      void queryClient.invalidateQueries({ queryKey: ["connections"] });
    },
    onError: (error: unknown) => {
      toast({
        title: connectionRequestErrorMessage(error),
        preset: "error",
      });
    },
    onSettled: () => setConnectingId(null),
  });

  const dismissPersonMutation = useMutation({
    mutationFn: (userId: string) =>
      api.post<ConnectionSuggestionDismissalResponse>(
        "/api/connections/suggestions/dismiss",
        { userId },
      ),
    onMutate: async (userId) => {
      await queryClient.cancelQueries({ queryKey: ["connection-suggestions"] });
      queryClient.setQueriesData<ConnectionSuggestion[]>(
        { queryKey: ["connection-suggestions"] },
        (current) =>
          current?.filter((suggestion) => suggestion.person.id !== userId),
      );
    },
    onError: () => {
      toast({ title: "Couldn’t dismiss suggestion", preset: "error" });
      void queryClient.invalidateQueries({
        queryKey: ["connection-suggestions"],
      });
    },
  });

  const dismissSection = () => {
    setSectionHidden(true);
    void AsyncStorage.setItem(DISMISS_KEY, "1");
  };

  if (sectionHidden !== false) return null;
  if (suggestionsQuery.isLoading) return null;
  if (suggestions.length === 0) return null;

  const pad = {
    paddingLeft: contentInsetLeft,
    paddingRight: contentInsetRight,
  };

  return (
    <View style={styles.wrap} testID="grow-your-network-rail">
      <View style={[styles.head, pad]}>
        <View style={styles.headCopy}>
          <Text style={styles.title}>Grow your network</Text>
          <Text style={styles.subtitle}>People you may know</Text>
        </View>
        <Pressable
          onPress={dismissSection}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Dismiss grow your network"
          style={styles.dismiss}
          testID="grow-your-network-dismiss"
        >
          <X size={16} color="#94A3B8" strokeWidth={2.2} />
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.rail,
          { paddingLeft: contentInsetLeft, paddingRight: contentInsetRight },
        ]}
        testID="grow-your-network-scroll"
      >
        {suggestions.map((suggestion) => (
          <SuggestionPersonCard
            key={suggestion.person.id}
            suggestion={suggestion}
            outcome={outcomes[suggestion.person.id]}
            connecting={connectingId === suggestion.person.id}
            connectDisabled={
              connectingId != null && connectingId !== suggestion.person.id
            }
            dismissDisabled={dismissPersonMutation.isPending}
            onOpen={() =>
              router.push({
                pathname: "/person",
                params: { userId: suggestion.person.id },
              })
            }
            onConnect={() => connectMutation.mutate(suggestion.person.id)}
            onDismiss={() =>
              dismissPersonMutation.mutate(suggestion.person.id)
            }
          />
        ))}
      </ScrollView>
      <View style={styles.rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: "#FFFFFF",
    paddingTop: 12,
    paddingBottom: 4,
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 10,
  },
  headCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
    color: colors.textPrimary,
    letterSpacing: -0.1,
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.textMuted,
  },
  dismiss: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  rail: {
    flexDirection: "row",
    gap: 10,
    paddingBottom: 12,
  },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#E8ECF2",
  },
});
