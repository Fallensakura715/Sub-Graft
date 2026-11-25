<template>
  <div
    @click="click"
    @input="input"
    @change="change"
    @keydown="keydown"
  >
    <StudioMarkup :markup="viewMarkup" :version="viewVersion" />
  </div>
</template>

<script setup>
import StudioMarkup from "./StudioMarkup.js";
import { useStudio } from "../studio/useStudio.js";

const { viewMarkup, viewVersion, click, input, change, keydown } = useStudio();
</script>
