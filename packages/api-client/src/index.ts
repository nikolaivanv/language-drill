export { HealthResponseSchema, type HealthResponse } from './schemas/health';
export {
  ExerciseResponseSchema,
  type ExerciseResponse,
  ExerciseSetResponseSchema,
  type ExerciseSetResponse,
  PublicPointsResponseSchema,
  type PublicPointsResponse,
  type PublicPoint,
  EvaluationResultSchema,
  type EvaluationResultResponse,
  PhraseAudioResponseSchema,
  type PhraseAudioResponse,
  DictationResultSchema,
  type DictationResultResponse,
  type SubmitResultResponse,
  parseSubmitResult,
  ApiErrorSchema,
  type ApiErrorResponse,
  FreeWritingEvaluationSchema,
  type FreeWritingEvaluationResponse,
  ExplainResponseSchema,
  type ExplainResponse,
  WordHintUnitSchema,
  WordHintsResponseSchema,
  type WordHintsResponse,
} from './schemas/exercise';
export {
  LanguageProfileSchema,
  LanguageProfilesResponseSchema,
  type LanguageProfileResponse,
  type LanguageProfilesResponse,
} from './schemas/profile';
export {
  DailyGoalEnum,
  LearningLanguageEnum,
  LearningProfileSchema,
  PreferencesResponseSchema,
  type PreferencesResponse,
  UpdateLanguagesInputSchema,
  UpdateLanguagesResponseSchema,
  type UpdateLanguagesInput,
  type UpdateLanguagesResponse,
  UpdatePreferencesInputSchema,
  type UpdatePreferencesInput,
} from './schemas/preferences';
export {
  CreateSessionRequestSchema,
  type CreateSessionRequest,
  CreateSessionResponseSchema,
  type CreateSessionResponse,
  CompleteSessionResponseSchema,
  type CompleteSessionResponse,
  ResumeSessionResponseSchema,
  type ResumeSessionResponse,
} from './schemas/session';
export {
  DebriefItemStatusSchema,
  type DebriefItemStatus,
  DebriefItemSchema,
  type DebriefItem,
  DebriefResponseSchema,
  type DebriefResponse,
} from './schemas/debrief';
export {
  InsightsErrorThemeSchema,
  InsightsErrorsResponseSchema,
  type InsightsErrorTheme,
  type InsightsErrorsResponse,
} from './schemas/insights';
export {
  RadarAxisKeyEnum,
  RadarAxisSchema,
  ProgressRadarResponseSchema,
  PointMasterySnapshotSchema,
  PointDrillInfoResponseSchema,
  type RadarAxisKey,
  type RadarAxis,
  type ProgressRadarResponse,
  type PointMasterySnapshot,
  type PointDrillInfoResponse,
} from './schemas/progress';
export {
  TodayPlanItemStatusEnum,
  PlanReasonEnum,
  TodayPlanItemSchema,
  TodayPlanSummarySchema,
  TodayPlanResponseSchema,
  FreeWritingPlanBlockSchema,
  type TodayPlanItemStatus,
  type PlanReason,
  type TodayPlanItem,
  type TodayPlanSummary,
  type TodayPlanResponse,
  type FreeWritingPlanBlock,
} from './schemas/today';
export {
  AnnotateRequestSchema,
  AnnotateMetaEventSchema,
  AnnotateFlagEventSchema,
  AnnotateDoneEventSchema,
  AnnotateErrorEventSchema,
  SaveReadEntryRequestSchema,
  SaveReadEntryResponseSchema,
  UpdateBankRequestSchema,
  UpdateBankResponseSchema,
  ReadEntrySummarySchema,
  ReadEntriesResponseSchema,
  ReadEntryResponseSchema,
  SavedVocabItemSchema,
  AnnotateSpanRequestSchema,
  AnnotateSpanResponseSchema,
  SaveVocabularyCardRequestSchema,
  SaveVocabularyCardResponseSchema,
  DeleteVocabularyCardResponseSchema,
  GenerateReadingTextRequestSchema,
  GenerateReadingTextResponseSchema,
  GenerateTopicReadingTextRequestSchema,
  ReadAudioResponseSchema,
  WordFlagSchema,
  FlaggedMapSchema,
  DeepCardSchema,
  type AnnotateRequest,
  type AnnotateMetaEvent,
  type AnnotateFlagEvent,
  type AnnotateDoneEvent,
  type AnnotateErrorEvent,
  type SaveReadEntryRequest,
  type SavedVocabItem,
  type SaveReadEntryResponse,
  type UpdateBankRequest,
  type UpdateBankResponse,
  type ReadEntrySummary,
  type ReadEntriesResponse,
  type ReadEntryResponse,
  type AnnotateSpanRequest,
  type AnnotateSpanResponse,
  type SaveVocabularyCardRequest,
  type SaveVocabularyCardResponse,
  type DeleteVocabularyCardResponse,
  type GenerateReadingTextRequest,
  type GenerateReadingTextResponse,
  type GenerateTopicReadingTextRequest,
  type ReadAudioResponse,
  type WordFlag,
  type FlaggedMap,
  type DeepCard,
} from './schemas/read';
export { useHealth } from './hooks/useHealth';
export {
  useExercise,
  useExerciseSet,
  useSubmitAnswer,
  type UseExerciseParams,
  type UseExerciseSetParams,
  type SubmitAnswerParams,
  type UseSubmitAnswerOptions,
} from './hooks/useExercise';
export {
  useSubmitFreeWriting,
  type SubmitFreeWritingParams,
  type UseSubmitFreeWritingOptions,
} from './hooks/useSubmitFreeWriting';
export {
  useFreeWritingHistory,
  useFreeWritingAttempt,
  FREE_WRITING_HISTORY_QUERY_KEY,
  type UseFreeWritingHistoryParams,
  type UseFreeWritingAttemptParams,
} from './hooks/useFreeWritingHistory';
export {
  FreeWritingHistoryItemSchema,
  type FreeWritingHistoryItem,
  FreeWritingHistoryPageSchema,
  type FreeWritingHistoryPage,
  FreeWritingAttemptSchema,
  type FreeWritingAttempt,
  parseStoredFreeWritingEvaluation,
} from './schemas/free-writing-history';
export { useWordHints, type UseWordHintsOptions } from './hooks/useWordHints';
export {
  useExplainSubmission,
  type ExplainSubmissionParams,
  type UseExplainSubmissionOptions,
} from './hooks/useExplainSubmission';
export {
  BrainstormSchema,
  type BrainstormResponse,
  VocabBoostSchema,
  type VocabBoostResponse,
  StartMyParagraphSchema,
  type StartMyParagraphResponse,
} from './schemas/writing-helper';
export { useBrainstorm, type UseBrainstormOptions } from './hooks/useBrainstorm';
export { useVocabBoost, type UseVocabBoostOptions } from './hooks/useVocabBoost';
export { useStartMyParagraph, type UseStartMyParagraphOptions } from './hooks/useStartMyParagraph';
export {
  useCreateSession,
  useCompleteSession,
  useResumeSession,
  type UseCreateSessionOptions,
  type UseCompleteSessionOptions,
  type CompleteSessionParams,
  type UseResumeSessionOptions,
} from './hooks/useSession';
export {
  useSessionDebrief,
  type UseSessionDebriefOptions,
} from './hooks/useDebrief';
export {
  useLanguageProfiles,
  type UseLanguageProfilesParams,
} from './hooks/useLanguageProfiles';
export {
  useGetPreferences,
  useUpdateLanguages,
  useUpdatePreferences,
  type UseGetPreferencesParams,
  type UpdateLanguagesArgs,
  type UpdatePreferencesArgs,
} from './hooks/usePreferences';
export {
  useProgressRadar,
  type UseProgressRadarParams,
} from './hooks/useProgress';
export { usePointDrillInfo, type UsePointDrillInfoParams } from './hooks/usePointDrillInfo';
export { useInsightsErrors, type UseInsightsErrorsParams } from './hooks/useInsights';
export {
  ErrorTrendThemeSchema,
  ErrorTrendsResponseSchema,
  type ErrorTrendTheme,
  type ErrorTrendsResponse,
} from './schemas/error-trends';
export { useErrorTrends, type UseErrorTrendsParams } from './hooks/useErrorTrends';
export {
  useTodayPlan,
  type UseTodayPlanParams,
} from './hooks/useTodayPlan';
export {
  useReadAnnotateStream,
  type UseReadAnnotateStreamOptions,
  type UseReadAnnotateStreamReturn,
  type AnnotateStreamState,
} from './hooks/useReadAnnotateStream';
export { fetchSse, type SseFrame, type FetchSseError } from './sse-client';
export {
  useReadEntries,
  useReadEntry,
  type UseReadEntriesParams,
  type UseReadEntryParams,
} from './hooks/useReadEntries';
export {
  useSaveReadEntry,
  useUpdateReadBank,
  type UseSaveReadEntryOptions,
  type UseUpdateReadBankOptions,
  type UpdateReadBankParams,
} from './hooks/useReadEntryMutations';
export {
  useGenerateReadingText,
  type UseGenerateReadingTextOptions,
} from './hooks/useGenerateReadingText';
export {
  useReadAudio,
  type UseReadAudioOptions,
} from './hooks/useReadAudio';
export {
  usePhraseAudio,
  type UsePhraseAudioOptions,
} from './hooks/usePhraseAudio';
export {
  useReadAnnotateSpanStream,
  type UseReadAnnotateSpanStreamOptions,
  type UseReadAnnotateSpanStreamReturn,
  type DeepCardStreamState,
  type DeepCardErrorPayload,
  type Span,
} from './hooks/useReadAnnotateSpanStream';
export {
  useSaveVocabularyCard,
  useDeleteVocabularyCard,
  type UseSaveVocabularyCardOptions,
  type UseDeleteVocabularyCardOptions,
} from './hooks/useVocabularyMutations';
export {
  createAuthenticatedFetch,
  createPublicFetch,
  AuthExpiredError,
  isAuthExpiredError,
  type AuthenticatedFetch,
  type ApiFetch,
} from './fetchClient';
export { MeResponseSchema, type MeResponse } from './schemas/me';
export {
  RedeemResponseSchema,
  type RedeemResponse,
  AdminInviteSchema,
  AdminInvitesResponseSchema,
  type AdminInvite,
  CreateInvitesResponseSchema,
  type CreateInvitesResponse,
} from './schemas/invites';
export { useMe, type UseMeParams } from './hooks/useMe';
export {
  usePublicConjugationSet,
  usePublicConjugationPoints,
  type UsePublicConjugationPointsParams,
  type UsePublicConjugationSetParams,
  type PublicLanguage,
  type PublicLevel,
  PUBLIC_LEVELS_BY_LANGUAGE,
} from './hooks/usePublicConjugationSet';
export {
  useRedeemInvite,
  RedeemError,
  type RedeemErrorKind,
  type UseRedeemInviteParams,
} from './hooks/useRedeemInvite';
export {
  useAdminInvites,
  useCreateInvites,
  useRevokeInvite,
  type UseAdminInvitesParams,
  type UseCreateInvitesParams,
  type CreateInvitesArgs,
  type UseRevokeInviteParams,
} from './hooks/useAdminInvites';
export {
  PoolStatusItemSchema,
  type PoolStatusItem,
  type PoolCellStatus,
  GenerationStatsSchema,
  type GenerationStats,
} from './schemas/pool-status';
export {
  TheoryListItemSchema,
  TheoryListResponseSchema,
  TheoryCoverageRowSchema,
  TheoryCoverageResponseSchema,
  PoolStatusTheoryItemSchema,
  RelatedTopicRefSchema,
  RelatedTheoryTopicsSchema,
  parseRelatedTheoryTopics,
  type TheoryListItem,
  type TheoryListResponse,
  type TheoryCoverageRow,
  type TheoryCoverageResponse,
  type PoolStatusTheoryItem,
  type RelatedTopicRef,
  type RelatedTheoryTopics,
} from './schemas/theory';
export {
  PublicTopicSummarySchema,
  PublicTopicListResponseSchema,
  QuickCheckItemSchema,
  PublicTopicEnvelopeSchema,
} from './schemas/theory-public';
export {
  parseTheoryTopicJson,
  type TheoryTopicJson,
  type TheorySectionJson,
  type TheoryBlockJson,
  type TheoryInlineJson,
} from '@language-drill/shared';
export type {
  PublicTopicSummary,
  PublicTopicListResponse,
  QuickCheckItem,
  RelatedTheoryTopicsWire,
  PublicTopicEnvelope,
} from './schemas/theory-public';
export {
  HubOverviewSchema,
  ReviewFilterSchema,
  StartReviewSessionRequestSchema,
  ReviewItemSchema,
  StartReviewSessionResponseSchema,
  SubmitReviewItemRequestSchema,
  ReviewItemResultSchema,
  ReviewSummaryItemSchema,
  ReviewSummarySchema,
  BankRowSchema,
  BankResponseSchema,
  WordHistoryEntrySchema,
  WordDetailSchema,
  UpdateWordRequestSchema,
  UpdateWordResponseSchema,
  DeleteWordResponseSchema,
  ActiveLemmasSchema,
  type HubOverview,
  type ReviewFilter,
  type StartReviewSessionRequest,
  type ReviewItem,
  type StartReviewSessionResponse,
  type SubmitReviewItemRequest,
  type ReviewItemResult,
  type ReviewSummaryItem,
  type ReviewSummary,
  type BankRow,
  type BankResponse,
  type WordHistoryEntry,
  type WordDetail,
  type UpdateWordRequest,
  type UpdateWordResponse,
  type DeleteWordResponse,
  type ActiveLemmas,
} from './schemas/review';
export {
  useReviewOverview,
  useReviewSummary,
  useVocabularyBank,
  useVocabularyWord,
  useActiveReviewLemmas,
  type UseReviewOverviewParams,
  type UseReviewSummaryParams,
  type UseVocabularyBankParams,
  type UseVocabularyWordParams,
  type UseActiveReviewLemmasParams,
} from './hooks/useReviewQueries';
export {
  useStartReviewSession,
  useSubmitReviewItem,
  useUpdateVocabularyWord,
  useDeleteVocabularyWord,
  type UseReviewMutationOptions,
  type StartReviewSessionParams,
  type SubmitReviewItemParams,
  type UpdateVocabularyWordParams,
  type DeleteVocabularyWordParams,
} from './hooks/useReviewMutations';
export {
  FluencySessionRequestSchema,
  type FluencySessionRequest,
  FluencySessionResponseSchema,
  type FluencySessionResponse,
  FluencyAttemptRequestSchema,
  type FluencyAttemptRequest,
  FluencyAttemptResponseSchema,
  type FluencyAttemptResponse,
  FluencyWeekBucketSchema,
  type FluencyWeekBucket,
  FluencyStatsResponseSchema,
  type FluencyStatsResponse,
} from './schemas/fluency';
export {
  useFluencySession,
  useSubmitFluencyAttempt,
  useFluencyStats,
  type UseFluencySessionOptions,
  type UseSubmitFluencyAttemptOptions,
  type UseFluencyStatsParams,
} from './hooks/useFluency';
export {
  FlaggedReasonSchema,
  FlaggedExerciseSchema, FlaggedExercisesResponseSchema,
  FlaggedTheorySchema, FlaggedTheoryResponseSchema,
  ResolveOutcomeSchema, ResolveResponseSchema,
  FlaggedVocabItemSchema, FlaggedVocabResponseSchema,
  EditFlaggedVocabResponseSchema, ApproveAllFlaggedVocabResponseSchema,
  type FlaggedVocabItem, type FlaggedVocabFilters, type FlaggedVocabEdit,
  type EditFlaggedVocabResponse,
  type FlaggedReason,
  type FlaggedExercise, type FlaggedTheory,
  type FlaggedExerciseFilters, type FlaggedTheoryFilters,
  type ResolveOutcome,
} from './schemas/flagged';
export {
  useFlaggedExercises, useFlaggedTheory,
  useResolveFlaggedExercise, useResolveFlaggedTheory,
  useFlaggedVocab, useResolveFlaggedVocab, useEditFlaggedVocab, useApproveAllFlaggedVocab,
} from './hooks/useFlaggedQueue';
export {
  ContentExerciseSchema, ContentExercisesResponseSchema,
  ContentTheorySchema, ContentTheoryResponseSchema, ContentReviewStatusSchema,
  type ContentExercise, type ContentTheory,
  type ContentExerciseParams, type ContentTheoryParams,
} from './schemas/content';
export {
  useContentExercises, useContentTheory,
  useResolveContentExercise, useResolveContentTheory,
} from './hooks/useContentBrowser';
export {
  PoolCellDetailSchema,
  type PoolCellDetail, type PoolCellQuery,
} from './schemas/pool-cell';
export { usePoolCell } from './hooks/usePoolCell';
export {
  DiversityAxisSchema,
  DiversitySeedSchema,
  DiversityCellSchema,
  DiversityPointSchema,
  DiversityResponseSchema,
  type DiversityAxis,
  type DiversitySeed,
  type DiversityCell,
  type DiversityPoint,
  type DiversityQuery,
} from './schemas/diversity';
export { useDiversity } from './hooks/useDiversity';
export { usePoolStatus, type PoolStatusParams } from './hooks/usePoolStatus';
export { useGenerationStats } from './hooks/useGenerationStats';
export { useTheoryCoverage } from './hooks/useTheoryCoverage';
export { useTheoryPoolStatus, type TheoryPoolStatusParams } from './hooks/useTheoryPoolStatus';
export {
  GenerateCellResponseSchema,
  type GenerateCellRequest,
  type GenerateCellResponse,
} from './schemas/generate';
export { useGenerateCell } from './hooks/useGenerateCell';
export {
  RevalidateResponseSchema,
  type RevalidateRequest,
  type RevalidateResponse,
} from './schemas/revalidate';
export { useRevalidateCell } from './hooks/useRevalidateCell';
export { AuditEntrySchema, AuditLogResponseSchema, type AuditEntry, type AuditQuery } from './schemas/audit';
export { useAuditLog } from './hooks/useAuditLog';
export { CapacityResponseSchema, type CapacityResponse } from './schemas/capacity';
export { useCapacity } from './hooks/useCapacity';
export {
  CurriculumEntrySchema,
  CurriculumResponseSchema,
  type CurriculumEntry,
  type CurriculumResponse,
  PointStateEnum,
  CurriculumMapPointSchema,
  CurriculumMapLevelSchema,
  CurriculumMapResponseSchema,
  type PointState,
  type CurriculumMapPoint,
  type CurriculumMapLevel,
  type CurriculumMapResponse,
} from './schemas/curriculum';
export { useCurriculum, type CurriculumParams } from './hooks/useCurriculum';
export { useCurriculumMap, type UseCurriculumMapParams } from './hooks/useCurriculumMap';
export {
  FlagCategoryEnum, type FlagCategory,
  FlagExerciseRequestSchema, type FlagExerciseRequest,
  FlagExerciseResponseSchema, type FlagExerciseResponse,
  UserFlagQueueItemSchema, type UserFlagQueueItem,
  UserFlagsResponseSchema, type UserFlagsResponse,
  ResolveUserFlagOutcomeSchema,
  ResolveUserFlagResponseSchema, type ResolveUserFlagOutcome,
} from './schemas/user-flags';
export {
  useFlagExercise, useUserFlagsQueue, useResolveUserFlag, type UserFlagStatus,
} from './hooks/useUserFlags';
export {
  LabelTagEnum, type LabelTagValue,
  LabelStratumEnum, type LabelStratumValue,
  LabelQueueItemSchema, type LabelQueueItem,
  LabelQueueResponseSchema, type LabelQueueResponse,
  SaveLabelResponseSchema,
  LabelingStatsSchema, type LabelingStats,
} from './schemas/labeling';
export {
  useLabelingQueue, useSaveLabel, useLabelingStats, type LabelingFilters,
} from './hooks/useLabeling';
export {
  ActivitySessionListItemSchema, type ActivitySessionListItem,
  ActivitySessionsPageSchema, type ActivitySessionsPage,
  ActivitySessionDetailSchema, type ActivitySessionDetail,
  ActivityFailureItemSchema, type ActivityFailureItem,
  ActivityRosterItemSchema, type ActivityRosterItem,
} from './schemas/admin-activity';
export { useActivitySessions, type ActivitySessionsParams, type ActivityRisk } from './hooks/useActivitySessions';
export { useActivitySessionDetail } from './hooks/useActivitySessionDetail';
export { useActivityFailures, type ActivityFailuresParams } from './hooks/useActivityFailures';
export { useActivityRoster, type ActivityRosterParams } from './hooks/useActivityRoster';
export { useEmailPreferences } from './hooks/useEmailPreferences';
export { useUpdateWeeklySummary } from './hooks/useUpdateWeeklySummary';
export {
  EmailPreferencesSchema,
  UpdateWeeklySummaryInputSchema,
  type EmailPreferences,
  type UpdateWeeklySummaryInput,
} from './schemas/email';
export {
  CoverageStateSchema,
  VocabTopicSummarySchema,
  VocabTopicsResponseSchema,
  VocabWordSchema,
  VocabTopicDetailSchema,
  type CoverageState,
  type VocabTopicSummary,
  type VocabTopicsResponse,
  type VocabWord,
  type VocabTopicDetail,
} from './schemas/vocab';
export { useVocabTopics, type UseVocabTopicsParams } from './hooks/useVocabTopics';
export { useVocabTopicDetail, type UseVocabTopicDetailParams } from './hooks/useVocabTopicDetail';
export {
  PhraseTopicSummarySchema,
  PhraseTopicsResponseSchema,
  PhraseSchema,
  PhraseTopicDetailSchema,
  type PhraseTopicSummary,
  type PhraseTopicsResponse,
  type Phrase,
  type PhraseTopicDetail,
} from './schemas/phrases';
export { usePhraseTopics, type UsePhraseTopicsParams } from './hooks/usePhraseTopics';
export { usePhraseTopicDetail, type UsePhraseTopicDetailParams } from './hooks/usePhraseTopicDetail';
export {
  PROGRESS_DERIVED_QUERY_KEY_PREFIXES,
  invalidateProgressDerivedQueries,
} from './lib/progress-cache';
export {
  useConversationScenarios,
  useConversationSession,
  useStartConversation,
  useSendTurn,
  useConversationHints,
  useEndConversation,
  useConversationAudio,
  conversationErrorCode,
} from './hooks/useConversation';
export {
  ScenarioListSchema,
  ScenarioSummarySchema,
  SessionViewSchema,
  TurnViewSchema,
  GoalsStateSchema,
  TurnResponseSchema,
  HintsResponseSchema,
  HintIntentSchema,
  EndResponseSchema,
  DebriefSchema,
  DebriefIssueSchema,
  ConversationAudioResponseSchema,
  type ScenarioList,
  type ScenarioSummary,
  type SessionView,
  type TurnView,
  type GoalsState,
  type TurnResponse,
  type HintsResponse,
  type EndResponse,
  type Debrief,
  type ConversationStatus,
  type ConversationAudioResponse,
  type SendTurnInput,
} from './schemas/conversation';
