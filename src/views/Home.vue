<script setup lang="ts">
import { ref, onMounted } from "vue";
import { useRouter } from "vue-router";
import { getMe, type MeResponse } from "../api/auth";
import { getCurrentUser } from "../composables/useAuthState";
import { api } from "../api/client";
import { PhPencil, PhStar } from "@phosphor-icons/vue";
import WorkCard from "../components/WorkCard.vue";
import Loader from "../components/Loader.vue";
import ImagePlaceholder from "../components/ImagePlaceholder.vue";
import { addWatchlist, deleteWatchlist } from "../api/watchlist";
import {
  getWatchlistOverride,
  setWatchlistOverride,
} from "../composables/useWatchlistState";

const router = useRouter();

interface Review {
  reviewId: number;
  workId: number;
  workTitle: string;
  workPosterPath: string;
  workReleaseDate: string;
  mediaType: string;
  rating: number;
  createdAt: string;
}

interface TrendingWork {
  workId: number;
  workTitle: string;
  workPosterPath: string;
  workReleaseDate: string;
  mediaType: "movie" | "tv";
  isWatchlisted: boolean;
}

interface TrendingApiWork extends Omit<TrendingWork, "isWatchlisted"> {
  inWatchlist: boolean;
}

const trendingWorks = ref<TrendingWork[]>([]);
const isLoadingTrending = ref(false);
let trendingRequestId = 0;

const isLoadingHome = ref(true);
const loading = ref(false);
const timeline = ref<Review[]>([]);
const placeholderReviews = ref<Record<number, boolean>>({});

const handleTimelinePlaceholderChange = (
  reviewId: number,
  isPlaceholder: boolean,
) => {
  placeholderReviews.value[reviewId] = isPlaceholder;
};

const user = ref<MeResponse | null>(null);

const container = ref<HTMLElement | null>(null);

const activeTab = ref<"movie" | "tv">("movie");

let isDragging = false;
let startX = 0;
let scrollLeft = 0;

const handleMouseDown = (e: MouseEvent) => {
  if (!container.value) return;

  isDragging = true;
  startX = e.pageX - container.value.offsetLeft;
  scrollLeft = container.value.scrollLeft;
};

const handleMouseMove = (e: MouseEvent) => {
  if (!isDragging || !container.value) return;

  const x = e.pageX - container.value.offsetLeft;
  const walk = x - startX;

  container.value.scrollLeft = scrollLeft - walk;
};

const handleMouseUp = () => {
  isDragging = false;
};

const formatRelativeDate = (date: string | Date | null) => {
  if (!date) return "";

  const d = new Date(date);
  const today = new Date();

  const todayDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );

  const targetDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diff = Math.floor(
    (todayDate.getTime() - targetDate.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diff === 0) return "오늘";
  if (diff === 1) return "어제";
  return `${diff}일 전`;
};

const goToReviewDetail = (reviewId: number, workTitle: string) => {
  router.push({
    path: `/review/${reviewId}`,
    state: { headerTitle: workTitle },
  });
};

const loadHome = async () => {
  user.value = getCurrentUser();

  if (!user.value) {
    try {
      user.value = await getMe();
    } catch (error) {
      console.log("getMe 실패:", error);
    }
  }

  try {
    await Promise.all([
      user.value ? fetchTimeline() : Promise.resolve(),
      fetchTrending(activeTab.value),
    ]);
  } finally {
    isLoadingHome.value = false;
  }
};

const toggleWatchlistHandler = async (work: TrendingWork) => {
  try {
    const isWatchlisted = !work.isWatchlisted;
    if (work.isWatchlisted) {
      await deleteWatchlist(work.mediaType, work.workId);
    } else {
      await addWatchlist({
        workId: work.workId,
        mediaType: work.mediaType,
        workTitle: work.workTitle,
        workPosterPath: work.workPosterPath,
        workReleaseDate: work.workReleaseDate,
      });
    }

    work.isWatchlisted = isWatchlisted;
    setWatchlistOverride(work.mediaType, work.workId, isWatchlisted);
  } catch (error) {
    console.error("관심 작품 변경 실패", error);
  }
};

const fetchTimeline = async () => {
  loading.value = true;
  try {
    const res = await api.get("/api/reviews/timeline", {
      params: {
        page: 1,
        size: 5,
        sortType: "LATEST",
      },
    });

    timeline.value = res.data.data.content;
  } catch (error) {
    console.error("timeline 조회 실패", error);
    timeline.value = [];
  } finally {
    loading.value = false;
  }
};

const fetchTrending = async (mediaType: "movie" | "tv") => {
  const requestId = ++trendingRequestId;
  activeTab.value = mediaType;
  isLoadingTrending.value = true;

  try {
    const res = await api.get(`/api/tmdb/contents/trending/${mediaType}`);
    if (requestId !== trendingRequestId) return;

    trendingWorks.value = res.data.data.results
      .slice(0, 8)
      .map((work: TrendingApiWork) => ({
        ...work,
        isWatchlisted:
          getWatchlistOverride(work.mediaType, work.workId) ?? work.inWatchlist,
      }));
  } catch (error) {
    if (requestId !== trendingRequestId) return;

    console.error("인기작 조회 실패", error);
    trendingWorks.value = [];
  } finally {
    if (requestId === trendingRequestId) {
      isLoadingTrending.value = false;
    }
  }
};

onMounted(() => {
  loadHome();
});
</script>

<template>
  <Loader v-if="isLoadingHome">화면을 구성중입니다.</Loader>
  <main v-else class="home">
    <div class="wrap">
      <section class="personalized">
        <h3 class="title">최근 작성 리뷰</h3>
        <!-- 로그인 상태 -->
        <div v-if="user" class="frame">
          <div
            ref="container"
            class="recent-reviews-container"
            @mousedown="handleMouseDown"
            @mousemove="handleMouseMove"
            @mouseup="handleMouseUp"
            @mouseleave="handleMouseUp"
          >
            <div
              v-for="item in timeline.slice(0, 5)"
              :key="item.reviewId"
              class="review-card relative"
              @click="goToReviewDetail(item.reviewId, item.workTitle)"
            >
              <div
                class="img-box"
                :class="{
                  holder:
                    placeholderReviews[item.reviewId] ?? !item.workPosterPath,
                }"
              >
                <ImagePlaceholder
                  :src="
                    item.workPosterPath
                      ? `https://image.tmdb.org/t/p/w200${item.workPosterPath}`
                      : ''
                  "
                  :alt="item.workTitle"
                  @placeholder-change="
                    handleTimelinePlaceholderChange(item.reviewId, $event)
                  "
                />
              </div>

              <div class="review-info-box">
                <div class="created-date">
                  <PhPencil class="icon pencil" />
                  <span>{{ formatRelativeDate(item.createdAt) }}</span>
                </div>

                <div class="rating">
                  <PhStar class="icon star" />
                  <span>{{ item.rating }} / 5</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        <!-- 비로그인 상태 -->
        <div v-else class="login-prompt">
          <p>
            <RouterLink to="/login">로그인</RouterLink>하고 리뷰를 작성해보세요.
          </p>
          <p>AI가 태그를 생성해드립니다.</p>
        </div>
      </section>
      <!-- TODO: ReMine 추천작 -->
      <section class="recommend">
        <div v-if="user" class="remine-recommend-container">
          <h3 class="title">나를 위한 작품 추천</h3>
        </div>
      </section>
      <!-- TODO: TMDB 인기작 + 장르로 가져올 수 있는지 -->
      <section class="trending">
        <div class="tmdb-trending-container">
          <h3 class="title">주간 인기작</h3>
          <div class="tabs">
            <button
              class="tab"
              :class="{ active: activeTab === 'movie' }"
              @click="fetchTrending('movie')"
            >
              영화
            </button>
            <button
              class="tab"
              :class="{ active: activeTab === 'tv' }"
              @click="fetchTrending('tv')"
            >
              TV
            </button>
          </div>
          <!-- TODO: loader 스타일 -->
          <Loader v-if="isLoadingTrending" class="trending-loader">
            주간 인기작을 불러오고 있어요.
          </Loader>
          <div v-else class="works-list-container">
            <WorkCard
              v-for="work in trendingWorks.slice(0, 8)"
              :key="work.workId"
              :work-id="work.workId"
              :work-title="work.workTitle"
              :work-poster-path="work.workPosterPath"
              :work-release-date="work.workReleaseDate"
              :media-type="work.mediaType"
              :is-watchlisted="work.isWatchlisted"
              @toggle-watchlist="toggleWatchlistHandler(work)"
            />
          </div>
        </div>
      </section>
      <!-- TODO: YouTube Playlists -->
      <!-- <section class="playlists">
        <h3 class="title">궁금했던 그 작품, 바로 찾아보세요 🔍</h3>
        <p class="description">
          유튜브 플레이리스트 속 작품도 손쉽게 찾아드려요.
        </p>
      </section> -->
    </div>
  </main>
</template>

<style>
.home {
  section {
    margin-bottom: 24px;
    h3 {
      font-size: var(--font-size-section);
    }
  }
}

.home .recent-reviews-container {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  scrollbar-width: none;
  padding-right: 20px;
  cursor: grab;
}

.home .recent-reviews-container:active {
  cursor: grabbing;
}

.home .recent-reviews-container .review-card {
  width: 27%;
  max-width: 230px;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: 8px;
}

.home .recent-reviews-container .review-info-box {
  display: flex;
  justify-content: end;
  align-items: start;
  flex-direction: column;
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 50%;
  padding: 0 0 4% 6%;
  color: var(--text-static-wh);
  background: linear-gradient(
    to top,
    var(--text-static-bk) 0%,
    var(--text-static-bk) 25%,
    transparent 100%
  );
}

.home .recent-reviews-container .review-info-box > div {
  display: flex;
  gap: 6px;
  align-items: center;
}

.home .login-prompt {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-self: center;
  padding: 60px 0;

  a {
    color: var(--color-brand);
    font-weight: bold;
    font-family: var(--font-family-logo);
    font-size: var(--font-size-title);
  }
}

.home .tmdb-trending-container {
  .tabs {
    display: flex;
    gap: 8px;
    align-items: center;
    margin: 10px 0;

    .tab {
      background-color: var(--chip-default-bg);
      padding: 4px;
      min-width: 60px;
      border-radius: 12px;
      transition: 0.3s ease-in-out;

      &.active {
        background-color: var(--btn-active-bg);
        color: var(--text-inverse);
        font-weight: 500;
      }
    }
  }
}
</style>
