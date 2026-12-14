<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { addPlaylist, getPlaylists } from "../../api/youtube";
import type { Playlist } from "../../api/youtube";
import { PhListPlus, PhX } from "@phosphor-icons/vue";
import ImagePlaceholder from "../../components/ImagePlaceholder.vue";

const router = useRouter();

const playlistUrl = ref("");
const isAddPlaylistModalOpen = ref(false);
const playlists = ref<Playlist[] | null>(null);
const placeholderImages = ref<Record<string, boolean>>({});

const handlePlaceholderChange = (
  playlistUrl: string,
  isPlaceholder: boolean,
) => {
  placeholderImages.value[playlistUrl] = isPlaceholder;
};

const goToWatchlist = () => {
  router.push("/watchlist");
};

const goToPlaylistDetail = (playlist: Playlist) => {
  router.push({
    name: "playlistDetail",
    query: {
      url: playlist.playlistUrl,
    },
    state: {
      playlistName: playlist.playlistName,
      videoCount: playlist.videoCount,
    },
  });
};

const fetchPlaylists = async () => {
  try {
    const res = await getPlaylists();

    playlists.value = res.data?.data ?? [];
  } catch (error) {
    console.error(error);
  }
};

const handleAddPlaylist = async () => {
  try {
    await addPlaylist(playlistUrl.value);

    playlistUrl.value = "";
    isAddPlaylistModalOpen.value = false;
    await fetchPlaylists();
  } catch (error) {
    console.error(error);
  }
};

onMounted(fetchPlaylists);
</script>

<template>
  <main class="playlists">
    <div class="wrap">
      <div class="tab-container">
        <div class="saved-works-box" @click="goToWatchlist">저장한 작품</div>
        <div class="youtube-playlist-box active">재생 목록</div>
      </div>
      <div class="playlists-container">
        <div v-if="playlists?.length === 0" class="empty-playlists">
          <h3 class="title">아직 추가된 플레이리스트가 없어요!</h3>
          <p>
            ReMine에 유튜브 플레이리스트를 추가하면<br />
            클릭만으로도 작품을 검색할 수 있어요.
          </p>
          <div class="btn-box">
            <button
              type="button"
              class="active-btn"
              @click="isAddPlaylistModalOpen = true"
            >
              추가하기
            </button>
          </div>
        </div>
        <div
          class="playlist-box relative"
          v-for="item in playlists"
          :key="item.playlistName"
          @click="goToPlaylistDetail(item)"
        >
          <div
            class="img-box"
            :class="{
              holder: placeholderImages[item.playlistUrl] ?? !item.thumbnailUrl,
            }"
            @click="goToPlaylistDetail(item)"
          >
            <ImagePlaceholder
              :src="item.thumbnailUrl || ''"
              :alt="item.playlistName"
              @placeholder-change="
                handlePlaceholderChange(item.playlistUrl, $event)
              "
            />
          </div>
          <div class="info-box">
            <p class="playlist-name title" @click="goToPlaylistDetail(item)">
              {{ item.playlistName }}
            </p>
            <!-- FIXME: 서버 연결 후, DB에서 가져오지 않을 때 개수 확인 필요
                         1. videoCount가 58개에서 변경되었는가
                         2. privateVideo, deletedVideo는 제외된 값인가
                         3. 아닐 경우 video-count를 삭제하고 updatedAt으로 대체
                         4. 실제 영상 개수는 상세 페이지에서 확인 -->
            <p class="video-count">{{ item.videoCount }}개</p>
            <button class="move-to-total-video-list">전체 영상 보기</button>
          </div>
        </div>
      </div>
    </div>
    <div class="floating-box">
      <div class="icon-box add-playlist">
        <button @click="isAddPlaylistModalOpen = true">
          <PhListPlus :size="24" />
        </button>
      </div>
    </div>
    <div
      class="modal-bg add-playlist-modal"
      :class="{ hidden: !isAddPlaylistModalOpen }"
    >
      <div class="modal-container">
        <div class="header">
          <p class="title">재생목록 추가</p>
          <button
            type="button"
            class="close-btn"
            aria-label="닫기"
            @click="isAddPlaylistModalOpen = false"
          >
            <PhX :size="20" aria-hidden="true" />
          </button>
        </div>
        <div class="body">
          <p class="description">
            플레이리스트 연동을 위해서는 공개 범위가 최소
            <strong>'일부 허용'</strong>이어야 합니다.
          </p>
          <div class="input-text">
            <input
              type="text"
              placeholder="YouTube 플레이리스트 URL을 입력하세요"
              v-model="playlistUrl"
            />
          </div>
        </div>
        <div class="footer">
          <div class="btn-box">
            <button
              class="close neutral-btn"
              @click="isAddPlaylistModalOpen = false"
            >
              취소
            </button>
            <button
              class="add-playlist-btn active-btn"
              @click="handleAddPlaylist"
            >
              추가
            </button>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>

<style>
.playlists .playlists-container {
  margin-top: 16px;
}

.playlists .empty-playlists {
  display: grid;
  justify-items: center;
  gap: 16px;
  text-align: center;
}

.playlists .playlist-box {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
  cursor: pointer;
}

.playlists .playlist-box .img-box {
  width: calc(50% - 4px);
  border-radius: 8px;
  overflow: hidden;
  aspect-ratio: 16 / 9;
}

.playlists .playlist-box .info-box {
  padding: 6px 0;
}

.playlists .move-to-total-video-list {
  position: absolute;
  bottom: 0;
  right: 0;
  z-index: inherit;
}

.playlists .floating-box .add-playlist {
  background-color: var(--bg-surface);
}

.playlists {
  .empty-playlists {
    margin-top: 30%;

    .title {
      font-size: var(--font-size-section);
    }
  }
  .add-playlist-modal {
    .description {
      margin-bottom: 10px;
    }
  }
}
</style>
