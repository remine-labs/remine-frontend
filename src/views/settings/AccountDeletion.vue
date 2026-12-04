<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { deleteAccount, getMe, type MeResponse } from "../../api/auth";
import { useToast } from "../../composables/useToast";

const confirmationText = "위 사항을 확인하고 동의하였습니다.";
const user = ref<MeResponse | null>(null);
const typedConfirmation = ref("");
const loadError = ref("");
const isDeleting = ref(false);
const router = useRouter();
const { showToast } = useToast();

const cancelAccountDeletion = () => {
  router.push("/settings");
};

const submitAccountDeletion = async () => {
  if (typedConfirmation.value !== confirmationText || isDeleting.value) {
    return;
  }

  if (!window.confirm("탈퇴를 진행할까요?")) {
    return;
  }

  isDeleting.value = true;

  try {
    await deleteAccount();
    showToast("계정이 탈퇴되었습니다.");
    await router.replace("/");
  } catch (error) {
    console.error("계정 탈퇴 실패", error);
    showToast("계정 탈퇴에 실패했습니다. 잠시 후 다시 시도해 주세요.", "error");
  } finally {
    isDeleting.value = false;
  }
};

onMounted(async () => {
  try {
    user.value = await getMe();
  } catch (error) {
    console.error("계정 정보 조회 실패", error);
    loadError.value = "계정 정보를 불러오지 못했습니다.";
  }
});
</script>

<template>
  <main class="account-deletion">
    <div class="wrap">
      <div class="notice-container">
        <section class="notice-box">
          <h2 class="title">탈퇴할 계정</h2>
          <template v-if="user">
            <p>로그인 수단: {{ user.provider }}</p>
            <p>이메일: {{ user.email }}</p>
          </template>
          <p v-else-if="loadError" role="alert">{{ loadError }}</p>
          <p v-else>계정 정보를 불러오는 중입니다.</p>
        </section>

        <section class="notice-box">
          <h2 class="title">탈퇴 시 삭제되는 데이터</h2>
          <p>
            작성한 리뷰, 관심 작품, 추천 작품, YouTube 재생 목록 연동 내역이 삭제되며 복구할 수 없습니다.
          </p>
        </section>

        <section class="notice-box">
          <h2 class="title">재가입 안내</h2>
          <p>탈퇴 후에도 같은 계정으로 다시 가입할 수 있습니다.</p>
        </section>
      </div>

      <section class="confirm-container">
        <h2 class="title">탈퇴 확인</h2>
        <div class="input-box">
          <label for="deletion-confirmation">
            위 내용을 확인하고 동의하시면 아래 문구를 입력해 주세요.
          </label>
          <p id="deletion-confirmation-text">{{ confirmationText }}</p>
          <input
            id="deletion-confirmation"
            v-model="typedConfirmation"
            type="text"
            class="input-text"
            autocomplete="off"
            aria-describedby="deletion-confirmation-text"
          />
        </div>
      </section>

      <div class="btn-box">
        <button
          class="neutral-btn"
          type="button"
          :disabled="isDeleting"
          @click="cancelAccountDeletion"
        >
          취소
        </button>
        <button
          class="active-btn"
          type="button"
          :disabled="typedConfirmation !== confirmationText || isDeleting"
          @click="submitAccountDeletion"
        >
          {{ isDeleting ? "탈퇴 처리 중..." : "계정 삭제" }}
        </button>
      </div>
    </div>
  </main>
</template>

<style>
.account-deletion {
  display: flex;
  flex-direction: column;

  .wrap {
    display: flex;
    flex-direction: column;
    flex: 1;
  }

  .notice-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .notice-box {
    padding: 10px 16px;
    border-radius: 16px;
    background-color: var(--bg-elevated);
    box-shadow: var(--box-default);
    overflow-wrap: anywhere;

    p {
      color: var(--text-sub);
    }
  }

  .confirm-container {
    margin-top: 20px;

    .input-box p {
      margin: 4px 0 8px;
      font-weight: 600;
    }

    .input-text {
      width: 100%;
    }
  }

  .btn-box {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: auto;
    padding-top: 20px;

    button:disabled {
      background-color: var(--btn-neutral-bg);
      color: var(--text-main);
      opacity: 0.6;
      cursor: default;
    }
  }
}
</style>
