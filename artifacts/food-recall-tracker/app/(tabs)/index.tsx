import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AllergenInsights } from '@/components/AllergenInsights';
import { ClearCartLogo } from '@/components/ClearCartLogo';
import { FamilyCheck } from '@/components/FamilyCheck';
import { FdaFreshnessNotice } from '@/components/FdaFreshnessNotice';
import { HealthDietInsights } from '@/components/HealthInsights';
import { PossiblyRelatedRecalls } from '@/components/PossiblyRelatedRecalls';
import { ProduceRecallVerdict } from '@/components/ProduceRecallVerdict';
import { RecallCard } from '@/components/RecallCard';
import { RecallRelevanceNotice } from '@/components/RecallRelevanceNotice';
import { RecentNewsSection } from '@/components/RecentNewsSection';
import { RecallNewsDebug } from '@/components/RecallNewsDebug';
import {
  RecallResultPanels,
  RecallResultTabBar,
  useRecallResultSwipe,
  type RecallResultTab,
} from '@/components/RecallResultTabBar';
import { useColors } from '@/hooks/useColors';
import { searchFoodRecalls } from '@/services/recallApi';
import { RECALL_SEARCH_QUERY_VERSION } from '@/services/recallSearch';
import { shouldRefetchNewsOnTab } from '@/services/recallTabNavigation';
import type { RecallNewsDiagnostics, RecallSearchResult } from '@/types/recall';

const FSIS_RECALLS_URL = 'https://www.fsis.usda.gov/recalls';

const EMPTY_NEWS_DIAGNOSTICS: RecallNewsDiagnostics = {
  requestUrl: null,
  httpStatus: null,
  rawArticleCount: null,
  filteredArticleCount: null,
  error: null,
};
function formatUpdatedAt(date: string) {
  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) return 'Unknown';
  return parsedDate.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const {
    searchPrefill: searchPrefillParam,
    autoSearch: autoSearchParam,
  } = useLocalSearchParams<{
    searchPrefill?: string | string[];
    autoSearch?: string | string[];
  }>();
  const searchPrefill = Array.isArray(searchPrefillParam)
    ? searchPrefillParam[0]
    : searchPrefillParam;
  const autoSearch = Array.isArray(autoSearchParam)
    ? autoSearchParam[0]
    : autoSearchParam;
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [term, setTerm] = useState<string>(searchPrefill ?? '');
  const [submittedTerm, setSubmittedTerm] = useState<string>('');
  const [activeResultTab, setActiveResultTab] = useState<RecallResultTab>('fda');
  const [newsDiagnostics, setNewsDiagnostics] =
    useState<RecallNewsDiagnostics>(EMPTY_NEWS_DIAGNOSTICS);
  const [newsLoading, setNewsLoading] = useState(false);
  const swipeHandlers = useRecallResultSwipe(activeResultTab, setActiveResultTab);
  const topPadding = Platform.OS === 'web' ? Math.max(insets.top, 67) : insets.top;

  useEffect(() => {
    const nextTerm = searchPrefill?.trim();
    if (!nextTerm) return;

    setTerm(nextTerm);
    setSubmittedTerm(autoSearch === 'true' ? nextTerm : '');
    setActiveResultTab('fda');
    setNewsDiagnostics(EMPTY_NEWS_DIAGNOSTICS);
    router.setParams({ searchPrefill: undefined, autoSearch: undefined });
  }, [autoSearch, router, searchPrefill]);

  const recallQueryKey = ['food-recalls', RECALL_SEARCH_QUERY_VERSION, submittedTerm] as const;
  const { data, error, isFetching, isError, refetch } = useQuery<RecallSearchResult, Error>({
    queryKey: recallQueryKey,
    queryFn: async () => {
      setNewsLoading(true);
      try {
        const queryState = queryClient.getQueryState(recallQueryKey);
        console.log('[RecallNews] React Query queryFn entered', {
          term: submittedTerm,
          queryStatus: queryState?.status ?? null,
          fetchStatus: queryState?.fetchStatus ?? null,
          hasCachedData: queryState?.data !== undefined,
          staleTimeMs: 0,
        });

        const result = await searchFoodRecalls(
          submittedTerm,
          {},
          setNewsDiagnostics,
          (newsData) => {
            // Update the React Query cache with the background news
            queryClient.setQueryData(recallQueryKey, (oldData: any) => {
              if (!oldData) return oldData;
              return {
                ...oldData,
                recentNews: newsData.articles,
                newsUnavailable: newsData.unavailable,
              };
            });
            setNewsLoading(false);
          }
        );

        if (result.recentNews?.length || result.newsUnavailable) {
          setNewsLoading(false);
        }

        setNewsDiagnostics(result.newsDiagnostics ?? EMPTY_NEWS_DIAGNOSTICS);
        return result;
      } catch (error) {
        setNewsLoading(false);
        throw error;
      }
    },
    enabled: submittedTerm.length > 0,
    staleTime: 0,
    retry: false,
  });
  const recalls = Array.isArray(data?.recalls) ? data.recalls : [];
  const relatedRecalls = Array.isArray(data?.relatedRecalls) ? data.relatedRecalls : [];
  const recallCount = recalls.length;
  const lastUpdated = data?.lastUpdated ?? new Date().toISOString();
  const recentNews = data?.recentNews ?? [];
  const newsUnavailable = data?.newsUnavailable === true;

  const handleSearch = async () => {
    console.log(`[RecallNews] search submit handler entered term=${term}`);
    const nextTerm = term.trim();
    if (!nextTerm) {
      console.log('[RecallNews] search submit skipped: empty term');
      return;
    }
    const cachedQueryState = queryClient.getQueryState([
      'food-recalls',
      RECALL_SEARCH_QUERY_VERSION,
      nextTerm,
    ]);
    console.log('[RecallNews] search submit accepted', {
      term: nextTerm,
      sameAsSubmittedTerm: nextTerm === submittedTerm,
      reactQueryHasCachedData: cachedQueryState?.data !== undefined,
      reactQueryCacheAgeMs: cachedQueryState?.dataUpdatedAt
        ? Math.max(0, Date.now() - cachedQueryState.dataUpdatedAt)
        : null,
      reactQueryStaleTimeMs: 0,
    });
    await Haptics.selectionAsync();
    setActiveResultTab('fda');
    setNewsDiagnostics(EMPTY_NEWS_DIAGNOSTICS);
    if (nextTerm === submittedTerm) {
      await refetch();
      return;
    }
    setSubmittedTerm(nextTerm);
  };

  const searchButtonLabel = isFetching ? 'Searching…' : 'Search Recalls';

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: topPadding + 22,
            paddingBottom: 110,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
            <View style={styles.eyebrowRow}>
              <ClearCartLogo size={28} />
              <Text style={[styles.eyebrow, { color: colors.primary }]}>CLEARCART</Text>
            </View>
            <Text style={[styles.title, { color: colors.foreground }]}>Check a product before you eat it.</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              Search live public recall records by product name or ingredient.
            </Text>
            <View
              style={[
                styles.geminiStatus,
                {
                  backgroundColor: colors.successSoft,
                },
              ]}
            >
              <Feather name="shield" size={15} color={colors.success} />
              <Text
                style={[
                  styles.geminiStatusText,
                  { color: colors.success },
                ]}
              >
                Photo checks use Gemini AI on your device
              </Text>
            </View>

            <View style={styles.searchSection}>
              <Text style={[styles.inputLabel, { color: colors.foreground }]}>What are you checking?</Text>
              <View
                style={[
                  styles.inputShell,
                  { backgroundColor: colors.card, borderColor: term.length > 0 ? colors.primary : colors.input },
                ]}
              >
                <Feather name="search" size={20} color={colors.mutedForeground} />
                <TextInput
                  accessibilityLabel="Product or ingredient"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={setTerm}
                  onSubmitEditing={handleSearch}
                  placeholder="Try jalapeño, lettuce, or cheese"
                  placeholderTextColor={colors.mutedForeground}
                  returnKeyType="search"
                  style={[styles.input, { color: colors.foreground }]}
                  testID="recall-search-input"
                  value={term}
                />
                {term.length > 0 ? (
                  <Pressable
                    accessibilityLabel="Clear search"
                    hitSlop={8}
                    onPress={() => setTerm('')}
                    style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
                    testID="clear-search"
                  >
                    <Feather name="x-circle" size={19} color={colors.mutedForeground} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !term.trim() || isFetching }}
                disabled={!term.trim() || isFetching}
                onPress={handleSearch}
                style={({ pressed }) => [
                  styles.searchButton,
                  {
                    backgroundColor: colors.primary,
                    opacity: pressed || !term.trim() || isFetching ? 0.7 : 1,
                  },
                ]}
                testID="search-recalls-button"
              >
                {isFetching ? <ActivityIndicator color={colors.primaryForeground} /> : null}
                <Text style={[styles.searchButtonText, { color: colors.primaryForeground }]}>
                  {searchButtonLabel}
                </Text>
                {!isFetching ? <Feather name="arrow-right" size={18} color={colors.primaryForeground} /> : null}
              </Pressable>
            </View>
            <View style={styles.scanActionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Open the camera to scan a UPC or EAN barcode and check the product."
                accessibilityState={{ disabled: false }}
                onPress={() => router.push('/scan')}
                style={({ pressed }) => [
                  styles.scanButton,
                  { borderColor: colors.primary, opacity: pressed ? 0.7 : 1 },
                ]}
                testID="scan-product-button"
              >
                <View style={[styles.scanButtonIcon, { backgroundColor: colors.blueSoft }]}>
                  <Feather name="maximize" size={18} color={colors.primary} />
                </View>
                <View style={styles.scanButtonCopy}>
                  <Text style={[styles.scanButtonTitle, { color: colors.foreground }]}>Scan Product</Text>
                  <Text style={[styles.scanButtonSubtitle, { color: colors.mutedForeground }]}>
                    Check a barcode
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push('/photo-check')}
                style={({ pressed }) => [
                  styles.scanButton,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}
                testID="take-photo-button"
              >
                <View style={[styles.scanButtonIcon, { backgroundColor: colors.successSoft }]}>
                  <Feather name="camera" size={18} color={colors.success} />
                </View>
                <View style={styles.scanButtonCopy}>
                  <Text style={[styles.scanButtonTitle, { color: colors.foreground }]}>Take a Photo</Text>
                  <Text style={[styles.scanButtonSubtitle, { color: colors.mutedForeground }]}>
                    Identify a product
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.primary} />
              </Pressable>
            </View>

            {submittedTerm.length > 0 ? (
              <RecallNewsDebug diagnostics={newsDiagnostics} />
            ) : null}

            {submittedTerm.length > 0 && data && !isFetching && !isError ? (
              <>
                <AllergenInsights
                  productName={submittedTerm}
                  productText={submittedTerm}
                  dataAvailable={false}
                  source="search"
                  colors={colors}
                />
                <FamilyCheck productName={submittedTerm} productText={submittedTerm} />
                <RecallResultTabBar
                  activeTab={activeResultTab}
                  onChangeTab={(tab) => {
                    const shouldRetryNews = shouldRefetchNewsOnTab(
                      tab,
                      recentNews.length,
                      isFetching,
                    );
                    console.log('[RecallNews] result tab changed', {
                      tab,
                      submittedTerm,
                      articleCount: recentNews.length,
                      isFetching,
                      fetchTriggeredByTabChange: shouldRetryNews,
                    });
                    setActiveResultTab(tab);
                    if (shouldRetryNews && submittedTerm) {
                      console.log('[RecallNews] News tab retry started', {
                        term: submittedTerm,
                        cachedArticleCount: recentNews.length,
                        newsUnavailable,
                      });
                      void refetch().then((result) => {
                        console.log('[RecallNews] News tab retry completed', {
                          term: submittedTerm,
                          status: result.status,
                          articleCount: result.data?.recentNews?.length ?? 0,
                          newsUnavailable: result.data?.newsUnavailable,
                          error: result.error?.message ?? null,
                        });
                      });
                    }
                  }}
                />
                <RecallResultPanels
                  activeTab={activeResultTab}
                  source="search"
                  swipeHandlers={swipeHandlers}
                  newsArticleCount={recentNews.length}
                  newsUnavailableRaw={data.newsUnavailable}
                  newsUnavailable={newsUnavailable}
                  fdaSummary={
                    data.isProduceSearch
                      ? `Produce verdict with ${recallCount} direct FDA recall(s)`
                      : recallCount > 0
                        ? `${recallCount} FDA recall card(s)`
                        : data.fdaUnavailable
                          ? 'FDA recall check unavailable'
                          : 'empty state: No active FDA recalls found'
                  }
                  newsSummary={
                    recentNews.length
                      ? `${recentNews.length} article(s): ${recentNews.map((article) => article.title).join(' | ')}${newsUnavailable ? ' (news source unavailable)' : ''}`
                      : newsUnavailable
                        ? 'unavailable state: no news articles received'
                        : 'empty state: No recent news found for this product'
                  }
                  fdaContent={
                    <View style={styles.searchOutcomeStack}>
                      <OfficialRecallSectionHeading
                        colors={colors}
                        count={recallCount}
                        fromCache={data.fromCache}
                        lastUpdated={lastUpdated}
                      />
                      {data.isProduceSearch ? (
                        <ProduceRecallVerdict
                          item={data.produceItem ?? submittedTerm}
                          hasDirectRecall={recallCount > 0}
                        />
                      ) : recallCount === 0 ? (
                        <>
                          <NoResultsState
                            term={submittedTerm}
                            updatedAt={lastUpdated}
                            colors={colors}
                            fdaUnavailable={data.fdaUnavailable}
                          />
                          {data.fdaUnavailable ? <FdaUnavailableNotice colors={colors} /> : null}
                        </>
                      ) : (
                        <>
                          <RecallRelevanceNotice message={data.relevanceNotice} />
                          {data.fdaUnavailable ? <FdaUnavailableNotice colors={colors} /> : null}
                        </>
                      )}
                      {recalls.map((recall, index) => (
                        <View
                          key={`${recall.recallNumber ?? recall.productDescription}-${index}`}
                          style={styles.recallListItem}
                        >
                          <RecallCard recall={recall} />
                        </View>
                      ))}
                      <PossiblyRelatedRecalls
                        item={data.produceItem ?? submittedTerm}
                        recalls={relatedRecalls}
                      />
                    </View>
                  }
                  newsContent={
                    <RecentNewsSection
                      articles={recentNews}
                      unavailable={newsUnavailable}
                      loading={newsLoading}
                    />
                  }
                />
              </>
            ) : null}

            {submittedTerm.length === 0 ? (
              <EmptySearchState colors={colors} />
            ) : isError ? (
              <View style={styles.searchOutcomeStack}>
                <ErrorState
                  message={error?.message ?? 'Something went wrong.'}
                  onRetry={() => refetch()}
                  colors={colors}
                />
              </View>
            ) : isFetching ? (
              <LoadingState colors={colors} />
            ) : null}
          </View>
        {submittedTerm.length > 0 && data && !isFetching ? (
          <View style={styles.footerStack}>
            <HealthDietInsights
              productName={submittedTerm}
              productText={submittedTerm}
              source="search"
              colors={colors}
            />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

interface StateProps {
  colors: ReturnType<typeof useColors>;
}

interface OfficialRecallSectionHeadingProps extends StateProps {
  count: number;
  lastUpdated: string;
  fromCache: boolean;
}

function OfficialRecallSectionHeading({
  colors,
  count,
  lastUpdated,
  fromCache,
}: OfficialRecallSectionHeadingProps) {
  return (
    <View
      style={[styles.officialSectionHeader, { backgroundColor: colors.card, borderColor: colors.border }]}
      testID="fda-recalls-heading"
    >
      <View style={styles.officialSectionCopy}>
        <Text style={[styles.officialSectionTitle, { color: colors.foreground }]}>
          Official FDA Recalls
        </Text>
        <Text style={[styles.updatedText, { color: colors.mutedForeground }]}>
          {count} {count === 1 ? 'recall' : 'recalls'} · Updated {formatUpdatedAt(lastUpdated)}
        </Text>
      </View>
      {fromCache ? (
        <View style={[styles.cachedBadge, { backgroundColor: colors.warningSoft }]}>
          <Feather name="wifi-off" size={13} color={colors.warning} />
          <Text style={[styles.cachedBadgeText, { color: colors.warning }]}>Saved</Text>
        </View>
      ) : null}
    </View>
  );
}

function EmptySearchState({ colors }: StateProps) {
  return (
    <View style={[styles.stateCard, { backgroundColor: colors.blueSoft }]}>
      <Feather name="search" size={22} color={colors.primary} />
      <Text style={[styles.stateTitle, { color: colors.foreground }]}>Search a food to get started</Text>
      <Text style={[styles.stateBody, { color: colors.mutedForeground }]}>
        We’ll search FDA food recall records. For meat, poultry, and egg recalls, check FSIS.gov directly.
      </Text>
    </View>
  );
}

interface ErrorStateProps extends StateProps {
  message: string;
  onRetry: () => void;
}

function ErrorState({ message, onRetry, colors }: ErrorStateProps) {
  return (
    <View style={[styles.stateCard, { backgroundColor: colors.dangerSoft }]}>
      <Feather name="wifi-off" size={22} color={colors.destructive} />
      <Text style={[styles.stateTitle, { color: colors.foreground }]}>Couldn’t load recall data</Text>
      <Text style={[styles.stateBody, { color: colors.mutedForeground }]}>{message}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [styles.retryButton, { borderColor: colors.destructive, opacity: pressed ? 0.65 : 1 }]}
        testID="retry-search-button"
      >
        <Text style={[styles.retryText, { color: colors.destructive }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

interface NoResultsStateProps extends StateProps {
  term: string;
  updatedAt: string;
  fdaUnavailable?: boolean;
}

function NoResultsState({
  term,
  updatedAt,
  colors,
  fdaUnavailable = false,
}: NoResultsStateProps) {
  return (
    <View
      style={[
        styles.stateCard,
        { backgroundColor: fdaUnavailable ? colors.warningSoft : colors.successSoft },
      ]}
    >
      <Feather
        name={fdaUnavailable ? 'alert-triangle' : 'check-circle'}
        size={22}
        color={fdaUnavailable ? colors.warning : colors.success}
      />
      <Text style={[styles.stateTitle, { color: colors.foreground }]} testID="fda-no-results">
        {fdaUnavailable
          ? 'FDA recall check unavailable'
          : `No active FDA recalls found for “${term}”.`}
      </Text>
      <Text style={[styles.stateBody, { color: colors.mutedForeground }]}>
        {fdaUnavailable
          ? 'FDA recall results could not be loaded during this search.'
          : `No FDA recall records matched “${term}”.`}
      </Text>
      <FdaFreshnessNotice colors={colors} />
      <Text style={[styles.fsisGuidance, { color: colors.mutedForeground }]}>
        This app checks FDA recalls. For meat, poultry, and egg recalls, check{' '}
        <Text
          accessibilityRole="link"
          onPress={() => void Linking.openURL(FSIS_RECALLS_URL)}
          style={[styles.fsisGuidanceLink, { color: colors.primary }]}
        >
          FSIS.gov directly
        </Text>
        .
      </Text>
      <Text style={[styles.updatedText, { color: colors.mutedForeground }]}>
        Last updated {formatUpdatedAt(updatedAt)}
      </Text>
    </View>
  );
}

function FdaUnavailableNotice({ colors }: StateProps) {
  return (
    <View style={[styles.fdaUnavailableNotice, { borderColor: colors.border }]}>
      <Feather name="alert-circle" size={15} color={colors.warning} />
      <Text style={[styles.fdaUnavailableText, { color: colors.mutedForeground }]}>
        FDA results couldn't be checked during this search.
      </Text>
    </View>
  );
}

function LoadingState({ colors }: StateProps) {
  return (
    <View style={[styles.loadingState, { borderColor: colors.border }]}>
      <ActivityIndicator color={colors.primary} size="small" />
      <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>Checking official recall records…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 20,
    gap: 14,
  },
  header: {
    gap: 14,
    marginBottom: 8,
  },
  eyebrowRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
  },
  brandMark: {
    alignItems: 'center',
    borderRadius: 9,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  eyebrow: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    letterSpacing: 1.4,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 31,
    letterSpacing: -0.7,
    lineHeight: 38,
    maxWidth: 355,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
    maxWidth: 345,
  },
  geminiStatus: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  geminiStatusText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
  searchSection: {
    gap: 10,
    marginTop: 8,
  },
  inputLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  inputShell: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 54,
    paddingHorizontal: 15,
  },
  input: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    minHeight: 52,
  },
  searchButton: {
    alignItems: 'center',
    borderRadius: 14,
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: 16,
  },
  searchButtonText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
  },
  scanButton: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 76,
    paddingHorizontal: 10,
  },
  scanActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  scanButtonIcon: {
    alignItems: 'center',
    borderRadius: 11,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  scanButtonCopy: {
    flex: 1,
    gap: 3,
  },
  scanButtonTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 15,
  },
  scanButtonSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
  },
  stateCard: {
    alignItems: 'center',
    borderRadius: 18,
    gap: 9,
    marginTop: 8,
    padding: 20,
  },
  stateTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  stateBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 21,
    maxWidth: 320,
    textAlign: 'center',
  },
  updatedText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
  },
  fsisGuidance: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  fsisGuidanceLink: {
    fontFamily: 'Inter_600SemiBold',
    textDecorationLine: 'underline',
  },
  resultsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
    minHeight: 42,
    gap: 12,
  },
  resultsBlock: {
    gap: 10,
  },
  recallListItem: {
    gap: 10,
  },
  officialSectionHeader: {
    alignItems: 'center',
    borderRadius: 15,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    padding: 14,
  },
  officialSectionCopy: {
    flex: 1,
    gap: 4,
  },
  officialSectionTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
  },
  searchOutcomeStack: {
    gap: 12,
  },
  fdaUnavailableNotice: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 12,
  },
  fdaUnavailableText: {
    flex: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
  },
  footerStack: {
    gap: 14,
  },
  resultsTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
  },
  cachedBadge: {
    alignItems: 'center',
    borderRadius: 999,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  cachedBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
  },
  loadingState: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 54,
  },
  loadingText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
  },
  retryButton: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 4,
  },
  retryText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
});
