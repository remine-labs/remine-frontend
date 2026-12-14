<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  createTags,
  deleteReview,
  getReviewDetail,
  submitAiTagFeedback,
} from "../../api/review";
import type { AiTagFeedbackPayload } from "../../api/review";
import {
  PhCalendar,
  PhDotsThreeVertical,
  PhPencil,
  PhStar,
  PhX,
} from "@phosphor-icons/vue";
import Loader from "../../components/Loader.vue";
import Tooltip from "../../components/Tooltip.vue";
import ImagePlaceholder from "../../components/ImagePlaceholder.vue";
import { useHeaderTitle } from "../../composables/useHeaderTitle";

const route = useRoute();
const router = useRouter();
const { setHeaderTitle } = useHeaderTitle();
const reviewId = Number(route.params.reviewId);

const POLL_INTERVAL_MS = 4_000;
const POLL_TIMEOUT_MS = 3 * 60_000;
let activePoll: AbortController | null = null;
const isRetryingTags = ref(false);
const pollingMessage = ref("");

interface Tag {
  label: string;
  category: string;
  sentiment: "POSITIVE" | "NEGATIVE" | null;
}

export type AiTagStatus =
  | "NONE"
  | "PENDING"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED";

export interface ReviewDetail {
  reviewId: number;
  workId: number;
  workTitle: string;
  workPosterPath: string;
  workReleaseDate: string;
  mediaType: string;
  comment: string;
  rating: number;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  aiTagStatus: AiTagStatus;
  aiTagFeedbackPending: boolean;
  tags: Tag[];
}

const review = ref<ReviewDetail | null>(null);
const isLoading = ref(true);
const errorMessage = ref("");
const isMenuOpen = ref(false);
const isPosterPlaceholder = ref(true);

const negativeReasons = ref<string[]>([]);
const customNegativeReason = ref("");
const feedbackRating = ref<number | null>(null);

const isTagSurveyOpen = ref(false);

const surveyStep = ref(1);
const positiveComment = ref("");

const openTagSurvey = () => {
  isTagSurveyOpen.value = true;
};

const toggleMenu = () => {
  isMenuOpen.value = !isMenuOpen.value;
};

const goToEdit = () => {
  router.push(`/review/${route.params.reviewId}/edit`);
};

const goToWorkDetail = () => {
  router.push(`/work/${review.value?.mediaType}/${review.value?.workId}`);
};

const getTagSentimentClass = (sentiment: "POSITIVE" | "NEGATIVE" | null) => {
  switch (sentiment) {
    case "POSITIVE":
      return "positive";
    case "NEGATIVE":
      return "negative";
    default:
      return "default";
  }
};

const formatDisplayDate = (date: string | Date | null) => {
  if (!date) return "ING";

  const d = new Date(date);

  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");

  return `${yy}.${mm}.${dd}`;
};

const startPolling = (retryTags = false) => {
  if (activePoll) return;

  const controller = new AbortController();
  const { signal } = controller;
  activePoll = controller;
  isLoading.value = !review.value;
  isRetryingTags.value = retryTags;
  pollingMessage.value = "";
  errorMessage.value = "";
  let nextPoll: ReturnType<typeof setTimeout>;
  const expiresAt = Date.now() + POLL_TIMEOUT_MS;
  const expire = () => {
    pollingMessage.value = "3분 동안 태그 상태를 확인하지 못했습니다. 다시 시도해 주세요.";
    controller.abort();
  };
  const deadlineTimer = setTimeout(expire, POLL_TIMEOUT_MS);
  signal.addEventListener("abort", () => {
    clearTimeout(deadlineTimer);
    clearTimeout(nextPoll);
    activePoll = null;
    isRetryingTags.value = false;
    isLoading.value = false;
  }, { once: true });

  const isActive = () => {
    if (!signal.aborted && Date.now() >= expiresAt) expire();
    return !signal.aborted;
  };

  const fetchReviewDetail = async (checkBeforeRetry = false) => {
    if (!isActive()) return;
    try {
      const res = await getReviewDetail(reviewId, signal);
      if (!isActive()) return;
      const data: ReviewDetail = res.data.data;
      review.value = data;
      isLoading.value = false;
      setHeaderTitle(data.workTitle);

      const isGenerating = data.aiTagStatus === "PENDING" || data.aiTagStatus === "PROCESSING";
      if (checkBeforeRetry && !data.tags?.length && !isGenerating) {
        await createTags(reviewId, { tags: [] }, signal);
        if (!isActive()) return;
      } else if (!isGenerating || (checkBeforeRetry && data.tags?.length)) {
        controller.abort();
        return;
      }
      nextPoll = setTimeout(fetchReviewDetail, POLL_INTERVAL_MS);
    } catch (err: any) {
      if (!isActive()) return;
      if (review.value) {
        pollingMessage.value = "AI 태그 상태를 확인할 수 없습니다. 다시 시도해 주세요.";
      } else {
        errorMessage.value = err.response?.data?.message || err.message || "리뷰 조회에 실패했습니다.";
      }
      controller.abort();
    }
  };
  void fetchReviewDetail(retryTags);
};

const handleSubmitFeedback = async () => {
  if (feedbackRating.value === null || !review.value) return;

  const rating = feedbackRating.value;
  const feedbackReviewId = review.value.reviewId;

  try {
    const payload: AiTagFeedbackPayload = {
      rating,
    };

    if (rating >= 4) {
      if (positiveComment.value.trim()) {
        payload.positiveComment = positiveComment.value.trim();
      }
    } else {
      payload.negativeReasons = negativeReasons.value;

      if (negativeReasons.value.includes("OTHER")) {
        payload.customNegativeReason = customNegativeReason.value.trim();
      }
    }

    await submitAiTagFeedback(feedbackReviewId, payload);
    if (review.value?.reviewId !== feedbackReviewId) return;
    review.value.aiTagFeedbackPending = false;
    isTagSurveyOpen.value = false;
  } catch (err) {
    console.error(err);
  }
};

const handleDeleteReview = async () => {
  const ok = confirm("리뷰를 삭제하시겠습니까?");

  if (!ok) return;

  try {
    await deleteReview(reviewId);

    alert("리뷰가 삭제되었습니다.");

    router.push({
      name: "timeline",
    });
  } catch (err: any) {
    let errorMsg = "알 수 없는 오류";

    if (err.response) {
      const status = err.response.status;

      if (status === 403) {
        errorMsg = "삭제할 리뷰를 다시 확인해주세요.";
      } else if (status === 404) {
        errorMsg = "로그인 정보를 확인해주세요.";
      } else {
        errorMsg = err.response.data?.message || "서버 오류";
      }
    } else if (err.request) {
      errorMsg = "서버 응답 없음 (네트워크 문제)";
    } else {
      errorMsg = err.message;
    }

    alert(`삭제 실패\n${errorMsg}`);
  }
};

onMounted(() => {
  setHeaderTitle(history.state.headerTitle ?? null);
  startPolling();
});

onBeforeUnmount(() => {
  activePoll?.abort();
});
</script>

<template>
  <main class="review-detail">
    <Loader v-if="isLoading">리뷰를 확인하고 있습니다.</Loader>
    <div v-else-if="!review && (errorMessage || pollingMessage)">
      <p>{{ errorMessage || pollingMessage }}</p>
      <button class="active-btn" @click="startPolling()">다시 조회</button>
    </div>

    <template v-else-if="review">
      <div class="work-info-container relative">
        <div
          class="img-box add-overlay"
          :class="{ holder: isPosterPlaceholder }"
        >
          <ImagePlaceholder
            :src="
              review.workPosterPath
                ? `https://image.tmdb.org/t/p/original${review.workPosterPath}`
                : ''
            "
            :alt="review.workTitle"
            @placeholder-change="isPosterPlaceholder = $event"
          />
        </div>
        <div class="icon-box" @click="toggleMenu">
          <PhDotsThreeVertical :size="30"></PhDotsThreeVertical>
        </div>
        <div class="modal-menu-box" :class="{ active: isMenuOpen }">
          <!-- TODO: workSource가 CUSTOM일 때 작품 상세보기 렌더링 안 하기 -->
          <p @click="goToWorkDetail">작품 상세보기</p>
          <p @click="goToEdit">수정</p>
          <p @click="handleDeleteReview">삭제</p>
        </div>
      </div>
      <div class="wrap">
        <div class="meta-container relative">
          <div class="rating-box">
            <span class="icon">
              <PhStar :size="24"></PhStar>
            </span>
            <div class="rated-point-box description">
              {{ review.rating }}
              <span class="rating-standard">/5</span>
            </div>
          </div>
          <div class="watch-period-box">
            <span class="icon">
              <PhCalendar :size="24"></PhCalendar>
            </span>
            <div class="date-box description">
              <div class="start-date-box">
                {{ formatDisplayDate(review.startDate) }}
              </div>
              <span>~</span>
              <div class="end-date-box">
                {{ formatDisplayDate(review.endDate) }}
              </div>
            </div>
          </div>
          <div class="created-at-box">
            <span class="icon">
              <PhPencil :size="24"></PhPencil>
            </span>
            <p class="created-at description">
              {{ formatDisplayDate(review.createdAt) }}
            </p>
          </div>
        </div>
        <div class="comment-container">
          <div class="text-box" :class="{ 'state-null': !review.comment }">
            <template v-if="review.comment">
              {{ review.comment }}
            </template>
            <template v-else>
              <p>작성된 내용이 없어요.</p>
              <p>리뷰를 일정 길이 이상 작성하면,</p>
              <p>AI가 분석하여 태그를 만들어드려요.</p>
            </template>
          </div>
        </div>

        <div class="tags-container">
          <div class="head-box">
            <template v-if="review.aiTagStatus === 'NONE'">
              <div class="title-box">
                <h3>내가 선택한 태그</h3>
                <Tooltip
                  type="info"
                  :text="[
                    '태그 생성이 어려운 경우, 태그를 직접 선택할 수 있습니다.',
                    '- 리뷰가 짧아 분석이 어려운 경우',
                    '- 태그 생성에 문제가 발생한 경우',
                  ]"
                />
              </div>
            </template>
            <template v-else>
              <div class="title-box">
                <h3>AI 태그</h3>
                <Tooltip
                  type="info"
                  :text="[
                    '작성한 리뷰에서 추출한 키워드로, 작품 추천에 활용됩니다.',
                    '리뷰 수정 시, 태그가 변경될 수 있습니다.',
                  ]"
                />
              </div>
              <!-- TODO: AI 태그 만족도 조사 modal
                             태그 생성된 시점 이후 1회만 노출 -->
              <div
                v-if="review.aiTagFeedbackPending"
                class="satisfaction-rate-box"
              >
                <button @click="openTagSurvey">AI 태그 만족도 평가</button>
              </div>
            </template>
          </div>
          <div class="retry">
            <template v-if="pollingMessage || isRetryingTags || (review.aiTagStatus === 'FAILED' && !review.tags?.length)">
              <p>{{ pollingMessage || (isRetryingTags ? "AI 태그 상태를 확인하고 있습니다." : "AI 태그 생성에 실패했습니다.") }}</p>
              <div class="btn-box">
                <button class="active-btn" :disabled="isRetryingTags" @click="startPolling(true)">
                  재시도
                </button>
              </div>
            </template>
          </div>
          <div class="tags-box chips">
            <template
              v-if="
                !pollingMessage && !review.tags?.length &&
                (review.aiTagStatus === 'PENDING' || review.aiTagStatus === 'PROCESSING')
              "
            >
              <span class="skeleton"></span>
              <span class="skeleton"></span>
              <span class="skeleton"></span>
              <span class="skeleton"></span>
            </template>
            <template v-else-if="review.tags?.length">
              <span
                v-for="tag in review.tags"
                :key="tag.label"
                class="tag-item chip default"
                :class="getTagSentimentClass(tag.sentiment)"
              >
                {{ tag.label }}
              </span>
            </template>
          </div>
        </div>
      </div>
      <div class="modal-bg ai-tag-survey-modal" v-if="isTagSurveyOpen">
        <div class="modal-container">
          <div class="header">
            <p class="title">AI 태그 만족도 조사</p>
            <button
              type="button"
              class="close-btn"
              aria-label="닫기"
              @click="isTagSurveyOpen = false"
            >
              <PhX :size="20" aria-hidden="true" />
            </button>
          </div>
          <div class="body">
            <template v-if="surveyStep === 1">
              <p>현재 리뷰에 생성된 AI 태그를 얼마나 만족하시나요?</p>

              <div class="rating-box">
                <div class="input-box">
                  <input
                    type="radio"
                    id="rating-1"
                    :value="1"
                    v-model="feedbackRating"
                  />
                  <label for="rating-1">1</label>
                </div>

                <div class="input-box">
                  <input
                    type="radio"
                    id="rating-2"
                    :value="2"
                    v-model="feedbackRating"
                  />
                  <label for="rating-2">2</label>
                </div>

                <div class="input-box">
                  <input
                    type="radio"
                    id="rating-3"
                    :value="3"
                    v-model="feedbackRating"
                  />
                  <label for="rating-3">3</label>
                </div>

                <div class="input-box">
                  <input
                    type="radio"
                    id="rating-4"
                    :value="4"
                    v-model="feedbackRating"
                  />
                  <label for="rating-4">4</label>
                </div>

                <div class="input-box">
                  <input
                    type="radio"
                    id="rating-5"
                    :value="5"
                    v-model="feedbackRating"
                  />
                  <label for="rating-5">5</label>
                </div>
              </div>

              <div class="btn-box">
                <button
                  :class="feedbackRating === null ? 'disabled' : 'active-btn'"
                  :disabled="feedbackRating === null"
                  @click="surveyStep = 2"
                >
                  다음
                </button>
              </div>
            </template>
            <template
              v-else-if="
                surveyStep === 2 &&
                feedbackRating !== null &&
                feedbackRating >= 4
              "
            >
              <div class="score-4-plus">
                <p>어떤 점이 마음에 드셨나요? (선택)</p>

                <input
                  type="text"
                  v-model="positiveComment"
                  placeholder="자유롭게 작성해주세요."
                />

                <div class="btn-box">
                  <button class="neutral-btn" @click="surveyStep = 1">
                    이전
                  </button>

                  <button class="active-btn" @click="handleSubmitFeedback">
                    제출
                  </button>
                </div>
              </div>
            </template>
            <template
              v-else-if="
                surveyStep === 2 &&
                feedbackRating !== null &&
                feedbackRating <= 3
              "
            >
              <div class="score-3-minus">
                <p>어떤 점이 아쉬우셨나요? (복수 선택 가능)</p>

                <div class="feedback-reason">
                  <div class="input-box">
                    <input
                      type="checkbox"
                      id="LOW_ACCURACY"
                      value="LOW_ACCURACY"
                      v-model="negativeReasons"
                    />
                    <label for="LOW_ACCURACY">정확도 낮음</label>
                  </div>

                  <div class="input-box">
                    <input
                      type="checkbox"
                      id="SENTIMENT_ERROR"
                      value="SENTIMENT_ERROR"
                      v-model="negativeReasons"
                    />
                    <label for="SENTIMENT_ERROR">긍부정 분석 오류</label>
                  </div>

                  <div class="input-box">
                    <input
                      type="checkbox"
                      id="IRRELEVANT_TAG"
                      value="IRRELEVANT_TAG"
                      v-model="negativeReasons"
                    />
                    <label for="IRRELEVANT_TAG">관련 없는 태그 생성</label>
                  </div>

                  <div class="input-box">
                    <input
                      type="checkbox"
                      id="TYPO"
                      value="TYPO"
                      v-model="negativeReasons"
                    />
                    <label for="TYPO">오탈자</label>
                  </div>

                  <div class="input-box">
                    <input
                      type="checkbox"
                      id="OTHER"
                      value="OTHER"
                      v-model="negativeReasons"
                    />
                    <label for="OTHER">기타</label>
                  </div>

                  <input
                    v-if="negativeReasons.includes('OTHER')"
                    v-model="customNegativeReason"
                    type="text"
                    placeholder="사유를 입력해주세요."
                  />
                </div>

                <div class="btn-box">
                  <button class="neutral-btn" @click="surveyStep = 1">
                    이전
                  </button>

                  <button
                    :class="
                      negativeReasons.length === 0 ||
                      (negativeReasons.includes('OTHER') &&
                        !customNegativeReason.trim())
                        ? 'disabled'
                        : 'active-btn'
                    "
                    :disabled="
                      negativeReasons.length === 0 ||
                      (negativeReasons.includes('OTHER') &&
                        !customNegativeReason.trim())
                    "
                    @click="handleSubmitFeedback"
                  >
                    제출
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </template>
  </main>
</template>

<style>
.review-detail {
  padding-top: var(--header-height);
  padding-bottom: 160px;
}

.review-detail .work-info-container {
  aspect-ratio: 1/1;
  overflow: hidden;
}

.review-detail .work-info-container .img-box {
  margin-top: -5%;

  &.holder {
    margin-top: -25%;
  }
}

.review-detail .work-info-container .icon-box {
  position: absolute;
  top: 10px;
  right: 10px;
  color: #f6f4f0;
  z-index: 10;
  cursor: pointer;
}

.review-detail .work-info-container .modal-menu-box {
  position: absolute;
  top: 46px;
  right: 16px;
  background-color: var(--bg-elevated);
  padding: 10px;
  border-radius: 8px;
  transition: opacity 0.2s ease;
  opacity: 0;
  pointer-events: none;
}

.review-detail .work-info-container .modal-menu-box.active {
  opacity: 1;
  pointer-events: auto;
}

.review-detail .work-info-container .modal-menu-box p {
  margin-bottom: 4px;
  cursor: pointer;
}

.review-detail .work-info-container .modal-menu-box p:last-child {
  color: var(--error);
  margin-bottom: 0;
}

.review-detail .meta-container {
  display: grid;
  grid-template-columns: 1fr 2fr 1fr;
  gap: 8px;
  text-align: center;
  margin-top: -30px;
}

.review-detail .meta-container > div {
  border-radius: 8px;
  background-color: var(--bg-elevated);
  box-shadow: var(--box-default);
  padding: 8px;
}

.review-detail .meta-container .icon {
  display: inline-block;
  color: var(--text-icon);
  margin-bottom: 2px;
}

.review-detail .watch-period-box .date-box {
  display: flex;
  gap: 2px;
  justify-content: center;
}

.review-detail .rating-box .rating-standard {
  color: var(--text-sub);
}

.review-detail .comment-container {
  margin-top: 30px;
}

.review-detail .comment-container .text-box {
  font-size: var(--font-size-long);
  color: var(--text-sub);
  text-align: justify;
  white-space: pre-wrap;
  border-radius: 8px;
  background-color: var(--bg-surface);
  padding: 12px;
  box-shadow: var(--box-default);
}

.review-detail .comment-container .state-null {
  text-align: center;
  padding: 40px 0;
}

.review-detail .tags-container {
  margin-top: 40px;
}

.review-detail .tags-container .head-box {
  display: flex;
  justify-content: space-between;
}

.review-detail .tags-container .head-box .title-box {
  display: flex;
  gap: 6px;
  align-items: center;
}

.review-detail .tooltip .tooltip-content {
  max-width: 320px;
}

.review-detail .tags-container .retry {
  text-align: center;
}

.review-detail .tags-container .retry .btn-box {
  margin-top: 10px;
}

.review-detail .tags-box {
  margin-top: 12px;
}

.review-detail .tags-box .skeleton {
  width: 60px;
  height: 22px;
  border-radius: 5px;
  margin-right: 2px;
  background: linear-gradient(120deg, #d6d6d6 25%, #e5e5e5 50%, #d6d6d6 75%);
  background-size: 250% 100%;
  animation: skeleton-shimmer 4s infinite linear;
}

.review-detail .tags-box .tag-item.positive:before,
.review-detail .tags-box .tag-item.negative:before {
  display: inline-block;
  margin-right: 4px;
}

.review-detail .tags-box .tag-item.positive:before {
  content: "▲";
  color: var(--success);
}

.review-detail .tags-box .tag-item.negative:before {
  content: "▼";
  color: var(--error);
}

.review-detail .tags-container .head-box p button {
  margin-left: 8px;
}

.ai-tag-survey-modal .rating-box {
  display: flex;
  gap: 20px;
  margin-top: 20px;
}

.ai-tag-survey-modal .input-box {
  display: flex;
  gap: 4px;
  align-items: center;
}

.modal-bg.ai-tag-survey-modal .input-box input {
  margin-top: 0;
}

.ai-tag-survey-modal .btn-box {
  display: flex;
  gap: 10px;
  margin-top: 20px;
  justify-content: right;
}

.ai-tag-survey-modal .feedback-reason {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  margin-top: 20px;
}

.ai-tag-survey-modal .feedback-reason .input-box {
  display: inline-flex;
  flex: 0 0 auto;
  width: auto;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.ai-tag-survey-modal .feedback-reason .input-box input {
  flex: 0 0 auto;
  width: auto;
  margin: 0;
}

.ai-tag-survey-modal .feedback-reason .input-box label {
  white-space: nowrap;
}

.ai-tag-survey-modal .disabled {
  background-color: #a4a9b5;
  color: var(--text-menu);
  cursor: not-allowed;
}

@keyframes skeleton-shimmer {
  0% {
    background-position: 200% 0;
  }

  100% {
    background-position: -200% 0;
  }
}

@media screen and (min-width: 520px) {
  .review-detail .work-info-container {
    aspect-ratio: 3 / 2;
  }

  .review-detail .work-info-container .img-box {
    margin-top: -10%;

    &.holder {
      margin-top: -45%;
    }
  }
}

@media screen and (min-width: 640px) {
  .review-detail .work-info-container {
    aspect-ratio: 5 / 3;
  }
}
</style>
