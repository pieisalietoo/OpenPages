<script setup lang="ts">
import { inject } from 'vue'
import { isTextLike, type Section } from '../model/section'
import { contentTransformCss } from '../model/viewport-content'
import { OP_RENDER_CTX } from './render-ctx'

defineProps<{ section: Section }>()

const ctx = inject(OP_RENDER_CTX)
if (!ctx) throw new Error('OpSectionNode must be rendered inside OpenPagesRenderer')
const {
  i18n,
  visibleChildren,
  isDragUnclipped,
  resizeHandles,
  snapTargetIds,
  textEditMode,
  lineLayouts,
  sectionClass,
  sectionStyle,
  onSectionClickStop,
  beginDrag,
  beginTextEdit,
  isEditing,
  showResize,
  isHtmlModeText,
  textOf,
  imageSrc,
  imageAlt,
  linesBoxStyle,
  textFrameStyle,
  balloonGraphics,
  lineFontPx,
  lineBoxStyle,
  runBoxStyle,
  wysiwygSelectionRects,
  wysiwygCaretStyle,
  onSourceInput,
  onTextEditInput,
  onCompositionStart,
  onCompositionEnd,
  onWysiwygPointerDown,
  onWysiwygPointerMove,
  onWysiwygPointerUp,
  onWysiwygKeydown,
  onWysiwygCopy,
  onWysiwygCut,
  onWysiwygPaste,
} = ctx
</script>

<template>
  <div
    class="op-section"
    :class="sectionClass(section)"
    :data-op-section="section.id"
    :data-op-section-type="section.type"
    :data-op-snap-target="snapTargetIds.has(section.id) ? '' : undefined"
    :data-op-drag-unclipped="isDragUnclipped(section) ? '' : undefined"
    :data-border-style="section.type === 'panel' ? section.borderStyle : undefined"
    :data-balloon-style="section.type === 'balloon' ? section.balloonStyle : undefined"
    :style="sectionStyle(section)"
    @click.stop="onSectionClickStop"
    @pointerdown.stop="beginDrag('move', section, $event)"
    @dblclick.stop="beginTextEdit(section)"
  >
    <template v-if="isTextLike(section)">
      <svg
        v-if="balloonGraphics(section)"
        class="op-balloon-shape"
        overflow="visible"
        aria-hidden="true"
        pointer-events="none"
        :width="section.width"
        :height="section.height"
      >
        <path
          data-op-balloon-body
          :d="balloonGraphics(section)?.body"
          :fill="balloonGraphics(section)?.fill"
          :stroke="balloonGraphics(section)?.stroke"
          :stroke-width="balloonGraphics(section)?.strokeWidth"
        />
        <path
          v-if="balloonGraphics(section)?.tail"
          data-op-balloon-tail-shape
          :d="balloonGraphics(section)?.tail ?? undefined"
          :fill="balloonGraphics(section)?.fill"
          :stroke="balloonGraphics(section)?.stroke"
          :stroke-width="balloonGraphics(section)?.strokeWidth"
          stroke-linejoin="round"
        />
        <circle
          v-for="(bubble, bubbleIndex) in balloonGraphics(section)?.bubbles ?? []"
          :key="bubbleIndex"
          data-op-balloon-tail-shape
          :cx="bubble.cx"
          :cy="bubble.cy"
          :r="bubble.r"
          :fill="balloonGraphics(section)?.fill"
          :stroke="balloonGraphics(section)?.stroke"
          :stroke-width="balloonGraphics(section)?.strokeWidth"
        />
      </svg>
      <textarea
        v-if="isEditing(section) && textEditMode === 'source'"
        class="op-section-text-source"
        data-op-text-source
        @pointerdown.stop
        @input="onSourceInput"
      />
      <!-- nosemgrep: javascript.vue.security.audit.xss.templates.avoid-v-html.avoid-v-html -- textOf() sanitizes (sanitizePanelHtml) after resolving bindings -->
      <div v-else-if="isHtmlModeText(section)" v-html="textOf(section)"
        class="op-section-html"
        data-op-html
      />
      <template v-else>
        <div
          class="op-section-lines"
          :class="{ 'is-editing': isEditing(section) && textEditMode === 'wysiwyg' }"
          data-op-lines
          :style="linesBoxStyle(section)"
        >
          <div
            v-for="(line, lineIndex) in lineLayouts.get(section.id)?.lines ?? []"
            :key="`${section.id}-${lineIndex}`"
            class="op-line"
            data-op-line
            :data-op-marker="line.listMarker || undefined"
            :data-op-font-px="String(lineFontPx(section, line))"
            :style="
              lineBoxStyle(
                section,
                line,
                lineLayouts.get(section.id)?.fontSize ?? section.fontSize,
              )
            "
          >
            <template v-if="line.runs && line.runs.length">
              <span
                v-for="(run, runIndex) in line.runs"
                :key="runIndex"
                data-op-run
                :data-op-bold="run.bold ? '' : undefined"
                :data-op-italic="run.italic ? '' : undefined"
                :data-op-underline="run.underline ? '' : undefined"
                :data-op-strike="run.strike ? '' : undefined"
                :data-op-color="run.color ? '' : undefined"
                :style="runBoxStyle(run)"
                >{{ run.text }}</span
              >
            </template>
            <template v-else>{{ line.text }}</template>
          </div>
          <div
            v-for="(sel, selIndex) in isEditing(section) && textEditMode === 'wysiwyg'
              ? wysiwygSelectionRects(section)
              : []"
            :key="`${section.id}-sel-${selIndex}`"
            class="op-text-sel"
            data-op-text-sel
            :style="{
              left: `${sel.x}px`,
              top: `${sel.y}px`,
              width: `${sel.width}px`,
              height: `${sel.height}px`,
            }"
          />
          <div
            v-if="isEditing(section) && textEditMode === 'wysiwyg'"
            class="op-text-caret"
            data-op-text-caret
            :style="wysiwygCaretStyle(section)"
          />
        </div>
        <div
          v-if="isEditing(section) && textEditMode === 'wysiwyg'"
          class="op-section-text-edit"
          data-op-text-edit
          :style="textFrameStyle(section)"
          contenteditable="true"
          spellcheck="false"
          role="textbox"
          aria-multiline="true"
          :aria-label="i18n.t('chrome.editText')"
          @pointerdown.stop="onWysiwygPointerDown(section, $event)"
          @pointermove="onWysiwygPointerMove(section, $event)"
          @pointerup="onWysiwygPointerUp($event)"
          @pointercancel="onWysiwygPointerUp($event)"
          @keydown="onWysiwygKeydown"
          @copy="onWysiwygCopy"
          @cut="onWysiwygCut"
          @paste="onWysiwygPaste"
          @input="onTextEditInput"
          @compositionstart="onCompositionStart"
          @compositionend="onCompositionEnd"
        />
      </template>
    </template>
    <div
      v-else-if="section.type === 'image' && !imageSrc(section)"
      class="op-section-image-placeholder"
      data-op-image-placeholder
      aria-hidden="true"
    />
    <img
      v-else-if="section.type === 'image'"
      class="op-section-image"
      :src="imageSrc(section)"
      :alt="imageAlt(section)"
      :style="{
        objectFit: section.fit,
        transform: contentTransformCss(section),
        transformOrigin: 'center center',
      }"
    />
    <template v-else-if="section.type === 'panel'">
      <div class="op-section-panel" :data-border-style="section.borderStyle" />
      <OpSectionNode v-for="child in visibleChildren(section)" :key="child.id" :section="child" />
    </template>
    <div v-else-if="section.type === 'runaround'" class="op-section-runaround" />
    <div v-else-if="section.type === 'rule'" class="op-section-rule" />
    <template v-if="showResize(section) && !isEditing(section)">
      <button
        v-if="section.type === 'balloon'"
        type="button"
        class="op-balloon-tail-handle"
        data-op-balloon-tail
        :style="{ left: `${section.tailX}px`, top: `${section.tailY}px` }"
        :aria-label="i18n.t('chrome.balloonTail')"
        @pointerdown.stop="beginDrag('tail', section, $event)"
      />
      <button
        v-for="handle in resizeHandles"
        :key="handle"
        type="button"
        class="op-resize-handle"
        :class="`op-resize-handle--${handle}`"
        :data-op-resize="section.id"
        :data-op-resize-handle="handle"
        :aria-label="i18n.t('chrome.resizeSection')"
        @pointerdown.stop="beginDrag('resize', section, $event, handle)"
      />
    </template>
  </div>
</template>
