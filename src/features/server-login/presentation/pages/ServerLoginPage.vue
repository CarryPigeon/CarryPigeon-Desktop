<script setup lang="ts">
/**
 * @fileoverview ServerLoginPage.vue
 * @description server-login｜页面：服务器登录（运行期页面态）。
 */
import { useRouter } from "vue-router";
import ServerLoginSurface from "../components/ServerLoginSurface.vue";
import type { ServerLoginNavigateTarget } from "../../api-types";

const router = useRouter();

const NAVIGATE_ROUTES: Record<ServerLoginNavigateTarget, string> = {
  servers: "/servers",
  plugins: "/plugins",
  register: "/register",
};

function handleNavigate(target: ServerLoginNavigateTarget): void {
  void router.push(NAVIGATE_ROUTES[target] ?? "/login");
}

function handleSignedIn(): void {
  void router.replace("/chat");
}
</script>

<template>
  <ServerLoginSurface mode="page" @navigate="handleNavigate" @signed-in="handleSignedIn" />
</template>
