<template>
  <div
    class="videoLayout"
    :class="{
      isLoading: isLoading && !isPlaylistDragging,
      useTheatreMode: useTheatreMode && (!isLoading || isPlaylistDragging),
      noSidebar: !theatrePossible
    }"
  >
    <div
      v-if="isPlaylistTransition || isFamilyFriendly || !showFamilyFriendlyOnly"
      class="videoArea"
    >
      <div class="videoAreaMargin">
        <ft-loader
          v-if="isLoading"
          :fullscreen="true"
        />
        <ft-shaka-video-player
          v-if="isPlaylistTransition || (!isLoading && (!isUpcoming || playabilityStatus === 'OK') && !errorMessage)"
          ref="player"
          :key="playerMountKey"
          :manifest-src="manifestSrc"
          :manifest-mime-type="manifestMimeType"
          :sabr-data="sabrData"
          :legacy-formats="legacyFormats"
          :start-time="startTimeSeconds"
          :captions="captions"
          :hls-audio-metadata="hlsAudioMetadata"
          :storyboard-src="videoStoryboardSrc"
          :format="activeFormat"
          :thumbnail="thumbnail"
          :video-id="videoId"
          :channel-id="channelId"
          :chapters="videoChapters"
          :current-chapter-index="videoCurrentChapterIndex"
          :chapters-src="chaptersSrc"
          :title="displayVideoTitle"
          :theatre-possible="theatrePossible"
          :use-theatre-mode="useTheatreMode"
          :autoplay-possible="autoplayPossible"
          :autoplay-enabled="autoplayEnabled"
          :autoplay-on-load="resumeDownloadedPlayback || resumePlaylistPlayback"
          :watching-playlist="watchingPlaylist"
          :vr-projection="vrProjection"
          :start-in-fullscreen="startNextVideoInFullscreen"
          :start-in-fullwindow="startNextVideoInFullwindow"
          :start-in-pip="startNextVideoInPip"
          :current-playback-rate="currentPlaybackRate"
          :delay-load-until-unix="adEndTimeUnixMs"
          class="videoPlayer"
          @error="handlePlayerError"
          @loaded="handleVideoLoaded"
          @frame-ready="handleVideoFrameReady"
          @play="handleDownloadedPlaybackStarted"
          @timeupdate="updateCurrentChapter"
          @ended="handleVideoEnded"
          @toggle-theatre-mode="useTheatreMode = !useTheatreMode"
          @toggle-autoplay="toggleAutoplay"
          @playback-rate-updated="updatePlaybackRate"
          @skip-to-next="handleSkipToNext"
          @skip-to-prev="handleSkipToPrev"
          @player-reload-requested="onSabrReloadRequested"
        />
        <div
          v-if="!isLoading && (isUpcoming || errorMessage)"
          class="videoPlayer"
        >
          <img
            v-if="!isUpcoming || playabilityStatus !== 'OK'"
            :src="thumbnail"
            class="videoThumbnail"
            :class="{ 'videoThumbnailBorder': thumbnailOnly }"
            alt=""
          >
          <div
            v-if="isUpcoming"
            class="premiereDate"
            :class="{trailer: isUpcoming && playabilityStatus === 'OK'}"
          >
            <font-awesome-icon
              :icon="['fas', 'satellite-dish']"
              class="premiereIcon"
            />
            <p
              v-if="upcomingTimestamp !== null"
              class="premiereText"
            >
              <span
                class="premiereTextTimeLeft"
              >
                {{ $t("Video.Premieres") }} {{ upcomingTimeLeft }}
              </span>
              <br>
              <span
                class="premiereTextTimestamp"
              >
                {{ upcomingTimestamp }}
              </span>
            </p>
            <p
              v-else
              class="premiereText"
            >
              {{ $t("Video.Starting soon, please refresh the page to check again") }}
            </p>
          </div>
          <div
            v-else-if="errorMessage"
            class="errorContainer"
          >
            <div
              class="errorWrapper"
            >
              <font-awesome-icon
                :icon="customErrorIcon || ['fas', 'exclamation-circle']"
                aria-hidden="true"
                class="errorIcon"
              />
              <p
                class="errorMessage"
              >
                {{ errorMessage }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
    <ft-age-restricted
      v-if="(!isLoading && !isFamilyFriendly && showFamilyFriendlyOnly)"
      class="ageRestricted"
    />
    <div
      v-if="!thumbnailOnly && (isFamilyFriendly || !showFamilyFriendlyOnly)"
      class="infoArea"
    >
      <watch-video-info
        v-if="!isLoading"
        :id="videoId"
        :title="displayVideoTitle"
        :channel-id="channelId"
        :channel-name="channelName"
        :channel-thumbnail="channelThumbnail"
        :published="videoPublished"
        :premiere-date="premiereDate"
        :subscription-count-text="channelSubscriptionCountText"
        :like-count="videoLikeCount"
        :dislike-count="videoDislikeCount"
        :view-count="videoViewCount"
        :get-timestamp="getTimestamp"
        :get-media-url="getExternalPlayerUrl"
        :is-live-content="isLiveContent"
        :is-live="isLive"
        :is-upcoming="isUpcoming"
        :playlist-id="playlistId"
        :get-playlist-state="getPlaylistState"
        :length-seconds="videoLengthSeconds"
        :video-thumbnail="thumbnail"
        :download-available="usingAndroid && downloadsEnabled && !isUpcoming && !isLive && !downloadedMission"
        :in-user-playlist="!!selectedUserPlaylist"
        :is-unlisted="isUnlisted"
        :content-disclosures="contentDisclosures"
        :can-save-watched-progress="canSaveWatchProgress"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @change-format="handleFormatChange"
        @pause-player="pausePlayer"
        @save-watched-progress="handleWatchProgressManualSave"
        @reload-player="onManualReloadRequested"
        @download="openDownloadDialog"
      />
      <watch-video-chapters
        v-if="!hideChapters && !isLoading && videoChapters.length > 0"
        :chapters="videoChapters"
        :current-chapter-index="videoCurrentChapterIndex"
        :kind="videoChaptersKind"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @timestamp-event="changeTimestamp"
      />
      <watch-video-description
        v-if="!isLoading && !hideVideoDescription"
        :key="displayVideoDescription"
        :description="displayVideoDescription"
        :description-html="displayVideoDescriptionHtml"
        :license="license"
        :content-disclosures="contentDisclosures"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        @timestamp-event="changeTimestamp"
      />
      <CommentSection
        v-if="!isLoading && !isLive && !hideComments"
        :id="videoId"
        class="watchVideo"
        :class="{ theatreWatchVideo: useTheatreMode }"
        :channel-thumbnail="channelThumbnail"
        :channel-name="channelName"
        :video-player-ready="videoPlayerLoaded"
        @timestamp-event="changeTimestamp"
      />
    </div>
    <div
      v-if="(isFamilyFriendly || !showFamilyFriendlyOnly)"
      class="sidebarArea"
    >
      <watch-video-live-chat
        v-if="!isLoading && !thumbnailOnly && !hideLiveChat && (isLive || isUpcoming)"
        :live-chat="liveChat"
        :video-id="videoId"
        :channel-id="channelId"
        class="watchVideoSideBar watchVideoPlaylist"
        :class="{ theatrePlaylist: useTheatreMode }"
      />
      <watch-video-playlist
        v-if="watchingPlaylist && playlistType !== 'downloaded'"
        v-show="!isLoading || isPlaylistDragging"
        ref="watchVideoPlaylist"
        :watch-view-loading="isLoading"
        :playlist-id="playlistId"
        :playlist-type="playlistType"
        :video-id="videoId"
        :playlist-item-id="playlistItemId"
        class="watchVideoSideBar watchVideoPlaylist"
        :class="{ theatrePlaylist: useTheatreMode }"
        @pause-player="pausePlayer"
        @dragging-change="isPlaylistDragging = $event"
      />
      <watch-video-recommendations
        v-if="!isLoading && !thumbnailOnly && !hideRecommendedVideos"
        :data="recommendedVideos"
        class="watchVideoSideBar watchVideoRecommendations"
        :class="{
          theatreRecommendations: useTheatreMode,
          watchVideoRecommendationsLowerCard: watchingPlaylist || isLive,
          watchVideoRecommendationsNoCard: !watchingPlaylist || !isLive
        }"
        @pause-player="pausePlayer"
      />
    </div>
    <DownloadDialog
      :visible="downloadDialogVisible"
      :video="{ id: videoId, title: videoTitle, author: channelName, duration: videoLengthSeconds, thumbnail }"
      :formats="downloadFormats"
      :captions="captions"
      :refresh-formats="refreshDownloadFormats"
      :refresh-mission="refreshMission"
      @close="downloadDialogVisible = false"
      @queued="downloadDialogVisible = false"
    />
  </div>
</template>

<script src="./Watch.js" />
<style scoped src="./Watch.scss" lang="scss" />
