<script setup>
import { useI18n } from "@/composables/use-i18n.js";
import SubscriptionSourcesGrid from "./subscriptions/SubscriptionSourcesGrid.vue";
import SubscriptionTargetBar from "./subscriptions/SubscriptionTargetBar.vue";
import SubscriptionLinkCard from "./subscriptions/SubscriptionLinkCard.vue";

defineOptions({ name: "SubscriptionsView" });
const { t } = useI18n();
</script>

<template>
  <div
    class="flex flex-col gap-3 px-7 pt-5 pb-6 max-[1050px]:px-6 md:h-full max-md:min-h-full max-md:flex-none max-md:px-3.5 max-md:pt-1.5 max-md:pb-3"
  >
    <h1 class="sr-only">{{ t("订阅转换", "Subscriptions") }}</h1>

    <SubscriptionSourcesGrid />

    <!-- Bottom dock: Clients, Options, Generated Link -->
    <div class="grid flex-none gap-3">
      <SubscriptionTargetBar />
      <SubscriptionLinkCard />
    </div>
  </div>
</template>
