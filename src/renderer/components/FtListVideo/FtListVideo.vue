<template>
  <div
    class="ft-list-video ft-list-item"
    :class="{
      list: effectiveListTypeIsList,
      grid: !effectiveListTypeIsList,
      [appearance]: true,
      watched: addWatchedStyle
    }"
  >
    <div
      v-if="showGrabBar"
      class="grabBar"
      :class="{
        grabBarDisabled: !grabBarEnabled,
      }"
    >
      <FontAwesomeIcon
        :icon="['fas', 'fa-bars']"
      />
    </div>
    <div
      ref="thumbnailElement"
      class="videoThumbnail"
      draggable="true"
      @dragstart="onDragStart"
    >
      <RouterLink
        class="thumbnailLink"
        tabindex="-1"
        :to="watchVideoRouterLink"
        @click.capture="handleWatchPageLinkClick"
      >
        <img
          :src="thumbnail"
          class="thumbnailImage"
          :class="{ blur: blurThumbnails }"
          alt=""
        >
      </RouterLink>
      <div
        v-if="isLive || isUpcoming || isStation || (displayDuration !== '' && displayDuration !== '0:00')"
        class="videoDuration"
        :class="{
          live: (isLive || isStation ),
          upcoming: isUpcoming
        }"
      >
        <template v-if="isLive">
          <FontAwesomeIcon
            :icon="['fa', 'tower-broadcast']"
            class="liveIcon"
          />
          {{ isPremiere ? t("Video.Premiere") : t("Video.Live") }}
        </template>
        <template v-else-if="isUpcoming">
          {{ t("Video.Upcoming") }}
        </template>
        <template v-else-if="isStation">
          <FontAwesomeIcon
            :icon="['fa', 'tower-broadcast']"
            class="liveIcon"
          />
          {{ t("Video.Station") }}
        </template>
        <template v-else>
          <FontAwesomeIcon
            v-if="isMusic"
            :icon="['fa', 'music']"
            class="musicIcon"
          />
          {{ displayDuration }}
        </template>
      </div>
      <FtIconButton
        v-if="externalPlayer !== '' && !externalPlayerIsDefaultViewingMode"
        :title="t('Video.External Player.OpenInTemplate', { externalPlayer })"
        :icon="['fas', 'external-link-alt']"
        class="externalPlayerIcon"
        theme="base"
        :padding="appearance === 'watchPlaylistItem' ? 6 : 7"
        :size="appearance === 'watchPlaylistItem' ? 12 : 16"
        draggable="true"
        @click="handleExternalPlayer"
        @dragstart="onDragStart"
      />
      <span
        class="playlistIcons"
        draggable="true"
        @dragstart="onDragStart"
      >
        <FtIconButton
          v-if="showPlaylists"
          :title="t('User Playlists.Add to Playlist')"
          :icon="['fas', 'plus']"
          class="addToPlaylistIcon"
          :class="alwaysShowAddToPlaylistButton ? 'alwaysVisible' : ''"
          :padding="playlistIconPadding"
          :size="playlistIconSize"
          @click="togglePlaylistPrompt"
        />
        <FtIconButton
          v-if="showPlaylists && isQuickBookmarkEnabled && quickBookmarkButtonEnabled"
          :title="quickBookmarkIconText"
          :icon="isInQuickBookmarkPlaylist ? ['fas', 'check'] : ['fas', 'bookmark']"
          class="quickBookmarkVideoIcon"
          :class="{
            bookmarked: isInQuickBookmarkPlaylist,
            alwaysVisible: alwaysShowAddToPlaylistButton,
          }"
          :theme="quickBookmarkIconTheme"
          :padding="playlistIconPadding"
          :size="playlistIconSize"
          @click="toggleQuickBookmarked"
        />
        <FtIconButton
          v-if="inUserPlaylist && canMoveVideoUp && !allowRowDrag"
          :title="t('User Playlists.Move Video Up')"
          :icon="effectiveListTypeIsList ? ['fas', 'arrow-up'] : ['fas', 'arrow-left']"
          class="upArrowIcon"
          :padding="playlistIconPadding"
          :size="playlistIconSize"
          @click="moveVideoUp"
        />
        <FtIconButton
          v-if="inUserPlaylist && canMoveVideoDown && !allowRowDrag"
          :title="t('User Playlists.Move Video Down')"
          :icon="effectiveListTypeIsList ? ['fas', 'arrow-down'] : ['fas', 'arrow-right']"
          class="downArrowIcon"
          :padding="playlistIconPadding"
          :size="playlistIconSize"
          @click="moveVideoDown"
        />
        <FtIconButton
          v-if="inUserPlaylist && canRemoveFromPlaylist"
          :title="t('User Playlists.Remove from Playlist')"
          :icon="['fas', 'trash']"
          class="trashIcon"
          :padding="playlistIconPadding"
          :size="playlistIconSize"
          @click="removeFromPlaylist"
        />
      </span>
      <div
        v-if="addWatchedStyle"
        class="videoWatched"
      >
        {{ t("Video.Watched") }}
      </div>
      <div
        v-if="historyEntryExists"
        class="watchedProgressBar"
        :style="{ inlineSize: progressPercentage + '%' }"
      />
    </div>
    <div
      class="info"
      draggable="true"
      @dragstart="onDragStart"
    >
      <RouterLink
        class="title"
        :to="watchVideoRouterLink"
        @click.capture="handleWatchPageLinkClick"
      >
        <h3
          class="h3Title"
          dir="auto"
        >
          {{ displayTitle }}
        </h3>
      </RouterLink>
      <div class="infoLine">
        <RouterLink
          v-if="!disableChannelLinks && channelId !== null"
          class="channelName"
          dir="auto"
          :to="`/channel/${channelId}`"
        >
          {{ channelName }}
        </RouterLink>
        <bdi v-else-if="channelName !== null">
          {{ channelName }}
        </bdi>
        <span
          v-if="!isLive && !isUpcoming && !isPremium && !isStation && !hideViews && viewCount != null"
          class="viewCount"
        >
          <template v-if="channelId !== null || channelName !== null"> • </template>
          {{ t('Global.Counts.View Count', { count: formattedViewCount }, viewCount) }}
        </span>
        <span
          v-if="uploadedTime !== '' && !isLive && !isStation"
          class="uploadedTime"
        > • {{ uploadedTime }}</span>
        <span
          v-if="(isLive || isStation) && !hideViews"
          class="viewCount"
        > • {{ t('Global.Counts.Watching Count', { count: parsedViewCount }, viewCount) }}</span>
      </div>
      <div
        v-if="is4k || hasCaptions || is8k || isNew || isVr180 || isVr360 || is3D"
        class="videoTagLine"
      >
        <div
          v-if="isNew"
          class="videoTag"
          :aria-label="t('Search Listing.Label.New')"
          role="img"
        >
          {{ t('Search Listing.Label.New') }}
        </div>
        <div
          v-if="is4k"
          class="videoTag"
          :aria-label="t('Search Listing.Label.4K')"
          role="img"
        >
          {{ t('Search Listing.Label.4K') }}
        </div>
        <div
          v-if="is8k"
          class="videoTag"
          :aria-label="t('Search Listing.Label.8K')"
          role="img"
        >
          {{ t('Search Listing.Label.8K') }}
        </div>
        <div
          v-if="isVr180"
          class="videoTag"
          :aria-label="t('Search Listing.Label.VR180')"
          role="img"
        >
          {{ t('Search Listing.Label.VR180') }}
        </div>
        <div
          v-if="isVr360"
          class="videoTag"
          :aria-label="t('Search Listing.Label.360 Video')"
          role="img"
        >
          {{ t('Search Listing.Label.360 Video') }}
        </div>
        <div
          v-if="is3D"
          class="videoTag"
          :aria-label="t('Search Listing.Label.3D')"
          role="img"
        >
          {{ t('Search Listing.Label.3D') }}
        </div>
        <div
          v-if="hasCaptions"
          class="videoTag"
          :aria-label="t('Search Listing.Label.Closed Captions')"
          role="img"
        >
          {{ t('Search Listing.Label.Subtitles') }}
        </div>
      </div>
      <div class="buttonStack">
        <FtIconButton
          ref="optionsButton"
          class="optionsButton"
          :icon="['fas', 'ellipsis-v']"
          :title="t('Video.More Options')"
          theme="base-no-default"
          :size="16"
          :use-shadow="false"
          dropdown-position-x="left"
          :dropdown-options="dropdownOptions"
          @click="handleOptionsClick"
        />
        <button
          v-if="deArrowChangedContent || deArrowTogglePinned"
          :title="deArrowToggleTitle"
          class="optionsButton deArrowToggleButton"
          :class="{ alwaysVisible: deArrowTogglePinned }"
          @click="toggleDeArrow"
        >
          <FontAwesomeIcon
            class="deArrowToggleIcon"
            :icon="['far', 'dot-circle']"
          />
        </button>
      </div>
      <p
        v-if="description && effectiveListTypeIsList && appearance === 'result'"
        v-safer-html="description"
        class="description"
        dir="auto"
      />
      <div
        v-if="effectiveListTypeIsList"
        class="restArea"
      >
        &nbsp;
      </div>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, onMounted, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

import FtIconButton from '../FtIconButton/FtIconButton.vue'
import { vSaferHtml } from '../../directives/vSaferHtml.js'

import store from '../../store/index'

import {
  copyToClipboard,
  formatDurationAsTimestamp,
  formatNumber,
  getRelativeTimeFromDate,
  isNumberRounded,
  openExternalLink,
  openExternalPlayer,
  updateExternalPlayer,
  showToast,
  toDistractionFreeTitle,
  deepCopy,
  debounce
} from '../../helpers/utils.js'
import { deArrowData, deArrowThumbnail } from '../../helpers/sponsorblock.js'
import { getLocalVideoInfo, getOriginalVideoLanguage } from '../../helpers/api/local'
import { getNetworkType } from '../../helpers/android/network'
import { getDefaultQualityForNetwork } from '../../helpers/player/network-quality.mjs'
import { getOriginalVideoTitle } from '../../helpers/api/original-video-title.mjs'
import thumbnailPlaceholder from '../../assets/img/thumbnail_placeholder.svg'

const originalTitles = new Map()
const originalTitleRequests = new Map()

const props = defineProps({
  allowRowDrag: { type: Boolean, default: false },
  data: {
    type: Object,
    required: true
  },
  playlistId: {
    type: String,
    default: null
  },
  playlistType: {
    type: String,
    default: null
  },
  playlistItemId: {
    type: String,
    default: null
  },
  playlistIndex: {
    type: Number,
    default: null
  },
  playlistReverse: {
    type: Boolean,
    default: false
  },
  playlistShuffle: {
    type: Boolean,
    default: false
  },
  playlistLoop: {
    type: Boolean,
    default: false
  },
  forceListType: {
    type: String,
    default: null
  },
  appearance: {
    type: String,
    required: true
  },
  showVideoWithLastViewedPlaylist: {
    type: Boolean,
    default: false
  },
  alwaysShowAddToPlaylistButton: {
    type: Boolean,
    default: false,
  },
  quickBookmarkButtonEnabled: {
    type: Boolean,
    default: true,
  },
  canMoveVideoUp: {
    type: Boolean,
    default: false,
  },
  canMoveVideoDown: {
    type: Boolean,
    default: false,
  },
  canRemoveFromPlaylist: {
    type: Boolean,
    default: false,
  },
  layout: {
    type: String,
    default: 'list',
  },
  showGrabBar: {
    type: Boolean,
    default: false,
  },
  grabBarEnabled: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits([
  'move-video-down',
  'move-video-up',
  'move-video-to-the-top',
  'move-video-to-the-bottom',
  'pause-player',
  'remove-from-playlist'
])

const { locale, t } = useI18n()
const route = useRoute()

const id = ref('')
const title = ref('')
const originalTitle = ref('')
const channelName = ref(null)
const channelId = ref(null)
const collaborators = ref([])
const viewCount = ref(0)
const parsedViewCount = ref('')
const uploadedTime = ref('')
const lengthSeconds = ref(0)
const duration = ref('')
const description = ref('')
const published = ref(undefined)
const isLive = ref(false)
const is4k = ref(false)
const is8k = ref(false)
const isNew = ref(false)
const isVr180 = ref(false)
const isVr360 = ref(false)
const is3D = ref(false)
const hasCaptions = ref(false)
const isUpcoming = ref(false)
const isStation = ref(false)
const isPremiere = ref(false)
const isMusic = ref(false)
const isPremium = ref(false)
const hideViews = ref(false)
const deArrowTogglePinned = ref(false)
const showDeArrowTitle = ref(false)
const showDeArrowThumbnail = ref(false)

const historyEntry = computed(() => store.getters.getHistoryCacheById[id.value])

const historyEntryExists = computed(() => historyEntry.value !== undefined)

const watchProgress = computed(() => {
  if (!historyEntryExists.value || !watchedProgressSavingEnabled.value) {
    return 0
  }

  return historyEntry.value.watchProgress
})

/** @type {import('vue').ComputedRef<'grid' | 'list'>} */
const listType = computed(() => store.getters.getListType)

const effectiveListTypeIsList = computed(() => {
  return (listType.value === 'list' || props.forceListType === 'list') &&
    props.forceListType !== 'grid'
})

/** @type {import('vue').ComputedRef<'' | 'start' | 'middle' | 'end' | 'hidden' | 'blur'>} */
const thumbnailPreference = computed(() => store.getters.getThumbnailPreference)

/** @type {import('vue').ComputedRef<boolean>} */
const blurThumbnails = computed(() => store.getters.getBlurThumbnails)

/** @type {import('vue').ComputedRef<'local' | 'invidious'>} */
const backendPreference = computed(() => store.getters.getBackendPreference)

/** @type {import('vue').ComputedRef<string>} */
const currentInvidiousInstanceUrl = computed(() => store.getters.getCurrentInvidiousInstanceUrl)

const showPlaylists = computed(() => !store.getters.getHidePlaylists)

const inHistory = computed(() => {
  // When in the history page, showing relative dates isn't very useful.
  // We want to show the exact date instead
  return route.name === 'history'
})

const inSubscriptions = computed(() => route.name === 'subscriptions' || route.name === 'default')

const inUserPlaylist = computed(() => playlistTypeFinal.value === 'user' || selectedUserPlaylist.value != null)

/** @type {import('vue').ComputedRef<any>} */
const selectedUserPlaylist = computed(() => {
  if (playlistIdFinal.value == null || playlistIdFinal.value === '') { return null }

  return store.getters.getPlaylist(playlistIdFinal.value)
})

const progressPercentage = computed(() => {
  if (typeof lengthSeconds.value !== 'number' || lengthSeconds.value === 0) {
    return 0
  }

  const percentage = (Math.ceil(watchProgress.value) / lengthSeconds.value) * 100
  return Math.min(percentage, 100)
})

/** @type {import('vue').ComputedRef<Set<string>>} */
const hiddenChannelsIdSet = computed(() => store.getters.getChannelsHiddenIdSet)

/** @type {import('vue').ComputedRef<boolean>} */
const useSponsorBlock = computed(() => store.getters.getUseSponsorBlock)

/** @type {import('vue').ComputedRef<any[]>} */
const sponsorBlockExcludedChannels = computed(() => JSON.parse(store.getters.getSponsorBlockExcludedChannels))

const playlistSharable = computed(() => {
  // `playlistId` can be undefined
  // User playlist ID should not be shared
  return playlistIdFinal.value && playlistIdFinal.value.length > 0 && !inUserPlaylist.value
})

/** @type {import('vue').ComputedRef<boolean>} */
const hideSharingActions = computed(() => store.getters.getHideSharingActions)

/** @type {import('vue').ComputedRef<boolean>} */
const showInvidiousShareOptions = computed(() => backendPreference.value === 'invidious' || store.getters.getBackendFallback)

const dropdownOptions = computed(() => {
  const options = [
    {
      label: historyEntryExists.value
        ? t('Video.Remove From History')
        : t('Video.Mark As Watched'),
      value: 'history'
    },
  ]
  if (inUserPlaylist.value) {
    if (props.canMoveVideoUp || props.canMoveVideoDown) {
      options.push({
        type: 'divider'
      })
    }
    if (props.canMoveVideoUp) {
      options.push({
        label: t('User Playlists.Move Video to the Top'),
        value: 'moveVideoTop'
      })
    }
    if (props.canMoveVideoDown) {
      options.push({
        label: t('User Playlists.Move Video to the Bottom'),
        value: 'moveVideoBottom'
      })
    }
  }
  if (!hideSharingActions.value) {
    options.push(
      {
        type: 'divider'
      },
      {
        label: t('Video.Copy YouTube Link'),
        value: 'copyYoutube'
      },
      {
        label: t('Video.Copy YouTube Embedded Player Link'),
        value: 'copyYoutubeEmbed'
      },
      ...showInvidiousShareOptions.value
        ? [{
            label: t('Video.Copy Invidious Link'),
            value: 'copyInvidious'
          }]
        : [],
      {
        type: 'divider'
      },
      {
        label: t('Video.Open in YouTube'),
        value: 'openYoutube'
      },
      {
        label: t('Video.Open YouTube Embedded Player'),
        value: 'openYoutubeEmbed'
      },
      ...showInvidiousShareOptions.value
        ? [{
            label: t('Video.Open in Invidious'),
            value: 'openInvidious'
          }]
        : [],
    )
    if (channelId.value !== null) {
      options.push(
        {
          type: 'divider'
        },
        {
          label: t('Video.Copy YouTube Channel Link'),
          value: 'copyYoutubeChannel'
        },
        ...showInvidiousShareOptions.value
          ? [{
              label: t('Video.Copy Invidious Channel Link'),
              value: 'copyInvidiousChannel'
            }]
          : [],
        {
          type: 'divider'
        },
        {
          label: t('Video.Open Channel in YouTube'),
          value: 'openYoutubeChannel'
        },
        ...showInvidiousShareOptions.value
          ? [{
              label: t('Video.Open Channel in Invidious'),
              value: 'openInvidiousChannel'
            }]
          : [],
      )
    }
  }

  if (channelId.value !== null) {
    if (!inSubscriptions.value) {
      const channelShouldBeHidden = hiddenChannelsIdSet.value.has(channelId.value)

      options.push(
        {
          type: 'divider'
        },

        channelShouldBeHidden
          ? {
              label: t('Video.Unhide Channel'),
              value: 'unhideChannel'
            }
          : {
              label: t('Video.Hide Channel'),
              value: 'hideChannel'
            }
      )
    }

    if (useSponsorBlock.value) {
      const isSponsorBlockChannelExcluded = sponsorBlockExcludedChannels.value.some(c => c.name === channelId.value)

      options.push(
        {
          type: 'divider'
        },

        isSponsorBlockChannelExcluded
          ? {
              label: t('Video.Enable SponsorBlock on Channel'),
              value: 'enableSponsorBlockOnChannel'
            }
          : {
              label: t('Video.Disable SponsorBlock on Channel'),
              value: 'disableSponsorBlockOnChannel'
            }
      )
    }
  }

  return options
})

function getYoutubeEmbedUrl() {
  return `https://www.youtube-nocookie.com/embed/${id.value}`
}

function getYoutubeChannelUrl() {
  return `https://youtube.com/channel/${channelId.value}`
}

function getInvidiousUrl() {
  const videoUrl = `${currentInvidiousInstanceUrl.value}/watch?v=${id.value}`
  // `playlistId` can be undefined
  if (playlistSharable.value) {
    // `index` seems can be ignored
    return videoUrl + `&list=${playlistIdFinal.value}`
  }
  return videoUrl
}

function getInvidiousChannelUrl() {
  return `${currentInvidiousInstanceUrl.value}/channel/${channelId.value}`
}

/**
 * @param {string} option
 */
function handleOptionsClick(option) {
  switch (option) {
    case 'history':
      if (historyEntryExists.value) {
        removeFromWatched()
      } else {
        markAsWatched()
      }
      break
    case 'moveVideoTop':
      moveVideoToTheTop()
      break
    case 'moveVideoBottom':
      moveVideoToTheBottom()
      break
    case 'copyYoutube': {
      let videoUrl = `https://youtu.be/${id.value}`

      if (playlistSharable.value) {
        // `index` seems can be ignored
        videoUrl += `?list=${playlistIdFinal.value}`
      }

      copyToClipboard(videoUrl, { messageOnSuccess: t('Share.YouTube URL copied to clipboard') })
      break
    }
    case 'openYoutube': {
      let videoUrl = `https://www.youtube.com/watch?v=${id.value}`

      if (playlistSharable.value) {
        // `index` seems can be ignored
        videoUrl += `&list=${playlistIdFinal.value}`
      }

      openExternalLink(videoUrl)
      break
    }
    case 'copyYoutubeEmbed':
      copyToClipboard(getYoutubeEmbedUrl(), { messageOnSuccess: t('Share.YouTube Embed URL copied to clipboard') })
      break
    case 'openYoutubeEmbed':
      openExternalLink(getYoutubeEmbedUrl())
      break
    case 'copyInvidious':
      copyToClipboard(getInvidiousUrl(), { messageOnSuccess: t('Share.Invidious URL copied to clipboard') })
      break
    case 'openInvidious':
      openExternalLink(getInvidiousUrl())
      break
    case 'copyYoutubeChannel':
      copyToClipboard(getYoutubeChannelUrl(), { messageOnSuccess: t('Share.YouTube Channel URL copied to clipboard') })
      break
    case 'openYoutubeChannel':
      openExternalLink(getYoutubeChannelUrl())
      break
    case 'copyInvidiousChannel':
      copyToClipboard(getInvidiousChannelUrl(), { messageOnSuccess: t('Share.Invidious Channel URL copied to clipboard') })
      break
    case 'openInvidiousChannel':
      openExternalLink(getInvidiousChannelUrl())
      break
    case 'hideChannel': {
      const name = collaborators.value.length > 0 ? collaborators.value[0].name : channelName.value
      hideChannel(name, channelId.value)
      break
    }
    case 'unhideChannel': {
      const name = collaborators.value.length > 0 ? collaborators.value[0].name : channelName.value
      unhideChannel(name, channelId.value)
      break
    }
    case 'disableSponsorBlockOnChannel':
      disableSponsorBlockOnChannel(channelName.value, channelId.value)
      break
    case 'enableSponsorBlockOnChannel':
      enableSponsorBlockOnChannel(channelName.value, channelId.value)
      break
  }

  if (props.allowRowDrag && (option === 'moveVideoTop' || option === 'moveVideoBottom')) {
    // wait until Enter has finished being handled before focusing the menu button
    requestAnimationFrame(() => optionsButton.value?.focus())
  }
}

const thumbnail = computed(() => {
  if (thumbnailPreference.value === 'hidden') {
    return thumbnailPlaceholder
  }

  if (showDeArrowThumbnail.value && deArrowCache.value?.thumbnail != null) {
    return deArrowCache.value.thumbnail
  }

  let baseUrl
  if (backendPreference.value === 'invidious') {
    baseUrl = currentInvidiousInstanceUrl.value
  } else {
    baseUrl = 'https://i.ytimg.com'
  }

  switch (thumbnailPreference.value) {
    case 'start':
      return `${baseUrl}/vi/${id.value}/mq1.jpg`
    case 'middle':
      return `${baseUrl}/vi/${id.value}/mq2.jpg`
    case 'end':
      return `${baseUrl}/vi/${id.value}/mq3.jpg`
    default:
      return `${baseUrl}/vi/${id.value}/mqdefault.jpg`
  }
})

/** @type {import('vue').ComputedRef<boolean>} */
const hideVideoViews = computed(() => store.getters.getHideVideoViews)

const addWatchedStyle = computed(() => historyEntryExists.value && !inHistory.value)

/** @type {import('vue').ComputedRef<string>} */
const externalPlayer = computed(() => process.env.IS_ANDROID
  ? store.getters.getExternalPlayer !== '' ? t('Settings.External Player Settings.External Player') : ''
  : store.getters.getExternalPlayer)

/** @type {import('vue').ComputedRef<boolean>} */
const externalPlayerIsDefaultViewingMode = computed(() => {
  return process.env.IS_ELECTRON && externalPlayer.value !== '' && store.getters.getDefaultViewingMode === 'external_player'
})

/** @type {import('vue').ComputedRef<number>} */
const defaultPlayback = computed(() => store.getters.getDefaultPlayback)

const watchedProgressSavingEnabled = computed(() => {
  return ['auto', 'semi-auto'].includes(store.getters.getWatchedProgressSavingMode)
})

/** @type {import('vue').ComputedRef<boolean>} */
const rememberHistory = computed(() => store.getters.getRememberHistory)

/** @type {import('vue').ComputedRef<boolean>} */
const saveVideoHistoryWithLastViewedPlaylist = computed(() => store.getters.getSaveVideoHistoryWithLastViewedPlaylist)

/** @type {import('vue').ComputedRef<boolean>} */
const showDistractionFreeTitles = computed(() => store.getters.getShowDistractionFreeTitles)

/** @type {import('vue').ComputedRef<string>} */
const useOriginalVideoTitles = computed(() => store.getters.getUseOriginalVideoTitles)

const displayTitle = computed(() => {
  let title_
  if (showDeArrowTitle.value && deArrowCache.value?.title) {
    title_ = deArrowCache.value.title
  } else if (useOriginalVideoTitles.value && originalTitle.value) {
    title_ = originalTitle.value
  } else {
    title_ = title.value
  }

  if (showDistractionFreeTitles.value) {
    return toDistractionFreeTitle(title_)
  } else {
    return title_
  }
})

const displayDuration = computed(() => {
  if (useDeArrowTitles.value && (duration.value === '' || duration.value === '0:00') && deArrowCache.value?.videoDuration) {
    return formatDurationAsTimestamp(deArrowCache.value.videoDuration)
  }

  return duration.value
})

/** @type {import('vue').ComputedRef<{ playlistId: string | undefined, playlistType: string | undefined, playlistItemId: string | undefined } | undefined>} */
const playlistIdTypePairFinal = computed(() => {
  if (props.playlistId) {
    return {
      playlistId: props.playlistId,
      playlistType: props.playlistType,
      playlistItemId: props.playlistItemId,
    }
  }

  // Get playlist ID from history ONLY if option enabled
  if (!props.showVideoWithLastViewedPlaylist || !saveVideoHistoryWithLastViewedPlaylist.value) {
    return
  }

  return {
    playlistId: historyEntry.value?.lastViewedPlaylistId,
    playlistType: historyEntry.value?.lastViewedPlaylistType,
    playlistItemId: historyEntry.value?.lastViewedPlaylistItemId,
  }
})

const playlistIdFinal = computed(() => playlistIdTypePairFinal.value?.playlistId)
const playlistTypeFinal = computed(() => playlistIdTypePairFinal.value?.playlistType)
const playlistItemIdFinal = computed(() => playlistIdTypePairFinal.value?.playlistItemId)

const quickBookmarkPlaylist = computed(() => store.getters.getQuickBookmarkPlaylist)

const isQuickBookmarkEnabled = computed(() => quickBookmarkPlaylist.value != null)

/** @type {import('vue').ComputedRef<boolean>} */
const isInQuickBookmarkPlaylist = computed(() => {
  if (!isQuickBookmarkEnabled.value) { return false }

  // Accessing a ref has a negligible amount of overhead,
  // however as we know that some users have playlists that have more than 10k items in them
  // it adds up quickly, especially as there are usually lots of FtListVideo instances active at the same time.
  // So create a temporary variable outside of the array, so we only have to do it once.
  // Also the search is retriggered every time any playlist is modified.
  const id_ = id.value

  return quickBookmarkPlaylist.value.videos.some((video) => {
    return video.videoId === id_
  })
})

const quickBookmarkIconText = computed(() => {
  if (!isQuickBookmarkEnabled.value) { return '' }

  const translationProperties = {
    playlistName: quickBookmarkPlaylist.value.playlistName,
  }

  return isInQuickBookmarkPlaylist.value
    ? t('User Playlists.Remove from Favorites', translationProperties)
    : t('User Playlists.Add to Favorites', translationProperties)
})

const quickBookmarkIconTheme = computed(() => isInQuickBookmarkPlaylist.value ? 'base favorite' : 'base')

const playlistIconPadding = computed(() => props.appearance === 'watchPlaylistItem' ? 5 : 6)
const playlistIconSize = computed(() => props.appearance === 'watchPlaylistItem' ? 14 : 18)

const watchPageLinkQuery = computed(() => {
  const query = {}

  if (playlistIdFinal.value) {
    query.playlistId = playlistIdFinal.value
  }

  if (playlistTypeFinal.value) {
    query.playlistType = playlistTypeFinal.value
  }

  if (playlistItemIdFinal.value) {
    query.playlistItemId = playlistItemIdFinal.value
  }

  return query
})

const watchVideoRouterLink = computed(() => ({
  path: `/watch/${id.value}`,
  query: watchPageLinkQuery.value,
}))

/** @type {import('vue').ComputedRef<boolean>} */
const useDeArrowTitles = computed(() => store.getters.getUseDeArrowTitles)

/** @type {import('vue').ComputedRef<boolean>} */
const useDeArrowThumbnails = computed(() => store.getters.getUseDeArrowThumbnails)

const deArrowChangedContent = computed(() => {
  return (useDeArrowThumbnails.value && deArrowCache.value?.thumbnail) ||
      (useDeArrowTitles.value && deArrowCache.value?.title &&
        props.data.title.localeCompare(deArrowCache.value.title, undefined, { sensitivity: 'accent' }) !== 0)
})

const deArrowToggleTitle = computed(() => {
  return deArrowTogglePinned.value
    ? t('Video.DeArrow.Show Modified Details')
    : t('Video.DeArrow.Show Original Details')
})

const deArrowCache = computed(() => store.getters.getDeArrowCache[id.value])

const disableChannelLinks = computed(() => store.getters.getDisableChannelLinks)

/**
 * @param {PointerEvent} event
 */
function handleWatchPageLinkClick(event) {
  if (externalPlayerIsDefaultViewingMode.value) {
    event.preventDefault()
    handleExternalPlayer()
  }
}

async function fetchDeArrowThumbnail() {
  if (thumbnailPreference.value === 'hidden') { return }

  const videoId = id.value
  const thumbnail = await deArrowThumbnail(videoId, deArrowCache.value.thumbnailTimestamp)

  if (thumbnail) {
    const deArrowCacheClone = deepCopy(deArrowCache.value)
    deArrowCacheClone.thumbnail = thumbnail
    store.commit('addThumbnailToDeArrowCache', deArrowCacheClone)
  }
}

const debounceGetDeArrowThumbnail = debounce(fetchDeArrowThumbnail, 1000)

async function fetchDeArrowData() {
  const videoId = id.value
  const cacheData = { videoId, title: null, videoDuration: null, thumbnail: null, thumbnailTimestamp: null }

  const data = await deArrowData(videoId)

  if (Array.isArray(data?.titles) && data.titles.length > 0 && (data.titles[0].locked || data.titles[0].votes >= 0)) {
    // remove dearrow formatting markers https://github.com/ajayyy/DeArrow/blob/0da266485be902fe54259214c3cd7c942f2357c5/src/titles/titleFormatter.ts#L460
    cacheData.title = data.titles[0].title.replaceAll(/(^|\s)>(\S)/g, '$1$2').trim()
  }

  if (Array.isArray(data?.thumbnails) && data.thumbnails.length > 0 && (data.thumbnails[0].locked || data.thumbnails[0].votes >= 0)) {
    cacheData.thumbnailTimestamp = data.thumbnails[0].timestamp
  } else if (data?.videoDuration != null) {
    cacheData.thumbnailTimestamp = data.videoDuration * data.randomTime
  }

  cacheData.videoDuration = data?.videoDuration ? Math.floor(data.videoDuration) : null

  // Save data to cache whether data available or not to prevent duplicate requests
  store.commit('addVideoToDeArrowCache', cacheData)

  // fetch dearrow thumbnails if enabled
  if (showDeArrowThumbnail.value && deArrowCache.value?.thumbnail === null) {
    debounceGetDeArrowThumbnail()
  }
}

function toggleDeArrow() {
  if (!deArrowChangedContent.value) {
    return
  }

  deArrowTogglePinned.value = !deArrowTogglePinned.value

  if (useDeArrowTitles.value) {
    showDeArrowTitle.value = !showDeArrowTitle.value
  }

  if (useDeArrowThumbnails.value) {
    showDeArrowThumbnail.value = !showDeArrowThumbnail.value
  }
}

async function handleExternalPlayer() {
  const requestId = crypto.randomUUID().slice(0, 8)
  const startedAt = performance.now()
  const log = (message, data = '') => console.warn(`[ExternalPlayer:${requestId}] ${message}`, typeof data === 'string' ? data : JSON.stringify(data))

  log('tap', id.value)
  emit('pause-player')

  if (process.env.IS_ANDROID) {
    let mediaUrl = null
    let externalStreams = null
    let targetQuality = 720
    let externalHeaders = null
    const relayUrl = openExternalPlayer({
      videoId: id.value,
      title: displayTitle.value,
      playlistId: playlistIdFinal.value,
      startTime: watchProgress.value,
      pending: true
    })
    log('picker-called', { elapsedMs: Math.round(performance.now() - startedAt) })

    try {
      log('resolve-start')
      const { info, clientInfo } = await getLocalVideoInfo(id.value)
      log('resolve-done', { elapsedMs: Math.round(performance.now() - startedAt) })
      const formats = info.streaming_data?.formats ?? []
      const adaptiveFormats = info.streaming_data?.adaptive_formats ?? []
      const networkType = getNetworkType()
      targetQuality = getDefaultQualityForNetwork(
        networkType,
        parseInt(store.getters.getWifiDefaultQuality),
        parseInt(store.getters.getMobileDefaultQuality),
        720
      )
      const formatUrl = format => format.freeTubeUrl ?? format.url
      const hasVideo = format => format.has_video || (format.width ?? 0) > 0 || format.mime_type?.startsWith('video/')
      const hasAudio = format => format.has_audio || format.mime_type?.startsWith('audio/')
      const progressiveFormats = formats.filter(format => {
        return hasVideo(format) && hasAudio(format) && typeof formatUrl(format) === 'string'
      })
      const suitableFormats = progressiveFormats.filter(format => (format.height ?? 0) <= targetQuality)
      const selectedFormat = [...(suitableFormats.length ? suitableFormats : progressiveFormats)]
        .sort((a, b) => {
          const qualityDifference = (b.height ?? 0) - (a.height ?? 0)
          if (qualityDifference !== 0) return qualityDifference
          return formats.indexOf(a) - formats.indexOf(b)
        })[0]
      const adaptiveVideoFormats = adaptiveFormats.filter(format => {
        return hasVideo(format) && typeof formatUrl(format) === 'string'
      })
      const adaptiveAudioFormats = adaptiveFormats.filter(format => {
        return hasAudio(format) && !hasVideo(format) && typeof formatUrl(format) === 'string'
      })
      const suitableAdaptiveVideoFormats = adaptiveVideoFormats.filter(format => (format.height ?? 0) <= targetQuality)
      const selectedAdaptiveVideo = [...(suitableAdaptiveVideoFormats.length ? suitableAdaptiveVideoFormats : adaptiveVideoFormats)]
        .sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0]
      const originalAudioLanguage = getOriginalVideoLanguage(info)
      const originalAudioFormats = adaptiveAudioFormats.filter(format => {
        return format.is_original === true || format.language === originalAudioLanguage
      })
      const selectedAdaptiveAudio = [...(originalAudioFormats.length ? originalAudioFormats : adaptiveAudioFormats)]
        .sort((a, b) => {
          const aIsMp4 = a.mime_type?.startsWith('audio/mp4') ? 1 : 0
          const bIsMp4 = b.mime_type?.startsWith('audio/mp4') ? 1 : 0
          return bIsMp4 - aIsMp4 || (b.bitrate ?? 0) - (a.bitrate ?? 0)
        })[0]
      const useDirectAdaptiveVideo = networkType === 'mobile' && Boolean(selectedAdaptiveVideo)
      const useAdaptiveStreams = Boolean(selectedAdaptiveVideo && selectedAdaptiveAudio)
      if (useAdaptiveStreams) {
        externalStreams = {
          videoUrl: formatUrl(selectedAdaptiveVideo),
          audioUrl: formatUrl(selectedAdaptiveAudio),
          videoWidth: selectedAdaptiveVideo.width,
          videoHeight: selectedAdaptiveVideo.height,
          videoMimeType: selectedAdaptiveVideo.mime_type,
          videoBandwidth: selectedAdaptiveVideo.bitrate,
          videoInitRange: selectedAdaptiveVideo.init_range,
          videoIndexRange: selectedAdaptiveVideo.index_range,
          audioMimeType: selectedAdaptiveAudio.mime_type,
          audioBandwidth: selectedAdaptiveAudio.bitrate,
          audioInitRange: selectedAdaptiveAudio.init_range,
          audioIndexRange: selectedAdaptiveAudio.index_range,
          audioSampleRate: selectedAdaptiveAudio.audio_sample_rate,
          audioChannels: selectedAdaptiveAudio.audio_channels,
          durationSeconds: Number(info.basic_info?.duration ?? 0)
        }
      }
      if (useDirectAdaptiveVideo && !useAdaptiveStreams) {
        mediaUrl = formatUrl(selectedAdaptiveVideo)
      } else if (selectedFormat && !useAdaptiveStreams) {
        mediaUrl = formatUrl(selectedFormat)
      }
      if (clientInfo) {
        externalHeaders = {
          'X-Goog-Visitor-Id': clientInfo.visitorData,
          'X-YouTube-Client-Name': String(clientInfo.clientName),
          'X-YouTube-Client-Version': clientInfo.clientVersion
        }
      }
      log('stream-selected', {
        elapsedMs: Math.round(performance.now() - startedAt),
        hasMediaUrl: Boolean(mediaUrl),
        hasExternalStreams: Boolean(externalStreams),
        selectedFormatHeight: selectedFormat?.height ?? null,
        selectedFormatItag: selectedFormat?.itag ?? null,
        selectedAdaptiveHeight: selectedAdaptiveVideo?.height ?? null,
        selectedDirectAdaptiveVideo: useDirectAdaptiveVideo,
        networkType,
        selectedAudioLanguage: selectedAdaptiveAudio?.language ?? null,
        selectedAudioOriginal: selectedAdaptiveAudio?.is_original === true,
        targetQuality
      })
    } catch (error) {
      log('resolve-error', { elapsedMs: Math.round(performance.now() - startedAt), error: String(error) })
      console.warn('Failed to resolve external player URL', error)
    }

    updateExternalPlayer(relayUrl, {
      mediaUrl,
      externalHeaders,
      externalStreams,
      maxQuality: targetQuality
    })
    log('relay-updated', {
      elapsedMs: Math.round(performance.now() - startedAt),
      direct: Boolean(mediaUrl),
      adaptive: Boolean(externalStreams)
    })
    return
  }

  const payload = {
    videoId: id.value,
    playlistId: playlistIdFinal.value,
    startTime: watchProgress.value,
    playbackRate: defaultPlayback.value,
    playlistIndex: props.playlistIndex,
    playlistReverse: props.playlistReverse,
    playlistShuffle: props.playlistShuffle,
    playlistLoop: props.playlistLoop,
  }
  // Only play video in non playlist mode when user playlist detected
  if (inUserPlaylist.value) {
    Object.assign(payload, {
      playlistId: null,
      playlistIndex: null,
      playlistReverse: null,
      playlistShuffle: null,
      playlistLoop: null,
    })
  }

  openExternalPlayer(payload)

  if (rememberHistory.value) {
    markAsWatched()
  }
}

function parseVideoData() {
  id.value = props.data.videoId
  title.value = props.data.title
  originalTitle.value = props.data.originalTitle ?? originalTitles.get(id.value) ?? ''

  channelName.value = props.data.author ?? null
  collaborators.value = props.data.collaborators ?? []

  if (props.data.authorId) {
    channelId.value = props.data.authorId
  } else if (collaborators.value.length > 0) {
    // When video has collaborators, authorId is null and the first element in the collaborator array is the main author
    channelId.value = collaborators.value[0].id
  } else {
    channelId.value = null
  }

  if ((props.data.lengthSeconds === '' || props.data.lengthSeconds === '0:00') && historyEntryExists.value) {
    lengthSeconds.value = historyEntry.value.lengthSeconds
    duration.value = formatDurationAsTimestamp(historyEntry.value.lengthSeconds)
  } else {
    lengthSeconds.value = props.data.lengthSeconds
    duration.value = formatDurationAsTimestamp(props.data.lengthSeconds)
  }

  description.value = props.data.description
  isStation.value = props.data.isStation === true
  isPremiere.value = props.data.isPremiere === true
  isLive.value = !isStation.value && (props.data.liveNow || props.data.lengthSeconds === undefined)
  isUpcoming.value = props.data.isUpcoming || props.data.premiere
  isMusic.value = props.data.isMusic === true
  is4k.value = props.data.is4k
  is8k.value = props.data.is8k
  isNew.value = props.data.isNew
  isVr180.value = props.data.isVr180
  isVr360.value = props.data.isVr360
  is3D.value = props.data.is3d
  hasCaptions.value = props.data.hasCaptions
  isPremium.value = props.data.premium || false
  viewCount.value = props.data.viewCount

  if (props.data.premiereDate !== undefined) {
    let premiereDate = props.data.premiereDate

    // premiereDate will be a string when the subscriptions are restored from the cache
    if (typeof premiereDate === 'string') {
      premiereDate = new Date(premiereDate)
    }
    uploadedTime.value = premiereDate.toLocaleString([locale.value, 'en'])
    published.value = premiereDate.getTime()
  } else if (props.data.premiereTimestamp !== undefined) {
    uploadedTime.value = new Date(props.data.premiereTimestamp * 1000).toLocaleString([locale.value, 'en'])
    published.value = props.data.premiereTimestamp * 1000
  } else if (typeof props.data.published === 'number' && !isLive.value && !isStation.value) {
    published.value = props.data.published

    if (inHistory.value) {
      uploadedTime.value = new Date(props.data.published).toLocaleDateString([locale.value, 'en'])
    } else {
      // Use 30 days per month, just like calculatePublishedDate
      uploadedTime.value = getRelativeTimeFromDate(props.data.published, false)
    }
  }

  if (hideVideoViews.value) {
    hideViews.value = true
  } else if (props.data.viewCount !== undefined && props.data.viewCount !== null) {
    parsedViewCount.value = formatNumber(props.data.viewCount)
  } else if (props.data.viewCountText !== undefined) {
    parsedViewCount.value = props.data.viewCountText.replace(' views', '')
  } else {
    hideViews.value = true
  }
}

const formattedViewCount = computed(() => {
  if (isNumberRounded(viewCount.value)) {
    return formatNumber(viewCount.value, { notation: 'compact' })
  } else {
    return parsedViewCount.value
  }
})

function markAsWatched() {
  const videoData = {
    videoId: id.value,
    title: title.value,
    author: channelName.value,
    authorId: channelId.value,
    published: published.value,
    description: description.value,
    viewCount: viewCount.value,
    lengthSeconds: props.data.lengthSeconds,
    watchProgress: 0,
    timeWatched: Date.now(),
    isLive: false,
    isStation: false,
    isPremiere: false,
    type: 'video'
  }

  store.dispatch('updateHistory', videoData)

  if (!historyEntryExists.value) {
    showToast(t('Video.Video has been marked as watched'))
  }
}

function removeFromWatched() {
  store.dispatch('removeFromHistory', id.value)

  showToast(t('Video.Video has been removed from your history'))
}

function moveVideoToTheTop() {
  emit('move-video-to-the-top', id.value, props.playlistItemId)
}

function moveVideoToTheBottom() {
  emit('move-video-to-the-bottom', id.value, props.playlistItemId)
}

function togglePlaylistPrompt() {
  const videoData = {
    videoId: id.value,
    title: title.value,
    author: channelName.value,
    authorId: channelId.value,
    description: description.value,
    viewCount: viewCount.value,
    lengthSeconds: props.data.lengthSeconds,
    published: published.value,
    premiereDate: props.data.premiereDate,
    premiereTimestamp: props.data.premiereTimestamp,
  }

  store.dispatch('showAddToPlaylistPromptForManyVideos', { videos: [videoData] })
}

/**
 * @param {string} channelName
 * @param {string} channelId
 */
function hideChannel(channelName, channelId) {
  const newHiddenChannels = [...JSON.parse(store.getters.getChannelsHidden), { name: channelId, preferredName: channelName }]

  store.dispatch('updateChannelsHidden', JSON.stringify(newHiddenChannels))

  showToast(t('Channel Hidden', { channel: channelName }))
}

/**
 * @param {string} channelName
 * @param {string} channelId
 */
function unhideChannel(channelName, channelId) {
  store.dispatch('updateChannelsHidden', JSON.stringify(JSON.parse(store.getters.getChannelsHidden).filter(c => c.name !== channelId)))

  showToast(t('Channel Unhidden', { channel: channelName }))
}

/**
 * @param {string} channelName
 * @param {string} channelId
 */
function disableSponsorBlockOnChannel(channelName, channelId) {
  const newExcludedChannels = [...sponsorBlockExcludedChannels.value, { name: channelId, preferredName: channelName }]

  store.dispatch('updateSponsorBlockExcludedChannels', JSON.stringify(newExcludedChannels))

  showToast(t('SponsorBlock Disabled on Channel', { channel: channelName }))
}

/**
 * @param {string} channelName
 * @param {string} channelId
 */
function enableSponsorBlockOnChannel(channelName, channelId) {
  store.dispatch('updateSponsorBlockExcludedChannels', JSON.stringify(sponsorBlockExcludedChannels.value.filter(c => c.name !== channelId)))

  showToast(t('SponsorBlock Enabled on Channel', { channel: channelName }))
}

function toggleQuickBookmarked() {
  if (!isQuickBookmarkEnabled.value) {
    // This should be prevented by UI
    return
  }

  if (isInQuickBookmarkPlaylist.value) {
    removeFromQuickBookmarkPlaylist()
  } else {
    addToQuickBookmarkPlaylist()
  }
}

function addToQuickBookmarkPlaylist() {
  const videoData = {
    videoId: id.value,
    title: title.value,
    author: channelName.value,
    authorId: channelId.value,
    lengthSeconds: props.data.lengthSeconds,
    published: published.value,
    premiereDate: props.data.premiereDate,
    premiereTimestamp: props.data.premiereTimestamp,
  }

  store.dispatch('addVideo', {
    _id: quickBookmarkPlaylist.value._id,
    videoData,
  })

  // TODO: Maybe show playlist name
  showToast(t('Video.Video has been saved'))
}

function removeFromQuickBookmarkPlaylist() {
  store.dispatch('removeVideo', {
    _id: quickBookmarkPlaylist.value._id,
    // Remove all playlist items with same videoId
    videoId: id.value,
  })

  // TODO: Maybe show playlist name
  showToast(t('Video.Video has been removed from your saved list'))
}

function moveVideoUp() {
  emit('move-video-up', id.value, props.playlistItemId)
}

function moveVideoDown() {
  emit('move-video-down', id.value, props.playlistItemId)
}

function removeFromPlaylist() {
  emit('remove-from-playlist', id.value, props.playlistItemId)
}

/**
 * @param {DragEvent} event
 */
function onDragStart(event) {
  if (props.allowRowDrag) { return }
  // Prevent drag event except links
  if (event.target.tagName !== 'A') {
    event.preventDefault()
    event.stopPropagation()
  }
}

parseVideoData()

async function loadOriginalTitle() {
  if (!(process.env.SUPPORTS_LOCAL_API && backendPreference.value === 'local' && useOriginalVideoTitles.value && !originalTitle.value)) {
    return
  }

  if (originalTitleRequests.has(id.value)) {
    originalTitle.value = await originalTitleRequests.get(id.value)
    return
  }

  const request = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const title_ = await getOriginalVideoTitle(id.value)
        if (title_) return title_
      } catch {
        // Retry transient YouTube/WebView requests.
      }
    }
    return ''
  })()

  originalTitleRequests.set(id.value, request)
  originalTitle.value = await request
  originalTitleRequests.delete(id.value)
  if (originalTitle.value) {
    originalTitles.set(id.value, originalTitle.value)
  }
}

onMounted(loadOriginalTitle)

showDeArrowTitle.value = useDeArrowTitles.value
showDeArrowThumbnail.value = useDeArrowThumbnails.value

if ((showDeArrowTitle.value || showDeArrowThumbnail.value) && !deArrowCache.value) {
  fetchDeArrowData()
}

if (showDeArrowThumbnail.value && deArrowCache.value && deArrowCache.value.thumbnail == null) {
  debounceGetDeArrowThumbnail()
}

const optionsButton = useTemplateRef('optionsButton')
const thumbnailElement = useTemplateRef('thumbnailElement')

defineExpose({
  getThumbnailBounds: () => thumbnailElement.value?.getBoundingClientRect()
})
</script>

<style scoped src="./FtListVideo.scss" lang="scss" />
