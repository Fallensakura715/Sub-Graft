<template>
  <div
    :key="viewVersion"
    @click="click"
    @input="input"
    @change="change"
    @keydown="keydown"
  >
    <StudioMarkup :markup="viewMarkup" />
  </div>
</template>

<script setup>
import StudioMarkup from "./StudioMarkup.js";
import { useStudio } from "../studio/useStudio.js";

const { viewMarkup, viewVersion, click, input, change, keydown } = useStudio();
</script>
